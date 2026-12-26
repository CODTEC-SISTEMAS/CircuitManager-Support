"""Capas das aulas: escreve o título, o módulo e a seção sobre ferramentas/miniatura.png.

O gerar.py chama gerar_capas() e grava, para cada aula, duas imagens WebP em site/imagens/miniaturas/:
<seção>.webp (listas) e <seção>-grande.webp (capa do vídeo). Mudou um título em tutoriais.json, a capa muda junto.

O título usa o maior tamanho de letra que cabe no espaço em branco da imagem. O espaço é medido na própria imagem
(área clara de cada linha, a partir do centro), então a arte pode ser trocada sem mudar números aqui, desde que
continue clara no centro, com o logotipo no alto e o canto de baixo à esquerda livre.

Uso à parte (o Gerar-Video.ps1 usa quando o primeiro passo não tem print): python miniaturas.py 3.5 capa.png
"""
from __future__ import annotations

import json
import sys
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

RAIZ = Path(__file__).resolve().parent
BASE = RAIZ / "ferramentas" / "miniatura.png"
FONTE = RAIZ / "ferramentas" / "fontes" / "Carlito-Bold.ttf"

LARGURA, ALTURA = 1920, 1080          # tamanho em que a capa é desenhada
PEQUENA, GRANDE = (480, 270), (1280, 720)
ROXO, PRETO = (88, 24, 128), (34, 30, 40)
CLARO = 222                           # canal mais escuro de um pixel que ainda conta como fundo livre
MARGEM = 44                           # distância entre o texto e o desenho
TITULO_TOPO, TITULO_BASE = 215, 815   # faixa vertical do título (abaixo do logotipo, acima do rodapé)
TITULO_MAIOR, ENTRELINHA = 250, 1.04
RODAPE_X, RODAPE_Y, RODAPE_LETRA = 70, 868, 66


@lru_cache(maxsize=None)
def base() -> Image.Image:
    return Image.open(BASE).convert("RGB").resize((LARGURA, ALTURA), Image.Resampling.LANCZOS)


@lru_cache(maxsize=None)
def fonte(tamanho: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONTE), tamanho)


@lru_cache(maxsize=None)
def livres() -> list[tuple[int, int]]:
    """Para cada linha de pixels, o trecho claro (início, fim) em volta do centro da imagem."""
    r, g, b = base().split()
    escuro = ImageChops.darker(ImageChops.darker(r, g), b).tobytes()
    centro, trechos = LARGURA // 2, []
    for y in range(ALTURA):
        linha = escuro[y * LARGURA:(y + 1) * LARGURA]
        inicio = fim = centro
        while inicio > 0 and linha[inicio - 1] >= CLARO:
            inicio -= 1
        while fim < LARGURA and linha[fim] >= CLARO:
            fim += 1
        trechos.append((inicio, fim))
    return trechos


def divisoes(palavras: list[str]):
    """Todas as formas de quebrar o título em até quatro linhas."""
    for corte in range(1 << (len(palavras) - 1)):
        linhas = [palavras[0]]
        for i, palavra in enumerate(palavras[1:]):
            if corte >> i & 1:
                linhas.append(palavra)
            else:
                linhas[-1] += " " + palavra
        if len(linhas) <= 4:
            yield linhas


def encaixar(titulo: str) -> tuple[int, int, int, list[str]]:
    """(tamanho da letra, x, y, linhas) do maior título que cabe no espaço livre."""
    palavras = titulo.replace(" –", "\u00a0–").split(" ")   # o travessão não começa linha
    medir = fonte(200)
    opcoes = []
    for linhas in divisoes(palavras):
        larguras = [medir.getlength(t) / 200 for t in linhas]
        opcoes.append((max(larguras) - min(larguras), linhas, larguras))
    opcoes.sort(key=lambda o: o[0])                          # no mesmo tamanho, as linhas mais parecidas
    trechos = livres()
    for tamanho in range(TITULO_MAIOR, 39, -2):
        passo = tamanho * ENTRELINHA
        for _, linhas, larguras in opcoes:
            altura = passo * len(linhas)
            if altura > TITULO_BASE - TITULO_TOPO:
                continue
            y = round((TITULO_TOPO + TITULO_BASE - altura) / 2)
            faixas = [trechos[round(y + i * passo):round(y + (i + 1) * passo)] for i in range(len(linhas))]
            x = max(t[0] for faixa in faixas for t in faixa) + MARGEM
            if all(x + largura * tamanho <= min(t[1] for t in faixa) - MARGEM for largura, faixa in zip(larguras, faixas)):
                return tamanho, x, y, linhas
    raise ValueError(f"O título não cabe na capa: {titulo}")


def desenhar(numero: str, titulo: str, modulo: str, titulo_modulo: str) -> Image.Image:
    capa = base().copy()
    d = ImageDraw.Draw(capa)
    tamanho, x, y, linhas = encaixar(titulo)
    for i, linha in enumerate(linhas):
        # Centro da linha: maiúsculas e letras com perna ficam equilibradas na faixa.
        d.text((x, y + (i + 0.5) * tamanho * ENTRELINHA), linha, font=fonte(tamanho), fill=ROXO, anchor="lm")
    trechos = livres()
    rodape = ((f"Módulo {modulo} - Seção {numero}", PRETO), (titulo_modulo, ROXO))
    for i, (texto, cor) in enumerate(rodape):
        topo = RODAPE_Y + i * round(RODAPE_LETRA * 1.1)
        limite = min(t[1] for t in trechos[topo:topo + RODAPE_LETRA]) - MARGEM // 2 - RODAPE_X
        letra = min(RODAPE_LETRA, int(limite / fonte(200).getlength(texto) * 200))
        d.text((RODAPE_X, topo + RODAPE_LETRA / 2), texto, font=fonte(letra), fill=cor, anchor="lm")
    return capa


def gerar_capas(modulos: list[dict], pasta: Path) -> None:
    """Grava as duas imagens de cada seção de tutoriais.json."""
    pasta.mkdir(parents=True, exist_ok=True)
    for m in modulos:
        for s in m["secoes"]:
            capa = desenhar(s["numero"], s["titulo"], m["numero"], m["titulo"])
            for medida, nome in ((PEQUENA, s["numero"]), (GRANDE, f"{s['numero']}-grande")):
                capa.resize(medida, Image.Resampling.LANCZOS).save(pasta / f"{nome}.webp", quality=75, method=6)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Uso: python miniaturas.py <seção> <arquivo de saída>")
    indice = json.loads((RAIZ / "docs" / "tutoriais.json").read_text(encoding="utf-8-sig"))
    for m in indice["modulos"]:
        for s in m["secoes"]:
            if s["numero"] == sys.argv[1]:
                desenhar(s["numero"], s["titulo"], m["numero"], m["titulo"]).save(sys.argv[2])
                sys.exit()
    sys.exit(f"Seção {sys.argv[1]} não encontrada em tutoriais.json.")

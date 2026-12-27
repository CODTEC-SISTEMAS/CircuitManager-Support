"""Gera o site de suporte do Circuit Manager (pasta site/) a partir do conteúdo em docs/.

O site é uma plataforma de aprendizagem feita do zero (app/): uma página só, que lê dados/curso.json. Cada seção
dos tutoriais tem o vídeo e o passo a passo escrito; o progresso fica no navegador de quem assiste.

Conteúdo (o mesmo de antes, lido também pelo aviso de telas do CI e pelo gerador de vídeos):
- docs/tutoriais.json: módulos e seções, na ordem do curso;
- docs/guia/<módulo>/<seção>.md: passo a passo, com o cabeçalho "video" e "telas";
- docs/download.md e docs/privacidade.md: páginas avulsas;
- docs/imagens/ e docs/videos/ (vídeos só no repositório público do site);
- app/editor/ e ferramentas/Destacar-Print.html: editor de sugestões, em /editor/ (aulas.json e prints.js saem daqui);
- ferramentas/miniatura.png: fundo das capas das aulas, geradas aqui com o título de cada uma (miniaturas.py).

Uso: python gerar.py            (gera em site/)
     python gerar.py --servir   (gera e abre um servidor local em http://127.0.0.1:8000)
"""
from __future__ import annotations

import hashlib
import html
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import markdown

from miniaturas import gerar_capas

RAIZ = Path(__file__).resolve().parent
DOCS = RAIZ / "docs"
APP = RAIZ / "app"
SAIDA = RAIZ / "site"
REPOSITORIO = "CODTEC-SISTEMAS/CircuitManager"   # recebe as sugestões do editor, como issues

EXTENSOES = [
    "admonition", "attr_list", "tables", "toc", "md_in_html",
    "pymdownx.details", "pymdownx.superfences", "pymdownx.tabbed", "pymdownx.keys",
]
CONFIG = {
    "toc": {"permalink": False},
    "pymdownx.tabbed": {"alternate_style": True},
}


def ler_pagina(arquivo: Path) -> tuple[dict, str]:
    """Separa o cabeçalho (--- chave: valor ---) do texto em Markdown."""
    texto = arquivo.read_text(encoding="utf-8-sig")
    meta: dict = {}
    if texto.startswith("---"):
        fim = texto.find("\n---", 3)
        if fim > 0:
            for linha in texto[3:fim].splitlines():
                if ":" in linha:
                    chave, valor = linha.split(":", 1)
                    meta[chave.strip()] = valor.strip().strip('"')
            texto = texto[fim + 4:]
    return meta, texto


def slug(texto: str) -> str:
    import unicodedata
    texto = unicodedata.normalize("NFD", texto)
    texto = "".join(c for c in texto if unicodedata.category(c) != "Mn").lower()
    return re.sub(r"[^a-z0-9]+", "-", texto).strip("-")


def para_html(texto: str) -> tuple[str, str, list[dict], bool]:
    """Markdown → (título, html, capítulos, em construção). Caminhos de imagem passam a ser relativos ao site."""
    em_construcao = "Página em construção" in texto
    # O aviso "em construção" vira um selo na interface; o vídeo é mostrado pela própria plataforma.
    texto = re.sub(r'!!! note "Página em construção"\n(?:    .*\n?)+', "", texto)
    texto = re.sub(r"<!--.*?-->", "", texto, flags=re.S)
    texto = re.sub(r":material-[a-z-]+:\s*", "", texto)
    titulo = ""
    m = re.search(r"^# (.+)$", texto, flags=re.M)
    if m:
        titulo = m.group(1).strip()
        texto = texto[:m.start()] + texto[m.end():]
    md = markdown.Markdown(extensions=EXTENSOES, extension_configs=CONFIG, output_format="html")
    corpo = md.convert(texto)
    corpo = re.sub(r'(src|href)="(?:\.\./)+imagens/', r'\1="imagens/', corpo)
    corpo = re.sub(r'<img ', '<img loading="lazy" ', corpo)
    # Links externos abrem em outra aba; os do próprio site navegam dentro da plataforma.
    corpo = re.sub(r'<a href="(https?://[^"]+)"', r'<a href="\1" target="_blank" rel="noopener"', corpo)
    capitulos = []

    def percorrer(tokens):
        for t in tokens:
            if t["level"] == 2:
                capitulos.append({"id": t["id"], "titulo": html.unescape(t["name"])})
            percorrer(t.get("children", []))

    percorrer(md.toc_tokens)
    return titulo, corpo, capitulos, em_construcao


def ler_capitulos(texto: str) -> list[dict]:
    """Cabeçalho "capitulos: 0:00 Abertura | 1:20 Cadastro" → marcas na trilha do player."""
    capitulos = []
    for parte in texto.split("|"):
        m = re.match(r"\s*(?:(\d+):)?(\d+):(\d{2})\s+(.+)", parte)
        if m:
            h, mi, s, titulo = m.groups()
            capitulos.append({"inicio": int(h or 0) * 3600 + int(mi) * 60 + int(s), "titulo": titulo.strip()})
    return capitulos


def texto_simples(corpo: str) -> str:
    """Texto sem marcação, para a busca."""
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", corpo))).strip()


def gerar_editor(modulos: list[dict], paginas: dict[str, Path]) -> None:
    """Dados do editor de sugestões: o Markdown de cada aula e a lista de prints que existem no site."""
    aulas = []
    for modulo in modulos:
        for secao in modulo["secoes"]:
            pagina = paginas.get(secao["numero"])
            if not pagina:
                continue
            # O hash é o do arquivo no git (com LF): o workflow acha por ele a versão de onde a sugestão partiu.
            texto = pagina.read_bytes().replace(b"\r\n", b"\n")
            blob = hashlib.sha1(b"blob %d\0" % len(texto) + texto).hexdigest()
            aulas.append({"numero": secao["numero"], "titulo": secao["titulo"], "modulo": f"{modulo['numero']}. {modulo['titulo']}",
                          "blob": blob, "texto": texto.decode("utf-8")})
    editor = SAIDA / "editor"
    (editor / "aulas.json").write_text(json.dumps({"repositorio": REPOSITORIO, "aulas": aulas}, ensure_ascii=False), encoding="utf-8")
    shutil.copy(RAIZ / "ferramentas" / "Destacar-Print.html", editor)
    telas = DOCS / "imagens" / "telas"
    prints = sorted((p.relative_to(telas).as_posix() for p in telas.rglob("*.png")), key=lambda n: ("/" in n, n))
    (editor / "prints.js").write_text(
        f"window.PASTA_PRINTS = '../imagens/telas/';\nwindow.PRINTS = {json.dumps(prints, ensure_ascii=False)};\n", encoding="utf-8")


def gerar() -> None:
    if SAIDA.exists():
        shutil.rmtree(SAIDA)
    shutil.copytree(APP, SAIDA)
    for pasta in ("imagens", "videos"):
        if (DOCS / pasta).exists():
            shutil.copytree(DOCS / pasta, SAIDA / pasta, ignore=shutil.ignore_patterns("*.md"))

    indice = json.loads((DOCS / "tutoriais.json").read_text(encoding="utf-8-sig"))
    gerar_capas(indice["modulos"], SAIDA / "imagens" / "miniaturas")
    paginas = {p.stem.split("-", 1)[0]: p for p in (DOCS / "guia").rglob("*.md") if p.name != "index.md"}
    gerar_editor(indice["modulos"], paginas)
    modulos = []
    for modulo in indice["modulos"]:
        secoes = []
        for secao in modulo["secoes"]:
            numero = secao["numero"]
            pagina = paginas.get(numero)
            titulo, corpo, capitulos, construcao, telas, capitulos_video = secao["titulo"], "", [], True, [], []
            if pagina:
                meta, texto = ler_pagina(pagina)
                _, corpo, capitulos, construcao = para_html(texto)
                telas = [t.strip() for t in meta.get("telas", "").strip("[]").split(",") if t.strip()]
                capitulos_video = ler_capitulos(meta.get("capitulos", ""))
            video = SAIDA / "videos" / f"{numero}.mp4"
            legenda = SAIDA / "videos" / f"{numero}.vtt"
            secoes.append({
                "numero": numero,
                "titulo": titulo,
                "video": f"videos/{numero}.mp4" if video.exists() else None,
                "legenda": f"videos/{numero}.vtt" if legenda.exists() else None,
                "miniatura": f"imagens/miniaturas/{numero}.webp",
                "capa": f"imagens/miniaturas/{numero}-grande.webp",
                "emConstrucao": construcao,
                "capitulos": capitulos,
                "capitulosVideo": capitulos_video,
                "telas": telas,
                "html": corpo,
                "texto": texto_simples(corpo),
            })
        modulos.append({"numero": modulo["numero"], "titulo": modulo["titulo"], "secoes": secoes})

    avulsas = {}
    for nome in ("download", "privacidade"):
        arquivo = DOCS / f"{nome}.md"
        if arquivo.exists():
            _, texto = ler_pagina(arquivo)
            titulo, corpo, _, _ = para_html(texto)
            avulsas[nome] = {"titulo": titulo, "html": corpo}

    (SAIDA / "dados").mkdir(exist_ok=True)
    curso = {"modulos": modulos, "paginas": avulsas}
    (SAIDA / "dados" / "curso.json").write_text(json.dumps(curso, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    total = sum(len(m["secoes"]) for m in modulos)
    com_video = sum(1 for m in modulos for s in m["secoes"] if s["video"])
    print(f"Site gerado em {SAIDA}: {len(modulos)} módulos, {total} seções, {com_video} com vídeo.")


if __name__ == "__main__":
    gerar()
    if "--servir" in sys.argv:
        subprocess.run([sys.executable, "-m", "http.server", "8000", "--bind", "127.0.0.1", "--directory", str(SAIDA)])

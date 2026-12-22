"""Cabeçalho das páginas do guia.

Cada página do guia declara no cabeçalho (front matter) o vídeo e as telas do Circuit Manager que ela cobre:

    ---
    video: "3.4"
    telas: [Visita_DetailView]
    ---

O vídeo (docs/videos/<video>.mp4) aparece no topo da página, com a legenda (.vtt) quando existir. A lista de telas é
lida pela verificação de telas alteradas no CI do Circuit Manager (tools/Telas-Afetadas.ps1); o leitor não a vê.
"""
import os


def on_page_markdown(markdown, page, config, files, **kwargs):
    video = page.meta.get("video")
    if not video:
        return markdown
    raiz = "../" * page.url.count("/")
    pasta_videos = os.path.join(config["docs_dir"], "videos")
    legenda = ""
    if os.path.exists(os.path.join(pasta_videos, f"{video}.vtt")):
        legenda = f'<track kind="captions" srclang="pt-BR" label="Português" src="{raiz}videos/{video}.vtt" default>'
    miniatura = f'{raiz}imagens/miniaturas/{video}.png'
    player = (
        f'<video class="video-tutorial" controls preload="metadata" poster="{miniatura}" '
        f'src="{raiz}videos/{video}.mp4">{legenda}Seu navegador não reproduz vídeos HTML5.</video>\n\n'
    )
    # Depois do título (# ...), se a página começar por ele.
    linhas = markdown.split("\n", 1)
    if linhas[0].startswith("# ") and len(linhas) > 1:
        return linhas[0] + "\n\n" + player + linhas[1]
    return player + markdown

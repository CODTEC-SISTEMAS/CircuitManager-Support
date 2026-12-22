# Site de suporte (GitHub Pages)

Site de ajuda do Circuit Manager: página de download, tutoriais em vídeo e guia passo a passo com prints. Gerado com
[MkDocs](https://www.mkdocs.org/) e o tema [Material](https://squidfunk.github.io/mkdocs-material/): páginas em
Markdown, menu, busca em português, modo claro e escuro, sem React. Substitui o site antigo (`Web/Support`, no IIS).

## Onde fica cada coisa

| Caminho | O que é |
|---|---|
| `mkdocs.yml` | Configuração e menu do site |
| `docs/index.md`, `docs/download.md` | Página inicial e página de download (com o passo a passo do aviso do Windows) |
| `docs/tutoriais.md`, `docs/tutoriais.json`, `docs/javascripts/tutoriais.js` | Tutoriais em vídeo: o mesmo player do site antigo |
| `docs/guia/<módulo>/<seção>.md` | Guia passo a passo, uma página por seção dos tutoriais |
| `docs/imagens/miniaturas/<seção>.png` | Miniaturas dos vídeos (também usadas como capa do player) |
| `docs/imagens/telas/*.png` | Prints das telas, gerados por `CircuitManager.exe --capturarTelas` (ver `telas.json`) |
| `docs/videos/<seção>.mp4` | Vídeos: **só no repositório público do site**, não neste |
| `hooks/csp.py` | Política de segurança (CSP) em cada página |
| `hooks/cabecalho.py` | Coloca o vídeo da seção no topo de cada página do guia |
| `.github/workflows/pages.yml` | Workflow que gera e publica o site, usado no repositório público |

## Cabeçalho das páginas do guia

```yaml
---
video: "3.4"                                   # docs/videos/3.4.mp4 aparece no topo da página
telas: [Visita_DetailView, CartaoLancamento_ListView]   # Ids das Views do XAF que a página mostra
---
```

A lista `telas` liga a página às telas do sistema. É ela que permite avisar, num PR que muda uma tela, quais
páginas e vídeos precisam ser revisados.

Cada página do guia segue o mesmo roteiro: **Objetivo** (uma frase), **Passo a passo** (passos numerados, cada um
com o print), **Dicas**. Prints só do banco de exemplo, nunca de dados reais (`docs/PRIVACIDADE.md`).

## Ver o site na sua máquina

```powershell
cd docs-site
python -m pip install -r requirements.txt
python -m mkdocs serve        # http://127.0.0.1:8000, atualiza a cada arquivo salvo
```

Os avisos de imagem não encontrada em `imagens/telas` somem quando os prints forem gerados.

## Como o site é publicado

O repositório do código é privado, e no plano Free o GitHub Pages só publica repositório público. Então:

1. O site é escrito aqui, em `docs-site`, e revisado no mesmo PR que muda a tela.
2. Quando um PR com mudanças em `docs-site/` entra na `main`, o workflow `.github/workflows/site.yml` (runner próprio)
   roda `tools/Publicar-Site.ps1`, que copia a pasta para o repositório público do site. Os vídeos de lá são mantidos.
3. No repositório público, o workflow `pages.yml` gera o site e publica no Pages (Actions de repositório público não
   gastam minutos do plano).

### Configuração (uma vez, feita pelo mantenedor)

1. Criar o repositório **público** do site na organização, ex.: `codtec-sistemas/CircuitManager-Support`, vazio, com a
   branch `main` (pode criar com um README; ele é substituído no primeiro envio).
2. No repositório do site: **Settings › Pages › Build and deployment › Source: GitHub Actions**.
3. Criar um token *fine-grained* com acesso **só** ao repositório do site e permissão **Contents: Read and write**.
4. No repositório do Circuit Manager: **Settings › Secrets and variables › Actions**
   - variável `SITE_REPO` = `codtec-sistemas/CircuitManager-Support`;
   - segredo `SITE_TOKEN` = o token do passo 3.
5. Rodar o workflow **Site de suporte** (Actions › Run workflow) para o primeiro envio.
6. Por enquanto o site fica no endereço do GitHub, `https://codtec-sistemas.github.io/CircuitManager-Support/` (o
   `site_url` do `mkdocs.yml`; ajuste se o repositório tiver outro nome).
7. Domínio próprio, depois: no Cloudflare, registro `CNAME` `ajuda` → `codtec-sistemas.github.io` (sem proxy, nuvem
   cinza). No repositório do site: **Settings › Pages › Custom domain** = `ajuda.codtec.com.br`, e marcar **Enforce
   HTTPS** quando o certificado ficar pronto. Troque o `site_url` do `mkdocs.yml` para o domínio novo.

### Vídeos

Os vídeos entram direto no repositório público, em `docs/videos/<seção>.mp4` (e a legenda `<seção>.vtt`), sem Git LFS
(o Pages não entrega arquivos do LFS). Limites do Pages: 100 MB por arquivo e 1 GB no site inteiro; o workflow recusa
a publicação se passar.

Os cinco vídeos atuais acima de 100 MB (3.3, 4.1, 5.1, 6.1 e 7.3) não cabem como estão. Até os vídeos novos ficarem
prontos, há duas saídas:

- manter os vídeos atuais no servidor de hoje (o site novo fica sem eles por enquanto); ou
- recomprimir com o FFmpeg, mantendo 1080p (telas paradas comprimem bem):

```powershell
ffmpeg -i 3.3.mp4 -c:v libx264 -preset slow -crf 30 -tune stillimage -c:a aac -b:a 96k -movflags +faststart 3.3-novo.mp4
```

### Segurança

O Pages não aceita o `web.config` do site antigo. O HTTPS é obrigatório pelo próprio Pages (Enforce HTTPS) e a
política de segurança vai numa tag `<meta>` de cada página (`hooks/csp.py`): tudo do próprio site, scripts embutidos
do tema liberados só pelo hash. Não adicione scripts, fontes ou vídeos de outros domínios sem ajustar a política.

O tema Material para MkDocs tem suporte até maio de 2027; o sucessor indicado pelos autores é o Zensical, que lê o
mesmo `mkdocs.yml`.

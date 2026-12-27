# Site de suporte (GitHub Pages)

Plataforma de aprendizagem do Circuit Manager, feita do zero (sem framework): cada aula tem o vídeo e o passo a passo
escrito, e a pessoa escolhe o formato. Visual da tela de confirmações online (roxo do CM, cartões translúcidos, modo
claro e escuro) e usabilidade de YouTube: player com velocidade, legendas, capítulos, modo cinema, tela cheia, imagem
sobre imagem, atalhos de teclado, "continue de onde parou" e próximo vídeo automático. Progresso, favoritos, histórico
e anotações ficam **só no navegador** (localStorage): sem login, sem servidor, nada é enviado. Substitui o site antigo
(`Web/Support`, no IIS).

## Onde fica cada coisa

| Caminho | O que é |
|---|---|
| `gerar.py` | Gera o site em `site/`: copia `app/`, imagens e vídeos e monta `dados/curso.json` a partir do conteúdo |
| `app/index.html`, `app/estilo.css`, `app/app.js` | A plataforma (uma página só, que lê `dados/curso.json`) |
| `app/editor/` | Editor de sugestões, publicado em `/editor/` (ver "Sugestões de quem não usa git") |
| `docs/tutoriais.json` | Módulos e aulas, na ordem do curso |
| `docs/download.md`, `docs/privacidade.md` | Páginas avulsas (download com o passo a passo do aviso do Windows) |
| `docs/guia/<módulo>/<seção>.md` | Passo a passo de cada aula (o texto que aparece em "Passo a passo") |
| `ferramentas/miniatura.png` | Fundo das capas das aulas. O `miniaturas.py` escreve nele o título, o módulo e a seção |
| `docs/imagens/telas/*.png` | Prints das telas, gerados por `CircuitManager.exe --capturarTelas` (ver `telas.json`) |
| `docs/videos/<seção>.mp4` | Vídeos: **só no repositório público do site**, não neste |
| `.github/workflows/pages.yml` | Workflow que gera e publica o site, usado no repositório público |

## Cabeçalho das páginas do guia

```yaml
---
video: "3.4"                                   # docs/videos/3.4.mp4 é o vídeo da aula
telas: [Visita_DetailView, CartaoLancamento_ListView]   # Ids das Views do XAF que a página mostra
capitulos: 0:00 Abertura | 1:20 Lançando os cartões | 3:05 Conferindo os totais   # opcional: marcas no player
---
```

Os títulos `##` da página viram os atalhos "Nesta aula". O aviso "Página em construção" vira um selo na aula.

A lista `telas` liga a página às telas do sistema. É ela que permite avisar, num PR que muda uma tela, quais
páginas e vídeos precisam ser revisados.

Cada página do guia segue o mesmo roteiro: **Objetivo** (uma frase), **Passo a passo** (passos numerados, cada um
com o print), **Dicas**. Prints só do banco de exemplo, nunca de dados reais (`docs/PRIVACIDADE.md`).

### Aviso de telas alteradas

Num pull request do Circuit Manager, o CI (etapa "Telas alteradas e documentação do site", `tools/Telas-Afetadas.ps1`)
liga cada arquivo alterado às telas (classe em `BusinessObjects`, Views tocadas nos `.xafml`, `TargetViewId` e
`TargetObjectType` dos controllers, pastas `Reports`, `Cartas` e `Emails`) e lista no resumo do job as páginas e os
vídeos que mostram essas telas. É só um aviso. O modelo do PR tem a opção "atualizada / não precisa".

No PC (ou no runner, se ele desenhar janelas como serviço), a comparação dos prints mostra o que mudou de fato:

```powershell
CircuitManager.exe --capturarTelas=C:\prints-novos
./tools/Comparar-Telas.ps1 -Novos C:\prints-novos -Saida C:\prints-mudaram     # -Atualizar copia os novos para o site
```

Cada print que mudou aponta as páginas que o usam e o vídeo a refazer.

## Ver o site na sua máquina

```powershell
cd docs-site
python -m pip install -r requirements.txt
python gerar.py --servir      # gera e abre http://127.0.0.1:8000 (rode de novo depois de mudar algo)
```

Para ver os vídeos na sua máquina, copie os `.mp4` para `docs/videos/` (o `.gitignore` não deixa irem para este
repositório).

## Como o site é publicado

O repositório do código é privado, e no plano Free o GitHub Pages só publica repositório público. Então:

1. O site é escrito aqui, em `docs-site`, e revisado no mesmo PR que muda a tela.
2. Quando um PR com mudanças em `docs-site/` entra na `main`, o workflow `.github/workflows/site.yml` (runner próprio)
   roda `tools/Publicar-Site.ps1`, que copia a pasta para o repositório público do site. Os vídeos de lá são mantidos.
3. No repositório público, o workflow `pages.yml` gera o site e publica no Pages (Actions de repositório público não
   gastam minutos do plano).

### Sugestões de quem não usa git

Em <https://codtec-sistemas.github.io/CircuitManager-Support/editor/> qualquer colaborador com acesso de **leitura** ao
repositório muda os textos das aulas, troca prints e marca a área destacada (o `Destacar-Print.html` abre dentro do
editor). O caminho da sugestão:

1. **Revisar e enviar** abre no GitHub uma issue já preenchida (`[Guia] ...`); a pessoa só clica em **Create**.
2. O workflow `sugestao-guia.yml` (`tools/aplicar_sugestao.py`) cria a branch `sugestao/<issue>` e o PR, e responde na
   issue. Se a aula mudou nesse meio tempo, as duas versões são juntadas; em conflito, a pessoa é avisada.
3. Se o login estiver na variável `GUIA_PUBLICA_DIRETO` do repositório (**Settings › Secrets and variables › Actions ›
   Variables**, separados por vírgula), o próprio workflow mescla e inicia a publicação. As dos outros esperam o merge do
   mantenedor, e também as que trazem um e-mail novo. Com recado, a issue continua aberta para ser respondida. Para
   desfazer uma mudança, use **Revert** no PR; para voltar a revisar tudo, apague a variável.
4. O workflow `site.yml` publica o texto e refaz o vídeo da aula (abaixo).

O editor parte do que está publicado e oferece só os prints que já estão no site. Se faltar um, a pessoa cola a imagem na
issue e o mantenedor a acrescenta. Nada de senha ou token: a sugestão usa o login do GitHub no navegador.

Configuração: **Settings › Actions › General › Allow GitHub Actions to create and approve pull requests**. Sem ela, a
branch é criada e a resposta na issue traz o link para abrir o PR com um clique.

### Fila dos vídeos

Depois de publicar o texto, o `site.yml` roda `tools/Atualizar-Videos.ps1` no runner próprio (o PC do mantenedor). Ele
compara cada aula com `docs/videos/versoes.json`, no repositório do site, e refaz só os vídeos cujo título, Objetivo,
Passo a passo, Conclusão ou prints mudaram, com a voz `EdgeTts` / `pt-BR-AntonioNeural` e as vinhetas de `C:\prints`.

Com o PC desligado, o trabalho espera. O GitHub descarta um job parado há 24 horas; por isso o workflow também é agendado
a cada 6 horas, e uma execução nova compara tudo de novo. Se um vídeo falhar, é tentado outra vez na execução seguinte.

Para refazer um vídeo sem mudar a página (pronúncia ou vinheta nova): **Actions › Site de suporte › Run workflow** e
informe as aulas, ex.: `3.3, 3.5`.

### Configuração (uma vez, feita pelo mantenedor)

1. Criar o repositório **público** do site na organização, ex.: `codtec-sistemas/CircuitManager-Support`, vazio, com a
   branch `main` (pode criar com um README; ele é substituído no primeiro envio).
2. No repositório do site: **Settings › Pages › Build and deployment › Source: GitHub Actions**.
3. Criar um token *fine-grained* com acesso **só** ao repositório do site e permissão **Contents: Read and write**.
4. No repositório do Circuit Manager: **Settings › Secrets and variables › Actions**
   - variável `SITE_REPO` = `codtec-sistemas/CircuitManager-Support`;
   - segredo `SITE_TOKEN` = o token do passo 3.
5. Rodar o workflow **Site de suporte** (Actions › Run workflow) para o primeiro envio.
6. Por enquanto o site fica no endereço do GitHub, `https://codtec-sistemas.github.io/CircuitManager-Support/`. Todos
   os caminhos do site são relativos, então ele funciona nesse endereço e no domínio próprio sem mudar nada.
7. Domínio próprio, depois: no Cloudflare, registro `CNAME` `ajuda` → `codtec-sistemas.github.io` (sem proxy, nuvem
   cinza). No repositório do site: **Settings › Pages › Custom domain** = `ajuda.codtec.com.br`, e marcar **Enforce
   HTTPS** quando o certificado ficar pronto.

### Vídeos

Os vídeos são refeitos sozinhos (ver "Fila dos vídeos"). Um vídeo feito à mão entra direto no repositório público, em `docs/videos/<seção>.mp4` (e a legenda `<seção>.vtt`), sem Git LFS
(o Pages não entrega arquivos do LFS). Limites do Pages: 100 MB por arquivo e 1 GB no site inteiro; o workflow recusa
a publicação se passar.

Os 23 vídeos atuais somam 1,78 GB e cinco passam de 100 MB, então todos são recomprimidos com o FFmpeg antes de
entrar, mantendo 1080p (telas paradas comprimem bem):

```powershell
ffmpeg -i 3.3.mp4 -c:v libx264 -preset slow -crf 30 -tune stillimage -c:a aac -b:a 96k -movflags +faststart 3.3-novo.mp4
```

O player do site conta a duração e o progresso pelo próprio vídeo.

### Capas das aulas

O `gerar.py` cria as capas junto com o site: para cada aula, uma imagem pequena para as listas (480×270) e uma grande
para o player (1280×720), em WebP. O título, o módulo e a seção vêm de `docs/tutoriais.json`; mudou lá, a capa muda na
próxima publicação. O título usa a maior letra que cabe no espaço em branco de `ferramentas/miniatura.png`.

Para trocar a arte, substitua esse arquivo (16:9). Mantenha o centro e o canto de baixo à esquerda claros e livres. A
fonte é a Carlito, livre, com as medidas da Calibri (`ferramentas/fontes`).

### Gerar os vídeos a partir do guia

`ferramentas/Gerar-Video.ps1` gera o vídeo de uma seção a partir da página dela: narra o título, o objetivo e cada
passo numerado com voz sintética, mostra o print do passo durante a fala (com destaque e zoom opcionais) e junta tudo
com o FFmpeg num MP4 1080p leve, com a legenda `.vtt` ao lado. Trocou um print ou um texto? Rode de novo.

```powershell
./docs-site/ferramentas/Gerar-Video.ps1 -Pagina docs-site/docs/guia/3-visitas/3.4-lancamentos.md            # voz do Windows
./docs-site/ferramentas/Gerar-Video.ps1 -Pagina ... -Voz Silencio                                          # prévia sem voz
./docs-site/ferramentas/Gerar-Video.ps1 -Pagina ... -Voz Piper -Piper C:\piper\piper.exe -ModeloPiper C:\piper\pt_BR-faber-medium.onnx
./docs-site/ferramentas/Gerar-Video.ps1 -Pagina ... -Voz EdgeTts -VozEdge pt-BR-AntonioNeural
```

Saída: `docs/videos/<seção>.mp4` e `.vtt` (o número vem de `video:` no cabeçalho). Esses arquivos vão para o
repositório público do site, não para este. Requer o FFmpeg no PATH (`winget install Gyan.FFmpeg`) e o PowerShell 7.

Vozes, todas sem custo:

| `-Voz` | Como é | Observação |
|---|---|---|
| `Windows` (padrão) | Maria ou Daniel, offline | Mais robóticas. Instale a voz em Configurações › Hora e idioma › Fala |
| `Piper` | Código aberto, offline, qualidade média | Baixe o `piper.exe` e uma voz `pt_BR` (arquivos `.onnx` e `.onnx.json`) do projeto Piper |
| `EdgeTts` | Vozes neurais Francisca e Antonio, muito boas | `python -m pip install edge-tts`. Uso **não oficial** do serviço da Microsoft: pode parar de funcionar |
| `Silencio` | Sem voz | Para conferir prints, zoom e legendas com o tempo que a fala levaria |

O Azure Speech (as mesmas vozes neurais, oficial, com cota grátis mensal) exige uma conta com cartão e não foi
incluído; dá para acrescentar como outra opção de `-Voz` se for a escolhida.

Para destacar e aproximar uma área do print, informe-a no título da imagem, em frações da imagem (x, y, largura,
altura): `![Botão Salvar](../../imagens/telas/3.4-visita.png "zoom: 0.70, 0.05, 0.25, 0.10")`. A tela aparece
inteira, a área ganha uma moldura e a imagem se aproxima dela.

Não precisa calcular os números: abra `ferramentas/Destacar-Print.html` com dois cliques, escolha o print, arraste o
mouse sobre a área e copie o código pronto. A página também mostra uma prévia do zoom e ajusta um código que já existe
(cole a linha em "Já tem o código?"). Se um print novo não aparecer na lista, use "Abrir pasta de prints".

Nomes e siglas que a voz lê mal vão em `ferramentas/pronuncia.txt` (`termo=como falar`); a legenda continua com o
termo escrito.

### Segurança

O Pages não aceita o `web.config` do site antigo. O HTTPS é obrigatório pelo próprio Pages (Enforce HTTPS) e a
política de segurança vai numa tag `<meta>` do `app/index.html`: tudo do próprio site, sem script nem estilo embutido
(nem atributo `style` no HTML: larguras e posições são definidas pelo JavaScript). Não adicione scripts, fontes ou
vídeos de outros domínios sem ajustar a política.

O progresso fica no `localStorage` do navegador (chave `cm-aprender-v1`). A pessoa pode apagar tudo em Histórico.

<#
.SYNOPSIS
    Gera o vídeo narrado de uma seção do guia a partir da página dela (docs/guia/<módulo>/<seção>.md).

.DESCRIPTION
    Para cada passo numerado da seção "Passo a passo" da página:
      1. gera (ou reaproveita do cache por hash) a narração do texto do passo com voz sintética;
      2. mostra o print do passo enquanto ele é narrado, com destaque e zoom opcionais na área indicada;
      3. o FFmpeg junta tudo num MP4 (H.264, 1080p, bitrate baixo), anexa as vinhetas inicial/final
         com transição em fade/transparência e fade de áudio (com bemvindo.mp3 e obrigado.mp3 amplificados),
         e o script grava a legenda .vtt.

.PARAMETER Pagina
    Página do guia (ex.: docs-site/docs/guia/3-visitas/3.4-lancamentos.md).

.PARAMETER Voz
    Windows  - vozes instaladas no Windows (Maria, Daniel): sem custo, offline, mais robóticas. Padrão.
    Piper    - Piper (código aberto, offline). Informe -Piper (piper.exe) e -ModeloPiper (ex.: pt_BR-faber-medium.onnx).
    EdgeTts  - edge-tts (vozes neurais Francisca e Antonio). Requer: python -m pip install edge-tts.
    Silencio - sem voz, com o tempo que a narração levaria: para conferir prints, zoom e legenda.

.PARAMETER PastaVinhetas
    Pasta contendo vinheta_inicial.mp4, vinheta_final.mp4, bemvindo.mp3 e obrigado.mp3. Padrão: C:\prints.

.PARAMETER SemVinhetas
    Desativa a inclusão de vinheta_inicial.mp4 e vinheta_final.mp4.

.PARAMETER DuracaoFade
    Duração (em segundos) do fade/crossfade entre vinhetas e vídeo principal. Padrão: 0.8.

.PARAMETER GanhoVinhetaAudio
    Multiplicador de volume para bemvindo.mp3 e obrigado.mp3. Padrão: 3.5.

.PARAMETER PastaCache
    Pasta de cache por hash das falas narradas. Padrão: <pasta_do_script>/.cache-falas.

.PARAMETER SemCache
    Ignora o cache de falas e força a regeração dos áudios.
#>
param(
    [Parameter(Mandatory)][string]$Pagina,
    [ValidateSet('Windows', 'Piper', 'EdgeTts', 'Silencio')][string]$Voz = 'Windows',
    [string]$Saida,
    [string]$VozWindows,
    [string]$VozEdge = 'pt-BR-FranciscaNeural',
    [string]$Piper = 'piper',
    [string]$ModeloPiper,
    [string]$Ffmpeg = 'ffmpeg',
    # Qualidade do H.264 (maior = arquivo menor). 30 deixa telas paradas nítidas em poucos MB.
    [int]$Crf = 30,
    [string]$PastaVinhetas = 'C:\prints',
    [switch]$SemVinhetas,
    [double]$DuracaoFade = 0.8,
    [double]$GanhoVinhetaAudio = 3.5,
    [string]$PastaCache,
    [switch]$SemCache
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Inv = [Globalization.CultureInfo]::InvariantCulture
$Largura = 1920; $Altura = 1080; $Fps = 30
$PausaEntrePassos = 0.6   # segundos de silêncio depois de cada fala
$ZoomMaximo = 2.2
# ffprobe ao lado do ffmpeg informado, ou o do PATH.
$Ffprobe = if (Split-Path $Ffmpeg -Parent) { Join-Path (Split-Path $Ffmpeg -Parent) ('ffprobe' + [IO.Path]::GetExtension($Ffmpeg)) } else { 'ffprobe' }

function Falhar([string]$mensagem) { Write-Host "✗ $mensagem" -ForegroundColor Red; exit 1 }

# ------------------------------------------------------------------ leitura da página

$Pagina = (Resolve-Path $Pagina).Path
$pastaPagina = Split-Path $Pagina -Parent
$linhas = [IO.File]::ReadAllLines($Pagina)

# Cabeçalho (front matter) entre as duas primeiras linhas "---".
$cabecalho = @{}
$inicio = 0
if ($linhas.Count -gt 0 -and $linhas[0].Trim() -eq '---') {
    for ($i = 1; $i -lt $linhas.Count; $i++) {
        if ($linhas[$i].Trim() -eq '---') { $inicio = $i + 1; break }
        if ($linhas[$i] -match '^\s*([A-Za-z_]+)\s*:\s*(.*)$') { $cabecalho[$Matches[1]] = $Matches[2].Trim().Trim('"', "'") }
    }
}
$numero = $cabecalho['video']
if (-not $numero) { Falhar "A página não tem 'video:' no cabeçalho." }

# Raiz docs/ (onde ficam videos/ e imagens/): a pasta acima de guia/.
$docs = $pastaPagina
while ($docs -and (Split-Path $docs -Leaf) -ne 'guia') { $docs = Split-Path $docs -Parent }
if (-not $docs) { Falhar 'A página precisa estar dentro de docs/guia.' }
$docs = Split-Path $docs -Parent
if (-not $Saida) { $Saida = Join-Path $docs 'videos' }
New-Item -ItemType Directory -Path $Saida -Force | Out-Null
$Saida = (Resolve-Path $Saida).Path

if (-not $PastaCache) { $PastaCache = Join-Path $PSScriptRoot '.cache-falas' }
if (-not $SemCache) { New-Item -ItemType Directory -Path $PastaCache -Force | Out-Null }

# Pronúncia: "termo=como falar", um por linha, ao lado deste script.
$pronuncia = [ordered]@{}
$arquivoPronuncia = Join-Path $PSScriptRoot 'pronuncia.txt'
if (Test-Path $arquivoPronuncia) {
    foreach ($l in [IO.File]::ReadAllLines($arquivoPronuncia)) {
        if ($l -match '^\s*#' -or $l -notmatch '=') { continue }
        $par = $l.Split('=', 2); $pronuncia[$par[0].Trim()] = $par[1].Trim()
    }
}

function Texto-Limpo([string]$markdown) {
    $t = $markdown
    $t = [regex]::Replace($t, '!\[[^\]]*\]\([^)]*\)(\{[^}]*\})?', '')                 # imagens
    $t = [regex]::Replace($t, '\[([^\]]+)\]\([^)]*\)(\{[^}]*\})?', '$1')              # links: só o texto
    $t = [regex]::Replace($t, '\+\+([^+]+)\+\+', { param($m) ($m.Groups[1].Value -split '\+' | ForEach-Object { $_.Substring(0, 1).ToUpper() + $_.Substring(1) }) -join ' ' })
    $t = [regex]::Replace($t, '(\*\*|__|\*|_|`)', '')                                 # negrito, itálico, código
    $t = [regex]::Replace($t, ':material-[a-z0-9-]+:', '')                            # ícones
    $t = [regex]::Replace($t, '<!--.*?-->', '')
    $t = [regex]::Replace($t, '\s+', ' ').Trim()
    return $t
}

function Normalizar-Secao([string]$nome) {
    $n = $nome.Trim().ToLowerInvariant()
    $n = [Text.Encoding]::ASCII.GetString([Text.Encoding]::GetEncoding('Cyrillic').GetBytes($n)) -replace '[^a-z0-9\s]', ''
    if ($n -eq 'conslusao') { return 'conclusao' }
    return $n
}

function Para-Fala([string]$texto) {
    $t = $texto
    foreach ($termo in $pronuncia.Keys) { $t = [regex]::Replace($t, "(?<![\w-])$([regex]::Escape($termo))(?![\w-])", $pronuncia[$termo]) }
    return $t
}

function Hash-Texto([string]$valor) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [Text.Encoding]::UTF8.GetBytes($valor)
        $hash = $sha.ComputeHash($bytes)
        return ([BitConverter]::ToString($hash) -replace '-', '').ToLowerInvariant()
    } finally {
        $sha.Dispose()
    }
}

function Imagem-Da-Linha([string]$linha) {
    $m = [regex]::Match($linha, '!\[[^\]]*\]\(\s*([^)\s]+)(?:\s+"([^"]*)")?\s*\)')
    if (-not $m.Success) { return $null }
    $zoom = $null
    if ($m.Groups[2].Success -and $m.Groups[2].Value -match '^\s*zoom\s*:\s*(.+)$') {
        $v = @($Matches[1] -split '[,; ]+' | Where-Object { $_ } | ForEach-Object { [double]::Parse($_, $Inv) })
        if ($v.Count -eq 4) { $zoom = $v }
    }
    return [pscustomobject]@{ Arquivo = [IO.Path]::GetFullPath((Join-Path $pastaPagina $m.Groups[1].Value)); Zoom = $zoom }
}

# Título, objetivo, passos e conclusão.
$titulo = ''; $objetivo = @(); $conclusao = @(); $passos = [Collections.Generic.List[object]]::new()
$secao = ''; $imagemAvulsa = $null; $imagemConclusao = $null
for ($i = $inicio; $i -lt $linhas.Count; $i++) {
    $l = $linhas[$i]
    if ($l -match '^#\s+(.+)$') { $titulo = $Matches[1].Trim(); continue }
    if ($l -match '^##\s+(.+)$') { $secao = Normalizar-Secao $Matches[1]; continue }
    if ($secao -eq 'objetivo') { if ($l.Trim() -and $l -notmatch '^\s*<!--') { $objetivo += $l.Trim() }; continue }
    if ($secao -eq 'conclusao') {
        $imgConc = Imagem-Da-Linha $l
        if ($imgConc -and -not $imagemConclusao) { $imagemConclusao = $imgConc; continue }
        if ($l.Trim() -and $l -notmatch '^\s*<!--') { $conclusao += (Texto-Limpo $l) }
        continue
    }
    if ($secao -ne 'passo a passo') { continue }
    $imagem = Imagem-Da-Linha $l
    if ($l -match '^\s{0,3}\d+\.\s+(.*)$') {
        $passos.Add([pscustomobject]@{ Texto = [Collections.Generic.List[string]]@($Matches[1]); Imagem = $imagem })
        continue
    }
    if ($imagem) {
        if ($passos.Count -gt 0 -and -not $passos[-1].Imagem) { $passos[-1].Imagem = $imagem } elseif ($passos.Count -eq 0) { $imagemAvulsa = $imagem }
        continue
    }
    if ($passos.Count -gt 0 -and $l -match '^\s+\S') { $passos[-1].Texto.Add($l.Trim().TrimStart('-', '*').Trim()) }
}
if ($passos.Count -eq 0) { Falhar "A página não tem passos numerados em '## Passo a passo'." }

# ------------------------------------------------------------------ narração

function Executar([string]$programa, [string[]]$argumentos) {
    & $programa @argumentos 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { Falhar "$programa falhou (código $LASTEXITCODE): $($argumentos -join ' ')" }
}

function Duracao([string]$arquivo) {
    $d = & $Ffprobe -v error -show_entries format=duration -of csv=p=0 $arquivo
    return [double]::Parse(($d | Select-Object -First 1), $Inv)
}

function Tem-Audio([string]$arquivo) {
    $streams = & $Ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 $arquivo 2>$null
    return [bool]($streams | Select-Object -First 1)
}

$sapi = $null
function Narrar([string]$texto, [string]$arquivoBase) {
    $fala = Para-Fala $texto
    $ext = switch ($Voz) {
        'EdgeTts' { 'mp3' }
        default    { 'wav' }
    }
    $chaveCache = Hash-Texto ("$Voz|$VozEdge|$VozWindows|$ModeloPiper|$fala")
    $arquivoCache = Join-Path $PastaCache "$chaveCache.$ext"
    $destino = "$arquivoBase.$ext"

    if (-not $SemCache -and (Test-Path $arquivoCache)) {
        Copy-Item -Path $arquivoCache -Destination $destino -Force
        return $destino
    }

    switch ($Voz) {
        'Windows' {
            if (-not $sapi) {
                $script:sapi = New-Object -ComObject SAPI.SpVoice
                $escolhida = $null
                foreach ($token in $sapi.GetVoices()) {
                    $descricao = $token.GetDescription()
                    if ($VozWindows -and $descricao -like "*$VozWindows*") { $escolhida = $token; break }
                    if (-not $VozWindows -and -not $escolhida -and $token.GetAttribute('Language') -match '^416') { $escolhida = $token }
                }
                if (-not $escolhida) { Falhar 'Nenhuma voz em português do Brasil instalada no Windows (Configurações › Hora e idioma › Fala).' }
                $sapi.Voice = $escolhida
                Write-Host "  Voz: $($escolhida.GetDescription())"
            }
            $fluxo = New-Object -ComObject SAPI.SpFileStream
            $fluxo.Open($destino, 3)   # criar para escrita
            $sapi.AudioOutputStream = $fluxo
            [void]$sapi.Speak($fala)
            $fluxo.Close()
        }
        'Piper' {
            if (-not $ModeloPiper) { Falhar 'Informe -ModeloPiper (arquivo .onnx da voz pt_BR).' }
            $fala | & $Piper --model $ModeloPiper --output_file $destino 2>&1 | Out-Null
            if ($LASTEXITCODE -ne 0) { Falhar "piper falhou (código $LASTEXITCODE)." }
        }
        'EdgeTts' {
            Executar 'edge-tts' @('--voice', $VozEdge, '--text', $fala, '--write-media', $destino)
        }
        'Silencio' {
            # O tempo de uma fala em ritmo calmo: ~14 caracteres por segundo.
            $segundos = [math]::Max(1.5, $fala.Length / 14.0).ToString('0.00', $Inv)
            Executar $Ffmpeg @('-y', '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono', '-t', $segundos, $destino)
        }
    }

    if (-not $SemCache -and (Test-Path $destino)) {
        Copy-Item -Path $destino -Destination $arquivoCache -Force
    }
    return $destino
}

# ------------------------------------------------------------------ vídeo

function Segmento([string]$imagem, $zoom, [string]$audio, [string]$saidaSegmento) {
    $duracao = (Duracao $audio) + $PausaEntrePassos
    $quadros = [int][math]::Ceiling($duracao * $Fps)
    $filtros = @("scale=${Largura}:${Altura}:force_original_aspect_ratio=decrease", "pad=${Largura}:${Altura}:(ow-iw)/2:(oh-ih)/2:color=black", 'setsar=1')
    if ($zoom) {
        $x = [int]($zoom[0] * $Largura); $y = [int]($zoom[1] * $Altura); $w = [int]($zoom[2] * $Largura); $h = [int]($zoom[3] * $Altura)
        $filtros += "drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=0xFFA500E6:t=6"
        $alvo = [math]::Min($ZoomMaximo, [math]::Min(0.8 / $zoom[2], 0.8 / $zoom[3])).ToString('0.###', $Inv)
        $cx = ($zoom[0] + $zoom[2] / 2).ToString('0.####', $Inv); $cy = ($zoom[1] + $zoom[3] / 2).ToString('0.####', $Inv)
        $f0 = [int](1.5 * $Fps); $fz = $Fps
        $filtros += "scale=$($Largura * 2):$($Altura * 2)"
        $z = "if(lte(on,$f0),1,min($alvo,1+($alvo-1)*(on-$f0)/$fz))"
        $filtros += "zoompan=z='$z':x='max(0,min(iw-iw/zoom,$cx*iw-iw/zoom/2))':y='max(0,min(ih-ih/zoom,$cy*ih-ih/zoom/2))':d=${quadros}:s=${Largura}x${Altura}:fps=$Fps"
    } else {
        $filtros += "zoompan=z=1:d=${quadros}:s=${Largura}x${Altura}:fps=$Fps"
    }
    Executar $Ffmpeg @('-y', '-i', $imagem, '-i', $audio, '-filter_complex', "[0:v]$($filtros -join ',')[v]",
        '-map', '[v]', '-map', '1:a', '-af', "apad=pad_dur=$($PausaEntrePassos.ToString($Inv))", '-t', $duracao.ToString('0.000', $Inv),
        '-c:v', 'libx264', '-preset', 'slow', '-tune', 'stillimage', '-crf', $Crf, '-pix_fmt', 'yuv420p', '-r', $Fps,
        '-c:a', 'aac', '-b:a', '96k', '-ac', '1', '-ar', '48000', $saidaSegmento)
    return $duracao
}

function Normalizar-Vinheta([string]$origem, [string]$audioExtra, [string]$destino, [string]$modoFade) {
    $padraoVideo = @(
        "scale=${Largura}:${Altura}:force_original_aspect_ratio=decrease",
        "pad=${Largura}:${Altura}:(ow-iw)/2:(oh-ih)/2:color=black",
        'setsar=1',
        "fps=$Fps",
        'format=yuv420p'
    ) -join ','

    $durVinheta = Duracao $origem
    $fadeSec = [math]::Min($DuracaoFade, [math]::Max(0.1, $durVinheta / 3.0))
    $fadeStr = $fadeSec.ToString('0.000', $Inv)
    $fadeOutStart = [math]::Max(0.0, $durVinheta - $fadeSec).ToString('0.000', $Inv)

    $filtroVideo = switch ($modoFade) {
        'inicial' { "$padraoVideo,fade=t=out:st=${fadeOutStart}:d=${fadeStr}" }
        'final'   { "$padraoVideo,fade=t=in:st=0:d=${fadeStr}" }
        default   { $padraoVideo }
    }

    $ganhoStr = $GanhoVinhetaAudio.ToString('0.##', $Inv)
    $temAudioExtra = (-not [string]::IsNullOrWhiteSpace($audioExtra)) -and (Test-Path $audioExtra)
    $temAudioOrig  = Tem-Audio $origem

    if ($temAudioExtra -and $temAudioOrig) {
        $filtroAudio = @(
            "[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,volume=0.25[a0]"
            "[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,volume=${ganhoStr},afade=t=in:st=0:d=0.25,afade=t=out:st=${fadeOutStart}:d=${fadeStr}[a1]"
            "[a0][a1]amix=inputs=2:duration=first:weights=0.4 1.8,volume=1.35[aout]"
        ) -join ';'
        Executar $Ffmpeg @(
            '-y', '-i', $origem, '-i', $audioExtra,
            '-filter_complex', "[0:v]${filtroVideo}[v];${filtroAudio}",
            '-map', '[v]', '-map', '[aout]',
            '-t', $durVinheta.ToString('0.000', $Inv),
            '-c:v', 'libx264', '-preset', 'medium', '-crf', $Crf,
            '-c:a', 'aac', '-b:a', '128k', '-ac', '1', '-ar', '48000',
            '-movflags', '+faststart', $destino
        )
    } elseif ($temAudioExtra) {
        $filtroAudio = "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,volume=${ganhoStr},afade=t=in:st=0:d=0.25,afade=t=out:st=${fadeOutStart}:d=${fadeStr},apad"
        Executar $Ffmpeg @(
            '-y', '-i', $origem, '-i', $audioExtra,
            '-vf', $filtroVideo,
            '-af', $filtroAudio,
            '-map', '0:v', '-map', '1:a',
            '-t', $durVinheta.ToString('0.000', $Inv),
            '-c:v', 'libx264', '-preset', 'medium', '-crf', $Crf,
            '-c:a', 'aac', '-b:a', '128k', '-ac', '1', '-ar', '48000',
            '-movflags', '+faststart', $destino
        )
    } elseif ($temAudioOrig) {
        $filtroAudio = "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,afade=t=in:st=0:d=0.25,afade=t=out:st=${fadeOutStart}:d=${fadeStr}"
        Executar $Ffmpeg @(
            '-y', '-i', $origem,
            '-vf', $filtroVideo,
            '-af', $filtroAudio,
            '-c:v', 'libx264', '-preset', 'medium', '-crf', $Crf,
            '-c:a', 'aac', '-b:a', '128k', '-ac', '1', '-ar', '48000',
            '-movflags', '+faststart', $destino
        )
    } else {
        Executar $Ffmpeg @(
            '-y', '-i', $origem,
            '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono',
            '-vf', $filtroVideo,
            '-t', $durVinheta.ToString('0.000', $Inv),
            '-c:v', 'libx264', '-preset', 'medium', '-crf', $Crf,
            '-c:a', 'aac', '-b:a', '128k', '-ac', '1', '-ar', '48000',
            '-movflags', '+faststart', $destino
        )
    }
}

function Tempo-Vtt([double]$s) { [TimeSpan]::FromSeconds([math]::Max(0.0, $s)).ToString('hh\:mm\:ss\.fff', $Inv) }

# Legenda: cada fala em frases, com o tempo dividido pelo tamanho de cada uma.
function Legendas([string]$texto, [double]$inicio, [double]$duracao) {
    $frases = @([regex]::Split($texto, '(?<=[.!?])\s+') | Where-Object { $_.Trim() })
    $total = ($frases | Measure-Object -Property Length -Sum).Sum
    $t = $inicio; $saida = @()
    foreach ($f in $frases) {
        $d = ($duracao - $PausaEntrePassos) * $f.Length / $total
        $saida += "$(Tempo-Vtt $t) --> $(Tempo-Vtt ($t + $d))`n$f`n"
        $t += $d
    }
    return $saida
}

$trabalho = Join-Path ([IO.Path]::GetTempPath()) "video-$numero-$([guid]::NewGuid().ToString('N'))"
New-Item -ItemType Directory -Path $trabalho | Out-Null
try {
    Write-Host "Vídeo $numero — $titulo ($($passos.Count) passos, voz: $Voz)" -ForegroundColor Cyan
    $falas = @()
    $abertura = (Texto-Limpo ($titulo + '. ' + ($objetivo -join ' '))) -replace '\.\.', '.'
    if (-not $abertura) { $abertura = Texto-Limpo $titulo }
    $primeira = if ($imagemAvulsa) { $imagemAvulsa } elseif ($passos[0].Imagem) { $passos[0].Imagem } else { $null }
    if ($primeira) { $imagemAbertura = $primeira.Arquivo } else {
        # Sem print no primeiro passo: a capa da aula, a mesma do site.
        $imagemAbertura = Join-Path $trabalho 'capa.png'
        Executar 'python' @((Join-Path (Split-Path $PSScriptRoot -Parent) 'miniaturas.py'), $numero, $imagemAbertura)
    }
    $falas += [pscustomobject]@{ Texto = $abertura; Imagem = $imagemAbertura; Zoom = $null }
    $ultimaImagem = $falas[0].Imagem
    $n = 0
    foreach ($passo in $passos) {
        $n++
        $imagem = if ($passo.Imagem) { $passo.Imagem.Arquivo } else { $ultimaImagem }
        $falas += [pscustomobject]@{ Texto = "Passo $n. $(Texto-Limpo ($passo.Texto -join ' '))"; Imagem = $imagem; Zoom = if ($passo.Imagem) { $passo.Imagem.Zoom } else { $null } }
        $ultimaImagem = $imagem
    }
    $textoConclusao = (($conclusao -join ' ') -replace '\s+', ' ').Trim()
    if ($textoConclusao) {
        $imgConc = if ($imagemConclusao) { $imagemConclusao.Arquivo } else { $ultimaImagem }
        $zoomConc = if ($imagemConclusao) { $imagemConclusao.Zoom } else { $null }
        $falas += [pscustomobject]@{ Texto = $textoConclusao; Imagem = $imgConc; Zoom = $zoomConc }
    }
    foreach ($f in $falas) { if (-not (Test-Path $f.Imagem)) { Falhar "Imagem não encontrada: $($f.Imagem) (gere os prints com CircuitManager.exe --capturarTelas)." } }

    $vinhetaInicial = Join-Path $PastaVinhetas 'vinheta_inicial.mp4'
    $vinhetaFinal   = Join-Path $PastaVinhetas 'vinheta_final.mp4'
    $audioBemVindo  = Join-Path $PastaVinhetas 'bemvindo.mp3'
    $audioObrigado  = Join-Path $PastaVinhetas 'obrigado.mp3'
    $usarVinhetas   = (-not $SemVinhetas) -and (Test-Path $vinhetaInicial) -and (Test-Path $vinhetaFinal)

    $durIni = if ($usarVinhetas) { Duracao $vinhetaInicial } else { 0.0 }
    $fadeEfetivo = if ($usarVinhetas) { [math]::Min($DuracaoFade, [math]::Max(0.1, $durIni / 3.0)) } else { 0.0 }

    $lista = @(); $vtt = @('WEBVTT', '')
    $tempo = if ($usarVinhetas) { [math]::Max(0.0, $durIni - $fadeEfetivo) } else { 0.0 }
    $i = 0
    foreach ($f in $falas) {
        $i++
        Write-Host "  [$i/$($falas.Count)] $($f.Texto.Substring(0, [math]::Min(70, $f.Texto.Length)))"
        $audio = Narrar $f.Texto (Join-Path $trabalho "fala-$i")
        $segmento = Join-Path $trabalho "segmento-$i.mp4"
        $duracao = Segmento $f.Imagem $f.Zoom $audio $segmento
        $vtt += Legendas $f.Texto $tempo $duracao
        $tempo += $duracao
        $lista += "file '$($segmento.Replace('\', '/'))'"
    }

    $arquivoLista = Join-Path $trabalho 'lista.txt'
    [IO.File]::WriteAllLines($arquivoLista, $lista)
    $videoConteudo = Join-Path $trabalho 'conteudo.mp4'
    Executar $Ffmpeg @('-y', '-f', 'concat', '-safe', '0', '-i', $arquivoLista, '-c', 'copy', '-movflags', '+faststart', $videoConteudo)

    $video = Join-Path $Saida "$numero.mp4"
    if ($usarVinhetas) {
        $iniNorm = Join-Path $trabalho 'vinheta_inicial_norm.mp4'
        $fimNorm = Join-Path $trabalho 'vinheta_final_norm.mp4'
        Normalizar-Vinheta $vinhetaInicial $audioBemVindo $iniNorm 'inicial'
        Normalizar-Vinheta $vinhetaFinal   $audioObrigado  $fimNorm 'final'

        $durConteudo = Duracao $videoConteudo
        $durFim      = Duracao $fimNorm
        $fade1 = [math]::Min($DuracaoFade, [math]::Max(0.1, [math]::Min($durIni, $durConteudo) / 3.0))
        $fade2 = [math]::Min($DuracaoFade, [math]::Max(0.1, [math]::Min($durConteudo, $durFim) / 3.0))

        $offset1 = [math]::Max(0.0, $durIni - $fade1).ToString('0.000', $Inv)
        $offset2 = [math]::Max(0.0, ($durIni + $durConteudo - $fade1) - $fade2).ToString('0.000', $Inv)
        $f1Str = $fade1.ToString('0.000', $Inv)
        $f2Str = $fade2.ToString('0.000', $Inv)

        $filtroComplexo = @(
            "[0:v]fade=t=in:st=0:d=${f1Str}[v0p]"
            "[1:v]fade=t=in:st=0:d=${f1Str},fade=t=out:st=$([math]::Max(0.0, $durConteudo - $fade2).ToString('0.000', $Inv)):d=${f2Str}[v1p]"
            "[2:v]fade=t=out:st=$([math]::Max(0.0, $durFim - $fade2).ToString('0.000', $Inv)):d=${f2Str}[v2p]"
            "[v0p][v1p]xfade=transition=fade:duration=${f1Str}:offset=${offset1}[v01]"
            "[v01][v2p]xfade=transition=fade:duration=${f2Str}:offset=${offset2}[vout]"
            "[0:a][1:a]acrossfade=d=${f1Str}:c1=tri:c2=tri[a01]"
            "[a01][2:a]acrossfade=d=${f2Str}:c1=tri:c2=tri[aout]"
        ) -join ';'

        Executar $Ffmpeg @(
            '-y', '-i', $iniNorm, '-i', $videoConteudo, '-i', $fimNorm,
            '-filter_complex', $filtroComplexo,
            '-map', '[vout]', '-map', '[aout]',
            '-c:v', 'libx264', '-preset', 'medium', '-crf', $Crf, '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '128k', '-ac', '1', '-ar', '48000',
            '-movflags', '+faststart', $video
        )
        $tempoTotal = (Duracao $video)
    } else {
        if (-not $SemVinhetas) {
            Write-Warning "Vinhetas não encontradas em '$PastaVinhetas'. Salvando apenas o conteúdo principal."
        }
        Copy-Item -Path $videoConteudo -Destination $video -Force
        $tempoTotal = $tempo
    }

    [IO.File]::WriteAllText((Join-Path $Saida "$numero.vtt"), ($vtt -join "`n"), [Text.UTF8Encoding]::new($false))

    $mb = (Get-Item $video).Length / 1MB
    $resumo = '{0} ({1:N1} MB, {2:N0} s)' -f $video, $mb, $tempoTotal
    if ($mb -ge 100) { Falhar "O vídeo passou de 100 MB, o limite do GitHub Pages: $resumo. Aumente -Crf." }
    Write-Host "✓ $resumo" -ForegroundColor Green
} finally {
    if ($sapi) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($sapi) }
    Remove-Item $trabalho -Recurse -Force -ErrorAction SilentlyContinue
}

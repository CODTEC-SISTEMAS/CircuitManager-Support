<#
.SYNOPSIS
    Gera os prints do guia com o banco de teste e, se pedido, copia-os para o site.

.DESCRIPTION
    1. Copia para junto do executável os arquivos de tradução que faltarem (pasta CircuitManager.Win\pt-BR); sem eles,
       botões como "Salvar e Fechar" saem em inglês.
    2. Roda o CircuitManager.exe em modo captura: ele cria um banco de teste com dados fictícios numa pasta temporária
       (não toca na instalação nem nos dados reais), abre as telas da lista docs-site\telas.json e depois percorre o
       sistema inteiro (menu, primeiro registro, abas e janelas dos botões). A importação e a Caixa de Entrada ficam
       de fora. Leva alguns minutos; não use o computador enquanto roda.
    3. Mostra o resumo (captura.txt) e, com -CopiarParaSite, copia os prints para docs-site\docs\imagens\telas
       (os da lista) e docs-site\docs\imagens\telas\completo (os do percurso), que são os usados pelas páginas.

    Feche o Circuit Manager antes de rodar.

.EXAMPLE
    ./docs-site/ferramentas/Capturar-Telas.ps1 -CopiarParaSite
    ./docs-site/ferramentas/Capturar-Telas.ps1 -Exe 'C:\Program Files\Circuit Manager\CircuitManager.exe' -Tela Visita_DetailView
#>
param(
    # Executável a usar. Padrão: o build Release do repositório.
    [string]$Exe,
    # Pasta dos prints. Padrão: C:\prints\captura-<data e hora>.
    [string]$Saida,
    # Captura só uma tela da lista (sem o percurso), para refazer um print.
    [string]$Tela,
    # Data usada como "hoje" nos dados de teste (aaaa-mm-dd), para os prints não mudarem a cada captura.
    [string]$DataReferencia,
    [switch]$CopiarParaSite
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$raiz = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$win = Join-Path $raiz 'CircuitManager\CircuitManager.Win'
if (-not $Exe) { $Exe = Join-Path $win 'bin\Release\net10.0-windows\CircuitManager.exe' }
if (-not (Test-Path $Exe)) { throw "Executável não encontrado: $Exe. Compile em Release ou informe -Exe." }
if (-not $Saida) { $Saida = "C:\prints\captura-$(Get-Date -Format 'yyyy-MM-dd-HHmm')" }
$lista = Join-Path $raiz 'docs-site\telas.json'

if (Get-Process CircuitManager -ErrorAction SilentlyContinue) { throw 'Feche o Circuit Manager antes de capturar.' }

# 1. Traduções
$origem = Join-Path $win 'pt-BR'
$destino = Join-Path (Split-Path $Exe -Parent) 'pt-BR'
New-Item -ItemType Directory -Force $destino | Out-Null
$faltando = Get-ChildItem $origem -File | Where-Object { -not (Test-Path (Join-Path $destino $_.Name)) }
$faltando | ForEach-Object { Copy-Item $_.FullName $destino }
Write-Host "Traduções: $(@($faltando).Count) arquivo(s) copiado(s) para $destino"

# 2. Captura
$argumentos = @("--capturarTelas=$Saida", "--lista=$lista")
if ($Tela) { $argumentos += "--tela=$Tela" }
if ($DataReferencia) { $argumentos += "--dataReferencia=$DataReferencia" }
Write-Host "Capturando em $Saida (alguns minutos)..."
$p = Start-Process -FilePath $Exe -ArgumentList $argumentos -PassThru -Wait
if ($p.ExitCode -ne 0) { Write-Warning "O Circuit Manager terminou com código $($p.ExitCode)." }

# 3. Resumo e cópia
$relatorio = Join-Path $Saida 'captura.txt'
if (Test-Path $relatorio) {
    Get-Content $relatorio -Encoding utf8 | Where-Object { $_ -notmatch '^OK\s' }
} else { Write-Warning 'captura.txt não foi gerado.' }

if ($CopiarParaSite) {
    $telas = Join-Path $raiz 'docs-site\docs\imagens\telas'
    New-Item -ItemType Directory -Force (Join-Path $telas 'completo') | Out-Null
    Copy-Item (Join-Path $Saida '*.png') $telas -Force
    if (Test-Path (Join-Path $Saida 'completo')) { Copy-Item (Join-Path $Saida 'completo\*.png') (Join-Path $telas 'completo') -Force }
    # Lista usada pelo Destacar-Print.html (uma página aberta do disco não consegue listar a pasta).
    $nomes = @(Get-ChildItem $telas -Filter *.png | Sort-Object Name | ForEach-Object Name) +
        @(Get-ChildItem (Join-Path $telas 'completo') -Filter *.png | Sort-Object Name | ForEach-Object { "completo/$($_.Name)" })
    $js = "// Gerado por Capturar-Telas.ps1 -CopiarParaSite: prints que o Destacar-Print.html mostra.`nwindow.PRINTS = [`n" +
        (($nomes | ForEach-Object { "  '$_'" }) -join ",`n") + "`n];`n"
    [IO.File]::WriteAllText((Join-Path $PSScriptRoot 'prints.js'), $js)
    Write-Host "Prints copiados para $telas. Confira com git status antes do commit."
}

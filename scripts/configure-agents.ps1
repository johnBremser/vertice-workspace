param(
  [switch]$Diagnostico
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new()
. (Join-Path $PSScriptRoot 'vertice-agent-path.ps1')

$rootDir = Split-Path -Parent $PSScriptRoot
$catalogPath = Join-Path $rootDir 'src\config\agent-setup.json'
$providers = Get-Content -LiteralPath $catalogPath -Raw -Encoding UTF8 | ConvertFrom-Json

do {
  Update-RegisteredWindowsPath
  Add-DesktopCodexToPath
  $commands = @{}

  Write-Host ""
  Write-Host "Vertice Workspace - Configurar agentes" -ForegroundColor Cyan
  for ($i = 0; $i -lt $providers.Count; $i++) {
    $provider = $providers[$i]
    $commandName = [string]$provider.command
    $command = Get-Command -Name "$commandName.exe", "$commandName.cmd" `
      -CommandType Application -ErrorAction SilentlyContinue |
      Select-Object -First 1

    if ($command) {
      $commands[$provider.id] = $command.Source
      Write-Host ("[{0}] {1}: encontrada em {2}" -f ($i + 1), $provider.name, $command.Source)
    } else {
      Write-Host ("[{0}] {1}: instalar CLI" -f ($i + 1), $provider.name)
    }
  }

  Write-Host ""
  Write-Host "Depois de instalar ou entrar na conta, use Parar Vertice.cmd e Iniciar Vertice.cmd."
  Write-Host "No Vertice, abra Configuracoes e clique em Sincronizar catalogo."
  if ($Diagnostico -or [Console]::IsInputRedirected) {
    break
  }

  $choice = (Read-Host 'Escolha um agente para instalar ou conectar, R para procurar novamente, S para sair').Trim()
  if ($choice -ieq 'S') { break }
  if ($choice -ieq 'R') { continue }
  $index = 0
  if (-not [int]::TryParse($choice, [ref]$index) -or $index -lt 1 -or $index -gt $providers.Count) {
    continue
  }

  $provider = $providers[$index - 1]
  $commandPath = $commands[$provider.id]
  if (-not $commandPath) {
    Start-Process -FilePath ([string]$provider.installUrl)
    continue
  }

  Write-Host $provider.connectHelp -ForegroundColor Cyan
  $setupDirectory = Join-Path $env:LOCALAPPDATA 'VerticeWorkspace\cli-setup'
  New-Item -ItemType Directory -Path $setupDirectory -Force | Out-Null
  Push-Location -LiteralPath $setupDirectory
  try {
    $loginArgs = @($provider.loginArgs | ForEach-Object { [string]$_ })
    & $commandPath @loginArgs
    if ($LASTEXITCODE -ne 0) {
      Write-Host "A CLI terminou com erro. Confira a mensagem acima ou o guia de instalacao." -ForegroundColor Yellow
      Write-Host $provider.installUrl
    }
  } finally {
    Pop-Location
  }
} while ($true)

function Update-RegisteredWindowsPath {
  # O Explorer pode ter sido iniciado antes de uma CLI ser instalada.
  $pathEntries = @(
    $env:PATH
    [Environment]::GetEnvironmentVariable('Path', 'Machine')
    [Environment]::GetEnvironmentVariable('Path', 'User')
  )
  foreach ($folder in @(
    (Join-Path $env:LOCALAPPDATA 'agy\bin'),
    (Join-Path $env:USERPROFILE '.local\bin'),
    (Join-Path $env:USERPROFILE '.opencode\bin'),
    (Join-Path $env:APPDATA 'npm')
  )) {
    if (Test-Path -LiteralPath $folder -PathType Container) {
      $pathEntries += $folder
    }
  }
  $env:PATH = (
    ($pathEntries -join ';') -split ';' |
      Where-Object { -not [string]::IsNullOrWhiteSpace($_) } |
      Select-Object -Unique
  ) -join ';'
}

function Add-DesktopCodexToPath {
  if (Get-Command -Name codex.exe, codex.cmd -CommandType Application -ErrorAction SilentlyContinue) {
    return
  }

  try {
    $packages = Get-AppxPackage -Name 'OpenAI.Codex' -ErrorAction Stop |
      Sort-Object Version -Descending
  } catch {
    return
  }

  foreach ($package in $packages) {
    if (-not $package.InstallLocation) {
      continue
    }

    $cliFolder = Join-Path $package.InstallLocation 'app\resources'
    if (Test-Path -LiteralPath (Join-Path $cliFolder 'codex.exe') -PathType Leaf) {
      $env:PATH += ";$cliFolder"
      Write-Host "[OK] Codex CLI encontrado no app Codex do Windows." -ForegroundColor Green
      return
    }
  }
}

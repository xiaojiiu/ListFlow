$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$venv = Join-Path $root '.build_venv'
$dist = Join-Path $root 'dist'
$build = Join-Path $root 'build'

if (-not (Test-Path $venv)) {
  uv venv $venv
}

uv pip install --python (Join-Path $venv 'Scripts\python.exe') pywebview pyinstaller pillow

$py = Join-Path $venv 'Scripts\python.exe'
$pyi = Join-Path $venv 'Scripts\pyinstaller.exe'

& $py (Join-Path $PSScriptRoot 'make_icon.py')

if (Test-Path $dist) { Remove-Item -Recurse -Force $dist }
if (Test-Path $build) { Remove-Item -Recurse -Force $build }

Set-Location $root
& $pyi `
  --noconfirm `
  --clean `
  --onefile `
  --windowed `
  --name 'ListFlow' `
  --icon (Join-Path $PSScriptRoot 'listflow.ico') `
  --collect-all webview `
  --collect-all clr_loader `
  --collect-all pythonnet `
  --add-data 'index.html;web' `
  --add-data 'style.css;web' `
  --add-data 'tests.html;web' `
  --add-data 'favicon.svg;web' `
  --add-data 'logo.png;web' `
  --add-data 'js;web\js' `
  (Join-Path $PSScriptRoot 'main.py')

Write-Output "Build complete: $(Join-Path $dist 'ListFlow.exe')"

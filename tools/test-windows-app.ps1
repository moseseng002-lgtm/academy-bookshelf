# Checks "Academy Bookshelf.exe" on Windows (run by the release build on a Windows machine):
#  1. it starts the bookshelf with no Node.js of its own, and
#  2. it updates itself from a new academy-bookshelf.zip, keeping settings.json.
# Usage (in the academy-bookshelf folder, with node_modules installed):
#   powershell -File tools/test-windows-app.ps1 -Exe "path\to\Academy Bookshelf.exe"
param([Parameter(Mandatory = $true)][string]$Exe)
$ErrorActionPreference = 'Stop'

function Wait-Healthy($port, $seconds) {
  for ($i = 0; $i -lt $seconds; $i++) {
    try { if ((Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$port/healthz" -TimeoutSec 2).StatusCode -eq 200) { return $true } } catch {}
    Start-Sleep -Seconds 1
  }
  return $false
}

$repo = (Resolve-Path "$PSScriptRoot\..").Path
$work = Join-Path $env:RUNNER_TEMP 'bookshelf-app-test'
if (Test-Path $work) { Remove-Item -Recurse -Force $work }
$app = Join-Path $work 'app'
$next = Join-Path $work 'release\academy-bookshelf'
foreach ($dir in @($app, $next)) {
  New-Item -ItemType Directory -Force $dir | Out-Null
  foreach ($item in 'server.js', 'package.json', 'public', 'sample-library', 'node_modules', 'settings.example.json') {
    Copy-Item -Recurse (Join-Path $repo $item) $dir
  }
  Copy-Item $Exe (Join-Path $dir 'Academy Bookshelf.exe')
}
'{"repo":"test/test","commit":"old","built":"old"}' | Set-Content (Join-Path $app 'version.json')
'{"repo":"test/test","commit":"new","built":"new"}' | Set-Content (Join-Path $next 'version.json')
'new' | Set-Content (Join-Path $next 'public\update-check.txt')
'{"PORT":18080,"TEACHER_PASSWORD":"t","LIBRARY_DIR":"sample-library","OPEN_BROWSER":false}' | Set-Content (Join-Path $app 'settings.json')

# 1. Starts, with Node.js hidden from it.
$env:PATH = ($env:PATH -split ';' | Where-Object { -not (Test-Path (Join-Path $_ 'node.exe')) }) -join ';'
$p = Start-Process -FilePath (Join-Path $app 'Academy Bookshelf.exe') -ArgumentList '--no-update' -WorkingDirectory $app -PassThru -RedirectStandardOutput (Join-Path $work 'run1.log') -RedirectStandardError (Join-Path $work 'run1.err')
if (-not (Wait-Healthy 18080 60)) { Get-Content (Join-Path $work 'run1.log'), (Join-Path $work 'run1.err'); throw 'The app did not start.' }
$page = Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:18080/get-app'
if ($page.StatusCode -ne 200) { throw 'The Get the app page did not open.' }
Stop-Process -Id $p.Id -Force
Start-Sleep -Seconds 2
Write-Host 'OK: the app starts without Node.js.'

# 2. Updates itself from a local copy of the "latest" release.
Compress-Archive -Path $next -DestinationPath (Join-Path $work 'release\academy-bookshelf.zip')
'{"target_commitish":"new","assets":[{"name":"academy-bookshelf.zip","size":1,"browser_download_url":"http://127.0.0.1:18999/academy-bookshelf.zip"}]}' | Set-Content (Join-Path $work 'release\api.json')
$http = Start-Process -FilePath python -ArgumentList '-m', 'http.server', '18999' -WorkingDirectory (Join-Path $work 'release') -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 2
$env:BOOKSHELF_UPDATE_API = 'http://127.0.0.1:18999/api.json'
$p = Start-Process -FilePath (Join-Path $app 'Academy Bookshelf.exe') -WorkingDirectory $app -PassThru -RedirectStandardOutput (Join-Path $work 'run2.log') -RedirectStandardError (Join-Path $work 'run2.err')
$ok = Wait-Healthy 18080 90
Get-Content (Join-Path $work 'run2.log')
if (-not $ok) { Get-Content (Join-Path $work 'run2.err'); Get-Content (Join-Path $app 'bookshelf-app.log') -ErrorAction SilentlyContinue; throw 'The app did not come back after updating.' }
$version = Get-Content (Join-Path $app 'version.json') | ConvertFrom-Json
if ($version.commit -ne 'new') { throw 'The app was not updated.' }
if (-not (Test-Path (Join-Path $app 'public\update-check.txt'))) { throw 'The new files were not copied in.' }
if ((Get-Content (Join-Path $app 'settings.json') -Raw) -notmatch '18080') { throw 'settings.json was not kept.' }
Write-Host 'OK: the app updated itself and kept settings.json.'

Get-Process | Where-Object { $_.Path -like "$app*" } | Stop-Process -Force
Stop-Process -Id $http.Id -Force

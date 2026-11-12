# Apaga todo lo que levanta run-local.ps1 (o lo que levantaste a mano para probar con el emulador):
#   la app (Expo/Metro), opensoma Studio y su panel, el puente local, la conexión emulador → PC y el emulador.
#
# Uso (en PowerShell):
#   powershell -ExecutionPolicy Bypass -File C:\Workspaces\opensoma\mobile\stop-local.ps1
#   powershell -ExecutionPolicy Bypass -File C:\Workspaces\opensoma\mobile\stop-local.ps1 -DejarEmulador
#   powershell -ExecutionPolicy Bypass -File C:\Workspaces\opensoma\mobile\stop-local.ps1 -BorrarDatos
#
#   -DejarEmulador  no apaga el emulador (arranca rápido la próxima vez)
#   -BorrarDatos    además borra las cuentas, PCs y celulares de prueba del puente local (empezar de cero)
#
# Solo corta procesos de ESTA carpeta de opensoma: no toca otros programas de Node ni el puente publicado.

param([switch]$DejarEmulador, [switch]$BorrarDatos, [switch]$Simular)

$repo = Split-Path -Parent $PSScriptRoot
$sdk = Join-Path $env:LOCALAPPDATA "Android\Sdk"
$adb = Join-Path $sdk "platform-tools\adb.exe"
$puenteDir = Join-Path $repo "mobile\puente"
$appDir = Join-Path $repo "mobile\app"
$studioDir = Join-Path $repo "studio"

# Corta un proceso y todos sus hijos (Studio arranca el panel; npx arranca node; wrangler arranca workerd)
function Stop-Tree([int]$id) {
  & taskkill /PID $id /T /F 2>$null | Out-Null
}

# Procesos cuya línea de comandos contiene alguno de los textos
function Find-Procs([string[]]$texts) {
  Get-CimInstance Win32_Process | Where-Object {
    $cmd = $_.CommandLine
    $cmd -and ($texts | Where-Object { $cmd -like "*$_*" })
  }
}

# Un comando de adb puede quedarse colgado: cada uno tiene tiempo límite
function Invoke-Adb([string[]]$adbArgs, [int]$seconds = 10) {
  if (-not (Test-Path $adb)) { return }
  $job = Start-Job -ScriptBlock { param($exe, $a) & $exe @a 2>&1 } -ArgumentList $adb, $adbArgs
  if (-not (Wait-Job $job -Timeout $seconds)) { Stop-Job $job }
  Remove-Job $job -Force
}

function Stop-Part($label, $procs) {
  $list = @($procs)
  if ($list.Count) {
    if ($Simular) {
      Write-Host "  ? $label — apagaría:" -ForegroundColor Yellow
      foreach ($p in $list) { Write-Host ("      {0,6}  {1}" -f $p.ProcessId, $p.CommandLine.Substring(0, [Math]::Min(110, $p.CommandLine.Length))) -ForegroundColor DarkGray }
      return
    }
    foreach ($p in $list) { Stop-Tree $p.ProcessId }
    Write-Host "  ✓ $label" -ForegroundColor Green
  } else {
    Write-Host "  · $label (no estaba corriendo)" -ForegroundColor DarkGray
  }
}

Write-Host "Apagando la prueba local de opensoma…" -ForegroundColor Cyan

# 1. La app: Expo / Metro de mobile\app y su ventana
Stop-Part "App (Expo)" (Find-Procs @("WindowTitle = 'App", "expo start", "$appDir\node_modules"))

# 2. Studio (Electron de esta carpeta) y su panel (next), y su ventana
Stop-Part "opensoma Studio y su panel" (Find-Procs @("$studioDir\node_modules\electron", "WindowTitle = 'Studio'"))

# 3. El puente local: wrangler dev y workerd de mobile\puente, y su ventana
Stop-Part "Puente local" (Find-Procs @("$puenteDir\node_modules", "WindowTitle = 'Puente", "wrangler dev --port 8787"))

# 4. La conexión emulador → PC
if ($Simular) { Write-Host "  ? Quitaría la conexión emulador → PC (adb reverse)" -ForegroundColor Yellow }
else {
  Invoke-Adb @("reverse", "--remove", "tcp:8787")
  Write-Host "  ✓ Conexión emulador → PC quitada" -ForegroundColor Green
}

# 5. El emulador
if ($DejarEmulador) {
  Write-Host "  · Emulador: queda prendido (-DejarEmulador)" -ForegroundColor DarkGray
} else {
  if (-not $Simular) {
    Invoke-Adb @("emu", "kill")
    Start-Sleep -Seconds 2
  }
  # Si no se apagó por adb, se corta el proceso
  Stop-Part "Emulador" (Get-CimInstance Win32_Process | Where-Object { $_.Name -match "^(emulator|qemu-system-x86_64)\.exe$" })
}

# 6. Opcional: borrar los datos de prueba del puente local
if ($BorrarDatos -and $Simular) {
  Write-Host "  ? Borraría los datos de prueba del puente local" -ForegroundColor Yellow
} elseif ($BorrarDatos) {
  $state = Join-Path $puenteDir ".wrangler\state"
  if (Test-Path $state) {
    Remove-Item -Recurse -Force $state
    Write-Host "  ✓ Datos de prueba del puente local borrados (cuentas, PCs y celulares)" -ForegroundColor Green
  } else {
    Write-Host "  · No había datos de prueba del puente local" -ForegroundColor DarkGray
  }
}

Write-Host ""
if ($Simular) { Write-Host "Simulación: no se apagó nada." -ForegroundColor Yellow } else { Write-Host "Listo: todo apagado." -ForegroundColor Green }

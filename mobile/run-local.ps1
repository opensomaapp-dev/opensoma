# Levanta todo para probar opensoma con la app en el emulador de Android, en esta PC (sin Cloudflare ni emails):
#   1. el emulador   2. el puente local en modo prueba   3. la conexión emulador → PC
#   4. opensoma Studio usando ese puente   5. la app en el emulador
#
# Uso (en PowerShell):
#   powershell -ExecutionPolicy Bypass -File C:\Workspaces\opensoma\mobile\run-local.ps1
#
# Cada parte abre su propia ventana. Para terminar, cerrá esas ventanas y el emulador.

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$sdk = Join-Path $env:LOCALAPPDATA "Android\Sdk"
$emulator = Join-Path $sdk "emulator\emulator.exe"
$adb = Join-Path $sdk "platform-tools\adb.exe"
$puente = "http://127.0.0.1:8787"

if (-not (Test-Path $emulator) -or -not (Test-Path $adb)) {
  Write-Host "No encuentro el SDK de Android en $sdk. Instalá Android Studio (docs/guide/09-mobile-app.md)." -ForegroundColor Red
  exit 1
}

# Abre una ventana de PowerShell nueva con un título y un comando
function Open-Window($title, $folder, $command) {
  $full = "`$Host.UI.RawUI.WindowTitle = '$title'; Set-Location '$folder'; $command"
  Start-Process powershell -ArgumentList "-NoExit", "-Command", $full | Out-Null
}

# 1. Emulador (el primero que haya; si ya está prendido, no se abre otro)
$running = & $adb devices | Select-String "emulator-"
if (-not $running) {
  $avd = & $emulator -list-avds | Select-Object -First 1
  if (-not $avd) {
    Write-Host "No hay ningún celular virtual. Crealo en Android Studio → Virtual Device Manager." -ForegroundColor Red
    exit 1
  }
  Write-Host "1/5  Prendiendo el emulador ($avd)…" -ForegroundColor Cyan
  # Arranque en frío (-no-snapshot-load): al restaurar una foto guardada, adb a veces queda colgado.
  # Sus mensajes van a un archivo (si no, llenan esta ventana)
  $emuLog = Join-Path $env:TEMP "opensoma-emulador.log"
  Start-Process $emulator -ArgumentList "-avd", $avd, "-no-snapshot-load" -WindowStyle Minimized -RedirectStandardOutput $emuLog -RedirectStandardError "$emuLog.err" | Out-Null
} else {
  Write-Host "1/5  El emulador ya está prendido." -ForegroundColor Cyan
}

# 2. Puente local en modo prueba: los códigos de entrada aparecen en esa ventana
if (Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue) {
  Write-Host "2/5  El puente local ya está corriendo (puerto 8787)." -ForegroundColor Cyan
} else {
  Write-Host "2/5  Levantando el puente local (ventana 'Puente')…" -ForegroundColor Cyan
  Open-Window "Puente (acá aparecen los códigos)" (Join-Path $repo "mobile\puente") "npx wrangler dev --port 8787 --var MODO_PRUEBA:1"
}

# 3. Esperar a que Android termine de arrancar y conectar el emulador con la PC
Write-Host "3/5  Conectando el emulador con la PC (espera a que Android arranque; puede tardar 1 o 2 minutos)…" -ForegroundColor Cyan
# Un comando de adb puede quedarse colgado mientras Android arranca: cada intento tiene tiempo límite
function Invoke-Adb([string[]]$adbArgs, [int]$seconds = 15) {
  $job = Start-Job -ScriptBlock { param($exe, $a) & $exe @a 2>&1 } -ArgumentList $adb, $adbArgs
  $out = $null
  if (Wait-Job $job -Timeout $seconds) { $out = (Receive-Job $job) -join "`n" }
  Remove-Job $job -Force
  return $out
}
$ok = $false
for ($i = 0; $i -lt 60 -and -not $ok; $i++) {
  Invoke-Adb @("reverse", "tcp:8787", "tcp:8787") | Out-Null
  $list = Invoke-Adb @("reverse", "--list")
  if ($list -and $list -match "tcp:8787") { $ok = $true } else { Start-Sleep -Seconds 3 }
}
if ($ok) {
  Write-Host "     Emulador conectado con la PC (puerto 8787)." -ForegroundColor Green
} else {
  Write-Host "     No pude conectar el emulador con la PC. Cuando el emulador muestre la pantalla de inicio, corré:" -ForegroundColor Yellow
  Write-Host "     & `"$adb`" reverse tcp:8787 tcp:8787" -ForegroundColor Yellow
}

# 4. Studio con el puente local
Write-Host "4/5  Abriendo opensoma Studio (ventana 'Studio')…" -ForegroundColor Cyan
Open-Window "Studio" (Join-Path $repo "studio") "`$env:OPENSOMA_PUENTE='$puente'; npm start"

# 5. La app en el emulador, sin nada guardado de antes (--clear)
Write-Host "5/5  Arrancando la app (ventana 'App')…" -ForegroundColor Cyan
# Sin --android: si el emulador no responde, Expo se cerraba entero. Así queda corriendo y la app se abre con "a"
Open-Window "App (apretá a para abrir la app)" (Join-Path $repo "mobile\app") "`$env:EXPO_PUBLIC_PUENTE='$puente'; npx expo start --clear"

Write-Host ""
Write-Host "Listo. Ahora:" -ForegroundColor Green
Write-Host "  · Cuando el emulador muestre la pantalla de inicio, en la ventana 'App' apretá  a  (abre la app en el emulador)."
Write-Host "  · En Studio: abrí un proyecto → Celular → tu email → Enviarme el código."
Write-Host "  · El código aparece en la ventana 'Puente'. Escribilo en Studio → Entrar."
Write-Host "  · En la app (emulador): el mismo email → Enviarme el código → el código nuevo de la ventana 'Puente' → Entrar."
Write-Host "  · Elegí la PC que dice 'Conectada'."

# Levanta todo para probar opensoma con la app en TU CELULAR (Expo Go), por el Wi-Fi, sin emulador ni emails:
#   1. el puente local en modo prueba, abierto a la red   2. opensoma usando ese puente
#   3. la app (Expo) usando ese puente: se abre en el celular escaneando el QR con Expo Go
#
# El celular y la PC tienen que estar en la MISMA red Wi-Fi. Detalle: docs/es/celular/desarrollo-con-celular.md
#
# Uso (en PowerShell):
#   powershell -ExecutionPolicy Bypass -File C:\Workspaces\opensoma\mobile\run-phone.ps1
#   powershell -ExecutionPolicy Bypass -File C:\Workspaces\opensoma\mobile\run-phone.ps1 -Ip 192.168.1.5
#
#   -Ip   la dirección de la PC en el Wi-Fi (si no, se detecta sola)
#
# Para apagar: mobile\stop-local.ps1

param([string]$Ip)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot

# Abre una ventana de PowerShell nueva con un título y un comando
function Open-Window($title, $folder, $command) {
  $full = "`$Host.UI.RawUI.WindowTitle = '$title'; Set-Location '$folder'; $command"
  Start-Process powershell -ArgumentList "-NoExit", "-Command", $full | Out-Null
}

# 1. La dirección de la PC en la red (la conexión que sale a internet: Wi-Fi o cable)
$net = Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq "Up" } | Select-Object -First 1
if (-not $Ip) {
  if (-not $net) {
    Write-Host "No encuentro una conexión de red activa. Conectate al Wi-Fi y probá de nuevo." -ForegroundColor Red
    exit 1
  }
  $Ip = $net.IPv4Address.IPAddress
}
$puente = "http://${Ip}:8787"
Write-Host "Dirección de esta PC en la red: $Ip ($($net.InterfaceAlias))" -ForegroundColor Cyan

# La red tiene que ser Privada: en una red Pública, el firewall de Windows no deja entrar al celular
if ($net -and $net.NetProfile.NetworkCategory -eq "Public") {
  Write-Host ""
  Write-Host "ATENCIÓN: la red '$($net.NetProfile.Name)' está marcada como PÚBLICA en Windows." -ForegroundColor Yellow
  Write-Host "El firewall probablemente no deje que el celular llegue a la PC. Si es tu red de casa u oficina:" -ForegroundColor Yellow
  Write-Host "  Configuración → Red e Internet → Wi-Fi → $($net.NetProfile.Name) → Tipo de perfil de red → Privada" -ForegroundColor Yellow
  Write-Host "(En una red pública de verdad, como un bar, no lo cambies: usá los datos del celular como hotspot.)" -ForegroundColor Yellow
  Write-Host ""
}

# 2. Puente local en modo prueba, escuchando en toda la red (0.0.0.0) para que llegue el celular
if (Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue) {
  Write-Host "1/3  Ya hay un puente local en el puerto 8787. Si no lo levantaste con '--ip 0.0.0.0', el celular no va a llegar:" -ForegroundColor Yellow
  Write-Host "     apagalo (mobile\stop-local.ps1) y corré este script de nuevo." -ForegroundColor Yellow
} else {
  Write-Host "1/3  Levantando el puente local abierto a la red (ventana 'Puente')…" -ForegroundColor Cyan
  Open-Window "Puente (acá aparecen los códigos)" (Join-Path $repo "mobile\bridge") "npx wrangler dev --port 8787 --ip 0.0.0.0 --var MODO_PRUEBA:1"
}

# 3. opensoma con el mismo puente (con la dirección de red, así el código QR también sirve desde el celular)
Write-Host "2/3  Abriendo opensoma (ventana 'opensoma')…" -ForegroundColor Cyan
Open-Window "opensoma" (Join-Path $repo "desktop") "`$env:OPENSOMA_PUENTE='$puente'; npm start"

# 4. La app: Expo en modo red local (el QR lo escanea Expo Go en el celular)
Write-Host "3/3  Arrancando la app (ventana 'App': ahí aparece el QR para Expo Go)…" -ForegroundColor Cyan
Open-Window "App (escaneá el QR con Expo Go)" (Join-Path $repo "mobile\app") "`$env:EXPO_PUBLIC_PUENTE='$puente'; npx expo start --clear"

Write-Host ""
Write-Host "Listo. Ahora:" -ForegroundColor Green
Write-Host "  1. En el celular, abrí el navegador y entrá a  $puente/salud  → tiene que decir {""ok"":true…}."
Write-Host "     Si no carga: red Pública o firewall (ver arriba y docs/es/celular/desarrollo-con-celular.md)."
Write-Host "  2. En el celular, abrí Expo Go → Scan QR code → escaneá el QR de la ventana 'App'."
Write-Host "  3. En opensoma: abrí un proyecto → Mobile → tu email → Enviarme el código (aparece en la ventana 'Puente') → Entrar."
Write-Host "  4. En la app: el mismo email → el código nuevo de la ventana 'Puente' → Entrar → elegí la PC 'Conectada'."
Write-Host ""
Write-Host "Para apagar todo: powershell -ExecutionPolicy Bypass -File $repo\mobile\stop-local.ps1" -ForegroundColor DarkGray

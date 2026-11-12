# 1. Preparar Windows

Todo se instala desde **PowerShell**. Abrilo así: menú Inicio → escribí `PowerShell` → **Windows PowerShell**.
Cuando un paso diga **como administrador**: clic derecho → **Ejecutar como administrador**.

> **Después de cada instalación, cerrá PowerShell y abrilo de nuevo.** Si no, Windows no encuentra el
> programa recién instalado (es el error más común).

## 1.1 Permitir scripts en PowerShell

Varios instaladores son scripts de PowerShell. Permitilos solo para tu usuario (una sola vez):

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

Si pregunta, respondé `S` (Sí).

## 1.2 Driver de NVIDIA (para los modelos locales)

Las RTX de la serie 50 necesitan un driver reciente (versión 570 o superior).

1. Instalá la app **NVIDIA** desde https://www.nvidia.com/es-la/software/nvidia-app/ y actualizá el driver
   (o bajá el driver a mano: nvidia.com → Drivers → GeForce RTX 5060 Ti → Windows).
2. Reiniciá la PC.
3. Verificá:

```powershell
nvidia-smi
```

Tiene que mostrar **NVIDIA GeForce RTX 5060 Ti**, alrededor de **8188 MiB** y la versión del driver.

> El Ryzen 7 5700G tiene además una placa de video integrada (AMD Radeon). Ollama usa la NVIDIA
> automáticamente; no hace falta desactivar la integrada.

## 1.3 Node.js (necesario para opensoma, Codex y OpenCode)

```powershell
winget install --id OpenJS.NodeJS.LTS -e
```

Cerrá y abrí PowerShell, y verificá:

```powershell
node --version
```

Tiene que decir `v24` o más (mínimo `v20`).

## 1.4 Git

```powershell
winget install --id Git.Git -e
```

Cerrá y abrí PowerShell, y verificá:

```powershell
git --version
```

Configurá tu nombre y mail (los commits de los agentes salen con estos datos):

```powershell
git config --global user.name "Tu Nombre"
```

```powershell
git config --global user.email "tu@mail.com"
```

## 1.5 Java 21 (el proyecto de prueba es Java / Spring Boot)

```powershell
winget install --id EclipseAdoptium.Temurin.21.JDK -e
```

Cerrá y abrí PowerShell, y verificá:

```powershell
java -version
```

Tiene que decir `21`.

## 1.6 Maven 3.9

Maven no está en winget. Se instala a mano (5 minutos):

1. Entrá a https://maven.apache.org/download.cgi y bajá el **Binary zip archive** (`apache-maven-3.9.x-bin.zip`).
2. Descomprimilo en `C:\Tools\` (queda `C:\Tools\apache-maven-3.9.x\`).
3. Agregá su carpeta `bin` al PATH:
   - Menú Inicio → escribí **variables de entorno** → **Editar las variables de entorno de esta cuenta**.
   - Elegí **Path** → **Editar** → **Nuevo** → pegá `C:\Tools\apache-maven-3.9.x\bin` (con tu versión) → **Aceptar**.
4. Cerrá y abrí PowerShell, y verificá:

```powershell
mvn -v
```

Tiene que decir `Apache Maven 3.9` y `Java version: 21`.

> Si el proyecto trae `mvnw.cmd` (Maven Wrapper), igual conviene tener Maven: el equipo verifica con `mvn`.

## 1.7 Visual C++ Redistributable (lo necesita Kiro)

```powershell
winget install --id Microsoft.VCRedist.2015+.x64 -e
```

## 1.8 Docker Desktop (opcional)

Solo si querés que el agente de DevOps pruebe el `Dockerfile` y el `docker-compose.yml` que escribe:

```powershell
winget install --id Docker.DockerDesktop -e
```

Pide reiniciar. Sin Docker, el DevOps igual escribe los archivos; no los ejecuta.

---

## ✔ Verificación del paso 1

```powershell
nvidia-smi; node --version; git --version; java -version; mvn -v
```

Los cinco tienen que responder sin error. Seguí con [2. Instalar opensoma](02-instalar-opensoma.md).

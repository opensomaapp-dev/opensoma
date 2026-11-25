# 2. Instalar opensoma

opensoma es una app: **opensoma**. En Windows se instala con su instalador, que trae todo adentro. No hace falta
Node para opensoma (sí lo usan algunas herramientas de IA, documento 1). En Linux, seguí el
[documento 15](15-instalar-en-linux.md). La app del celular es aparte (documento 9).

## 2.1 Con el instalador (recomendado)

1. Doble clic en **`opensoma-Setup-<versión>.exe`**.
2. Windows va a mostrar **"Windows protegió tu PC"** (el instalador todavía no está firmado): tocá **Más
   información → Ejecutar de todas formas**.
3. Elegí la carpeta (la que propone está bien) e **Instalar**. No pide permisos de administrador.
4. Abrí **opensoma** desde el escritorio o el menú Inicio.

La primera vez tarda un poco más en abrir el panel.

> Evitá abrir proyectos en carpetas dentro de OneDrive: bloquea archivos mientras sincroniza.

## 2.2 Desde el código (para desarrollar opensoma)

Solo si vas a trabajar sobre opensoma mismo: [compilar y levantar](../desarrollo/compilar-y-levantar.md).

## 2.3 Los packs de agentes

Los equipos llegan en **packs** (`.zip` con agentes, skills, reglas, plantillas y equipos armados), por ejemplo
`java-v8.4.zip` para el equipo backend (documento 5). En cada proyecto: opensoma → **Abrir carpeta…** → la carpeta
(la primera vez te ofrece prepararla) → **Equipos → Importar equipo**. Los equipos que trae el archivo quedan instalados y compilados (los ves en
**Equipos instalados**); si el proyecto no tenía ninguno, el primero queda por defecto.

## 2.4 Actualizar más adelante

- **opensoma:** instalá el `.exe` nuevo encima. Tus proyectos y tu configuración (`C:\Users\<vos>\.opensoma`) no se
  tocan.
- **Un pack nuevo** (ej. `java-v8.5.zip`): importalo de nuevo en el proyecto (**Equipos → Importar equipo**). El equipo
  que ya tenías no se reemplaza: el del archivo queda en **Equipos instalados**; para trabajar con él, tocá **Usar por
  defecto** en su tarjeta (o elegilo al crear la sesión).

---

## ✔ Verificación del paso 2

opensoma abre y, en **Configuración → Herramientas de IA**, lista lo que falta para trabajar. Seguí con
[3. Instalar los agentes](03-agentes.md).

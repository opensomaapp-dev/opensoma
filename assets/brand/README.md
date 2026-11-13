# La marca de opensoma: la neurona

El ícono de opensoma es una **neurona**. El «soma» es el cuerpo de la neurona: la esfera celeste, el núcleo que
coordina. De él salen las dendritas y el axón, que terminan en cubos: las herramientas de IA que usa cada rol del
equipo. Va sobre la baldosa violeta de la marca (`#5b5bd6`).

Tiene dos versiones del mismo dibujo:

- **El render** (Blender), para los tamaños grandes: el ícono de la app de escritorio, el del celular y la pantalla de
  arranque.
- **En plano**, para los tamaños chicos (16 a 32 px: la barra de tareas, la pestaña, la marca del panel) y los de un
  solo color (Android, los avisos). Un render 3D a esos tamaños es una mancha.

## Cómo se genera

Desde la raíz del repositorio:

```powershell
blender --background --python assets/brand/icon.py
```

```powershell
node assets/brand/generate.mjs
```

El primero escribe los renders en `assets/brand/render/` (van al repositorio, así el segundo paso no necesita
Blender). El segundo reparte los íconos:

| Archivo | Qué es |
|---------|--------|
| `desktop/resources/icon.png` | El ícono de la app en Linux (512 px, el render) |
| `desktop/resources/icon.ico` | El de Windows: 16 a 32 px en plano, 48 a 256 px el render |
| `panel/src/app/icon.svg`, `favicon.ico` | La pestaña del panel, en plano |
| `mobile/app/assets/images/icon.png` | El ícono del celular (la baldosa a todo el cuadro: el sistema recorta las esquinas) |
| `mobile/app/assets/images/android-icon-*.png` | El ícono adaptativo de Android: primer plano, fondo y la versión de un color |
| `mobile/app/assets/images/splash-icon.png`, `notification-icon.png`, `favicon.png` | La pantalla de arranque, los avisos y la web |

Si solo cambiaste el dibujo en plano, alcanza con el segundo comando (también `npm run icon` desde `desktop/` o
`npm run icons` desde `mobile/app/`).

## Si cambiás el dibujo

Las medidas de la neurona están en tres lugares, y tienen que coincidir:

1. `icon.py` (`SOMA`, `DENDRITAS`, `CODO`, `PUNTAS`): el render.
2. `generate.mjs` (`soma`, `dendrites`, `elbow`, `tips`): el dibujo en plano.
3. `panel/src/components/layout/BrandMark.tsx`: la marca del panel, que repite el dibujo en plano (el mismo de
   `panel/src/app/icon.svg`).

Para que el ícono nuevo llegue a la gente hacen falta instaladores nuevos (y un APK nuevo para el celular).

# opensoma en el celular (Android)

App propia de opensoma para seguir al equipo desde el celular: el tablero de todos los proyectos, las
sesiones en vivo, aprobar o pedir cambios, responder las consultas de los agentes, dar órdenes nuevas, chatear con
una herramienta, armar el equipo con IA y recibir avisos. Puede tener **varias PCs vinculadas a la vez** y pasar de
una a otra. El Revisor (el editor de archivos) queda solo en la PC.

## Cómo se conecta

```
celular ──https──▶ puente (Cloudflare, mobile/bridge) ◀──websocket── opensoma (tu PC) ──▶ panel
```

- La PC no abre puertos: opensoma se conecta hacia afuera al puente.
- El celular se vincula escaneando el QR de opensoma (**Vincular celular…** en el inicio, o **Mobile** dentro de un
  proyecto; código de un solo uso, vence en 10 minutos) o entrando con la cuenta de opensoma (email y código).
- Cada PC vinculada tiene su propio token; todas mandan avisos. En la app: **PCs → Vincular otra PC**.
- opensoma decide qué se puede pedir desde el celular (lista cerrada en `desktop/lib/mobile.cjs`).
- Los avisos salen del puente con Expo Push.

## Probarla

> Para levantar todo en la PC (emulador, puente local, opensoma y la app) ver `docs/es/celular/desarrollo-local.md`,
> o el atajo `mobile/run-local.ps1`. Con tu celular por el Wi-Fi en vez del emulador:
> `docs/es/celular/desarrollo-con-celular.md` y `mobile/run-phone.ps1`. Para apagar: `mobile/stop-local.ps1`.

En la carpeta `mobile/app`:

```bash
npm install
npx expo start
```

- **Versión web (rápida, sin celular):** tocá `w`. Sirve para revisar pantallas; sin cámara ni avisos.
- **Expo Go en el celular:** escaneá el QR de la terminal. Anda todo menos los avisos push (Expo Go en Android no los
  soporta desde el SDK 53).

## Instalarla en el celular (APK)

Hace falta una cuenta de Expo (gratis) la primera vez:

```bash
npx eas-cli@latest login
npx eas-cli@latest build --profile preview --platform android
```

Al terminar te da un link para bajar el APK e instalarlo. El proyecto ya está creado en Expo (su id está en
`app.json`, y la app lo usa para los avisos): `npx eas-cli@latest init` solo hace falta si lo armás en otra cuenta.
EAS sube el repo desde la raíz de git y lee el `.easignore` de ahí (sube solo `mobile/app`, unos pocos MB).

### Avisos push

Para los avisos en Android, Expo necesita las credenciales de Firebase (FCM) de tu proyecto: se cargan una vez con
`npx eas-cli@latest credentials` (guía: https://docs.expo.dev/push-notifications/fcm-credentials/). Sin eso la app
funciona igual, sin avisos.

## Íconos

`npm run icons` regenera los íconos a partir de la marca (usa `sharp`, que viene con el panel).

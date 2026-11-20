import { requireOptionalNativeModule } from 'expo';

/**
 * Con qué visor web corre el juego (la Oficina y el edificio son componentes DOM de Expo). En la app instalada, el
 * de Expo (`@expo/dom-webview`). **Expo Go** (lo que se usa para desarrollar) no lo trae, y entrar al juego abría una
 * pantalla roja: ahí se usa `react-native-webview`, que Expo Go sí incluye. Ese paquete está solo para eso: no entra
 * en la app que se instala (está excluido en `expo.autolinking` del package.json).
 *
 * `RESCUE` es lo que lo hace andar: en Android ese visor le pasa a la página los datos de arranque (las propiedades
 * del juego) recién **después** de cargarla, la página de Expo los lee antes y el juego quedaba «Abriendo la
 * oficina…» para siempre. Este script corre al terminar de cargar: espera esos datos, los pone donde Expo los busca
 * y vuelve a cargar el programa del juego.
 */
const RESCUE = `(function () {
  if (typeof window.$$EXPO_DOM_HOST_OS !== 'undefined') return;
  var tries = 0;
  (function wait() {
    var raw = null;
    try { raw = window.ReactNativeWebView.injectedObjectJson(); } catch (e) {}
    if (!raw) { if (++tries < 200) setTimeout(wait, 50); return; }
    var o = JSON.parse(raw);
    window.$$EXPO_DOM_HOST_OS = o.EXPO_DOM_HOST_OS;
    window.$$EXPO_INITIAL_PROPS = o.initialProps;
    var old = document.querySelector('script[src]');
    if (!old) return;
    var s = document.createElement('script');
    s.crossOrigin = 'anonymous';
    s.src = old.src;
    document.body.appendChild(s);
  })();
})();`;

export const DOM_WEBVIEW = requireOptionalNativeModule('ExpoDomWebViewModule') ? {} : ({ useExpoDOMWebView: false, injectedJavaScript: RESCUE } as const);

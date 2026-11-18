import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Device from 'expo-device';
import { useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, G, Radius, Space } from '@/constants/theme';
import { Appear, Badge, Btn, Card, Field, Row, Screen, T, Touch, tap } from '@/components/ui';
import { pair, parsePairing } from '@/lib/link';
import { teamTitle } from '@/lib/api';
import { DEFAULT_PUENTE, linkPc, listPcs, loadAccount, requestCode, saveAccount, signIn, signOutAccount, type Account, type AccountPc } from '@/lib/account';
import { useSession } from '@/lib/session';

const deviceName = () => [Device.manufacturer, Device.modelName].filter(Boolean).join(' ') || 'Celular';

/**
 * Bienvenida y vinculación. Lo normal: entrar con la cuenta de opensoma (email y código) y elegir la PC. Otra forma:
 * escanear el código QR de opensoma → Mobile (o pegar el texto de vinculación).
 */
export default function Vincular() {
  // Lo normal: escanear el QR de opensoma. El email (cuenta de opensoma) queda como otra forma
  const [mode, setMode] = useState<'cuenta' | 'qr'>('qr');
  const { adding, setAdding } = useSession();
  return (
    <Screen>
      {adding ? (
        <Row style={{ justifyContent: 'space-between', paddingTop: Space.lg }}>
          <T kind="kicker">Vincular otra PC</T>
          <Btn title="Cancelar" variant="ghost" icon="close" onPress={() => setAdding(false)} />
        </Row>
      ) : null}
      {adding ? null : <Hero />}
      {mode === 'cuenta' ? <AccountFlow /> : <QrFlow />}
      {DEFAULT_PUENTE ? (
        <Btn title={mode === 'cuenta' ? 'Escanear el código QR' : 'Entrar con mi email'} variant="ghost" icon={mode === 'cuenta' ? 'qr-code' : 'mail'} onPress={() => setMode(mode === 'cuenta' ? 'qr' : 'cuenta')} />
      ) : null}
      <Row style={{ justifyContent: 'center', gap: 6, flexWrap: 'nowrap', paddingHorizontal: Space.lg }}>
        <Ionicons name="lock-closed" size={12} color={C.faint} />
        <T kind="faint" style={{ textAlign: 'center' }}>
          Tu PC no abre puertos. opensoma decide qué se puede hacer desde acá.
        </T>
      </Row>
    </Screen>
  );
}

/** La marca, respirando: tres nodos conectados con un resplandor que late. */
function Hero() {
  const pulse = useSharedValue(0);
  useEffect(() => {
    pulse.set(withRepeat(withSequence(withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.quad) }), withTiming(0, { duration: 1800, easing: Easing.inOut(Easing.quad) })), -1, false));
  }, [pulse]);
  const glow = useAnimatedStyle(() => ({ opacity: 0.35 + pulse.value * 0.4, transform: [{ scale: 1 + pulse.value * 0.12 }] }));
  return (
    <Appear>
      <View style={{ alignItems: 'center', gap: Space.md, paddingTop: Space.xl, paddingBottom: Space.lg }}>
        <View style={{ width: 120, height: 120, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[{ position: 'absolute', width: 120, height: 120, borderRadius: 60 }, glow]}>
            <LinearGradient colors={['rgba(124,108,255,0.7)', 'rgba(34,211,238,0)']} style={{ flex: 1, borderRadius: 60 }} start={{ x: 0.5, y: 0.2 }} end={{ x: 0.5, y: 1 }} />
          </Animated.View>
          <LinearGradient colors={G.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 84, height: 84, borderRadius: 26, alignItems: 'center', justifyContent: 'center' }}>
            <Logo />
          </LinearGradient>
        </View>
        <T kind="hero" style={{ fontSize: 40 }}>
          opensoma
        </T>
        <T kind="muted" style={{ textAlign: 'center', maxWidth: 300 }}>
          Tu equipo de agentes, en el bolsillo. Mirá cómo trabajan, aprobá y respondé desde donde estés.
        </T>
      </View>
    </Appear>
  );
}

/** La marca dibujada con vistas: tres nodos y sus uniones. */
function Logo() {
  const node = (x: number, y: number) => <View style={{ position: 'absolute', left: x - 7, top: y - 7, width: 14, height: 14, borderRadius: 7, backgroundColor: '#fff' }} />;
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const angle = Math.atan2(y2 - y1, x2 - x1);
    return <View style={{ position: 'absolute', left: (x1 + x2) / 2 - len / 2, top: (y1 + y2) / 2 - 1.5, width: len, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.55)', transform: [{ rotate: `${angle}rad` }] }} />;
  };
  return (
    <View style={{ width: 48, height: 44 }}>
      {line(24, 8, 8, 36)}
      {line(24, 8, 40, 36)}
      {line(8, 36, 40, 36)}
      {node(24, 8)}
      {node(8, 36)}
      {node(40, 36)}
    </View>
  );
}

/** Email → código → elegir la PC. Si ya había entrado (cambió de PC), va directo a elegir. */
function AccountFlow() {
  const { setLink, links } = useSession();
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [pcs, setPcs] = useState<AccountPc[] | null>(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (a: Account) => {
    try {
      setPcs(await listPcs(a));
      setError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/sesión venció/.test(msg)) {
        await saveAccount(null);
        setAccount(null);
      }
      setError(msg);
    }
  }, []);

  // Si ya había entrado (cambió de PC), va directo a elegir
  useEffect(() => {
    loadAccount().then((a) => {
      setAccount(a);
      if (a) refresh(a);
    });
  }, [refresh]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      tap('warning');
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (account === undefined) return null;

  if (!account) {
    return (
      <Appear index={1}>
        <Card>
          <Steps step={sent ? 2 : 1} />
          {!sent ? (
            <>
              <T kind="h2">Entrá con tu email</T>
              <T kind="muted">El mismo con el que entraste en opensoma → Mobile. Te llega un código de 6 dígitos, sin contraseñas.</T>
              <Field value={email} onChangeText={setEmail} placeholder="tu@email.com" icon="mail" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" />
              <Btn
                title="Enviarme el código"
                icon="paper-plane"
                size="lg"
                busy={busy}
                disabled={!email.includes('@')}
                onPress={() =>
                  run(async () => {
                    await requestCode(DEFAULT_PUENTE, email.trim());
                    tap('success');
                    setSent(true);
                  })
                }
              />
            </>
          ) : (
            <>
              <T kind="h2">Escribí el código</T>
              <T kind="muted">Te lo mandamos a {email.trim()}. Vence en 10 minutos; mirá también en spam.</T>
              <Field
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
                placeholder="• • • • • •"
                keyboardType="number-pad"
                autoComplete="one-time-code"
                style={{ fontSize: 28, letterSpacing: 12, textAlign: 'center', fontWeight: '800' }}
              />
              <Btn
                title="Entrar"
                icon="log-in"
                size="lg"
                busy={busy}
                disabled={code.length !== 6}
                onPress={() =>
                  run(async () => {
                    const r = await signIn(DEFAULT_PUENTE, email.trim(), code, deviceName());
                    await saveAccount(r.account);
                    tap('success');
                    setPcs(r.pcs);
                    setAccount(r.account);
                  })
                }
              />
              <Btn title="Cambiar el email" variant="ghost" onPress={() => (setSent(false), setCode(''))} />
            </>
          )}
          {error ? <T style={{ color: C.danger }}>{error}</T> : null}
        </Card>
      </Appear>
    );
  }

  return (
    <Appear index={1}>
      <Card>
        <Steps step={3} />
        <T kind="h2">Elegí tu PC</T>
        <T kind="muted">PCs donde entraste con {account.email} en opensoma.</T>
        {pcs && !pcs.length ? <T>Todavía no hay ninguna. En tu PC abrí opensoma → Mobile, entrá con este mismo email y tocá Actualizar.</T> : null}
        {pcs?.map((pc) => (
          <Touch key={pc.id} disabled={busy} onPress={() => run(async () => (tap('success'), setLink(await linkPc(account, pc))))}>
            <View style={{ borderRadius: Radius.md, padding: Space.md, gap: 4, backgroundColor: pc.enLinea ? 'rgba(52,211,153,0.07)' : C.glass, borderWidth: 1, borderColor: pc.enLinea ? 'rgba(52,211,153,0.35)' : C.glassBorder }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Row>
                  <Ionicons name="desktop" size={18} color={pc.enLinea ? C.ok : C.faint} />
                  <T style={{ fontWeight: '800', flexShrink: 1 }} numberOfLines={1}>
                    {pc.equipo ? `Equipo ${teamTitle(pc.equipo)}` : pc.nombre}
                  </T>
                </Row>
                <Badge label={links.some((l) => l.pc === pc.id) ? 'Ya vinculada' : pc.enLinea ? 'Conectada' : 'opensoma cerrado'} tone={pc.enLinea ? 'ok' : 'neutral'} />
              </Row>
              {pc.equipo ? <T kind="muted">PC: {pc.nombre}</T> : null}
              {pc.proyecto ? <T kind="muted">Proyecto: {pc.proyecto}</T> : null}
              {pc.desde ? <T kind="faint">Entró con tu cuenta el {new Date(pc.desde).toLocaleDateString('es-AR')}</T> : null}
            </View>
          </Touch>
        ))}
        {error ? <T style={{ color: C.danger }}>{error}</T> : null}
        <Row style={{ flexWrap: 'nowrap' }}>
          <Btn title="Actualizar" variant="secondary" icon="refresh" onPress={() => refresh(account)} style={{ flex: 1 }} />
          <Btn
            title="Salir"
            variant="ghost"
            icon="log-out"
            style={{ flex: 1 }}
            onPress={() =>
              run(async () => {
                await signOutAccount(account);
                setAccount(null);
                setPcs(null);
                setSent(false);
                setCode('');
              })
            }
          />
        </Row>
      </Card>
    </Appear>
  );
}

/** Pasos: email → código → PC. */
function Steps({ step }: { step: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6, marginBottom: Space.xs }}>
      {[1, 2, 3].map((n) => (
        <View key={n} style={{ flex: 1, height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: C.glassStrong }}>
          {n <= step ? <LinearGradient colors={G.aurora} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} /> : null}
        </View>
      ))}
    </View>
  );
}

/** Código QR de opensoma → Mobile (o el texto de vinculación pegado). */
function QrFlow() {
  const { setLink, adding } = useSession();
  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Una sola cámara a la vez: se apaga cuando la pantalla no está a la vista
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  async function link(raw: string) {
    const p = parsePairing(raw);
    if (!p) {
      tap('warning');
      setError('Ese código no es de opensoma. Abrí la pantalla Mobile en opensoma y escaneá el QR que muestra.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await setLink(await pair(p, deviceName()));
      tap('success');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const onScan = (r: BarcodeScanningResult) => {
    if (busy || error) return;
    link(r.data);
  };

  return (
    <Appear index={1}>
      <Card>
        <T kind="h2">Escaneá el código de opensoma</T>
        <T kind="muted">
          En {adding ? 'la otra' : 'tu'} PC abrí opensoma → Mobile: el código aparece ahí, grande.{adding ? ' Las PCs que ya tenés siguen vinculadas.' : ''}
        </T>
        {!permission ? null : !permission.granted ? (
          <Btn title="Permitir la cámara" icon="camera" onPress={requestPermission} />
        ) : (
          <View style={{ borderRadius: Radius.lg, overflow: 'hidden', aspectRatio: 1, backgroundColor: C.bgSoft, borderWidth: 1, borderColor: C.glassBorderStrong }}>
            {focused ? <CameraView style={StyleSheet.absoluteFill} barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={busy || error ? undefined : onScan} /> : null}
            {/* Marco de escaneo */}
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
              <View style={{ width: '62%', aspectRatio: 1, borderRadius: Radius.lg, borderWidth: 3, borderColor: 'rgba(124,108,255,0.9)' }} />
            </View>
          </View>
        )}
        {busy ? <T kind="muted">Vinculando…</T> : null}
        {error ? (
          <>
            <T style={{ color: C.danger }}>{error}</T>
            <Btn title="Probar de nuevo" variant="secondary" onPress={() => setError(null)} />
          </>
        ) : null}
      </Card>
    </Appear>
  );
}

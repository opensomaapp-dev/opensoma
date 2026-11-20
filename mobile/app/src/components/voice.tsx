import { useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming, cancelAnimation } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { requireOptionalNativeModule } from 'expo';
import { C } from '@/constants/theme';
import { tap } from './ui';

/**
 * Micrófono de los chats: dictar en vez de escribir, con el reconocimiento de voz del celular (Android). El texto
 * aparece en la caja mientras hablás; al terminar lo revisás y lo enviás. Tocar de nuevo deja de escuchar.
 */

// En Expo Go (desarrollo) el reconocimiento de voz no viene: sin él la app tiene que abrir igual, sin el micrófono.
// Por eso no se importa arriba (rompería al cargar): se trae solo si el celular lo tiene
const speech = requireOptionalNativeModule('ExpoSpeechRecognition')
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('expo-speech-recognition') as typeof import('expo-speech-recognition'))
  : null;

type Props = { value: string; onChange: (text: string) => void; disabled?: boolean };

export function VoiceButton(props: Props) {
  return speech ? <Mic {...props} /> : null;
}

const ERRORS: Record<string, string> = {
  'not-allowed': 'No hay permiso para usar el micrófono. Habilitalo en la configuración del celular.',
  'audio-capture': 'No se pudo usar el micrófono.',
  network: 'El reconocimiento de voz necesita internet.',
  'service-not-allowed': 'El celular no tiene un servicio de reconocimiento de voz disponible (en Android, la app de Google).',
  'language-not-supported': 'El reconocimiento de voz no tiene el idioma español instalado.',
};

function Mic({ value, onChange, disabled }: Props) {
  const { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } = speech!;
  const [listening, setListening] = useState(false);
  const active = useRef(false);
  const base = useRef('');
  const finals = useRef('');
  const pulse = useSharedValue(1);
  const ring = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }], opacity: 2 - pulse.value }));

  const stopUi = () => {
    active.current = false;
    setListening(false);
    cancelAnimation(pulse);
    pulse.set(1);
  };

  useSpeechRecognitionEvent('result', (e) => {
    if (!active.current) return;
    const text = e.results[0]?.transcript ?? '';
    if (e.isFinal) finals.current = `${finals.current}${text} `;
    onChange(`${base.current}${finals.current}${e.isFinal ? '' : text}`.replace(/\s+/g, ' ').trimStart());
  });
  useSpeechRecognitionEvent('error', (e) => {
    if (!active.current) return;
    stopUi();
    if (e.error !== 'aborted' && e.error !== 'no-speech') Alert.alert('Dictado por voz', ERRORS[e.error] ?? e.message ?? 'El reconocimiento de voz falló.');
  });
  useSpeechRecognitionEvent('end', () => {
    if (active.current) stopUi();
  });

  async function toggle() {
    tap();
    if (listening) {
      ExpoSpeechRecognitionModule.stop();
      return;
    }
    const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Dictado por voz', ERRORS['not-allowed']);
      return;
    }
    base.current = value ? `${value.replace(/\s+$/, '')} ` : '';
    finals.current = '';
    active.current = true;
    setListening(true);
    pulse.set(withRepeat(withTiming(1.6, { duration: 900 }), -1, false));
    ExpoSpeechRecognitionModule.start({ lang: 'es-AR', interimResults: true, continuous: true, addsPunctuation: true });
  }

  return (
    <Pressable
      onPress={toggle}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={listening ? 'Dejar de escuchar' : 'Dictar por voz'}
      accessibilityState={{ selected: listening }}
      style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : 1 }}>
      {listening ? <Animated.View style={[{ position: 'absolute', width: 34, height: 34, borderRadius: 17, backgroundColor: C.danger }, ring]} /> : null}
      <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: listening ? C.danger : 'transparent' }}>
        <Ionicons name={listening ? 'stop' : 'mic'} size={listening ? 16 : 22} color={listening ? '#fff' : C.muted} />
      </View>
    </Pressable>
  );
}

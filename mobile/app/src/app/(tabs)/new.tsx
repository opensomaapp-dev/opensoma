import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { router } from 'expo-router';
import { Space } from '@/constants/theme';
import { Appear, Screen, T } from '@/components/ui';
import { NewRunForm } from '@/components/new-run-form';

/** Darle una orden nueva al equipo (trabaja en tu PC, en el proyecto abierto en opensoma). */
export default function Nueva() {
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <Appear>
          <View style={{ gap: 6, marginBottom: Space.sm }}>
            <T kind="kicker">Nueva orden</T>
            <T kind="hero">¿Qué necesitás?</T>
            <T kind="muted">Contáselo al equipo como a una persona. Trabaja en tu PC y te avisa si necesita tu aprobación o tiene una consulta.</T>
          </View>
        </Appear>
        <NewRunForm onStarted={(id) => router.push({ pathname: '/run/[id]', params: { id } })} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

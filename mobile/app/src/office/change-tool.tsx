import { useState } from 'react';
import { Alert, Pressable, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T, tap } from '@/components/ui';
import { TOOL_CATALOG } from '@/constants/tool-catalog';
import { useSession } from '@/lib/session';
import { HOLO } from './holo';

/**
 * Cambiar la herramienta y el modelo de un agente **en esta sesión** (el equipo no se toca), desde su ficha: la misma
 * acción que en la PC (`action: "role"` de la sesión, que el celular ya puede pedir). Vale desde su próximo paso; si
 * está trabajando ahora, la PC avisa que hay que esperar a que termine. En el juego, el robot va al ascensor y vuelve
 * con otro modelo y otro color.
 */
export function CambiarHerramienta({ runId, role, tool, model, onChanged }: { runId: string; role: string; tool: string | null; model: string | null; onChanged: () => void }) {
  const { api } = useSession();
  const [open, setOpen] = useState(false);
  const [tools, setTools] = useState<string[] | null>(null);
  const [next, setNext] = useState(tool ?? '');
  const [nextModel, setNextModel] = useState(model ?? '');
  const [busy, setBusy] = useState(false);

  async function show() {
    setOpen(true);
    if (tools) return;
    try {
      // Las instaladas en esa PC que pueden tener un rol (las de consola y los modelos locales, no)
      const team = await api<{ available?: { tools?: Record<string, unknown> } }>('GET', '/api/team');
      const installed = Object.entries(team.available?.tools ?? {})
        .filter(([id, path]) => Boolean(path) && id !== 'ollama' && TOOL_CATALOG[id]?.status !== 'consola')
        .map(([id]) => id);
      setTools(installed.length ? installed : tool ? [tool] : []);
    } catch {
      setTools(tool ? [tool] : []);
    }
  }

  async function save() {
    setBusy(true);
    try {
      await api('POST', `/api/runs/${encodeURIComponent(runId)}`, { action: 'role', role, tool: next, model: nextModel.trim() || null, rerun: false });
      tap('success');
      setOpen(false);
      onChanged();
    } catch (err) {
      Alert.alert('No se pudo cambiar', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Pressable onPress={show} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, marginTop: 6, borderRadius: 8, borderWidth: 1, borderColor: HOLO.soft, backgroundColor: pressed ? 'rgba(110,160,255,0.16)' : 'transparent', paddingHorizontal: 10, paddingVertical: 5 })}>
        <Ionicons name="repeat" size={13} color={HOLO.text} />
        <T style={{ color: HOLO.text, fontSize: 12, fontWeight: '700' }}>Cambiar herramienta</T>
      </Pressable>
    );
  }
  const same = next === (tool ?? '') && (nextModel.trim() || null) === (model ?? null);
  return (
    <View style={{ gap: 8, marginTop: 6 }}>
      {tools === null ? <T style={{ color: HOLO.muted, fontSize: 12 }}>Viendo qué herramientas tiene esa PC…</T> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {(tools ?? []).map((id) => (
          <Pressable
            key={id}
            onPress={() => {
              setNext(id);
              setNextModel('');
            }}
            accessibilityRole="button"
            accessibilityLabel={`Usar ${TOOL_CATALOG[id]?.name ?? id}`}
            style={{ borderRadius: 99, borderWidth: 1, borderColor: next === id ? HOLO.line : HOLO.soft, backgroundColor: next === id ? 'rgba(110,160,255,0.22)' : 'transparent', paddingHorizontal: 10, paddingVertical: 4 }}>
            <T style={{ color: HOLO.text, fontSize: 12, fontWeight: next === id ? '800' : '500' }}>{TOOL_CATALOG[id]?.name ?? id}</T>
          </Pressable>
        ))}
      </View>
      <TextInput
        value={nextModel}
        onChangeText={setNextModel}
        placeholder="Modelo (vacío: el de la herramienta)"
        placeholderTextColor={HOLO.muted}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Modelo"
        style={{ borderWidth: 1, borderColor: HOLO.soft, borderRadius: 8, color: HOLO.text, paddingHorizontal: 10, paddingVertical: 6, fontSize: 13 }}
      />
      <T style={{ color: HOLO.muted, fontSize: 11 }}>Solo para esta sesión: el equipo no cambia. Vale desde su próximo paso.</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable onPress={save} disabled={busy || same || !next} accessibilityRole="button" style={{ borderRadius: 8, borderWidth: 1, borderColor: HOLO.line, backgroundColor: 'rgba(110,160,255,0.16)', paddingHorizontal: 14, paddingVertical: 6, opacity: busy || same || !next ? 0.4 : 1 }}>
          <T style={{ color: HOLO.text, fontWeight: '800', fontSize: 13 }}>Cambiar</T>
        </Pressable>
        <Pressable onPress={() => setOpen(false)} accessibilityRole="button" style={{ paddingHorizontal: 10, paddingVertical: 6 }}>
          <T style={{ color: HOLO.muted, fontSize: 13 }}>Cancelar</T>
        </Pressable>
      </View>
    </View>
  );
}

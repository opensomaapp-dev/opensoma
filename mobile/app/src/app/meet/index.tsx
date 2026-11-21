import { View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, Radius, Space } from '@/constants/theme';
import { Appear, Badge, Btn, Card, Empty, ErrorBox, Row, Screen, SectionTitle, Skeleton, T, Touch } from '@/components/ui';
import { lastLine, otherOffices, waitingForMe } from '@/lib/meet';
import { officeColor } from '@/lib/office-colors';
import { useFloors } from '@/lib/use-floors';
import { useSession } from '@/lib/session';

/**
 * **Meet**: hablar con el Vos de cada oficina del proyecto desde el celular, para saber cómo viene y para responder
 * lo que necesiten cuando no estás frente a la PC. Arriba, lo que te espera (consultas de tus agentes y lo que otra
 * oficina te pidió); abajo, cada oficina: tocás una y se abre su charla.
 *
 * El celular actúa por la PC que estás mirando: lo que escribís sale con su nombre. Para hablar como otra PC, cambiá
 * de PC en Inicio.
 */
export default function Meet() {
  const { link, project } = useSession();
  const { floors, board, questions, levels } = useFloors();
  const b = board.data ?? null;
  const me = b?.floor ?? link?.pcNombre ?? 'esta PC';
  // Las otras oficinas: las que nombra el tablero y las PCs vinculadas que tienen el proyecto
  const offices = otherOffices(b, levels.filter((l) => l.project && l.pc !== link?.pc).map((l) => l.name));
  const pending = questions.data?.items ?? [];
  const asked = waitingForMe(b);
  const stateOf = (name: string) => levels.find((l) => l.name === name) ?? null;

  return (
    <Screen padTop={false} onRefresh={() => (floors.reload(), board.reload(), questions.reload())}>
      <Appear>
        <View style={{ gap: 4, marginBottom: Space.sm }}>
          <T kind="kicker">{project?.nombre ?? 'Este proyecto'}</T>
          <T kind="hero">Meet</T>
          <T kind="muted">Hablá con el Vos de cada oficina: preguntale cómo viene y respondé lo que necesite. Escribís como {me}.</T>
        </View>
      </Appear>

      {board.error ? <ErrorBox text={board.error} /> : null}
      {board.loading && !b ? <Skeleton height={220} /> : null}

      {/* Lo que te espera */}
      {pending.length || asked.length ? (
        <Appear index={1}>
          <Card glow="warn">
            <T kind="h2">Te necesitan</T>
            {pending.length ? (
              <Touch onPress={() => router.push('/questions')} accessibilityLabel="Ver las consultas de tus agentes">
                <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
                  <Ionicons name="help-circle" size={20} color={C.warn} />
                  <T style={{ flex: 1 }}>{pending.length === 1 ? 'Un agente te hizo una consulta' : `Tus agentes te hicieron ${pending.length} consultas`}</T>
                  <Ionicons name="chevron-forward" size={18} color={C.muted} />
                </Row>
              </Touch>
            ) : null}
            {asked.map((r) => (
              <Touch key={r.id} onPress={() => router.push({ pathname: '/meet/[office]', params: { office: r.from.floor ?? '' } })} accessibilityLabel={`Responderle a ${r.from.floor ?? 'otra oficina'}`}>
                <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
                  <Ionicons name="chatbubble-ellipses" size={20} color={C.warn} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T style={{ fontWeight: '700' }} numberOfLines={1}>
                      {r.from.floor ?? 'Otra oficina'}
                    </T>
                    <T kind="muted" numberOfLines={2}>
                      {r.text}
                    </T>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={C.muted} />
                </Row>
              </Touch>
            ))}
          </Card>
        </Appear>
      ) : null}

      {b && !b.shared ? (
        <Appear index={1}>
          <Card glow="warn">
            <T kind="muted">Este proyecto no tiene un repositorio remoto: no hay otras oficinas con las que hablar. Con una sola PC, lo que necesitan tus agentes está en Consultas.</T>
            <Btn title="Ver las consultas" variant="secondary" icon="help-circle" onPress={() => router.push('/questions')} />
          </Card>
        </Appear>
      ) : null}

      {/* Las oficinas */}
      {b?.shared ? (
        <Appear index={2}>
          <SectionTitle>Oficinas</SectionTitle>
          {offices.length ? (
            <View style={{ gap: Space.sm }}>
              {offices.map((name) => {
                const level = stateOf(name);
                const color = officeColor(level?.pc) ?? C.cyan;
                const last = lastLine(b, name);
                const waiting = waitingForMe(b, name).length;
                return (
                  <Touch key={name} onPress={() => router.push({ pathname: '/meet/[office]', params: { office: name } })} accessibilityLabel={`Hablar con ${name}`}>
                    <Card padded={false} style={{ padding: Space.md }}>
                      <Row style={{ flexWrap: 'nowrap', gap: Space.md }}>
                        <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: color }}>
                          <T style={{ color: '#fff', fontWeight: '800', fontSize: 17 }}>{name.slice(0, 1).toUpperCase()}</T>
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <Row style={{ flexWrap: 'nowrap', gap: Space.xs }}>
                            <T style={{ fontWeight: '700', flex: 1 }} numberOfLines={2}>
                              {name}
                            </T>
                            {waiting ? <Badge label={waiting === 1 ? 'Te espera' : `${waiting} te esperan`} tone="warn" /> : level ? <Badge label={level.state === 'offline' ? 'Sin conexión' : level.state === 'working' ? 'Trabajando' : level.state === 'waiting' ? 'Espera a alguien' : 'Disponible'} tone={level.state === 'working' ? 'ok' : 'neutral'} /> : null}
                          </Row>
                          <T kind="muted" numberOfLines={2}>
                            {last ? `${last.mine ? 'Vos: ' : ''}${last.text}` : 'Todavía no hablaron. Tocá para escribirle.'}
                          </T>
                        </View>
                        <View style={{ width: 36, height: 36, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(52,211,153,0.16)' }}>
                          <Ionicons name="videocam" size={18} color={C.ok} />
                        </View>
                      </Row>
                    </Card>
                  </Touch>
                );
              })}
            </View>
          ) : (
            <Empty icon="people" text="Todavía no hay otra oficina en este proyecto. Cuando otra PC lo tenga y tome un frente, aparece acá." />
          )}
        </Appear>
      ) : null}
    </Screen>
  );
}

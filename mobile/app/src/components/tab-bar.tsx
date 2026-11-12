import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ComponentProps } from 'react';
import type { Tabs } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, G, Radius } from '@/constants/theme';
import { tap, type IconName } from './ui';

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const ICONS: Record<string, [IconName, IconName]> = {
  index: ['planet-outline', 'planet'],
  chat: ['chatbubbles-outline', 'chatbubbles'],
  questions: ['help-buoy-outline', 'help-buoy'],
  more: ['grid-outline', 'grid'],
};

/**
 * Barra de pestañas flotante de vidrio, con el botón central de "Nueva orden" (lo más importante, a mano del pulgar).
 * `badges`: números sobre cada pestaña (ej. consultas pendientes).
 */
export function TabBar({ state, descriptors, navigation, badges = {} }: BottomTabBarProps & { badges?: Record<string, number> }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 10) }]} pointerEvents="box-none">
      <View style={styles.bar}>
        <LinearGradient colors={['rgba(22,24,36,0.96)', 'rgba(12,14,22,0.96)']} style={StyleSheet.absoluteFill} />
        {state.routes.map((route, i) => {
          const focused = state.index === i;
          const { options } = descriptors[route.key];
          const go = () => {
            tap();
            const e = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !e.defaultPrevented) navigation.navigate(route.name);
          };
          if (route.name === 'new') {
            return (
              <Pressable key={route.key} onPress={go} accessibilityRole="button" accessibilityLabel="Nueva orden" style={styles.center}>
                <LinearGradient colors={G.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.fab}>
                  <Ionicons name="add" size={30} color="#fff" />
                </LinearGradient>
              </Pressable>
            );
          }
          const [off, on] = ICONS[route.name] ?? ['ellipse-outline', 'ellipse'];
          const badge = badges[route.name];
          const label = typeof options.title === 'string' ? options.title : route.name;
          return (
            <Pressable key={route.key} onPress={go} accessibilityRole="button" accessibilityState={{ selected: focused }} accessibilityLabel={label} style={styles.item}>
              <View>
                <Ionicons name={focused ? on : off} size={23} color={focused ? C.ink : C.faint} />
                {badge ? (
                  <LinearGradient colors={G.sunset} style={styles.badge}>
                    <Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text>
                  </LinearGradient>
                ) : null}
              </View>
              <Text style={[styles.label, { color: focused ? C.ink : C.faint }]}>{label}</Text>
              {focused ? <LinearGradient colors={G.aurora} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.indicator} /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 68,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: C.glassBorderStrong,
    overflow: 'visible',
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 24,
    elevation: 12,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, height: '100%' },
  label: { fontSize: 11, fontWeight: '700' },
  indicator: { position: 'absolute', bottom: 6, width: 18, height: 3, borderRadius: 3 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  fab: {
    width: 58,
    height: 58,
    borderRadius: 29,
    marginTop: -30,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: C.bg,
    shadowColor: '#7c6cff',
    shadowOpacity: 0.7,
    shadowRadius: 16,
    elevation: 10,
  },
  badge: { position: 'absolute', top: -5, right: -10, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
});

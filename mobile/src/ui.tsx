import React from 'react';
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export const C = {
  green: '#0f766e', greenSoft: '#e6f4f1', bg: '#f6f7f5', card: '#ffffff', text: '#111827', muted: '#6b7280',
  red: '#b91c1c', redSoft: '#fdecec', amber: '#b45309', amberSoft: '#fff4e0', border: '#e5e7eb',
};

export function Screen({ children, onRefresh, refreshing = false, scroll = true }: {
  children: React.ReactNode; onRefresh?: () => void; refreshing?: boolean; scroll?: boolean;
}) {
  if (!scroll) return <SafeAreaView edges={['bottom']} style={s.screen}>{children}</SafeAreaView>;
  return (
    <SafeAreaView edges={['bottom']} style={s.screen}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Card({ children, style, onPress, tone }: { children: React.ReactNode; style?: ViewStyle; onPress?: () => void; tone?: 'warn' | 'danger' | 'ok' }) {
  const bg = tone === 'warn' ? C.amberSoft : tone === 'danger' ? C.redSoft : tone === 'ok' ? C.greenSoft : C.card;
  const body = <View style={[s.card, { backgroundColor: bg }, style]}>{children}</View>;
  return onPress ? <Pressable onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>{body}</Pressable> : body;
}

export function T({ children, size = 15, bold, muted, color, center, style, onPress }: {
  children: React.ReactNode; size?: number; bold?: boolean; muted?: boolean; color?: string; center?: boolean; style?: object; onPress?: () => void;
}) {
  return (
    <Text onPress={onPress} style={[{ fontSize: size, color: color ?? (muted ? C.muted : C.text), fontWeight: bold ? '700' : '400', textAlign: center ? 'center' : 'right', writingDirection: 'rtl' }, style]}>
      {children}
    </Text>
  );
}

export function Btn({ title, onPress, kind = 'primary', disabled, loading, small }: {
  title: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger' | 'ghost'; disabled?: boolean; loading?: boolean; small?: boolean;
}) {
  const bg = { primary: C.green, secondary: C.greenSoft, danger: C.red, ghost: 'transparent' }[kind];
  const fg = kind === 'primary' || kind === 'danger' ? '#fff' : C.green;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [s.btn, small && s.btnSmall, { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.8 : 1 }]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text style={{ color: fg, fontWeight: '700', fontSize: small ? 14 : 16 }}>{title}</Text>}
    </Pressable>
  );
}

export function Input(props: TextInputProps & { label?: string }) {
  return (
    <View style={{ marginBottom: 12 }}>
      {props.label ? <T muted size={13} style={{ marginBottom: 4 }}>{props.label}</T> : null}
      <TextInput placeholderTextColor="#9ca3af" {...props} style={[s.input, props.style]} />
    </View>
  );
}

export function Row({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8 }, style]}>{children}</View>;
}

export function Section({ title }: { title: string }) {
  return <T muted bold size={13} style={{ marginTop: 18, marginBottom: 8 }}>{title}</T>;
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, active && { backgroundColor: C.green, borderColor: C.green }]}>
      <Text style={{ color: active ? '#fff' : C.text, fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

export function Empty({ text }: { text: string }) {
  return <T muted center style={{ marginTop: 40 }}>{text}</T>;
}

export function Loading() {
  return <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 }}><ActivityIndicator color={C.green} size="large" /></View>;
}

export function ErrorText({ error }: { error?: string | null }) {
  if (!error) return null;
  return <Card tone="danger"><T color={C.red}>{error}</T></Card>;
}

/** Number pad: used on the "how much?" screen and the lock screen. */
export function NumPad({ onKey }: { onKey: (k: string) => void }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '00'];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 12 }}>
      {keys.map((k) => (
        <Pressable key={k} onPress={() => onKey(k)} style={({ pressed }) => [s.key, { opacity: pressed ? 0.6 : 1 }]}>
          <Text style={{ fontSize: 24, fontWeight: '600', color: C.text }}>{k}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  card: { borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: C.border },
  btn: { borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', marginVertical: 4 },
  btnSmall: { paddingVertical: 8, paddingHorizontal: 12 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 12, fontSize: 16, textAlign: 'right', color: C.text },
  chip: { borderWidth: 1, borderColor: C.border, borderRadius: 20, paddingVertical: 6, paddingHorizontal: 12, backgroundColor: '#fff' },
  key: { width: '28%', height: 60, borderRadius: 14, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
});

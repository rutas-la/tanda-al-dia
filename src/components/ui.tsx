import React, { useRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';

export const colors = {
  bg: '#F7F5FB',
  card: '#FFFFFF',
  ink: '#1B1530',
  muted: '#5F5876',
  line: '#E2DCEE',
  primary: '#5B21B6',
  primaryDark: '#4C1D95',
  primarySoft: '#EDE7F8',
  accent: '#F59E0B',
  danger: '#C62828',
  dangerBg: '#FDECEC',
  ok: '#167A3E',
  okBg: '#E7F6EC',
  warn: '#B45309',
  warnBg: '#FEF3C7',
  whatsapp: '#167A3E',
  placeholder: '#6B7280',
};

export function Screen({ children, style }: { children?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flex: 1, backgroundColor: colors.bg }, style]}>{children}</View>;
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

type BtnKind = 'primary' | 'secondary' | 'danger' | 'whatsapp' | 'ghost' | 'dangerGhost';

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  loading,
  style,
  testID,
  icon,
  compact,
}: {
  title: string;
  onPress: () => void | Promise<unknown>;
  kind?: BtnKind;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  icon?: string;
  compact?: boolean;
}) {
  const bg = { primary: colors.primary, secondary: colors.primarySoft, danger: colors.danger, whatsapp: colors.whatsapp, ghost: 'transparent', dangerGhost: 'transparent' }[kind];
  const fg = kind === 'secondary' ? colors.primaryDark : kind === 'ghost' ? colors.primary : kind === 'dangerGhost' ? colors.danger : '#fff';
  // Ignores a second tap while the first one is still being handled (prevents duplicate payments)
  const running = useRef(false);
  const handle = async () => {
    if (running.current) return;
    running.current = true;
    try {
      await onPress();
    } finally {
      running.current = false;
    }
  };
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!(disabled || loading) }}
      disabled={disabled || loading}
      onPress={handle}
      style={({ pressed }) => [s.btn, compact && { paddingHorizontal: 4 }, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 }, style]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Text style={[s.btnText, { color: fg }, compact && { fontSize: 14 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {icon ? `${icon}  ` : ''}
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function Field({ label, error, hint, ...props }: TextInputProps & { label: string; error?: string | null; hint?: string }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.placeholder}
        accessibilityLabel={label}
        {...props}
        style={[s.input, error ? { borderColor: colors.danger } : null, props.multiline ? { minHeight: 80, textAlignVertical: 'top' } : null, props.style]}
      />
      {error ? <Text style={s.error}>{error}</Text> : hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Chip({ label, active, onPress, testID }: { label: string; active?: boolean; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      style={[s.chip, active && { backgroundColor: colors.ink, borderColor: colors.ink }]}
    >
      <Text style={[s.chipText, active && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

export function Badge({ text, tone }: { text: string; tone: 'danger' | 'ok' | 'warn' | 'muted' }) {
  const map = {
    danger: [colors.dangerBg, colors.danger],
    ok: [colors.okBg, colors.ok],
    warn: [colors.warnBg, colors.warn],
    muted: ['#F1F1F1', colors.muted],
  } as const;
  return (
    <View style={[s.badge, { backgroundColor: map[tone][0] }]}>
      <Text style={{ color: map[tone][1], fontSize: 12, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

export function Empty({ title, text, icon = '💰' }: { title: string; text: string; icon?: string }) {
  return (
    <View style={{ alignItems: 'center', padding: 32 }}>
      <Text style={{ fontSize: 40 }}>{icon}</Text>
      <Text style={{ fontSize: 17, fontWeight: '700', color: colors.ink, marginTop: 8 }}>{title}</Text>
      <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 6 }}>{text}</Text>
    </View>
  );
}

export function Segmented<T extends string>({ options, value, onChange, testIDPrefix }: { options: { key: T; label: string }[]; value: T; onChange: (v: T) => void; testIDPrefix?: string }) {
  return (
    <View style={s.seg} accessibilityRole="tablist">
      {options.map((o) => (
        <Pressable
          key={o.key}
          testID={testIDPrefix ? `${testIDPrefix}-${o.key}` : undefined}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === o.key }}
          onPress={() => onChange(o.key)}
          style={[s.segItem, value === o.key && s.segActive]}
        >
          <Text style={[s.segText, value === o.key && { color: colors.ink }]} numberOfLines={1}>
            {o.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <Text style={[s.h2, { marginTop: 22, marginBottom: 10 }]}>{children}</Text>;
}

export const s = StyleSheet.create({
  seg: { flexDirection: 'row', backgroundColor: '#E8E3F2', borderRadius: 12, padding: 3 },
  segItem: { flex: 1, paddingVertical: 9, alignItems: 'center', borderRadius: 10 },
  segActive: { backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  segText: { fontWeight: '700', color: colors.muted, fontSize: 14 },
  card: { backgroundColor: colors.card, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: colors.line },
  btn: { borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', minHeight: 50 },
  btnText: { fontSize: 16, fontWeight: '700' },
  label: { fontSize: 14, fontWeight: '600', color: colors.ink, marginBottom: 6 },
  input: {
    backgroundColor: '#fff', borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12,
    fontSize: 16, color: colors.ink,
  },
  error: { color: colors.danger, marginTop: 4, fontSize: 13 },
  hint: { color: colors.muted, marginTop: 4, fontSize: 13 },
  chip: { borderWidth: 1, borderColor: colors.line, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: '#fff', marginRight: 8, marginBottom: 8 },
  chipText: { color: colors.ink, fontWeight: '600', fontSize: 13 },
  badge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
  h1: { fontSize: 22, fontWeight: '800', color: colors.ink },
  h2: { fontSize: 17, fontWeight: '700', color: colors.ink },
  muted: { color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center' },
});

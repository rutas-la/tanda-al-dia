import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import React from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { addDays, formatDateHuman, isValidISODate, isValidTime } from '../domain/dates';
import { Chip, colors, Field, s } from './ui';

const ANDROID = Platform.OS === 'android';

function toLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

function fromLocalDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function PickerBox({ label, text, onPress, testID, error }: { label: string; text: string; onPress: () => void; testID?: string; error?: string | null }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={s.label}>{label}</Text>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${text}. Toca para cambiar`}
        onPress={onPress}
        style={[s.input, { flexDirection: 'row', alignItems: 'center', minHeight: 48 }, error ? { borderColor: colors.danger } : null]}
      >
        <Text style={{ fontSize: 16, color: colors.ink, flex: 1 }}>{text}</Text>
        <Text style={{ fontSize: 18 }}>📅</Text>
      </Pressable>
      {error ? <Text style={s.error}>{error}</Text> : null}
    </View>
  );
}

/** Date input: the system calendar on Android, typed AAAA-MM-DD elsewhere (web demo), plus quick chips. */
export function DateField({
  label,
  value,
  onChange,
  base,
  quick = [0, 7, 15, 30],
  error,
  testID,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  base: string;
  quick?: number[];
  error?: string | null;
  testID?: string;
}) {
  const valid = isValidISODate(value);
  return (
    <View>
      {ANDROID ? (
        <PickerBox
          testID={testID}
          label={label}
          error={error}
          text={valid ? formatDateHuman(value) : 'Elegir fecha'}
          onPress={() =>
            DateTimePickerAndroid.open({
              mode: 'date',
              value: valid ? toLocalDate(value) : toLocalDate(base),
              onValueChange: (_e, d) => d && onChange(fromLocalDate(d)),
            })
          }
        />
      ) : (
        <Field
          testID={testID}
          label={label}
          value={value}
          onChangeText={onChange}
          placeholder="AAAA-MM-DD"
          keyboardType="numbers-and-punctuation"
          maxLength={10}
          error={error ?? (value && !valid ? 'Usa el formato AAAA-MM-DD' : null)}
          hint={valid ? formatDateHuman(value) : undefined}
        />
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: -6, marginBottom: 8 }}>
        {quick.map((d) => {
          const v = addDays(base, d);
          const text = d === 0 ? 'Hoy' : d === -1 ? 'Ayer' : d === 1 ? 'Mañana' : d < 0 ? `Hace ${-d} días` : `+${d} días`;
          return <Chip key={d} label={text} active={v === value} onPress={() => onChange(v)} />;
        })}
      </View>
    </View>
  );
}

/** Time input "HH:MM": the system clock on Android, typed elsewhere. Empty = no time. */
export function TimeField({ label, value, onChange, testID }: { label: string; value: string; onChange: (v: string) => void; testID?: string }) {
  if (!ANDROID)
    return <Field testID={testID} label={label} value={value} onChangeText={onChange} placeholder="18:30" keyboardType="numbers-and-punctuation" maxLength={5} />;
  const [h, m] = isValidTime(value) ? value.split(':').map(Number) : [18, 0];
  return (
    <View>
      <PickerBox
        testID={testID}
        label={label}
        text={isValidTime(value) ? `${value} h` : 'Sin hora'}
        onPress={() =>
          DateTimePickerAndroid.open({
            mode: 'time',
            is24Hour: true,
            value: new Date(2000, 0, 1, h, m),
            onValueChange: (_e, d) => d && onChange(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`),
          })
        }
      />
      {value ? (
        <Pressable accessibilityRole="button" onPress={() => onChange('')} style={{ marginTop: -8, marginBottom: 10 }}>
          <Text style={{ color: colors.primary, fontWeight: '600' }}>Quitar hora</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

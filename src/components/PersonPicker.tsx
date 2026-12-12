import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { MemberRef } from '../data/repo';
import { Person } from '../domain/types';
import { Button, Chip, Field, s } from './ui';

/** Choose an existing contact or type a new one. */
export function PersonPicker({ people, exclude = [], onPick, cta, busy }: { people: Person[]; exclude?: string[]; onPick: (ref: MemberRef) => void; cta: string; busy?: boolean }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const list = people.filter((p) => !exclude.includes(p.id));
  return (
    <View>
      {list.length ? (
        <>
          <Text style={s.label}>De tus contactos</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
            {list.slice(0, 40).map((p) => (
              <Chip key={p.id} testID={`pick-${p.name}`} label={p.name} onPress={() => onPick({ personId: p.id })} />
            ))}
          </View>
          <Text style={[s.label, { marginTop: 4 }]}>O alguien nuevo</Text>
        </>
      ) : null}
      <Field testID="new-person-name" label="Nombre" value={name} onChangeText={(v) => (setName(v), setError(null))} maxLength={60} error={error} />
      <Field testID="new-person-phone" label="WhatsApp (opcional)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={30} />
      <Button
        testID="pick-new"
        title={cta}
        loading={busy}
        onPress={() => {
          if (!name.trim()) return setError('Escribe el nombre');
          onPick({ name, phone });
        }}
      />
    </View>
  );
}

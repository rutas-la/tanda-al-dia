import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors } from '../components/ui';
import { AppProvider } from '../state/AppContext';

export const unstable_settings = { anchor: 'index' };

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.bg },
            headerShadowVisible: false,
            headerTintColor: colors.ink,
            headerTitleStyle: { fontWeight: '700' },
            contentStyle: { backgroundColor: colors.bg },
          }}
        >
          <Stack.Screen name="index" options={{ title: 'Tanda al Día' }} />
          <Stack.Screen name="onboarding" options={{ title: 'Tanda al Día', headerBackVisible: false }} />
          <Stack.Screen name="tanda/new" options={{ title: 'Nueva tanda', presentation: 'modal' }} />
          <Stack.Screen name="tanda/[id]/index" options={{ title: 'Tanda' }} />
          <Stack.Screen name="tanda/[id]/edit" options={{ title: 'Ajustes de la tanda', presentation: 'modal' }} />
          <Stack.Screen name="tanda/[id]/pay" options={{ title: 'Registrar aporte', presentation: 'modal' }} />
          <Stack.Screen name="tanda/[id]/payout" options={{ title: 'Entregar pozo', presentation: 'modal' }} />
          <Stack.Screen name="tanda/[id]/slot" options={{ title: 'Número' }} />
          <Stack.Screen name="tanda/[id]/add-slot" options={{ title: 'Agregar número', presentation: 'modal' }} />
          <Stack.Screen name="tanda/[id]/remind" options={{ title: 'Mensaje por WhatsApp', presentation: 'modal' }} />
          <Stack.Screen name="tanda/[id]/remind-all" options={{ title: 'Recordar a atrasados' }} />
          <Stack.Screen name="tanda/[id]/share" options={{ title: 'Mensaje para el grupo', presentation: 'modal' }} />
          <Stack.Screen name="people" options={{ title: 'Participantes' }} />
          <Stack.Screen name="person/[id]" options={{ title: 'Participante' }} />
          <Stack.Screen name="settings" options={{ title: 'Ajustes' }} />
          <Stack.Screen name="paywall" options={{ title: 'Tanda al Día Pro', presentation: 'modal' }} />
        </Stack>
      </AppProvider>
    </SafeAreaProvider>
  );
}

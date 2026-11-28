import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { colors } from '../ui/theme';

export default function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerTintColor: colors.primary,
          headerTitleStyle: { color: colors.text },
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="index" options={{ title: '명함' }} />
        <Stack.Screen name="card/[id]" options={{ title: '명함 정보' }} />
      </Stack>
    </>
  );
}

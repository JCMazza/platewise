import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'react-native';
import { useSettings } from '@/data/queries';
import { useColors } from '@/ui/theme';

export function AppNavigator() {
  const colors = useColors();
  const isDark = useColorScheme() === 'dark';
  const isAdult = useSettings().ageGate === 'adult';
  const base = isDark ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: { ...base.colors, primary: colors.primary, background: colors.background, card: colors.background, text: colors.text, border: colors.border },
  };

  return (
    <ThemeProvider value={theme}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerTransparent: false, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Protected guard={!isAdult}>
          <Stack.Screen name="welcome" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={isAdult}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Diary' }} />
          <Stack.Screen name="add" options={{ title: 'Log food' }} />
          <Stack.Screen name="capture" options={{ title: 'Photo or video' }} />
          <Stack.Screen name="describe" options={{ title: 'Describe it' }} />
          <Stack.Screen name="barcode" options={{ title: 'Scan a barcode' }} />
          <Stack.Screen name="search" options={{ title: 'Search foods' }} />
          <Stack.Screen name="quick-add" options={{ title: 'Enter it yourself' }} />
          <Stack.Screen name="review" options={{ title: 'Check your meal' }} />
          <Stack.Screen name="consent" options={{ title: 'AI analysis' }} />
          <Stack.Screen name="target" options={{ title: 'Daily target' }} />
          <Stack.Screen name="about" options={{ title: 'About' }} />
          <Stack.Screen name="handle-share" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}

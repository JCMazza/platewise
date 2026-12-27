import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSettings } from '@/data/queries';
import { DiaryDayProvider } from '@/features/diary/diary-day';
import { DialogProvider } from '@/ui/dialog';
import { cameraColors, fonts, useColors, useIsDark } from '@/ui/theme';

/** How far the title of a screen may grow with the text size of the phone. It still fits beside the arrow back on a phone of 320 points. */
const TITLE_LIMIT = 1.4;
/** The same for the one title that is longer than all the others. */
const LONG_TITLE_LIMIT = 1.3;

export function AppNavigator() {
  const colors = useColors();
  const isDark = useIsDark();
  const { fontScale } = useWindowDimensions();
  const isAdult = useSettings().ageGate === 'adult';
  const base = isDark ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: { ...base.colors, primary: colors.primary, background: colors.background, card: colors.background, text: colors.text, border: colors.border },
  };
  // Android enlarges the title and cuts off what does not fit. An iPhone draws it in the same size whatever the text size is.
  const titleStyle = (limit: number) => {
    const titleScale = process.env.EXPO_OS === 'android' ? Math.min(1, limit / fontScale) : 1;
    return { fontFamily: fonts.semibold, fontSize: 17 * titleScale };
  };
  const headerTitleStyle = titleStyle(TITLE_LIMIT);

  // While a screen opens or closes, Android shows the window behind the app for a few frames. That window has the grey of
  // the system theme until it is painted like the page. If that fails it stays grey, which is no reason to stop anything.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => undefined);
  }, [colors.background]);

  return (
    <ThemeProvider value={theme}>
      <StatusBar style="auto" />
      {/* Around the screens, so each of them can ask a question in a dialog. */}
      <DialogProvider>
        {/* Around the screens as well: the one that saves a meal sets the day the diary then shows. */}
        <DiaryDayProvider hasDiary={isAdult}>
          <Stack
            screenOptions={{
              headerTransparent: false,
              headerShadowVisible: false,
              headerBackButtonDisplayMode: 'minimal',
              headerTitleAlign: 'center',
              headerTintColor: colors.text,
              headerStyle: { backgroundColor: colors.background },
              headerTitleStyle,
              contentStyle: { backgroundColor: colors.background },
              animation: process.env.EXPO_OS === 'android' ? 'slide_from_right' : 'default',
            }}>
            <Stack.Protected guard={!isAdult}>
              <Stack.Screen name="welcome" options={{ headerShown: false }} />
            </Stack.Protected>
            {/* Before the age question every app route shows the welcome screen instead. Without the
                explicit target the router falls back to the first open route by file name, which is
                the privacy screen. */}
            <Stack.Protected guard={isAdult} redirectTo={{ name: 'welcome' }}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Diary' }} />
              <Stack.Screen name="add" options={{ title: 'Log food' }} />
              <Stack.Screen
                name="capture"
                options={{
                  title: 'Photo or video',
                  headerTintColor: cameraColors.text,
                  headerStyle: { backgroundColor: cameraColors.background },
                  headerTitleStyle: { ...headerTitleStyle, color: cameraColors.text },
                  contentStyle: { backgroundColor: cameraColors.background },
                  // An iPhone asks the screen on top for this. On Android the screen says so itself, and setting it for one would change them all.
                  statusBarStyle: process.env.EXPO_OS === 'ios' ? 'light' : undefined,
                }}
              />
              <Stack.Screen name="describe" options={{ title: 'Describe it' }} />
              <Stack.Screen name="barcode" options={{ title: 'Scan a barcode' }} />
              <Stack.Screen name="search" options={{ title: 'Search foods' }} />
              <Stack.Screen name="quick-add" options={{ title: 'Enter it yourself' }} />
              <Stack.Screen name="review" options={{ title: 'Check your meal' }} />
              <Stack.Screen name="consent" options={{ title: 'AI analysis' }} />
              <Stack.Screen name="target" options={{ title: 'Daily target' }} />
              <Stack.Screen name="about" options={{ title: 'How it works' }} />
              <Stack.Screen name="licenses" options={{ title: 'Open-source licenses', headerTitleStyle: titleStyle(LONG_TITLE_LIMIT) }} />
              {/* The phone has just moved the whole app into view, and the next screen follows at once. Two movements are enough. */}
              <Stack.Screen name="handle-share" options={{ headerShown: false, animation: 'none' }} />
            </Stack.Protected>
            {/* Open before the age question too: the welcome screen links to it. */}
            <Stack.Screen name="privacy" options={{ title: 'Privacy' }} />
          </Stack>
        </DiaryDayProvider>
      </DialogProvider>
    </ThemeProvider>
  );
}

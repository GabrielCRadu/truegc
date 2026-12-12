import { Anton_400Regular } from "@expo-google-fonts/anton";
import { BricolageGrotesque_600SemiBold, BricolageGrotesque_700Bold } from "@expo-google-fonts/bricolage-grotesque";
import {
  InstrumentSans_400Regular,
  InstrumentSans_500Medium,
  InstrumentSans_600SemiBold,
} from "@expo-google-fonts/instrument-sans";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AccentProvider } from "../accent";
import { PersonProvider } from "../person";
import { colors } from "../theme";

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Anton_400Regular,
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_700Bold,
    InstrumentSans_400Regular,
    InstrumentSans_500Medium,
    InstrumentSans_600SemiBold,
  });
  // On font failure fall back to system fonts rather than a blank app.
  if (!loaded && !error) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  return (
    <SafeAreaProvider>
      <AccentProvider>
      <PersonProvider>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="welcome" options={{ animation: "fade" }} />
          <Stack.Screen name="settings" />
          <Stack.Screen name="camera" options={{ presentation: "fullScreenModal", animation: "fade" }} />
          <Stack.Screen name="send" options={{ presentation: "fullScreenModal", gestureEnabled: false }} />
        </Stack>
      </PersonProvider>
      </AccentProvider>
    </SafeAreaProvider>
  );
}

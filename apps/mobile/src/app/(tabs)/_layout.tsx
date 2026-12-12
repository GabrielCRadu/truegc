import Feather from "@expo/vector-icons/Feather";
import { Redirect, Tabs } from "expo-router";
import { usePerson } from "../../person";
import { colors, fonts } from "../../theme";
import { t } from "../../i18n";
import { useAccent } from "../../accent";

export default function TabsLayout() {
  const A = useAccent();
  const { person, ready, hasConsent } = usePerson();
  if (!ready) return null;
  // No person, or terms not accepted (for this version): welcome / future auth screen.
  if (!person || !hasConsent(person.id)) return <Redirect href="/welcome" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarStyle: { backgroundColor: colors.bg, borderTopWidth: 0, elevation: 0 },
        tabBarActiveTintColor: A.accent,
        tabBarInactiveTintColor: "#5A5A63",
        tabBarLabelStyle: { fontFamily: fonts.bodyMedium, fontSize: 12 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t.tabs.feed, tabBarIcon: ({ color }) => <Feather name="play-circle" size={22} color={color as string} /> }}
      />
      <Tabs.Screen
        name="quests"
        options={{ title: t.tabs.quests, tabBarIcon: ({ color }) => <Feather name="flag" size={22} color={color as string} /> }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: t.tabs.profile, tabBarIcon: ({ color }) => <Feather name="user" size={22} color={color as string} /> }}
      />
    </Tabs>
  );
}

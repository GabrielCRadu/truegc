import Feather from "@expo/vector-icons/Feather";
import { Redirect, Tabs } from "expo-router";
import { usePerson } from "../../person";
import { colors, fonts } from "../../theme";

export default function TabsLayout() {
  const { person, ready } = usePerson();
  if (!ready) return null;
  if (!person) return <Redirect href="/who" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarStyle: { backgroundColor: colors.bg, borderTopWidth: 0, elevation: 0 },
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: "#5A5A63",
        tabBarLabelStyle: { fontFamily: fonts.bodyMedium, fontSize: 12 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: "Feed", tabBarIcon: ({ color }) => <Feather name="play-circle" size={22} color={color as string} /> }}
      />
      <Tabs.Screen
        name="quests"
        options={{ title: "Quests", tabBarIcon: ({ color }) => <Feather name="flag" size={22} color={color as string} /> }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: "Profile", tabBarIcon: ({ color }) => <Feather name="user" size={22} color={color as string} /> }}
      />
    </Tabs>
  );
}

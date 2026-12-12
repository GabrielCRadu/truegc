import { Redirect, Tabs } from "expo-router";
import { usePerson } from "../../person";
import { colors } from "../../theme";
import { t } from "../../i18n";
import { TabBar } from "../../components/TabBar";

export default function TabsLayout() {
  const { person, ready, hasConsent } = usePerson();
  if (!ready) return null;
  // No person, or terms not accepted (for this version): welcome / future auth screen.
  if (!person || !hasConsent(person.id)) return <Redirect href="/welcome" />;

  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t.tabs.feed }}
      />
      <Tabs.Screen
        name="quests"
        options={{ title: t.tabs.quests }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: t.tabs.profile }}
      />
    </Tabs>
  );
}

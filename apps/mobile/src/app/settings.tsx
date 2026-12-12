import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { THEMES, useThemeChoice } from "../accent";
import { Poster } from "../components/Poster";
import { Title } from "../components/ui";
import { LANG, t } from "../i18n";
import { colors, fonts } from "../theme";

export default function Settings() {
  const { theme, setTheme } = useThemeChoice();
  return (
    <SafeAreaView style={s.root}>
      <View style={s.top}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={s.back}>
          <Feather name="arrow-left" size={22} color={colors.text} />
        </Pressable>
        <Text style={s.page}>{t.settings.title}</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }}>
        <Poster seed="settings-preview" title={theme.name[LANG]} kicker={t.settings.theme} height={150} titleSize={36} />
        {THEMES.map((th) => {
          const on = th.id === theme.id;
          return (
            <Pressable
              key={th.id}
              onPress={() => setTheme(th.id)}
              style={({ pressed }) => [s.row, on && { borderColor: th.accent }, pressed && { opacity: 0.8 }]}
            >
              <View style={[s.swatch, { backgroundColor: th.accent }]} />
              <Text style={s.name}>{th.name[LANG]}</Text>
              {on && <Feather name="check" size={20} color={th.accent} />}
            </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  page: { fontFamily: fonts.display, fontSize: 40, lineHeight: 46, color: colors.text, textTransform: "uppercase" },
  top: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 20, paddingTop: 12 },
  back: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    backgroundColor: colors.card,
    borderRadius: 22,
    padding: 16,
    borderWidth: 2,
    borderColor: "transparent",
  },
  swatch: { width: 36, height: 36, borderRadius: 18 },
  name: { flex: 1, fontFamily: fonts.headingMedium, fontSize: 19, color: colors.text },
});

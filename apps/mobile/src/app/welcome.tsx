// Sign-in: name, email and agreement to the terms, then the code from the
// email. One account per phone. No account without agreeing to the terms
// (their text comes from the database).
import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Image, Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, ApiError } from "../api";
import { Button, ErrorView, H, Loading } from "../components/ui";
import { t } from "../i18n";
import { usePerson } from "../person";
import { colors, RADIUS, SHADOW, TOUCH, type } from "../theme";

export default function Welcome() {
  const { person, choose, giveConsent, terms, termsFailed, loadTerms } = usePerson();
  const [step, setStep] = useState<"form" | "code">("form");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [nudge, setNudge] = useState(false);
  const [typing, setTyping] = useState(false);

  // With the keyboard up there is only room for the fields and the button.
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => setTyping(true));
    const hidden = Keyboard.addListener("keyboardDidHide", () => setTyping(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  if (!terms) return termsFailed ? <ErrorView message={t.common.network} onRetry={loadTerms} /> : <Loading />;

  // Signed in already: only the newer terms need a new agreement.
  const returning = !!person;

  const run = async (work: () => Promise<void>, codeError = t.welcome.mailFailed) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      if (!(e instanceof ApiError)) setError(t.common.network);
      else if (e.status === 429) setError(t.welcome.tooMany);
      else if (e.status === 409) {
        // The terms changed while this screen was open.
        setAgreed(false);
        setStep("form");
        loadTerms();
      } else setError(codeError);
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () => {
    if (busy) return;
    if (!name.trim()) return setError(t.welcome.badName);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError(t.welcome.badEmail);
    if (!agreed) return setNudge(true);
    run(async () => {
      await api.sendCode(email.trim());
      setCode("");
      setStep("code");
    });
  };

  const enter = () => {
    if (busy) return;
    run(async () => {
      const user = await api.verifyCode({ email: email.trim(), code: code.trim(), name: name.trim(), termsVersion: terms.version });
      await giveConsent(user.id);
      await choose(user);
      router.replace("/quests");
    }, t.welcome.badCode);
  };

  const agreeAgain = () => {
    if (busy || !person) return;
    if (!agreed) return setNudge(true);
    run(async () => {
      await api.consent(person.id, terms.version);
      await giveConsent(person.id);
      router.replace("/quests");
    }, t.common.network);
  };

  const errorLine = !!error && (
    <View style={s.error} accessibilityLiveRegion="polite">
      <Feather name="alert-circle" size={18} color={colors.text} />
      <Text style={[type.caption, { color: colors.text, flex: 1 }]}>{error}</Text>
    </View>
  );

  if (step === "code") {
    return (
      <SafeAreaView style={s.root}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
            <H level="display">{t.welcome.codeTitle}</H>
            <Text style={[type.bodyStrong, { color: colors.muted }]}>{email.trim()}</Text>
            <TextInput
              style={[s.input, s.code]}
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, ""))}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              maxLength={10}
              autoFocus
              accessibilityLabel={t.welcome.code}
              onSubmitEditing={enter}
            />
            {errorLine}
            <Button label={busy ? t.welcome.busy : t.welcome.continue} icon="arrow-right" onPress={enter} disabled={busy || code.length < 6} />
            <Button label={t.welcome.resend} kind="secondary" onPress={() => run(() => api.sendCode(email.trim()).then(() => setCode("")))} disabled={busy} />
            <Button
              label={t.welcome.changeEmail}
              kind="secondary"
              onPress={() => {
                setError("");
                setStep("form");
              }}
            />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.root}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {/* One screen, no page scroll: only the terms scroll, the button stays in sight. */}
        <View style={s.form}>
          {!typing && (
            <View style={s.poster}>
              <Image source={require("../../assets/logo-lockup.png")} style={s.logo} resizeMode="contain" accessibilityRole="header" accessibilityLabel="trueGC" />
            </View>
          )}

          {!returning && (
            <View style={{ gap: 10 }}>
              <Field label={t.welcome.name} value={name} onChangeText={setName} autoComplete="name" autoCapitalize="words" maxLength={60} />
              <Field label={t.welcome.email} value={email} onChangeText={setEmail} autoComplete="email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
            </View>
          )}

          <View style={s.terms}>
            {!typing && (
              <ScrollView persistentScrollbar contentContainerStyle={s.termsText}>
                <H level="headline">{terms.title}</H>
                {terms.points.map((p, i) => (
                  <View key={i} style={{ flexDirection: "row", gap: 10 }}>
                    <View style={s.bullet} />
                    <Text style={s.point}>{p}</Text>
                  </View>
                ))}
              </ScrollView>
            )}
          </View>

          <Pressable
            onPress={() => setAgreed((a) => !a)}
            style={[s.check, nudge && !agreed && s.checkNudge]}
            accessibilityRole="checkbox"
            accessibilityLabel={terms.agree}
            accessibilityState={{ checked: agreed }}
          >
            <View style={[s.box, agreed && { backgroundColor: colors.accent }]}>
              {agreed && <Feather name="check" size={18} color={colors.onAccent} />}
            </View>
            <Text style={s.checkText}>{terms.agree}</Text>
          </Pressable>
          {errorLine}
          <Button
            label={busy ? t.welcome.busy : returning ? t.welcome.continue : t.welcome.sendCode}
            icon={returning ? "arrow-right" : "mail"}
            onPress={returning ? agreeAgain : sendCode}
            disabled={busy}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({ label, ...input }: { label: string } & TextInputProps) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={[type.label, { color: colors.text }]}>{label}</Text>
      <TextInput style={s.input} accessibilityLabel={label} placeholderTextColor={colors.muted} {...input} />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, gap: 20 },
  form: { flex: 1, padding: 20, gap: 14 },
  poster: { backgroundColor: colors.accent, alignItems: "center", borderRadius: RADIUS.pill, paddingHorizontal: 24, paddingVertical: 16 },
  // The lockup file is 1371 x 284.
  logo: { width: 212, height: 44 },
  input: { ...type.body, fontSize: 18, color: colors.text, backgroundColor: colors.surface, borderRadius: RADIUS.small, paddingHorizontal: 16, minHeight: 56, boxShadow: SHADOW },
  code: { ...type.display, textAlign: "center", letterSpacing: 8, minHeight: 72 },
  // Takes what is left of the screen and no more.
  terms: { flex: 1, minHeight: 0, backgroundColor: colors.surface, borderRadius: RADIUS.block, overflow: "hidden", boxShadow: SHADOW },
  termsText: { padding: 16, gap: 10 },
  bullet: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginTop: 9 },
  point: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.text, flex: 1 },
  error: { flexDirection: "row", gap: 8, alignItems: "center" },
  check: { flexDirection: "row", gap: 12, alignItems: "center", minHeight: TOUCH },
  checkNudge: { borderWidth: 2, borderColor: colors.accent, borderRadius: RADIUS.small, padding: 10 },
  box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: colors.accent, alignItems: "center", justifyContent: "center" },
  checkText: { ...type.caption, fontSize: 14, lineHeight: 19, color: colors.text, flex: 1 },
});

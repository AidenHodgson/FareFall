import { useState } from "react";
import { TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api } from "@/lib/api";
import { Btn, Field, Glass, Muted, Screen, T, Title } from "@/lib/glass";
import { signIn } from "@/lib/session";
import { c, font } from "@/lib/theme";

export default function SignIn() {
  const params = useLocalSearchParams<{ email?: string; sent?: string }>();
  const [email, setEmail] = useState(params.email || "");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(params.sent === "1");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(params.sent === "1" ? "Your code is on its way. It usually lands in a few seconds." : "");
  const send = async () => {
    if (!email.includes("@")) return setNote("Enter the email you signed up with.");
    setBusy(true); await api.sendCode(email.trim()).catch(() => null); setBusy(false);
    setSent(true); setNote("If that email has an account, a 6 digit code is on its way.");
  };
  const verify = async () => {
    setBusy(true);
    try { const r = await api.verify(email.trim(), code); await signIn(r.token); router.replace("/"); }
    catch (e) { setNote((e as Error).message); }
    setBusy(false);
  };
  return (
    <Screen back="Back" tabs={false}>
      <View style={{ height: 40 }} />
      <Title style={{ fontSize: 32, lineHeight: 38 }}>{sent ? "Check your email" : "Sign in"}</Title>
      <T style={{ color: c.soft }}>{sent ? `Enter the 6 digit code we sent to ${email}.` : "No password. We email you a 6 digit code."}</T>
      <Glass style={{ gap: 12, padding: 18 }}>
        {!sent ? <>
          <Field value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" />
          <Btn title="Email me a code" busy={busy} onPress={send} />
        </> : <>
          <TextInput value={code} onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))} placeholder="123456" placeholderTextColor="#7f8f98" keyboardType="number-pad"
            textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6} autoFocus
            style={{ fontSize: 30, letterSpacing: 10, textAlign: "center", color: c.ink, fontFamily: font.bold, paddingVertical: 14, borderRadius: 14, backgroundColor: c.fill, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" }} />
          <Btn title="Sign in" busy={busy} onPress={verify} />
          <Btn ghost small title="Use a different email" onPress={() => { setSent(false); setCode(""); setNote(""); }} />
        </>}
        {note ? <Muted style={{ textAlign: "center" }}>{note}</Muted> : null}
      </Glass>
      {!sent ? <Btn ghost title="New here? Get started" onPress={() => router.replace("/setup")} /> : null}
    </Screen>
  );
}

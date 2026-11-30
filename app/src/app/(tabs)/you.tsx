import { useCallback, useEffect, useState } from "react";
import { Alert, ScrollView, Text, TextInput, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { BASE, api, clearToken, getToken, money, niceDate, setToken, type Me } from "@/lib/api";
import { turnOnPush } from "@/lib/push";
import { Button, Card, s } from "@/lib/ui";
import { useColors } from "@/lib/theme";

export default function You() {
  const c = useColors();
  const [me, setMe] = useState<Me | null>(null);
  const [token, setTok] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [note, setNote] = useState("");
  const load = useCallback(async () => {
    const t = await getToken();
    setTok(t);
    if (t) try { setMe(await api.me()); } catch { setMe(null); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!token || !me) {
    return (
      <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
        <Text style={[s.h1, { color: c.ink }]}>Sign in</Text>
        <Text style={{ color: c.muted, marginBottom: 12 }}>No passwords. We email you a 6-digit code.</Text>
        <TextInput style={[s.input, { borderColor: c.line, color: c.ink, backgroundColor: c.card }]} placeholder="you@example.com" placeholderTextColor={c.muted}
          autoCapitalize="none" keyboardType="email-address" autoComplete="email" value={email} onChangeText={setEmail} />
        {sent ? <TextInput style={[s.input, { borderColor: c.line, color: c.ink, backgroundColor: c.card, marginTop: 10, fontSize: 24, letterSpacing: 6, textAlign: "center" }]}
          placeholder="123456" placeholderTextColor={c.muted} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6} value={code} onChangeText={setCode} /> : null}
        {!sent ? <Button title="Email me a code" onPress={async () => { await api.sendCode(email.trim()).catch(() => null); setSent(true); setNote("If that email has an account, the code arrives in about a minute."); }} />
          : <Button title="Sign in" onPress={async () => {
              try { const r = await api.verify(email.trim(), code); await setToken(r.token); setNote(""); await load(); }
              catch (e) { setNote((e as Error).message); }
            }} />}
        {note ? <Text style={{ color: c.muted, marginTop: 10 }}>{note}</Text> : null}
        <Button ghost title="New here? Sign up free" onPress={() => WebBrowser.openBrowserAsync(`${BASE}/#signup`)} />
      </ScrollView>
    );
  }
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <Text style={[s.h1, { color: c.ink }]}>Hi {me.name}</Text>
      <Text style={{ color: c.muted }}>{me.alerts_on ? "Sale alerts are on." : "Sale alerts are paused."} Watching {me.routes.length} routes.</Text>
      <Button title="Get sale alerts on this phone" onPress={async () => setNote(await turnOnPush())} />
      {note ? <Text style={{ color: c.muted, marginTop: 8 }}>{note}</Text> : null}
      <Text style={[s.h2, { color: c.ink }]}>Booked trips</Text>
      {me.trips.length ? me.trips.map((t) => (
        <Card key={t.id}>
          <Text style={{ color: c.ink, fontWeight: "700" }}>{t.origin} to {t.destination}</Text>
          <Text style={{ color: c.muted }}>{niceDate(t.depart_date)} to {niceDate(t.return_date)} · paid {money(t.price_paid)}</Text>
          {t.last_price != null ? <Text style={{ color: t.last_price < t.price_paid ? c.sale : c.muted }}>Now {money(t.last_price)}</Text> : null}
        </Card>
      )) : <Text style={{ color: c.muted }}>Add a ticket you bought on the website and FareFall tells you if it gets cheaper.</Text>}
      <Text style={[s.h2, { color: c.ink }]}>Your routes</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {me.routes.map((r) => <Text key={r.id} style={[s.badge, { backgroundColor: c.soft, color: r.active ? c.ink : c.muted, marginTop: 0 }]}>{r.destination}</Text>)}
      </View>
      <Button ghost title="Edit routes, trips and settings" onPress={() => WebBrowser.openBrowserAsync(`${BASE}/u/${token}/trips`)} />
      <Button ghost title="Sign out" onPress={() => Alert.alert("Sign out?", "", [{ text: "Cancel" }, { text: "Sign out", style: "destructive", onPress: async () => { await clearToken(); setMe(null); setTok(null); } }])} />
    </ScrollView>
  );
}

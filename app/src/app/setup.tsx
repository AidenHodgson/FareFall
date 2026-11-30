import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { api, signUp } from "@/lib/api";
import { Btn, Field, Glass, Muted, Pill, Pills, Screen, T, Title } from "@/lib/glass";
import { c } from "@/lib/theme";

const HOMES: [string, string][] = [["ATL", "Atlanta"], ["CLT", "Charlotte"], ["BNA", "Nashville"], ["BHM", "Birmingham"], ["SAV", "Savannah"], ["JFK", "New York"], ["ORD", "Chicago"], ["DFW", "Dallas"]];
const VIBES: [string, string][] = [["beach", "Beach"], ["city", "Big city"], ["mountains", "Mountains"], ["snow", "Snow"], ["culture", "Food and culture"], ["nightlife", "Nightlife"]];
const SCHOOLS: [string, string][] = [["", "Not in school"], ["uga", "UGA"], ["georgia-southern", "Georgia Southern"], ["ksu", "Kennesaw State"], ["samford", "Samford"], ["vt", "Virginia Tech"]];

export default function Setup() {
  const [step, setStep] = useState(0);
  const [home, setHome] = useState("ATL");
  const [vibes, setVibes] = useState<string[]>(["beach", "city"]);
  const [school, setSchool] = useState("");
  const [digest, setDigest] = useState(true);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const steps = [
    { q: "Where do you fly from?", sub: "Your home airport. Seatdip can also check airports a short drive away." },
    { q: "What trips do you like?", sub: "Pick any. Seatdip starts you with places that fit." },
    { q: "In school?", sub: "Optional. Your breaks go on the calendar. Skip it if it doesn't apply." },
    { q: "Where should alerts go?", sub: "Sale emails go out the hour Seatdip finds them. You can turn on phone notifications after." },
  ];
  const finish = async () => {
    if (!name.trim() || !email.includes("@")) return setNote("Add your first name and email.");
    setBusy(true); setNote("");
    try {
      const r = await signUp({ flow: "start", name: name.trim(), email: email.trim(), origin: home, vibe: vibes, school, nearby_on: "1", ...(digest ? { digest: "1" } : {}) });
      if (!r.ok) { setNote(r.message); setBusy(false); return; }
      await api.sendCode(email.trim()).catch(() => null);
      router.replace({ pathname: "/signin", params: { email: email.trim(), sent: "1" } });
    } catch (e) { setNote((e as Error).message); }
    setBusy(false);
  };
  return (
    <Screen back={step ? undefined : "Back"} tabs={false}>
      <View style={{ flexDirection: "row", gap: 6, marginTop: 10 }}>{steps.map((_, i) => <View key={i} style={{ flex: 1, height: 5, borderRadius: 99, backgroundColor: i <= step ? c.sale : "rgba(255,255,255,0.12)" }} />)}</View>
      <Muted>Step {step + 1} of 4</Muted>
      <Title style={{ fontSize: 30, lineHeight: 36 }}>{steps[step].q}</Title>
      <T style={{ color: c.soft }}>{steps[step].sub}</T>
      {step === 0 ? <Pills>{HOMES.map(([k, n]) => <Pill key={k} label={n} on={home === k} onPress={() => setHome(k)} />)}</Pills> : null}
      {step === 1 ? <Pills>{VIBES.map(([k, n]) => <Pill key={k} label={n} on={vibes.includes(k)} onPress={() => setVibes(vibes.includes(k) ? vibes.filter((x) => x !== k) : [...vibes, k])} />)}</Pills> : null}
      {step === 2 ? <Pills>{SCHOOLS.map(([k, n]) => <Pill key={k} label={n} on={school === k} onPress={() => setSchool(k)} />)}</Pills> : null}
      {step === 3 ? <Glass style={{ gap: 10 }}>
        <Field label="First name" value={name} onChangeText={setName} autoCapitalize="words" />
        <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder="you@example.com" />
        <Pills><Pill small label="Check-in emails Sun and Wed" on={digest} onPress={() => setDigest(!digest)} /></Pills>
      </Glass> : null}
      {note ? <Muted>{note}</Muted> : null}
      <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
        {step ? <Btn ghost title="Back" onPress={() => setStep(step - 1)} /> : null}
        <Btn style={{ flex: 1 }} busy={busy} title={step === 3 ? "Finish" : step === 2 && !school ? "Skip" : "Continue"} onPress={() => (step < 3 ? setStep(step + 1) : finish())} />
      </View>
      <Muted style={{ textAlign: "center" }} onPress={() => router.replace("/signin")}>Already have an account? Sign in</Muted>
    </Screen>
  );
}

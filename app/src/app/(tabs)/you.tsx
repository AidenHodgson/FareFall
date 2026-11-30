import { useState } from "react";
import { Alert, View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { BASE, api, type Settings } from "@/lib/api";
import { B, Btn, Empty, Glass, H2, Muted, Pill, Pills, Row, Screen, Segment, T, Title, Toast, useLoad, useToast } from "@/lib/glass";
import { signOut, useSession } from "@/lib/session";
import { c, font } from "@/lib/theme";

type Draft = { home: string; nearby: string[]; savings: number; airlines: string[]; mode: "prefer" | "only"; school: string };
const fromSettings = (s: Settings): Draft => ({ home: s.home, nearby: s.nearby, savings: s.nearby_savings, airlines: s.airlines, mode: s.airline_mode, school: s.school || "" });
const same = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b);

export default function You() {
  const { signedIn, ready } = useSession();
  const toast = useToast();
  const { data: s, load } = useLoad(() => (signedIn ? api.settings() : Promise.resolve(null)), [signedIn]);
  const [edit, setD] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const d = edit ?? (s ? fromSettings(s) : null);
  if (ready && !signedIn) return (
    <Screen>
      <Title>You</Title>
      <Empty>Sign in to set your airport, airlines and alerts.</Empty>
      <Btn title="Sign in" onPress={() => router.push("/signin")} />
      <Btn ghost title="Get started" onPress={() => router.push("/setup")} />
      <Links />
    </Screen>
  );
  const dirty = !!(s && d && !same(fromSettings(s), d));
  const toggle = (k: "nearby" | "airlines", v: string) => d && setD({ ...d, [k]: d[k].includes(v) ? d[k].filter((x) => x !== v) : [...d[k], v] });
  const save = async () => {
    if (!s || !d) return;
    setBusy(true);
    const o = fromSettings(s);
    try {
      if (d.home !== o.home) await api.act("home", { origin: d.home });
      if (JSON.stringify([d.nearby, d.savings]) !== JSON.stringify([o.nearby, o.savings])) await api.act("nearby", { airport: d.nearby, savings: d.savings });
      if (JSON.stringify([d.airlines, d.mode]) !== JSON.stringify([o.airlines, o.mode])) await api.act("airlines", { airline: d.airlines, mode: d.mode });
      if (d.school !== o.school) await api.act("school", { school: d.school, breaks_only: s.breaks_only ? "1" : "" });
      toast.show("Changes saved");
      await load();
      setD(null);
    } catch (e) { toast.show((e as Error).message); }
    setBusy(false);
  };
  return (
    <View style={{ flex: 1 }}>
      <Screen load={load}>
        <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <View style={{ width: 52, height: 52, borderRadius: 99, backgroundColor: "#f0877b", alignItems: "center", justifyContent: "center" }}><B style={{ fontSize: 20 }}>{(s?.name || "?")[0]}</B></View>
          <View><Title style={{ fontSize: 24 }}>{s?.name || " "}</Title><Muted>{s?.email}</Muted></View>
        </View>
        {s && d ? <>
          <Glass>
            <H2>Where you fly from</H2>
            <Pills>{s.origins.map((o) => <Pill key={o.code} small label={o.city} on={d.home === o.code} onPress={() => setD({ ...d, home: o.code })} />)}</Pills>
            {s.nearby_options.length ? <>
              <Muted style={{ marginTop: 12, marginBottom: 6 }}>Also check, when it saves at least ${d.savings}</Muted>
              <Pills>{s.nearby_options.map((o) => <Pill key={o.code} small label={`${o.city} ${o.hours}h`} on={d.nearby.includes(o.code)} onPress={() => toggle("nearby", o.code)} />)}</Pills>
              <View style={{ marginTop: 8 }}><Pills>{s.savings_options.map((v) => <Pill key={v} small label={`$${v}+`} on={d.savings === v} onPress={() => setD({ ...d, savings: v })} />)}</Pills></View>
            </> : null}
          </Glass>
          <Glass>
            <H2>Airlines</H2>
            <Muted style={{ marginBottom: 8 }}>{"Pick the ones you'd fly, or none for any airline."}</Muted>
            <Pills>{s.airline_options.map((a) => <Pill key={a.code} small label={a.name} on={d.airlines.includes(a.code)} onPress={() => toggle("airlines", a.code)} />)}</Pills>
            <View style={{ marginTop: 10 }}><Segment value={d.mode} options={[["prefer", "Prefer these"], ["only", "Only these"]]} onChange={(mode) => setD({ ...d, mode })} /></View>
          </Glass>
          <Glass>
            <H2 right={<Muted>optional</Muted>}>School</H2>
            <Pills>{[{ key: "", name: "Not in school" }, ...s.schools].map((x) => <Pill key={x.key} small label={x.name} on={d.school === x.key} onPress={() => setD({ ...d, school: x.key })} />)}</Pills>
          </Glass>
        </> : <Empty>Loading...</Empty>}
        <Links signedIn />
        <Btn ghost title="Sign out" onPress={() => Alert.alert("Sign out?", "", [{ text: "Cancel" }, { text: "Sign out", style: "destructive", onPress: () => signOut() }])} />
      </Screen>
      {dirty ? <View style={{ position: "absolute", left: 16, right: 16, bottom: 104 }}>
        <Glass style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, paddingLeft: 16, paddingRight: 8, borderRadius: 99 }}>
          <T style={{ flex: 1, fontFamily: font.semi, fontSize: 14 }}>Unsaved changes</T>
          <Btn small ghost title="Discard" onPress={() => setD(null)} />
          <Btn small title="Save" busy={busy} onPress={save} />
        </Glass>
      </View> : null}
      <Toast text={toast.text} />
    </View>
  );
}

function Links({ signedIn }: { signedIn?: boolean }) {
  return (
    <Glass style={{ paddingVertical: 6 }}>
      {signedIn ? <Row first left={<B>Trips you booked</B>} right={<Muted>›</Muted>} onPress={() => router.push("/trips")} /> : null}
      <Row first={!signedIn} left={<B>Weekends</B>} right={<Muted>›</Muted>} onPress={() => router.push("/weekends")} />
      <Row left={<B>Trip finder</B>} right={<Muted>›</Muted>} onPress={() => router.push("/finder")} />
      <Row left={<B>Explore everything</B>} right={<Muted>›</Muted>} onPress={() => router.push("/explore")} />
      <Row left={<T style={{ color: c.muted }}>Use Seatdip in Claude</T>} right={<Muted>›</Muted>} onPress={() => WebBrowser.openBrowserAsync(`${BASE}/claude`)} />
      <Row left={<T style={{ color: c.muted }}>Privacy</T>} right={<Muted>›</Muted>} onPress={() => WebBrowser.openBrowserAsync(`${BASE}/privacy`)} />
    </Glass>
  );
}

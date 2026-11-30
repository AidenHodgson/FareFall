import { useEffect, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { api, money, shortDate, type FinderResult } from "@/lib/api";
import { B, Btn, Empty, Glass, Muted, Pill, Pills, Row, Screen, T, Title, useLoad } from "@/lib/glass";
import { useSession } from "@/lib/session";
import { c } from "@/lib/theme";

const BUDGETS = [300, 500, 700, 1000, 1500];

export default function Finder() {
  const { signedIn } = useSession();
  const opts = useLoad(() => api.finderOptions());
  const [vibes, setVibes] = useState<string[]>(["beach"]);
  const [whenPick, setWhen] = useState("");
  const [len, setLen] = useState("week");
  const [budget, setBudget] = useState(700);
  const [from, setFrom] = useState("ATL");
  const [res, setRes] = useState<{ label: string; results: FinderResult[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { if (signedIn) api.home().then((h) => setFrom(h.home)).catch(() => {}); }, [signedIn]);
  const when = whenPick || (opts.data ? opts.data.breaks[0]?.value || `m:${opts.data.months[1]}` : "");
  const search = async () => {
    setBusy(true); setErr("");
    const q = new URLSearchParams({ when, len, budget: String(budget), from });
    vibes.forEach((v) => q.append("vibe", v));
    try { setRes(await api.finder(q.toString())); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const o = opts.data;
  const months = (o?.months || []).slice(0, 6).map((m) => [`m:${m}`, new Date(m + "-15T12:00:00Z").toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })]);
  const breaks = (o?.breaks || []).slice(0, 6).map((b) => [b.value, `${b.school.replace("University of ", "")} ${b.name.toLowerCase()}`]);
  const priced = (res?.results || []).filter((r) => r.status === "real");
  return (
    <Screen back="Back" tabs={false}>
      <Title>Trip finder</Title>
      <Muted style={{ marginTop: -8 }}>Know the feel, not the place? Pick a vibe and dates. From {from}.</Muted>
      <Glass style={{ gap: 12 }}>
        <View><Muted style={{ marginBottom: 6 }}>What kind of place?</Muted>
          <Pills>{Object.entries(o?.vibes || {}).map(([k, n]) => <Pill key={k} small label={n.split(" ")[0]} on={vibes.includes(k)} onPress={() => setVibes(vibes.includes(k) ? vibes.filter((x) => x !== k) : [...vibes, k])} />)}</Pills></View>
        <View><Muted style={{ marginBottom: 6 }}>When?</Muted>
          <Pills>{[...breaks, ...months].map(([v, n]) => <Pill key={v} small label={n} on={when === v} onPress={() => setWhen(v)} />)}</Pills></View>
        <View><Muted style={{ marginBottom: 6 }}>How long?</Muted>
          <Pills>{Object.entries(o?.lengths || {}).map(([k, n]) => <Pill key={k} small label={n} on={len === k} onPress={() => setLen(k)} />)}</Pills></View>
        <View><Muted style={{ marginBottom: 6 }}>Budget for the flight</Muted>
          <Pills>{BUDGETS.map((b) => <Pill key={b} small label={`Under $${b}`} on={budget === b} onPress={() => setBudget(b)} />)}</Pills></View>
        <Btn title="Find trips" busy={busy} onPress={search} />
      </Glass>
      {err ? <Empty>{err}</Empty> : null}
      {res ? <>
        <B style={{ fontSize: 16, paddingHorizontal: 4 }}>{priced.length ? `${priced.length} priced for ${res.label}` : `Best matches for ${res.label}`}</B>
        {res.results.length ? <Glass style={{ paddingVertical: 6 }}>{res.results.slice(0, 12).map((r, i) => (
          <Row key={r.code} first={i === 0} onPress={r.status === "real" ? () => router.push(`/route/${from}-${r.code}`) : undefined}
            left={<View><B>{r.city}</B><Muted style={{ fontSize: 12 }}>{[r.vibes.join(", "), r.weather].filter(Boolean).join(" · ")}</Muted>
              {r.depart && r.return ? <T style={{ fontSize: 12, color: c.soft }}>{shortDate(r.depart)} to {shortDate(r.return)}</T> : null}</View>}
            right={r.price ? <B style={{ fontSize: 18, color: r.price <= budget ? c.sale : c.ink }}>{money(r.price)}</B>
              : <Muted style={{ fontSize: 12 }}>{r.rough ? `about ${money(r.rough)}` : "not priced yet"}</Muted>} />))}
        </Glass> : <Empty>Nothing matched. Try another vibe, a bigger budget or different dates.</Empty>}
        <Muted style={{ textAlign: "center", fontSize: 12 }}>Green prices are real round trips from the last 3 days.</Muted>
      </> : null}
    </Screen>
  );
}

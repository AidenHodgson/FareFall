import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { api, money, type Home } from "@/lib/api";
import { B, Glass, Muted, Pill, Row, Screen, T, Title, tap, useLoad } from "@/lib/glass";
import { useSession } from "@/lib/session";
import { c, font } from "@/lib/theme";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const addMonth = (m: string, n: number) => { const [y, mo] = m.split("-").map(Number); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };

export default function Calendar() {
  const { signedIn } = useSession();
  const today = new Date().toISOString().slice(0, 10);
  const [m, setM] = useState(today.slice(0, 7));
  const [from, setFrom] = useState("ATL");
  const [picked, setSel] = useState<string | null>(null);
  const [home, setHome] = useState<Home | null>(null);
  useEffect(() => { if (signedIn) api.home().then((h) => { setHome(h); setFrom(h.home); }).catch(() => {}); }, [signedIn]);
  const { data, load } = useLoad(() => api.calendar(from, m), [from, m]);
  const best = Object.fromEntries((data?.days || []).map((d) => [d.depart_date, d.price]));
  const prices = Object.values(best).sort((a, b) => a - b);
  const cheap = prices.length ? prices[Math.floor(prices.length / 3)] : 0;
  // Opens on the cheapest day of the month until a day is tapped
  const sel = picked && picked.startsWith(m) ? picked : Object.entries(best).filter(([d]) => d >= today).sort((a, b) => a[1] - b[1])[0]?.[0] || null;
  const day = useLoad(() => (sel ? api.day(from, sel) : Promise.resolve({ places: [] })), [sel, from]);
  const breaks = (home?.coming || []).filter((x) => x.end);
  const inBreak = (d: string) => breaks.some((b) => d >= b.date && d <= (b.end || b.date));
  const [y, mo] = m.split("-").map(Number);
  const lead = new Date(Date.UTC(y, mo - 1, 1)).getUTCDay(), len = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: len }, (_, i) => `${m}-${String(i + 1).padStart(2, "0")}`)];
  while (cells.length % 7) cells.push(null);
  return (
    <Screen load={load}>
      <Title>Calendar</Title>
      <Muted style={{ marginTop: -8 }}>Cheapest round trip leaving each day from {from}</Muted>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <B style={{ fontSize: 18 }}>{MONTHS[mo - 1]} {y}</B>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {m > today.slice(0, 7) ? <Pill small label="‹" onPress={() => setM(addMonth(m, -1))} /> : null}
          <Pill small label="›" onPress={() => setM(addMonth(m, 1))} />
        </View>
      </View>
      <Glass style={{ padding: 10 }}>
        <View style={{ flexDirection: "row" }}>{"SMTWTFS".split("").map((d, i) => <Muted key={i} style={{ flex: 1, textAlign: "center", fontSize: 11 }}>{d}</Muted>)}</View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 6 }}>
          {cells.map((d, i) => {
            const p = d ? best[d] : undefined, on = d === sel, past = d ? d < today : false;
            return (
              <View key={i} style={{ width: "14.2857%", padding: 2 }}>
                {d ? <Pressable onPress={() => { tap(); setSel(d); }} style={{ height: 50, borderRadius: 10, alignItems: "center", paddingTop: 4, opacity: past ? 0.35 : 1,
                  backgroundColor: on ? "rgba(255,255,255,0.18)" : inBreak(d) ? "rgba(159,227,196,0.10)" : "rgba(255,255,255,0.04)",
                  borderWidth: 1, borderColor: on ? c.ink : p && p <= cheap ? "rgba(159,227,196,0.45)" : "rgba(255,255,255,0.07)" }}>
                  <T style={{ fontSize: 11, fontFamily: font.bold }}>{Number(d.slice(8))}</T>
                  {p ? <T style={{ fontSize: 10, fontFamily: font.bold, color: p <= cheap ? c.sale : c.ink }}>${p}</T> : null}
                </Pressable> : null}
              </View>
            );
          })}
        </View>
        <Muted style={{ fontSize: 11, marginTop: 8 }}>Green is the cheapest third.{breaks.length ? " Shaded days are school breaks." : ""}</Muted>
      </Glass>
      {sel ? <Glass>
        <Muted style={{ fontSize: 12 }}>Leaving {from} · {day.data?.places.length ?? 0} places priced</Muted>
        <B style={{ fontSize: 18, marginBottom: 4 }}>{new Date(sel + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}</B>
        {(day.data?.places || []).slice(0, 8).map((x, i) => (
          <Row key={i} onPress={() => router.push(`/route/${from}-${x.destination}`)}
            left={<View><B>{x.city}</B><Muted style={{ fontSize: 12 }}>{x.airline || "Round trip"} · back {new Date(x.return_date + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}</Muted></View>}
            right={<B style={{ color: x.price <= cheap ? c.sale : c.ink }}>{money(x.price)}</B>} />
        ))}
        {day.data && !day.data.places.length ? <Muted>No fares checked for this day yet.</Muted> : null}
      </Glass> : null}
    </Screen>
  );
}

import { useMemo, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { api, ago, money, shortDate, nights, type Fare } from "@/lib/api";
import { B, Empty, Glass, Muted, Pill, Pills, Row, SaleCard, Screen, Segment, T, Title, useLoad } from "@/lib/glass";
import { useSession } from "@/lib/session";
import { c } from "@/lib/theme";

const REGIONS: [string, string][] = [["all", "All"], ["europe", "Europe"], ["asia", "Asia"], ["caribbean", "Caribbean"], ["latam", "Latin America"], ["canada", "Canada"], ["us", "U.S."]];

export default function Deals() {
  const { signedIn } = useSession();
  const [view, setView] = useState<"cards" | "list">("cards");
  const [region, setRegion] = useState("all");
  const [anywhere, setAnywhere] = useState(false);
  // Signed in: start from your home airport (from your routes). Otherwise every airport.
  const { data, load } = useLoad(async () => {
    const home = signedIn ? (await api.home().catch(() => null))?.home : undefined;
    const r = await api.deals(!anywhere && home ? home : undefined);
    return { ...r, home };
  }, [signedIn, anywhere]);
  const fares = useMemo(() => (data?.fares || []).filter((f) => region === "all" || f.region === region), [data, region]);
  const sales = fares.filter((f) => f.sale), close = fares.filter((f) => !f.sale && (f.pct_off || 0) >= 15);
  const shown = [...sales, ...close];
  const regions = REGIONS.filter(([k]) => k === "all" || (data?.fares || []).some((f) => f.region === k && (f.sale || (f.pct_off || 0) >= 15)));
  return (
    <Screen load={load}>
      <Title>Deals</Title>
      <Muted style={{ marginTop: -8 }}>{data?.home && !anywhere ? `From ${data.home}` : "From every airport"} · {sales.length} on sale, {close.length} close · updated {ago(data?.checked_at || null)}</Muted>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <View style={{ flex: 1 }}><Segment value={view} options={[["cards", "Cards"], ["list", "List"]]} onChange={setView} /></View>
        {data?.home ? <Pill small label={anywhere ? "Anywhere" : `From ${data.home}`} on={!anywhere} onPress={() => setAnywhere(!anywhere)} /> : null}
      </View>
      <Pills>{regions.map(([k, n]) => <Pill key={k} small label={n} on={region === k} onPress={() => setRegion(k)} />)}</Pills>
      {!data ? <Empty>Loading deals...</Empty> : !shown.length ? <Empty>Nothing on sale here right now. Sales come and go fast, so check back.</Empty>
        : view === "cards" ? shown.map((f) => <SaleCard wide key={key(f)} f={f} />)
        : <Glass style={{ paddingVertical: 6 }}>{shown.map((f, i) => (
            <Row key={key(f)} first={i === 0} onPress={() => router.push(`/route/${f.origin}-${f.destination}`)}
              left={<View><B>{f.city}</B><Muted style={{ fontSize: 12 }}>{shortDate(f.depart)}, {nights(f.depart, f.return)} nights{f.airlines[0] ? ` · ${f.airlines[0]}` : ""}</Muted></View>}
              right={<View style={{ alignItems: "flex-end" }}><B style={{ color: f.sale ? c.sale : c.ink }}>{money(f.price)}</B><Muted style={{ fontSize: 12 }}>-{f.pct_off}%</Muted></View>} />))}
          </Glass>}
      <T style={{ color: c.muted, fontSize: 12, textAlign: "center" }}>{"A sale is 30% or more under Google's typical price."}</T>
    </Screen>
  );
}
const key = (f: Fare) => `${f.origin}-${f.destination}`;

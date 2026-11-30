import { useEffect, useState } from "react";
import { View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { api, money, niceDate, type Weekend } from "@/lib/api";
import { B, Empty, Glass, H2, Muted, Pill, Pills, Row, Screen, Title, useLoad } from "@/lib/glass";
import { useSession } from "@/lib/session";
import { c } from "@/lib/theme";

const gf = (w: Weekend, o: string) => `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights from ${o} to ${w.destination} on ${w.depart_date} through ${w.return_date}`)}`;

export default function Weekends() {
  const { signedIn } = useSession();
  const [from, setFrom] = useState("ATL");
  const [filter, setFilter] = useState<"all" | "non" | "u250">("all");
  useEffect(() => { if (signedIn) api.home().then((h) => setFrom(h.home)).catch(() => {}); }, [signedIn]);
  const { data, load } = useLoad(() => api.weekends(from), [from]);
  const all = data?.trips || [];
  const list = all.filter((w) => filter === "all" || (filter === "non" && w.stops === 0) || (filter === "u250" && w.price <= 250));
  const by: Record<string, Weekend[]> = {};
  for (const w of list) (by[w.depart_date] ||= []).push(w);
  const cheapest = [...all].sort((a, b) => a.price - b.price)[0];
  const nonstop = [...all].filter((w) => w.stops === 0).sort((a, b) => a.price - b.price)[0];
  return (
    <Screen load={load} back="Back" tabs={false}>
      <Title>Weekends</Title>
      <Muted style={{ marginTop: -8 }}>Leave Friday, back Sunday, from {from}</Muted>
      {cheapest ? <View style={{ flexDirection: "row", gap: 10 }}>
        <Glass style={{ flex: 1 }}><Muted style={{ fontSize: 12 }}>Cheapest</Muted><B style={{ fontSize: 22 }}>{money(cheapest.price)}</B><Muted style={{ fontSize: 12 }}>{cheapest.city}, {niceDate(cheapest.depart_date).split(", ")[1]}</Muted></Glass>
        {nonstop ? <Glass style={{ flex: 1 }}><Muted style={{ fontSize: 12 }}>Best nonstop</Muted><B style={{ fontSize: 22 }}>{money(nonstop.price)}</B><Muted style={{ fontSize: 12 }}>{nonstop.city}, {niceDate(nonstop.depart_date).split(", ")[1]}</Muted></Glass> : null}
      </View> : null}
      <Pills><Pill small label="All" on={filter === "all"} onPress={() => setFilter("all")} /><Pill small label="Nonstop" on={filter === "non"} onPress={() => setFilter("non")} /><Pill small label="Under $250" on={filter === "u250"} onPress={() => setFilter("u250")} /></Pills>
      {!data ? <Empty>Loading...</Empty> : !Object.keys(by).length ? <Empty>Weekend prices fill in over the next few checks.</Empty> : Object.entries(by).map(([fri, l]) => (
        <Glass key={fri}>
          <H2>{niceDate(fri)}</H2>
          {l.slice(0, 6).map((w, i) => <Row key={w.destination} first={i === 0} onPress={() => WebBrowser.openBrowserAsync(gf(w, from))}
            left={<View><B>{w.city}</B><Muted style={{ fontSize: 12 }}>{w.airline || "Round trip"} · {w.stops === 0 ? "nonstop" : w.stops ? `${w.stops} stop` : "round trip"}</Muted></View>}
            right={<View style={{ alignItems: "flex-end" }}><B style={{ color: w.typical && w.price <= w.typical ? c.sale : c.ink }}>{money(w.price)}</B>
              {w.typical ? <Muted style={{ fontSize: 11 }}>{w.price <= w.typical ? "at or under typical" : `+${Math.round((100 * (w.price - w.typical)) / w.typical)}% vs typical`}</Muted> : null}</View>} />)}
        </Glass>
      ))}
    </Screen>
  );
}

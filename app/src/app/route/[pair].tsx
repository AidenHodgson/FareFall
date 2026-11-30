import { useEffect, useState } from "react";
import { ScrollView, Share, Text, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { BASE, api, money, niceDate, type RouteDetail } from "@/lib/api";
import { Button, Card, s } from "@/lib/ui";
import { useColors } from "@/lib/theme";

const gf = (o: string, d: string, dep: string, ret: string) =>
  `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights from ${o} to ${d} on ${dep} through ${ret}`)}`;

export default function Route() {
  const c = useColors();
  const { pair } = useLocalSearchParams<{ pair: string }>();
  const [r, setR] = useState<RouteDetail | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { api.route(String(pair)).then(setR).catch((e) => setErr(e.message)); }, [pair]);
  if (!r) return <Text style={{ color: err ? c.danger : c.muted, padding: 16 }}>{err || "Loading..."}</Text>;
  const b = r.best;
  const tone = r.advice.tone === "good" ? [c.saleSoft, c.sale] : r.advice.tone === "rising" ? [c.dangerSoft, c.danger] : r.advice.tone === "wait" ? [c.warnSoft, c.warn] : [c.soft, c.ink];
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <Stack.Screen options={{ title: `${b.from_city} to ${b.city}` }} />
      <Card style={b.sale ? { borderColor: c.sale } : undefined}>
        <Text style={{ color: c.muted }}>Best deal right now</Text>
        <Text style={{ fontSize: 40, fontWeight: "800", color: b.sale ? c.sale : c.ink }}>{money(b.price)}</Text>
        {b.typical ? <Text style={{ color: c.muted }}>Typical {money(b.typical)}{b.range ? `, usually ${money(b.range[0])} to ${money(b.range[1])}` : ""}</Text> : null}
        <Text style={{ color: c.ink, marginTop: 8 }}>{niceDate(b.depart)} to {niceDate(b.return)}{b.airlines.length ? ` · ${b.airlines.slice(0, 2).join(" + ")}` : ""}</Text>
        {b.with_bag ? <Text style={{ color: c.muted, marginTop: 4 }}>With a checked bag: about {money(b.with_bag)}</Text> : null}
        <Button title="Open on Google Flights" onPress={() => WebBrowser.openBrowserAsync(gf(b.origin, b.destination, b.depart, b.return))} />
        <Button ghost title="Share" onPress={() => Share.share({ message: `${b.from_city} to ${b.city} for ${money(b.price)}${b.typical ? ` (usually ${money(b.typical)})` : ""} ${BASE}/r/${b.origin}-${b.destination}` })} />
      </Card>
      <View style={{ backgroundColor: tone[0], borderRadius: 14, padding: 12, marginTop: 4 }}>
        <Text style={{ color: c.ink }}><Text style={{ color: tone[1], fontWeight: "700" }}>{r.advice.call}. </Text>{r.advice.why}</Text>
      </View>
      <Text style={[s.h2, { color: c.ink }]}>Every date checked</Text>
      {r.dates.map((d) => (
        <Card key={d.depart}>
          <View style={[s.row, { justifyContent: "space-between" }]}>
            <Text style={{ color: c.ink }}>{niceDate(d.depart)} to {niceDate(d.return)}</Text>
            <Text style={{ color: c.ink, fontWeight: "700" }} onPress={() => WebBrowser.openBrowserAsync(gf(b.origin, b.destination, d.depart, d.return))}>{money(d.price)} ›</Text>
          </View>
        </Card>
      ))}
    </ScrollView>
  );
}

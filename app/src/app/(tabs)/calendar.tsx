import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { BASE, api, money } from "@/lib/api";
import { Button, s } from "@/lib/ui";
import { useColors } from "@/lib/theme";

const DOW = ["S", "M", "T", "W", "T", "F", "S"];
const monthAdd = (m: string, n: number) => { const d = new Date(m + "-15T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };

export default function Calendar() {
  const c = useColors();
  const now = new Date().toISOString().slice(0, 7);
  const [m, setM] = useState(now);
  const [days, setDays] = useState<Record<string, number>>({});
  useEffect(() => {
    api.calendar("ATL", m).then((r) => setDays(Object.fromEntries(r.days.map((d) => [d.depart_date, d.price])))).catch(() => setDays({}));
  }, [m]);
  const prices = Object.values(days).sort((a, b) => a - b);
  const cheap = prices[Math.floor(prices.length / 3)] ?? 0;
  const first = new Date(m + "-01T12:00:00Z").getUTCDay();
  const [y, mo] = m.split("-").map(Number);
  const n = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(first).fill(null), ...Array.from({ length: n }, (_, i) => `${m}-${String(i + 1).padStart(2, "0")}`)];
  const label = new Date(m + "-15T12:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <View style={[s.row, { justifyContent: "space-between", alignItems: "center", marginBottom: 10 }]}>
        <Pressable disabled={m <= now} onPress={() => setM(monthAdd(m, -1))}><Text style={{ color: m <= now ? c.line : c.ink, fontSize: 22 }}>‹</Text></Pressable>
        <Text style={{ color: c.ink, fontSize: 18, fontWeight: "700" }}>{label}</Text>
        <Pressable onPress={() => setM(monthAdd(m, 1))}><Text style={{ color: c.ink, fontSize: 22 }}>›</Text></Pressable>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {DOW.map((d, i) => <Text key={i} style={{ width: "14.28%", textAlign: "center", color: c.muted, fontSize: 12 }}>{d}</Text>)}
        {cells.map((d, i) => (
          <View key={i} style={{ width: "14.28%", padding: 2 }}>
            {d ? <View style={{ minHeight: 52, borderRadius: 10, borderWidth: 1, borderColor: c.line, padding: 4, backgroundColor: days[d] && days[d] <= cheap ? c.saleSoft : c.card }}>
              <Text style={{ color: c.ink, fontSize: 12, fontWeight: "700" }}>{Number(d.slice(8))}</Text>
              {days[d] ? <Text style={{ color: days[d] <= cheap ? c.sale : c.ink, fontSize: 11, fontWeight: "700" }}>{money(days[d])}</Text> : null}
            </View> : null}
          </View>
        ))}
      </View>
      <Text style={{ color: c.muted, marginTop: 10 }}>Cheapest round trip from Atlanta leaving each day. Green is the cheapest third.</Text>
      <Button ghost title="Full calendar with school breaks" onPress={() => WebBrowser.openBrowserAsync(`${BASE}/calendar?m=${m}`)} />
    </ScrollView>
  );
}

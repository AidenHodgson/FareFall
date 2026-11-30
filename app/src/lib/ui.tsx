import { Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { router } from "expo-router";
import { money, niceDate, type Fare } from "./api";
import { useColors } from "./theme";

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const c = useColors();
  return <View style={[s.card, { backgroundColor: c.card, borderColor: c.line }, style]}>{children}</View>;
}

export function Button({ title, onPress, ghost }: { title: string; onPress: () => void; ghost?: boolean }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.btn, { backgroundColor: ghost ? "transparent" : c.btn, borderColor: ghost ? c.line : c.btn, opacity: pressed ? 0.7 : 1 }]}>
      <Text style={{ color: ghost ? c.ink : c.btnInk, fontWeight: "600", fontSize: 16 }}>{title}</Text>
    </Pressable>
  );
}

export function FareCard({ f }: { f: Fare }) {
  const c = useColors();
  const nights = Math.round((Date.parse(f.return) - Date.parse(f.depart)) / 86400000);
  return (
    <Pressable onPress={() => router.push(`/route/${f.origin}-${f.destination}`)}>
      <Card style={f.sale ? { borderColor: c.sale } : undefined}>
        <View style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={[s.small, { color: c.muted }]}>{f.from_city.toUpperCase()} TO</Text>
            <Text style={[s.city, { color: c.ink }]}>{f.city}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={[s.price, { color: f.sale ? c.sale : c.ink }]}>{money(f.price)}</Text>
            {f.typical && f.typical > f.price ? <Text style={{ color: c.muted, textDecorationLine: "line-through" }}>{money(f.typical)}</Text> : null}
          </View>
        </View>
        {f.pct_off != null && f.pct_off > 0 ? (
          <Text style={[s.badge, { backgroundColor: f.sale ? c.saleSoft : c.soft, color: f.sale ? c.sale : c.muted }]}>{f.sale ? `Sale, ${f.pct_off}% off` : `${f.pct_off}% under usual`}</Text>
        ) : null}
        <Text style={{ color: c.muted, marginTop: 6 }}>
          {niceDate(f.depart)} to {niceDate(f.return)}, {nights} nights{f.airlines.length ? ` · ${f.airlines.slice(0, 2).join(" + ")}` : ""}
        </Text>
      </Card>
    </Pressable>
  );
}

export const s = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 10 },
  btn: { borderWidth: 1, borderRadius: 12, paddingVertical: 13, paddingHorizontal: 18, alignItems: "center", marginTop: 8 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  small: { fontSize: 12, letterSpacing: 0.5 },
  city: { fontSize: 21, fontWeight: "700" },
  price: { fontSize: 24, fontWeight: "800" },
  badge: { alignSelf: "flex-start", marginTop: 8, fontSize: 12, fontWeight: "700", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, overflow: "hidden" },
  h1: { fontSize: 28, fontWeight: "800", marginBottom: 4 },
  h2: { fontSize: 18, fontWeight: "700", marginTop: 22, marginBottom: 8 },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 16 },
});

import { useCallback, useEffect, useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { api, type Fare } from "@/lib/api";
import { FareCard, s } from "@/lib/ui";
import { useColors } from "@/lib/theme";

export default function Deals() {
  const c = useColors();
  const [fares, setFares] = useState<Fare[]>([]);
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    setBusy(true);
    try {
      let list: Fare[];
      try { list = (await api.me()).fares; } catch { list = (await api.deals()).fares; }  // signed out: everyone's deals
      setFares(list); setErr("");
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  const sales = fares.filter((f) => f.sale).length;
  return (
    <FlatList
      contentContainerStyle={{ padding: 16 }}
      data={fares}
      keyExtractor={(f) => `${f.origin}-${f.destination}`}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={load} />}
      ListHeaderComponent={<View style={{ marginBottom: 10 }}>
        <Text style={{ color: c.muted }}>{sales ? `${sales} on sale right now` : "No big sales right now. Quiet is normal."}</Text>
        {err ? <Text style={{ color: c.danger, marginTop: 6 }}>{err}</Text> : null}
      </View>}
      renderItem={({ item }) => <FareCard f={item} />}
      ListEmptyComponent={busy ? undefined : <Text style={[s.h2, { color: c.muted }]}>No fares yet.</Text>}
    />
  );
}

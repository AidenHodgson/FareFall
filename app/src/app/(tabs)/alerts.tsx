import { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";
import { router } from "expo-router";
import { api, money, type MapData } from "@/lib/api";
import { B, Btn, Empty, Field, Glass, H2, Icon, Muted, Pill, Pills, Row, Screen, Segment, T, Title, Toast, Toggle, useLoad, useToast } from "@/lib/glass";
import { pushIsOn, turnOnPush } from "@/lib/push";
import { useSession } from "@/lib/session";
import { c, font } from "@/lib/theme";

export default function Alerts() {
  const { signedIn, ready } = useSession();
  const [tab, setTab] = useState<"list" | "map">("list");
  if (ready && !signedIn) return <Screen><Title>Alerts</Title><Empty>Sign in to pick your routes and get sale alerts.</Empty><Btn title="Sign in" onPress={() => router.push("/signin")} /></Screen>;
  return tab === "map" ? <MapTab onList={() => setTab("list")} /> : <ListTab onMap={() => setTab("map")} />;
}

function ListTab({ onMap }: { onMap: () => void }) {
  const toast = useToast();
  const me = useLoad(() => api.me());
  const set = useLoad(() => api.settings());
  const [add, setAdd] = useState("");
  const [busy, setBusy] = useState(false);
  const [push, setPush] = useState(false);
  useEffect(() => { pushIsOn().then(setPush); }, []);
  const low = useMemo(() => Object.fromEntries((me.data?.fares || []).map((f) => [`${f.origin}-${f.destination}`, f])), [me.data]);
  const routes = [...(me.data?.routes || [])].sort((a, b) => (low[`${a.origin}-${a.destination}`]?.city || a.destination).localeCompare(low[`${b.origin}-${b.destination}`]?.city || b.destination));
  const act = async (action: string, body: object = {}) => {
    try { const r = await api.act(action, body); toast.show(r.message); await Promise.all([me.load(), set.load()]); } catch (e) { toast.show((e as Error).message); }
  };
  return (
    <View style={{ flex: 1 }}>
      <Screen load={async () => { await Promise.all([me.load(), set.load()]); }}>
        <Title>Alerts</Title>
        <Muted style={{ marginTop: -8 }}>Watching {routes.filter((r) => r.active).length} routes{set.data ? ` from ${set.data.home}` : ""}</Muted>
        <Segment value="list" options={[["list", "Your routes"], ["map", "Route map"]]} onChange={(k) => k === "map" && onMap()} />
        <Glass style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
          <Field value={add} onChangeText={setAdd} placeholder="Airport code, like LIS or FCO, LIS" autoCapitalize="characters" />
          <Btn small title="Add" busy={busy} onPress={async () => { if (!add.trim()) return; setBusy(true); await act("add", { origin: set.data?.home || "ATL", destinations: add.trim() }); setAdd(""); setBusy(false); }} />
        </Glass>
        <Glass style={{ paddingVertical: 6 }}>
          {!me.data ? <Muted>Loading...</Muted> : routes.map((r, i) => {
            const f = low[`${r.origin}-${r.destination}`];
            return <Row key={r.id} first={i === 0} onPress={() => router.push(`/route/${r.origin}-${r.destination}`)}
              left={<View><B style={{ opacity: r.active ? 1 : 0.5 }}>{f?.city || r.destination}</B><Muted style={{ fontSize: 12 }}>{r.destination} · {r.nights[0]} to {r.nights[1]} nights{r.active ? "" : " · paused"}</Muted></View>}
              right={<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                {f ? <B style={{ color: f.sale ? c.sale : c.ink }}>{money(f.price)}</B> : null}
                <Pressable hitSlop={10} onPress={() => Alert.alert(`Stop watching ${f?.city || r.destination}?`, "", [{ text: "Cancel" }, { text: "Stop watching", style: "destructive", onPress: () => act(`watch/${r.id}/delete`) }])}>
                  <Icon name="x" size={16} color={c.muted} /></Pressable></View>} />;
          })}
        </Glass>
        {set.data ? <Glass>
          <H2>What to send</H2>
          <Row first left={<View><B>Sale emails</B><Muted style={{ fontSize: 12 }}>30% or more under typical</Muted></View>} right={<Toggle on={set.data.alerts_on} onPress={() => act("alerts")} />} />
          <Row left={<View><B>Phone notifications</B><Muted style={{ fontSize: 12 }}>The moment a sale is found</Muted></View>}
            right={<Toggle on={push} onPress={async () => { const m = await turnOnPush(); setPush(await pushIsOn()); toast.show(m); }} />} />
          <Row left={<View><B>Check-in emails</B><Muted style={{ fontSize: 12 }}>Sun and Wed, 10 AM</Muted></View>} right={<Toggle on={set.data.digest} onPress={() => act("digest")} />} />
        </Glass> : null}
        {set.data?.packs.length ? <Glass>
          <H2>Route packs</H2>
          <Muted style={{ marginBottom: 6 }}>Add a whole set in one tap. Ones you have are skipped.</Muted>
          {set.data.packs.map((p, i) => <Row key={p.key} first={i === 0} left={<View><B>{p.name}</B><Muted style={{ fontSize: 12 }}>{p.blurb}</Muted></View>}
            right={<Btn small ghost title="Add" onPress={() => act(`pack/${p.key}`, { origin: set.data?.home })} />} />)}
        </Glass> : null}
      </Screen>
      <Toast text={toast.text} />
    </View>
  );
}

function MapTab({ onList }: { onList: () => void }) {
  const toast = useToast();
  const { data, load } = useLoad(() => api.map());
  const [selCode, setSelCode] = useState<string | null>(null);
  const sel = (data?.airports || []).find((a) => a.code === selCode) || null;
  const setSel = (a: MapData["airports"][number] | null) => setSelCode(a ? a.code : null);
  const [busy, setBusy] = useState(false);
  const watched = (data?.airports || []).filter((a) => a.watch_id && a.active);
  const act = async (action: string, body: object = {}) => {
    setBusy(true);
    try { const r = await api.act(action, body); toast.show(r.message); await load(); } catch (e) { toast.show((e as Error).message); }
    setBusy(false);
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <MapView style={StyleSheet.absoluteFill} userInterfaceStyle="dark" initialRegion={{ latitude: 30, longitude: -40, latitudeDelta: 110, longitudeDelta: 160 }}
        showsPointsOfInterests={false} showsBuildings={false} rotateEnabled={false} pitchEnabled={false} onPress={() => setSel(null)}>
        {data ? watched.map((a) => <Polyline key={`l${a.code}`} coordinates={[{ latitude: data.home.lat, longitude: data.home.lon }, { latitude: a.lat, longitude: a.lon }]}
          geodesic strokeColor="rgba(159,227,196,0.55)" strokeWidth={1.4} lineDashPattern={[4, 4]} />) : null}
        {data ? <Marker coordinate={{ latitude: data.home.lat, longitude: data.home.lon }} tracksViewChanges={false} anchor={{ x: 0.5, y: 0.5 }}>
          <View style={{ width: 16, height: 16, borderRadius: 99, backgroundColor: c.home, borderWidth: 3, borderColor: "rgba(246,164,107,0.35)" }} /></Marker> : null}
        {(data?.airports || []).map((a) => (
          <Marker key={a.code} coordinate={{ latitude: a.lat, longitude: a.lon }} tracksViewChanges={false} anchor={{ x: 0.5, y: 0.5 }} onPress={(e) => { e.stopPropagation(); setSel(a); }}>
            <View style={{ padding: 6 }}><View style={{ width: a.watch_id ? 10 : 8, height: a.watch_id ? 10 : 8, borderRadius: 99, backgroundColor: a.watch_id ? c.sale : c.soft,
              borderWidth: a.code === sel?.code ? 2 : 1, borderColor: a.code === sel?.code ? "#fff" : c.bg }} /></View>
          </Marker>
        ))}
      </MapView>
      <View style={{ position: "absolute", top: 60, left: 16, right: 16, gap: 8 }}>
        <Segment value="map" options={[["list", "Your routes"], ["map", "Route map"]]} onChange={(k) => k === "list" && onList()} />
        <Pills><Pill small label={`Home ${data?.home.code || ""}`} /><Pill small label={`Watching ${watched.length}`} /></Pills>
      </View>
      {sel ? <View style={{ position: "absolute", left: 16, right: 16, bottom: 110 }}>
        <Glass>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}><B style={{ fontSize: 18 }}>{sel.city}</B><Muted>{sel.code}</Muted></View>
          <T style={{ color: sel.watch_id ? c.sale : c.muted, fontSize: 13, marginVertical: 6 }}>
            {sel.watch_id ? (sel.price ? `Watching. Best round trip now: ${money(sel.price)}` : "Watching. Prices come with the next check.") : "Not watched yet"}</T>
          {sel.watch_id ? <View style={{ flexDirection: "row", gap: 8 }}>
            <Btn small ghost title="Stop watching" busy={busy} style={{ flex: 1 }} onPress={() => act(`watch/${sel.watch_id}/delete`)} />
            <Btn small title="Prices" style={{ flex: 1 }} onPress={() => router.push(`/route/${data?.home.code}-${sel.code}`)} /></View>
            : <Btn title={`Watch from ${data?.home.code || "home"}`} busy={busy} onPress={() => act("add", { origin: data?.home.code, destinations: sel.code })} />}
        </Glass>
      </View> : <View style={{ position: "absolute", left: 16, right: 16, bottom: 110, alignItems: "center" }}>
        <Glass style={{ paddingVertical: 8, paddingHorizontal: 14 }}><T style={{ fontSize: 12, fontFamily: font.semi, color: c.soft }}>Pinch to zoom, tap an airport to add it</T></Glass></View>}
      <Toast text={toast.text} />
    </View>
  );
}

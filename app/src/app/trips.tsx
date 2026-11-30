import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { api, money, shortDate } from "@/lib/api";
import { B, Btn, Field, Glass, H2, Icon, Muted, Row, Screen, T, Title, Toast, useLoad, useToast } from "@/lib/glass";
import { c } from "@/lib/theme";

// Dates typed as "May 3" or "2027-05-03" become YYYY-MM-DD (next time that date comes around)
function toIso(s: string) {
  const t = s.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const d = new Date(`${t} ${new Date().getFullYear()} 12:00 UTC`);
  if (isNaN(d.getTime())) return "";
  if (d.getTime() < Date.now() - 86400000) d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

export default function Trips() {
  const toast = useToast();
  const { data: me, load } = useLoad(() => api.me());
  const [f, setF] = useState({ origin: "ATL", destination: "", depart: "", ret: "", paid: "" });
  const [max, setMax] = useState("400");
  const [busy, setBusy] = useState(false);
  const act = async (action: string, body: object) => {
    setBusy(true);
    try { const r = await api.act(action, body); toast.show(r.message); await load(); return true; } catch (e) { toast.show((e as Error).message); return false; } finally { setBusy(false); }
  };
  const add = async () => {
    const depart = toIso(f.depart), ret = toIso(f.ret);
    if (!f.destination || !depart || !ret || !f.paid) return toast.show("Fill in where, both dates and what you paid");
    if (await act("booking-add", { origin: f.origin.toUpperCase(), destination: f.destination.toUpperCase(), depart, return: ret, paid: f.paid, min_drop: 40 }))
      setF({ ...f, destination: "", depart: "", ret: "", paid: "" });
  };
  const today = new Date().toISOString().slice(0, 10);
  const trips = (me?.trips || []).filter((t) => t.return_date >= today);
  return (
    <View style={{ flex: 1 }}>
      <Screen load={load} back="Back" tabs={false}>
        <Title>Trips</Title>
        <Muted style={{ marginTop: -8 }}>Add a flight you bought. If the price drops, Seatdip tells you.</Muted>
        {trips.length ? <Glass style={{ paddingVertical: 6 }}>{trips.map((t, i) => {
          const diff = t.last_price != null ? t.price_paid - t.last_price : null;
          return <Row key={t.id} first={i === 0}
            left={<View><B>{t.origin} to {t.destination}</B><Muted style={{ fontSize: 12 }}>{shortDate(t.depart_date)} to {shortDate(t.return_date)} · paid {money(t.price_paid)}</Muted>
              <T style={{ fontSize: 12, color: diff && diff > 0 ? c.sale : c.muted }}>{t.last_price == null ? "First check within a few hours" : diff && diff > 0 ? `Now ${money(t.last_price)}, ${money(diff)} less` : `Now ${money(t.last_price)}`}</T></View>}
            right={<Pressable hitSlop={10} onPress={() => Alert.alert("Remove this trip?", "", [{ text: "Cancel" }, { text: "Remove", style: "destructive", onPress: () => act(`booking/${t.id}/delete`, {}) }])}><Icon name="x" size={16} color={c.muted} /></Pressable>} />;
        })}</Glass> : null}
        <Glass style={{ gap: 10 }}>
          <H2>Add a trip you booked</H2>
          <View style={{ flexDirection: "row", gap: 8 }}><Field label="From" value={f.origin} onChangeText={(v) => setF({ ...f, origin: v })} autoCapitalize="characters" /><Field label="To" value={f.destination} onChangeText={(v) => setF({ ...f, destination: v })} placeholder="PRG" autoCapitalize="characters" /></View>
          <View style={{ flexDirection: "row", gap: 8 }}><Field label="Leave" value={f.depart} onChangeText={(v) => setF({ ...f, depart: v })} placeholder="May 3" /><Field label="Back" value={f.ret} onChangeText={(v) => setF({ ...f, ret: v })} placeholder="May 13" /></View>
          <Field label="What you paid" value={f.paid} onChangeText={(v) => setF({ ...f, paid: v.replace(/[^0-9]/g, "") })} placeholder="627" keyboardType="number-pad" />
          <Btn title="Track this trip" busy={busy} onPress={add} />
        </Glass>
        <Glass>
          <H2>Anywhere under a budget</H2>
          <Muted style={{ marginBottom: 6 }}>Get an email when any place drops under your number.</Muted>
          {(me?.budgets || []).map((b, i) => <Row key={b.id} first={i === 0} left={<B>Anywhere under {money(b.max_price)}</B>}
            right={<Pressable hitSlop={10} onPress={() => act(`budget/${b.id}/delete`, {})}><Icon name="x" size={16} color={c.muted} /></Pressable>} />)}
          <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end", marginTop: 8 }}>
            <Field label="Under" value={max} onChangeText={(v) => setMax(v.replace(/[^0-9]/g, ""))} keyboardType="number-pad" />
            <Btn small title="Watch" busy={busy} onPress={() => act("budget-add", { origin: f.origin.toUpperCase(), max, region: "any" })} />
          </View>
        </Glass>
        <Glass><Muted style={{ fontSize: 13, lineHeight: 19 }}>{"Most main cabin tickets on Delta, United, American, Southwest and Alaska can be changed for free. If the same flight gets cheaper, you can often rebook and keep the difference as a credit. Basic economy usually can't be changed."}</Muted></Glass>
      </Screen>
      <Toast text={toast.text} />
    </View>
  );
}

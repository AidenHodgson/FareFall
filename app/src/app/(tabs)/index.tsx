import { ScrollView, View } from "react-native";
import { router } from "expo-router";
import { api, ago, daysUntil, money, shortDate, weekday } from "@/lib/api";
import { B, Btn, Glass, H2, Muted, Row, SaleCard, Screen, T, Title, useLoad } from "@/lib/glass";
import { useSession } from "@/lib/session";
import { c, font } from "@/lib/theme";

export default function Home() {
  const { signedIn, ready } = useSession();
  if (ready && !signedIn) return <Welcome />;
  return <Dashboard />;
}

function Welcome() {
  return (
    <Screen>
      <View style={{ height: 70 }} />
      <Title style={{ fontSize: 34, lineHeight: 40 }}>Flight sales from your airport, the hour they happen.</Title>
      <T style={{ color: c.soft }}>Free alerts when a route you care about drops 30% or more under its normal price. No password, no ads.</T>
      <View style={{ height: 10 }} />
      <Btn title="Get started" onPress={() => router.push("/setup")} />
      <Btn ghost title="I already have an account" onPress={() => router.push("/signin")} />
      <Btn ghost title="Just look at today's deals" onPress={() => router.navigate("/deals")} />
    </Screen>
  );
}

function Dashboard() {
  const { data: h, error, load } = useLoad(() => api.home());
  const hr = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/New_York" }));
  const hi = hr < 12 ? "Morning" : hr < 18 ? "Afternoon" : "Evening";
  const lead = h?.top[0];
  const headline = !h ? "" : h.sales && lead
    ? `${hi}, ${h.name}. ${lead.city} is on sale: ${money(lead.price)}, which is ${money((lead.typical || lead.price) - lead.price)} under normal.`
    : `${hi}, ${h.name}. No big sales on your routes right now.${lead ? ` The closest is ${lead.city} at ${money(lead.price)}.` : ""}`;
  return (
    <Screen load={load}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <View><Muted>{new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}</Muted><T style={{ fontFamily: font.display, fontSize: 16 }}>Seatdip</T></View>
        <View style={{ width: 38, height: 38, borderRadius: 99, backgroundColor: "#f0877b", alignItems: "center", justifyContent: "center" }}><B>{(h?.name || "?")[0]}</B></View>
      </View>
      {error ? <Glass><T style={{ color: c.danger }}>{error}</T></Glass> : null}
      <Glass style={{ padding: 18 }}>
        <Muted style={{ fontSize: 12 }}>Checked {h ? ago(h.checkedAt) : "..."}</Muted>
        <Title style={{ fontSize: 23, lineHeight: 29, marginTop: 6 }}>{headline || "Loading your fares..."}</Title>
      </Glass>
      {h?.top.length ? <>
        <H2 right={<Muted onPress={() => router.navigate("/deals")}>See all {h.fares} ›</Muted>}>{h.sales ? "Best right now" : "Closest to a sale"}</H2>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}>
          {h.top.map((f) => <SaleCard key={`${f.origin}${f.destination}`} f={f} />)}
        </ScrollView>
      </> : null}
      {h?.weekends.length ? <Glass onPress={() => router.push("/weekends")}>
        <H2 right={<Muted>Fri to Sun ›</Muted>}>Weekends</H2>
        {h.weekends.slice(0, 4).map((w, i) => <Row key={i} left={<T><B>{w.city}</B> <Muted>{shortDate(w.depart)}</Muted></T>} right={money(w.price)} />)}
      </Glass> : null}
      {h?.tips.length ? <Glass>
        <H2>Worth knowing</H2>
        {h.tips.map((t, i) => <Row key={i} left={<T>{t.city} drops to <B>{money(t.price)}</B> if you leave {shortDate(t.depart)} instead of {shortDate(t.instead)}.</T>} />)}
      </Glass> : null}
      {h?.chat_on ? <Glass onPress={() => router.push("/chat")} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingRight: 10, borderRadius: 99 }}>
        <View style={{ width: 18, height: 18, borderRadius: 99, backgroundColor: c.sale }} />
        <Muted style={{ flex: 1, fontSize: 14 }}>Ask Seatdip anything</Muted>
        <View style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 99, backgroundColor: c.btn }}><B style={{ color: c.btnInk, fontSize: 13 }}>Ask</B></View>
      </Glass> : null}
      <Glass onPress={() => router.push("/finder")}>
        <H2 right={<Muted>Open ›</Muted>}>Trip finder</H2>
        <Muted style={{ fontSize: 14 }}>Know the feel, not the place? Pick a vibe and dates.</Muted>
      </Glass>
      {h?.coming.length ? <Glass>
        <H2>Coming up</H2>
        {h.coming.map((x, i) => <Row key={i} left={<T><B>{x.name}</B> <Muted>{shortDate(x.date)}{x.end ? ` to ${shortDate(x.end)}` : ""}</Muted></T>}
          right={<Muted>{daysUntil(x.date) <= 0 ? "now" : `in ${daysUntil(x.date)} days`}</Muted>} />)}
      </Glass> : null}
      {h?.cheapDays.length ? <Glass onPress={() => router.navigate("/calendar")}>
        <H2 right={<Muted>Calendar ›</Muted>}>Cheapest days to leave</H2>
        {h.cheapDays.map((x, i) => <Row key={i} left={<T><B>{weekday(x.depart)}, {shortDate(x.depart)}</B> <Muted>{x.city}</Muted></T>} right={money(x.price)} />)}
      </Glass> : null}
    </Screen>
  );
}

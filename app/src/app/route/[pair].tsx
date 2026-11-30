import { Share, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { BASE, api, money, shortDate, nights } from "@/lib/api";
import { B, Btn, Empty, Glass, H2, Muted, Row, Screen, T, Title, useLoad } from "@/lib/glass";
import { c, font } from "@/lib/theme";

const gf = (o: string, d: string, a: string, b: string) => `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights from ${o} to ${d} on ${a} through ${b}`)}`;

export default function Route() {
  const { pair } = useLocalSearchParams<{ pair: string }>();
  const [o, dst] = String(pair).split("-");
  const { data, error, load } = useLoad(() => api.route(String(pair)), [pair]);
  const f = data?.best;
  const low = data ? Math.min(...data.dates.map((x) => x.price)) : 0;
  const tone = data?.advice.tone === "good" ? c.sale : data?.advice.tone === "rising" ? c.danger : "#f6c26b";
  return (
    <Screen load={load} back="Back" tabs={false}>
      {error ? <Empty>{error === "not checked yet" ? "Seatdip hasn't checked this route yet. Prices show up after the next hourly check." : error}</Empty> : null}
      {f ? <>
        <View><Muted>{f.from_city} to {f.city}</Muted><Title>{f.sale ? `${f.city} is on sale` : f.city}</Title></View>
        <Glass style={{ padding: 18 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <T style={{ fontFamily: font.heavy, fontSize: 40, color: f.sale ? c.sale : c.ink }}>{money(f.price)}</T>
            {f.pct_off != null && f.pct_off > 0 ? <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, backgroundColor: f.sale ? c.saleSoft : "rgba(255,255,255,0.08)" }}>
              <B style={{ fontSize: 13, color: f.sale ? c.sale : c.soft }}>{f.pct_off}% under</B></View> : null}
          </View>
          <T style={{ color: c.soft, fontSize: 14 }}>{shortDate(f.depart)} to {shortDate(f.return)}, {nights(f.depart, f.return)} nights{f.airlines.length ? ` · ${f.airlines.slice(0, 2).join(" + ")}` : ""}{f.stops === 0 ? ", nonstop" : f.stops ? `, ${f.stops} stop` : ""}</T>
          {f.typical ? <Muted>Typical {money(f.typical)}{f.range ? ` · usually ${money(f.range[0])} to ${money(f.range[1])}` : ""}</Muted> : null}
          <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
            <Btn title="Book on Google Flights" style={{ flex: 1 }} onPress={() => WebBrowser.openBrowserAsync(gf(o, dst, f.depart, f.return))} />
            <Btn ghost title="Share" onPress={() => Share.share({ message: `${f.from_city} to ${f.city} for ${money(f.price)} on Seatdip: ${BASE}/r/${o}-${dst}` })} />
          </View>
        </Glass>
        <Glass style={{ borderColor: tone }}><T><B style={{ color: tone }}>{data.advice.call}.</B> <T style={{ color: c.soft, fontSize: 14 }}>{data.advice.why}</T></T></Glass>
        <Glass>
          <H2 right={<Muted>{data.dates.length} checked</Muted>}>Every leave date</H2>
          {data.dates.map((x, i) => <Row key={i} first={i === 0} onPress={() => WebBrowser.openBrowserAsync(gf(o, dst, x.depart, x.return))}
            left={<T><B>{shortDate(x.depart)}</B> <Muted>{nights(x.depart, x.return)} nights{x.price === low ? " · lowest" : ""}</Muted></T>}
            right={<B style={{ color: x.price === low ? c.sale : c.ink }}>{money(x.price)}</B>} />)}
        </Glass>
        <Glass><H2>True cost</H2><Muted style={{ fontSize: 14, lineHeight: 20 }}>{f.with_bag ? `About ${money(f.with_bag)} with a checked bag each way. Bag fees vary, so check the airline before you pay.`
          : "Standard economy on most full-service airlines includes a checked bag on trips like this. Basic economy often doesn't, and can add $60 to $150 each way."}</Muted></Glass>
      </> : !error ? <Empty>Loading...</Empty> : null}
    </Screen>
  );
}

import { View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { BASE } from "@/lib/api";
import { B, Glass, Muted, Screen, Title } from "@/lib/glass";

const WEB: [string, string, string][] = [
  ["Anywhere on a budget", "Every place under your number", "/anywhere"], ["School breaks", "Best fares for each break", "/breaks"],
  ["All fares", "Every route Seatdip checks", "/fares"], ["Deal archive", "Every sale Seatdip has seen", "/archive"],
  ["Price trends", "When each place is cheapest", "/trends"], ["Guides", "Student travel tips", "/guides"], ["How it works", "Where prices come from", "/how"],
];

export default function Explore() {
  return (
    <Screen back="Back" tabs={false}>
      <Title>Explore</Title>
      <Muted style={{ marginTop: -8 }}>Everything else Seatdip can show you</Muted>
      {[["Trip finder", "Pick a vibe and dates, get places", "app:/finder"], ["Weekends", "Friday to Sunday trips", "app:/weekends"], ...WEB].map(([t, d, href]) => (
        <Glass key={t} onPress={() => (href.startsWith("app:") ? router.push(href.slice(4) as "/finder") : WebBrowser.openBrowserAsync(`${BASE}${href}`))}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <View><B>{t}</B><Muted style={{ fontSize: 12 }}>{d}</Muted></View><Muted>›</Muted>
          </View>
        </Glass>
      ))}
    </Screen>
  );
}

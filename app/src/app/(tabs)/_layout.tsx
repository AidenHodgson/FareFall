import { Tabs } from "expo-router";
import { Text, type ColorValue } from "react-native";
import { useColors } from "@/lib/theme";

const icon = (glyph: string) => ({ color }: { color: ColorValue }) => <Text style={{ color, fontSize: 18 }}>{glyph}</Text>;

export default function TabsLayout() {
  const c = useColors();
  return (
    <Tabs screenOptions={{
      tabBarActiveTintColor: c.ink, tabBarInactiveTintColor: c.muted,
      tabBarStyle: { backgroundColor: c.card, borderTopColor: c.line },
      headerStyle: { backgroundColor: c.bg }, headerTintColor: c.ink, headerShadowVisible: false,
      sceneStyle: { backgroundColor: c.bg },
    }}>
      <Tabs.Screen name="index" options={{ title: "Deals", tabBarIcon: icon("✈") }} />
      <Tabs.Screen name="calendar" options={{ title: "Calendar", tabBarIcon: icon("▦") }} />
      <Tabs.Screen name="you" options={{ title: "You", tabBarIcon: icon("●") }} />
    </Tabs>
  );
}

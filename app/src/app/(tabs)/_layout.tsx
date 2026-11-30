import { Tabs } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BottomTabBarProps } from "expo-router/tabs";
import { Icon, T, tap } from "@/lib/glass";
import { c, font } from "@/lib/theme";
import { ClaudeAnnounce } from "@/lib/announce";

const TABS: Record<string, [string, "home" | "deals" | "calendar" | "alerts" | "you"]> = {
  index: ["Home", "home"], deals: ["Deals", "deals"], calendar: ["Calendar", "calendar"], alerts: ["Alerts", "alerts"], you: ["You", "you"],
};

// Floating glass tab bar
function Bar({ state, navigateToTab }: BottomTabBarProps) {
  const ins = useSafeAreaInsets();
  return (
    <View style={[st.wrap, { bottom: Math.max(ins.bottom - 6, 12) }]}>
      <BlurView intensity={50} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(14,21,28,0.55)" }]} />
      {state.routes.map((r, i) => {
        const [label, icon] = TABS[r.name] || [r.name, "home"];
        const on = state.index === i;
        return (
          <Pressable key={r.key} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label}
            onPress={() => { tap(); if (!on) navigateToTab(r.key); }} style={[st.tab, on && { backgroundColor: c.btn }]}>
            <Icon name={icon} size={20} color={on ? c.btnInk : c.muted} />
            <T style={{ fontSize: 10, fontFamily: font.semi, color: on ? c.btnInk : c.muted }}>{label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  return (
    <>
    <Tabs tabBar={(p) => <Bar {...p} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="deals" />
      <Tabs.Screen name="calendar" />
      <Tabs.Screen name="alerts" />
      <Tabs.Screen name="you" />
    </Tabs>
    <ClaudeAnnounce />
    </>
  );
}

const st = StyleSheet.create({
  wrap: { position: "absolute", left: 14, right: 14, height: 66, borderRadius: 33, overflow: "hidden", flexDirection: "row", alignItems: "center",
    justifyContent: "space-around", paddingHorizontal: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: c.edge },
  tab: { alignItems: "center", gap: 3, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 22, minWidth: 58 },
});

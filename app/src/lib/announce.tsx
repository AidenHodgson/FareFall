// One-time pop-up announcing the Seatdip connector for Claude. Shown once per phone after sign-in.
import { useEffect, useState } from "react";
import { Image, Modal, Pressable, StyleSheet, View } from "react-native";
import { BlurView } from "expo-blur";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import Svg, { Circle, Path } from "react-native-svg";
import { BASE } from "@/lib/api";
import { Btn, T, tap } from "@/lib/glass";
import { c, font } from "@/lib/theme";

const KEY = "sd_claude_announce";

function ChatMark() {
  return (
    <View style={st.chat}>
      <Svg width={32} height={32} viewBox="10 12 36 34">
        <Path fill="none" stroke={c.ink} strokeWidth={3} strokeLinejoin="round" d="M15 17h26a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H27l-7 6v-6h-5a3 3 0 0 1-3-3V20a3 3 0 0 1 3-3z" />
        <Circle cx={21.5} cy={27} r={2.2} fill={c.ink} /><Circle cx={28} cy={27} r={2.2} fill={c.ink} /><Circle cx={34.5} cy={27} r={2.2} fill={c.ink} />
      </Svg>
    </View>
  );
}

export function ClaudeAnnounce() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let live = true;
    SecureStore.getItemAsync(KEY).then((v) => { if (live && !v) setTimeout(() => live && setShow(true), 900); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const done = () => { setShow(false); SecureStore.setItemAsync(KEY, "1").catch(() => {}); };
  return (
    <Modal visible={show} transparent animationType="fade" onRequestClose={done} statusBarTranslucent>
      <Pressable style={st.scrim} onPress={done} accessibilityLabel="Close">
        <BlurView intensity={25} tint="dark" style={StyleSheet.absoluteFill} />
        <Pressable style={st.card} onPress={() => {}}>
          <Pressable onPress={() => { tap(); done(); }} hitSlop={12} style={st.x} accessibilityLabel="Close"><T style={{ fontSize: 22, color: c.muted }}>×</T></Pressable>
          <View style={st.icons}>
            <Image source={require("../../assets/icon.png")} style={st.icon} />
            <T style={{ color: c.muted, fontSize: 20 }}>+</T>
            <ChatMark />
          </View>
          <T style={st.tag}>NEW</T>
          <T style={st.h}>Seatdip works in Claude now</T>
          <T style={st.p}>Add Seatdip to Claude and ask about fares in plain English. It can also add routes and change your alerts when you ask.</T>
          <View style={st.try}><T style={{ color: c.soft, fontSize: 14 }}>Try: &quot;What&apos;s on sale from Atlanta for spring break?&quot;</T></View>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Btn ghost title="Not now" onPress={done} style={{ flex: 1 }} />
            <Btn title="Show me how" style={{ flex: 1 }} onPress={() => { done(); WebBrowser.openBrowserAsync(`${BASE}/claude`); }} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const st = StyleSheet.create({
  scrim: { flex: 1, alignItems: "center", justifyContent: "center", padding: 22, backgroundColor: "rgba(3,6,14,0.45)" },
  card: { width: "100%", maxWidth: 400, borderRadius: 26, padding: 22, paddingTop: 26, backgroundColor: "rgba(16,28,58,0.96)",
    borderWidth: StyleSheet.hairlineWidth, borderColor: c.edge, alignItems: "stretch" },
  x: { position: "absolute", top: 8, right: 14, padding: 4, zIndex: 2 },
  icons: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, marginBottom: 14 },
  icon: { width: 56, height: 56, borderRadius: 14 },
  chat: { width: 56, height: 56, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" },
  tag: { textAlign: "center", color: "#7cc4ff", fontFamily: font.semi, fontSize: 12, letterSpacing: 1, marginBottom: 4 },
  h: { textAlign: "center", fontFamily: font.display, fontSize: 23, color: c.ink, marginBottom: 8 },
  p: { textAlign: "center", color: c.soft, fontSize: 15, lineHeight: 21, marginBottom: 14 },
  try: { backgroundColor: c.fill, borderRadius: 12, padding: 11, marginBottom: 16 },
});

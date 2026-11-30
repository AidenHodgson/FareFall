import { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View, type ScrollViewInstance } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/lib/api";
import { Backdrop, Glass, Icon, Muted, Pill, Pills, T, Title, tap } from "@/lib/glass";
import { c, font } from "@/lib/theme";

type Msg = { role: "user" | "assistant"; content: string };
const STARTERS = ["Somewhere warm in March under $500?", "Is $640 to Rome a good price?", "Watch Lisbon and Porto for me"];

export default function Chat() {
  const ins = useSafeAreaInsets();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const ask = async (q: string) => {
    const t = q.trim();
    if (!t || busy) return;
    tap();
    const next: Msg[] = [...msgs, { role: "user", content: t }];
    setMsgs(next); setText(""); setBusy(true);
    try {
      const r = await api.chat(next.slice(-12));
      setMsgs([...next, { role: "assistant", content: r.reply || r.error || "Something went wrong." }]);
    } catch (e) {
      setMsgs([...next, { role: "assistant", content: (e as Error).message || "Couldn't reach Seatdip. Try again." }]);
    }
    setBusy(false);
  };
  return (
    <Backdrop>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={{ paddingTop: ins.top + 10, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Pressable hitSlop={12} onPress={() => router.back()}><Icon name="back" size={20} color={c.muted} /></Pressable>
          <Title style={{ fontSize: 24 }}>Ask Seatdip</Title>
        </View>
        <ScrollView ref={scroll} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })} contentContainerStyle={{ padding: 16, gap: 10 }} keyboardShouldPersistTaps="handled">
          {!msgs.length ? <>
            <Muted style={{ fontSize: 14 }}>Ask in plain English. It only quotes prices Seatdip has checked, and it can add routes for you.</Muted>
            <Pills>{STARTERS.map((s) => <Pill key={s} small label={s} onPress={() => ask(s)} />)}</Pills>
          </> : null}
          {msgs.map((m, i) => m.role === "user"
            ? <View key={i} style={{ alignSelf: "flex-end", maxWidth: "82%", backgroundColor: c.btn, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 18, borderBottomRightRadius: 5 }}>
                <T style={{ color: c.btnInk }}>{m.content}</T></View>
            : <Glass key={i} style={{ alignSelf: "flex-start", maxWidth: "88%", paddingVertical: 10, paddingHorizontal: 14, borderRadius: 18, borderBottomLeftRadius: 5 }}>
                <T style={{ lineHeight: 21 }}>{m.content}</T></Glass>)}
          {busy ? <Muted>Looking...</Muted> : null}
        </ScrollView>
        <View style={{ paddingHorizontal: 16, paddingBottom: ins.bottom + 10 }}>
          <Glass style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, paddingLeft: 16, paddingRight: 6, borderRadius: 99 }}>
            <TextInput value={text} onChangeText={setText} onSubmitEditing={() => ask(text)} returnKeyType="send" placeholder="Try: somewhere warm in March under $500" placeholderTextColor="#7f8f98"
              style={{ flex: 1, color: c.ink, fontFamily: font.regular, fontSize: 15, paddingVertical: 8 }} maxLength={500} />
            <Pressable onPress={() => ask(text)} style={{ paddingVertical: 9, paddingHorizontal: 16, borderRadius: 99, backgroundColor: c.btn, opacity: busy ? 0.6 : 1 }}>
              <T style={{ color: c.btnInk, fontFamily: font.heavy, fontSize: 14 }}>Ask</T></Pressable>
          </Glass>
          <Muted style={{ fontSize: 11, textAlign: "center", marginTop: 6 }}>Runs on Claude. Check fares on Google Flights before you book.</Muted>
        </View>
      </KeyboardAvoidingView>
    </Backdrop>
  );
}

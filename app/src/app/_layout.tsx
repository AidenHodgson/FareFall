import { useEffect } from "react";
import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as Notifications from "expo-notifications";
import * as WebBrowser from "expo-web-browser";
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold } from "@expo-google-fonts/inter";
import { SpaceGrotesk_600SemiBold } from "@expo-google-fonts/space-grotesk";
import { View } from "react-native";
import { BASE } from "@/lib/api";
import { c } from "@/lib/theme";

// A tapped sale push opens the right page: route pages in the app, anything else in a browser
function openFromPush(url: unknown) {
  if (typeof url !== "string") return;
  const m = url.match(/\/r\/([A-Z]{3}-[A-Z]{3})/);
  if (m) router.push(`/route/${m[1]}`);
  else WebBrowser.openBrowserAsync(url.startsWith("http") ? url : `${BASE}${url}`);
}

export default function Root() {
  const [loaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold, SpaceGrotesk_600SemiBold });
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      if (r.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) openFromPush(r.notification.request.content.data?.url);
    });
    Notifications.getLastNotificationResponseAsync().then((r) => r && openFromPush(r.notification.request.content.data?.url));
    return () => sub.remove();
  }, []);
  if (!loaded) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: "slide_from_right" }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="signin" options={{ animation: "fade" }} />
        <Stack.Screen name="setup" options={{ animation: "fade" }} />
      </Stack>
    </>
  );
}

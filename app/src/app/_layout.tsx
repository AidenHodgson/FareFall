import { useEffect } from "react";
import { Stack, router } from "expo-router";
import * as Notifications from "expo-notifications";
import * as WebBrowser from "expo-web-browser";
import { useColors } from "@/lib/theme";
import { BASE } from "@/lib/api";

// A tapped sale push opens the right page: route pages in the app, anything else in a browser
function openFromPush(url: unknown) {
  if (typeof url !== "string") return;
  const m = url.match(/\/r\/([A-Z]{3}-[A-Z]{3})/);
  if (m) router.push(`/route/${m[1]}`);
  else WebBrowser.openBrowserAsync(url.startsWith("http") ? url : `${BASE}${url}`);
}

export default function Root() {
  const c = useColors();
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      if (r.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) openFromPush(r.notification.request.content.data?.url);
    });
    Notifications.getLastNotificationResponseAsync().then((r) => r && openFromPush(r.notification.request.content.data?.url));
    return () => sub.remove();
  }, []);
  return (
    <Stack screenOptions={{ headerStyle: { backgroundColor: c.bg }, headerTintColor: c.ink, contentStyle: { backgroundColor: c.bg }, headerShadowVisible: false }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="route/[pair]" options={{ title: "" }} />
    </Stack>
  );
}

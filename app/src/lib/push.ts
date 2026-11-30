// Ask for notification permission and send this phone's Expo push token to Seatdip.
// Push needs a real build (not Expo Go) and an EAS project id in app.json.
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { api } from "./api";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function pushIsOn(): Promise<boolean> {
  try { return (await Notifications.getPermissionsAsync()).status === "granted"; } catch { return false; }
}

export async function turnOnPush(): Promise<string> {
  if (!Device.isDevice) return "Push only works on a real phone.";
  if (Platform.OS === "android") {
    // eslint-disable-next-line import/namespace
    await Notifications.setNotificationChannelAsync("default", { name: "Deals", importance: Notifications.AndroidImportance.HIGH });
  }
  const current = await Notifications.getPermissionsAsync();
  let status = current.status;
  if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return "Notifications are off. Turn them on in Settings > Seatdip.";
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return "This build isn't linked to EAS yet, so push can't turn on.";
  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    await api.addDevice(data, Platform.OS);
    return "Phone notifications are on.";
  } catch (e) {
    return `Couldn't turn on push: ${(e as Error).message}`;
  }
}

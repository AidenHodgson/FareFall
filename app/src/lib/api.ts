// Talks to the FareFall website's /api/v1. The sign-in token lives in the keychain.
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";

export const BASE: string = (Constants.expoConfig?.extra as { apiBase?: string } | undefined)?.apiBase ?? "https://farefall.aidentjhodgson.workers.dev";
const KEY = "farefall.token";

export type Fare = {
  origin: string; destination: string; city: string; from_city: string; price: number; typical: number | null;
  range: [number, number] | null; pct_off: number | null; sale: boolean; depart: string; return: string;
  airlines: string[]; stops: number | null; region: string; average: number | null; dates_checked: number | null; with_bag: number | null;
};
export type RouteDetail = {
  best: Fare; dates: { depart: string; return: string; price: number }[]; history: [string, number][];
  advice: { tone: string; call: string; why: string };
};
export type Me = {
  name: string; email: string; school: string | null; airlines: string | null; alerts_on: boolean;
  routes: { id: number; origin: string; destination: string; nights: [number, number]; active: boolean }[];
  fares: Fare[];
  trips: { id: number; origin: string; destination: string; depart_date: string; return_date: string; price_paid: number; last_price: number | null }[];
};

export const getToken = () => SecureStore.getItemAsync(KEY);
export const setToken = (t: string) => SecureStore.setItemAsync(KEY, t);
export const clearToken = () => SecureStore.deleteItemAsync(KEY);

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getToken();
  const r = await fetch(`${BASE}/api/v1/${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.headers || {}) },
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
  return j as T;
}

export const api = {
  deals: (from?: string) => call<{ checked_at: string; fares: Fare[] }>(`deals${from ? `?from=${from}` : ""}`),
  route: (pair: string) => call<RouteDetail>(`route/${pair}`),
  calendar: (from: string, m: string) => call<{ days: { depart_date: string; price: number }[] }>(`calendar?from=${from}&m=${m}`),
  me: () => call<Me>("me"),
  sendCode: (email: string) => call<{ ok: boolean }>("auth/code", { method: "POST", body: JSON.stringify({ email }) }),
  verify: (email: string, code: string) => call<{ token: string; name: string }>("auth/verify", { method: "POST", body: JSON.stringify({ email, code }) }),
  addDevice: (token: string, platform: string) => call("devices", { method: "POST", body: JSON.stringify({ token, platform }) }),
  removeDevice: (token: string) => call("devices/remove", { method: "POST", body: JSON.stringify({ token }) }),
};

export const money = (n: number) => `$${n.toLocaleString("en-US")}`;
export function niceDate(iso: string) {
  const d = new Date(iso + "T12:00:00Z");
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

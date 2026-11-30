import { useColorScheme } from "react-native";

const light = { bg: "#f6f6f4", card: "#ffffff", ink: "#1c1c1e", muted: "#6b6b70", line: "#e4e4e0", soft: "#efefec", sale: "#2e7d5b", saleSoft: "#e7f1ec", warn: "#9c6a12", warnSoft: "#f5eee0", danger: "#b4432f", dangerSoft: "#f7e8e4", btn: "#1c1c1e", btnInk: "#ffffff" };
const dark = { bg: "#121213", card: "#1c1c1e", ink: "#f0f0ee", muted: "#a0a0a6", line: "#2e2e31", soft: "#262628", sale: "#6cc398", saleSoft: "#1d2e26", warn: "#dcb260", warnSoft: "#2e2718", danger: "#f08a74", dangerSoft: "#33201b", btn: "#f0f0ee", btnInk: "#121213" };
export type Colors = typeof light;

export function useColors(): Colors {
  return useColorScheme() === "dark" ? dark : light;
}

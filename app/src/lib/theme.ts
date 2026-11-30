// Seatdip is dark glass only: blurred airport photo behind frosted cards.
export const c = {
  bg: "#0b1218", ink: "#eef3f5", muted: "#a6b6bf", soft: "#c7d3d9", line: "rgba(255,255,255,0.10)", edge: "rgba(255,255,255,0.13)",
  glass: "rgba(18,26,34,0.45)", fill: "rgba(255,255,255,0.07)", sale: "#9fe3c4", saleSoft: "rgba(159,227,196,0.16)", home: "#f6a46b",
  btn: "#eef3f5", btnInk: "#0f171d", danger: "#f29b9b",
};
export const font = {
  regular: "Inter_400Regular", medium: "Inter_500Medium", semi: "Inter_600SemiBold", bold: "Inter_700Bold", heavy: "Inter_800ExtraBold",
  display: "SpaceGrotesk_600SemiBold",
};
// Kept for older imports
export type Colors = typeof c;
export const useColors = () => c;

// School breaks and holidays, from data/schools.json (the checker reads the same file).
import DATA from "../../data/schools.json";

export const SCHOOLS = DATA.schools;
export const SCHOOL_KEYS = Object.keys(SCHOOLS);
export const HOLIDAYS = Object.fromEntries(DATA.holidays);
export const CHECKED = DATA.checked;

export function breaksFor(key, today = isoToday()) {
  const s = SCHOOLS[key];
  return s ? s.breaks.filter((b) => b.end >= today) : [];
}

// Whole trip inside a break, allowing a day either side (same as flightwatch/schools.py)
export function fitsBreak(key, depart, ret) {
  return breaksFor(key).some((b) => addDays(b.start, -1) <= depart && ret <= addDays(b.end, 1));
}

export function breakOn(key, day) {
  return breaksFor(key, "0000").find((b) => b.start <= day && day <= b.end) || null;
}

export function isoToday() {
  return new Date().toISOString().slice(0, 10);
}

export function addDays(iso, n) {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function schoolSelect(name, current, { blank = "No school" } = {}) {
  return `<select name="${name}">${blank !== null ? `<option value="">${blank}</option>` : ""}${SCHOOL_KEYS.map((k) =>
    `<option value="${k}"${k === current ? " selected" : ""}>${SCHOOLS[k].full}</option>`).join("")}</select>`;
}

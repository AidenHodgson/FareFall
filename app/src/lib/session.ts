// Who's signed in. Screens call useSession() and re-render when it changes.
import { useEffect, useState } from "react";
import { clearToken, getToken, setToken } from "./api";

let current: string | null | undefined;
const subs = new Set<(t: string | null) => void>();
const emit = (t: string | null) => { current = t; subs.forEach((f) => f(t)); };

export async function signIn(token: string) { await setToken(token); emit(token); }
export async function signOut() { await clearToken(); emit(null); }

export function useSession() {
  const [token, setTok] = useState<string | null | undefined>(current);
  useEffect(() => {
    subs.add(setTok);
    if (current === undefined) getToken().then((t) => emit(t ?? null));
    return () => { subs.delete(setTok); };
  }, []);
  return { token, ready: token !== undefined, signedIn: !!token };
}

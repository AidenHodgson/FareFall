"""Optional push to a Basecamp app (Aiden's personal message board).

Set BASECAMP_URL and BASECAMP_POST_TOKEN, and mark a user with basecamp=1.
Anyone self-hosting can ignore this; email still works on its own.
"""
import os

import httpx


def enabled():
    return bool(os.environ.get("BASECAMP_URL", "").strip() and os.environ.get("BASECAMP_POST_TOKEN", "").strip())


def post_basecamp(deal_list, manage_url=None):
    lines = []
    from .mailer import city
    for d in deal_list:
        off = f", {d['pct_off']}% off (usually ${d['normal']:,})" if d.get("pct_off") else ""
        lines.append(
            f"- **{city(d['destination'])} ${d['price']:,}**{off}. {d.get('flight') or ''}. "
            f"Cheapest {d['depart']} to {d['return']}. On sale {d.get('window') or 'this date'}. "
            f"[[url:{d['link']}|Google Flights]]"
        )
    if manage_url:
        lines.append(f"\n[[url:{manage_url}|Change your routes]]")
    n = len(deal_list)
    r = httpx.post(
        os.environ["BASECAMP_URL"].strip().rstrip("/") + "/messages",
        headers={"Authorization": f"Bearer {os.environ['BASECAMP_POST_TOKEN'].strip()}"},
        json={
            "kind": "alert",
            "author": "flightwatch",
            "title": f"{n} flight deal{'s' if n != 1 else ''}",
            "body": "\n".join(lines),
        },
        timeout=30,
    )
    r.raise_for_status()


# ---------- phone push (the FareFall app registers Expo push tokens) ----------

def push_users(db, user_ids, title, body, url=None):
    """Send a push to every phone the people in user_ids signed in on. Quietly does
    nothing when nobody has the app. Tokens Expo says are dead get removed."""
    ids = sorted(set(user_ids))
    if not ids:
        return 0
    rows = db.query(f"SELECT token, user_id FROM devices WHERE user_id IN ({','.join('?' * len(ids))})", ids)
    if not rows:
        return 0
    msgs = [{"to": r["token"], "title": title[:120], "body": body[:240], "sound": "default",
             "data": {"url": url} if url else {}} for r in rows]
    sent = 0
    for i in range(0, len(msgs), 100):
        chunk = msgs[i:i + 100]
        try:
            r = httpx.post("https://exp.host/--/api/v2/push/send", json=chunk, timeout=20,
                           headers={"Accept": "application/json", "Content-Type": "application/json"})
            for msg, res in zip(chunk, (r.json().get("data") or [])):
                if res.get("status") == "ok":
                    sent += 1
                elif (res.get("details") or {}).get("error") == "DeviceNotRegistered":
                    db.execute("DELETE FROM devices WHERE token = ?", [msg["to"]])
        except Exception as e:  # push is a bonus; email already went out
            import logging
            logging.getLogger("flightwatch.push").warning("push failed: %s", e)
    return sent

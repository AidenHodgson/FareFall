"""Send one of every Seatdip email to the admin only, built from today's real prices.

Goes to ADMIN_EMAIL, or the first account in the database (the person who runs it).
Subjects start with [Test] so they're easy to spot. Nobody else is ever emailed.

  python -m flightwatch.preview
"""
import logging
import os
from datetime import date

from . import airlines, digest, mailer, trend, window
from .db import D1
from .search import booking_link

log = logging.getLogger("flightwatch.preview")


def admin(db):
    email = os.environ.get("ADMIN_EMAIL", "").strip()
    if email:
        rows = db.query("SELECT * FROM users WHERE email = ?", [email.lower()])
        return rows[0] if rows else {"id": 0, "name": "there", "email": email, "token": "", "digest": 1}
    return db.query("SELECT * FROM users ORDER BY id LIMIT 1")[0]


def sample_deals(db, n=2):
    """The biggest discounts right now, shaped like real sale alerts."""
    last = db.query("SELECT MAX(checked_at) AS t FROM checks")[0]["t"]
    rows = db.query(
        """SELECT * FROM price_rows_recent WHERE checked_at >= datetime(?, '-12 hours') AND typical > 0
           ORDER BY (typical - price) * 1.0 / typical DESC LIMIT 40""", [last])
    picked, seen = [], set()
    for r in rows:
        if r["destination"] in seen:
            continue
        seen.add(r["destination"])
        same = db.query("""SELECT * FROM price_rows_route WHERE origin=? AND destination=? AND cabin=?
                           AND checked_at >= datetime(?, '-12 hours') ORDER BY price""",
                        [r["origin"], r["destination"], r["cabin"], last])
        cheap = [x for x in same if x["typical"] and x["price"] <= x["typical"] * 0.85][:4] or same[:1]
        hist = db.query("SELECT series FROM route_trends WHERE origin=? AND destination=? AND cabin=?",
                        [r["origin"], r["destination"], r["cabin"]])
        import json
        series = json.loads(hist[0]["series"]) if hist else []
        nights = (date.fromisoformat(r["return_date"]) - date.fromisoformat(r["depart_date"])).days
        avg = round(sum(x["price"] for x in same) / len(same))
        desc = lambda x: airlines.describe({"airlines": (x["airline"] or "").split(",") if x["airline"] else [], "stops": x["stops"]})
        picked.append({
            "origin": r["origin"], "destination": r["destination"], "price": r["price"], "normal": r["typical"],
            "pct_off": round(100 * (1 - r["price"] / r["typical"])), "range_low": r["range_low"], "range_high": r["range_high"],
            "depart": r["depart_date"], "return": r["return_date"], "nights": nights, "flight": desc(r),
            "trend": trend.verdict([tuple(x) for x in series], r["price"]),
            "window": window.describe([date.fromisoformat(x["depart_date"]) for x in cheap]),
            "window_share": window.share(len(cheap), len(same)),
            "price_span": (min(x["price"] for x in cheap), max(x["price"] for x in cheap)),
            "avg": avg, "avg_n": len(same),
            "dates": [{"depart": x["depart_date"], "return": x["return_date"], "price": x["price"], "flight": desc(x),
                       "link": booking_link(r["origin"], r["destination"], x["depart_date"], x["return_date"])} for x in cheap],
            "link": booking_link(r["origin"], r["destination"], r["depart_date"], r["return_date"]),
        })
        if len(picked) >= n:
            break
    return picked


def run():
    db = D1()
    me = admin(db)
    site = os.environ.get("SITE_URL", "").strip().rstrip("/")
    manage = f"{site}/u/{me['token']}" if site and me.get("token") else None
    deals = sample_deals(db)
    emails = []
    if deals:
        emails.append(mailer.render(me["name"], deals[:1], manage))
        emails.append(mailer.render(me["name"], deals, manage))
    since = digest._utc(digest.datetime.now(digest.NY) - digest.timedelta(days=4))
    runs, sales, closest = digest.gather(db, me, since) if me.get("id") else ({"runs": 1, "prices": 0, "last": None}, [], [])
    emails.append(digest.render(me, runs, sales, closest, digest._when(since), manage))
    emails.append(mailer.render_welcome(me["name"], manage or site, 35, "ATL", site))
    emails.append(mailer.render_link(me["name"], manage or site))
    emails.append(mailer.render_setup(me["name"], 35, manage))
    for subject, html, text in emails:
        mailer.send(me["email"], f"[Test] {subject}", html, text)
        log.info("sent test: %s", subject)
    log.info("sent %d test emails to the admin", len(emails))


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    run()

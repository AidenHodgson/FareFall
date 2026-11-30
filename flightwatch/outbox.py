"""Send emails the website queued: welcome emails for sign-ups and "email me my link".

The website can't send email itself, so it adds a row to the outbox table and
(when it has a GitHub token) starts the "Send emails" workflow right away.
Every price check also empties the outbox, as a backup.

  python -m flightwatch.outbox
"""
import logging
import os

from . import mailer
from .db import D1

log = logging.getLogger("flightwatch.outbox")


def run(db=None):
    db = db or D1()
    site = os.environ.get("SITE_URL", "").strip().rstrip("/")
    rows = db.query(
        """SELECT o.id, o.kind, u.id AS user_id, u.name, u.email, u.token, u.confirmed,
                  (SELECT COUNT(*) FROM watches w WHERE w.user_id = u.id) AS routes,
                  (SELECT MIN(origin) FROM watches w WHERE w.user_id = u.id) AS origin
           FROM outbox o JOIN users u ON u.id = o.user_id
           WHERE o.sent_at IS NULL AND o.created_at >= datetime('now', '-2 days')
             AND (o.kind NOT LIKE 'code:%' OR o.created_at >= datetime('now', '-15 minutes'))
           ORDER BY o.id LIMIT 50"""
    )
    sent = 0
    for r in rows:
        link = f"{site}/u/{r['token']}"
        if r["kind"] == "welcome":
            subject, html, text = mailer.render_welcome(r["name"], link, r["routes"], r["origin"] or "ATL", site)
        elif r["kind"].startswith("code:"):
            subject, html, text = mailer.render_code(r["name"], r["kind"].split(":", 1)[1])
        elif r["kind"] == "code":
            db.execute("UPDATE outbox SET sent_at = datetime('now') WHERE id = ?", [r["id"]])
            continue
        elif r["kind"].startswith("watchdog"):
            reason = r["kind"].split(":", 1)[1] if ":" in r["kind"] else "Price checks seem to have stopped."
            subject, html, text = mailer.render_watchdog(r["name"], reason, site)
        else:
            subject, html, text = mailer.render_link(r["name"], link)
        try:
            mailer.send(r["email"], subject, html, text)
            # A sign-in code is only useful for 15 minutes; don't keep it around
            kind = "code" if r["kind"].startswith("code:") else r["kind"]
            db.execute("UPDATE outbox SET sent_at = datetime('now'), error = NULL, kind = ? WHERE id = ?", [kind, r["id"]])
            sent += 1
        except Exception as e:
            db.execute("UPDATE outbox SET error = ? WHERE id = ?", [str(e)[:300], r["id"]])
            log.error("outbox %s to user %s failed: %s", r["kind"], r["user_id"], e)
            if isinstance(e, mailer.EmailLoginError):
                break
    # Sign-ups that never opened their link: drop after a week
    db.execute("""DELETE FROM watches WHERE user_id IN
                  (SELECT id FROM users WHERE confirmed = 0 AND created_at < datetime('now', '-7 days'))""")
    db.execute("DELETE FROM users WHERE confirmed = 0 AND created_at < datetime('now', '-7 days')")
    if rows:
        log.info("outbox: sent %d of %d", sent, len(rows))
    return sent


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    run()

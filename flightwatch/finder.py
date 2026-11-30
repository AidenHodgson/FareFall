"""Trip finder: price the places someone's search turned up, then email them the results.

The website queues finder_jobs (one real round-trip search each) and starts the Trip finder
workflow right away; each hourly check also runs leftovers. Results go into the prices table
like any other check, so they show up on the site too.
"""
import json
import logging
import os
from datetime import date

from . import mailer
from .db import D1
from .search import PriceChecker

log = logging.getLogger("flightwatch.finder")
JOBS_PER_RUN = 30


def run(db, checker=None, limit=JOBS_PER_RUN):
    jobs = db.query(f"SELECT * FROM finder_jobs WHERE done = 0 ORDER BY id LIMIT {limit}")
    if jobs:
        checker = checker or PriceChecker()
    for j in jobs:
        dep = date.fromisoformat(j["depart_date"])
        r = None
        try:
            r = checker.check(j["origin"], j["destination"], "ECONOMY", dep, j["nights"])
        except Exception as e:
            log.warning("finder search failed %s-%s: %s", j["origin"], j["destination"], e)
        if r:
            opts = r.get("options") or []
            airline = ",".join(dict.fromkeys(opts[0]["airlines"])) if opts else None
            ret = date.fromordinal(dep.toordinal() + j["nights"])
            db.execute("""INSERT INTO prices (origin, destination, cabin, depart_date, return_date, price, typical, range_low, range_high, airline, stops)
                          VALUES (?, ?, 'ECONOMY', ?, ?, ?, ?, ?, ?, ?, ?)""",
                       [j["origin"], j["destination"], dep.isoformat(), ret.isoformat(), r["price"], r.get("typical"),
                        r.get("range_low"), r.get("range_high"), airline, opts[0]["stops"] if opts else None])
            db.execute("UPDATE finder_jobs SET done = 1, price = ?, typical = ?, airline = ? WHERE id = ?",
                       [r["price"], r.get("typical"), airline, j["id"]])
        else:
            db.execute("UPDATE finder_jobs SET done = 1 WHERE id = ?", [j["id"]])
    sent = notify(db)
    log.info("finder: %d searches, %d emails", len(jobs), sent)
    return len(jobs)


def notify(db):
    """Email each finished search once."""
    ready = db.query("""SELECT s.* FROM finder_searches s WHERE s.notified_at IS NULL AND s.email IS NOT NULL
                        AND NOT EXISTS (SELECT 1 FROM finder_jobs j WHERE j.search_id = s.id AND j.done = 0)
                        AND EXISTS (SELECT 1 FROM finder_jobs j WHERE j.search_id = s.id)""")
    site = os.environ.get("SITE_URL", "").rstrip("/")
    sent = 0
    for s in ready:
        jobs = db.query("SELECT * FROM finder_jobs WHERE search_id = ? AND price IS NOT NULL ORDER BY price", [s["id"]])
        best = {}
        for j in jobs:
            if j["destination"] not in best:
                best[j["destination"]] = j
        params = json.loads(s["params"])
        subject, html, text = mailer.render_finder(s["name"] or "there", params, list(best.values()), site)
        try:
            mailer.send(s["email"], subject, html, text)
            db.execute("UPDATE finder_searches SET notified_at = datetime('now') WHERE id = ?", [s["id"]])
            sent += 1
        except Exception as e:
            log.warning("finder email failed: %s", e)
    return sent


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    run(D1())

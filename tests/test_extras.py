"""Archive log, weekend plan, booked-trip drops, budget watches, school breaks, codes."""
from datetime import date, timedelta

from flightwatch import extras, main, mailer, outbox, schools
from tests.test_run import FakeD1


class Checker:
    def __init__(self, price, typical=None, range_low=None, airline="DL"):
        self.price, self.typical, self.range_low, self.airline = price, typical, range_low, airline
        self.calls = []

    def check(self, origin, dest, cabin, depart, nights):
        self.calls.append((origin, dest, depart, nights))
        return {"price": self.price, "typical": self.typical, "range_low": self.range_low, "range_high": None,
                "options": [{"price": self.price, "airlines": [self.airline], "stops": 0}]}


def test_log_deals_groups_by_month_and_flags_mistakes():
    db = FakeD1()
    d1 = date(2027, 3, 4)
    res = [(d1, d1 + timedelta(days=7), {"price": 300, "typical": 1000, "range_low": 700, "options": []}),
           (d1 + timedelta(days=10), d1 + timedelta(days=17), {"price": 650, "typical": 1000, "range_low": 700, "options": []})]
    mistakes = extras.log_deals(db, "ATL", "FCO", "ECONOMY", res)
    rows = db.query("SELECT * FROM deal_log")
    assert len(rows) == 1 and rows[0]["best_price"] == 300 and rows[0]["mistake"] == 1 and mistakes == ["2027-03"]
    extras.log_deals(db, "ATL", "FCO", "ECONOMY", res)
    assert len(db.query("SELECT * FROM deal_log")) == 1  # same sale, same row


def test_weekend_plan_rotates_and_skips_home():
    plan = extras.weekend_plan({"ATL"}, slot=0, today=date(2026, 12, 1))
    assert len(plan) == extras.WEEKEND_PER_RUN and all(d != "ATL" and f.weekday() == 4 for _, d, f in plan)
    assert plan != extras.weekend_plan({"ATL"}, slot=1, today=date(2026, 12, 1))


def test_booking_drop_alerts_once():
    db = FakeD1()
    db.execute("INSERT INTO users (name, email, token) VALUES ('A', 'a@x.com', 't')")
    dep = (date.today() + timedelta(days=40)).isoformat()
    ret = (date.today() + timedelta(days=47)).isoformat()
    db.execute("INSERT INTO bookings (user_id, origin, destination, depart_date, return_date, airline, price_paid) VALUES (1,'ATL','LIS',?,?,'DL',900)", [dep, ret])
    drops = extras.check_bookings(db, Checker(820))
    assert len(drops) == 1 and drops[0][1] == 820
    extras.mark_booking_alerted(db, drops[0][0]["id"], 820)
    db.execute("UPDATE bookings SET last_checked = NULL")
    assert extras.check_bookings(db, Checker(815)) == []   # not $10 lower than last alert
    db.execute("UPDATE bookings SET last_checked = NULL")
    assert extras.check_bookings(db, Checker(700, airline="AA")) == []  # other airline doesn't count
    subject, html, text = mailer.render_booking_drop("A", drops)
    assert "$80" in subject and "eCredit" in html


def test_budget_watch_uses_real_fares_and_dedupes():
    db = FakeD1()
    db.execute("INSERT INTO users (name, email, token) VALUES ('A', 'a@x.com', 't')")
    db.execute("INSERT INTO budget_watches (user_id, origin, max_price) VALUES (1, 'ATL', 400)")
    dep = (date.today() + timedelta(days=30)).isoformat()
    for dest, price in [("CUN", 350), ("LHR", 700), ("SJU", 390)]:
        db.execute("INSERT INTO prices (origin,destination,cabin,depart_date,return_date,price) VALUES ('ATL',?,'ECONOMY',?,?,?)",
                   [dest, dep, dep, price])
    out = extras.budget_matches(db, Checker(999), lambda c: "x")
    assert [d["destination"] for d in out[1]["deals"]] == ["CUN", "SJU"]
    extras.record_budget(db, out[1]["sent"])
    assert extras.budget_matches(db, Checker(999), lambda c: "x") == {}


def test_budget_confirms_explore_leads_with_a_real_search():
    db = FakeD1()
    db.execute("INSERT INTO users (name, email, token) VALUES ('A', 'a@x.com', 't')")
    db.execute("INSERT INTO budget_watches (user_id, origin, max_price) VALUES (1, 'ATL', 400)")
    dep = (date.today() + timedelta(days=30)).isoformat()
    db.execute("INSERT INTO explore (origin, destination, depart_date, nights, price) VALUES ('ATL','MBJ',?,4,200)", [dep])
    ch = Checker(380)
    out = extras.budget_matches(db, ch, lambda c: "caribbean")
    assert ch.calls and out[1]["deals"][0]["destination"] == "MBJ"


def test_school_breaks_filter_alerts():
    w = {"origin": "ATL", "destination": "CUN", "months_ahead": 12, "drop_pct": 30, "max_price": None,
         "user_school": "uga", "user_breaks_only": 1}
    inside = (date(2027, 3, 6), date(2027, 3, 13), {"price": 300, "typical": 800, "range_low": 600})
    outside = (date(2027, 4, 6), date(2027, 4, 13), {"price": 250, "typical": 800, "range_low": 600})
    deal = main.evaluate_watch(w, [inside, outside], None)
    assert deal["depart"] == "2027-03-06"
    assert schools.break_departures(["uga"], 6, 7, today=date(2026, 12, 1))[0] == (date(2026, 12, 10), 7)


def test_code_email_goes_out_and_is_scrubbed(monkeypatch):
    db = FakeD1()
    db.execute("INSERT INTO users (name, email, token) VALUES ('A', 'a@x.com', 't')")
    db.execute("INSERT INTO outbox (kind, user_id) VALUES ('code:482913', 1)")
    sent = []
    monkeypatch.setattr(mailer, "send", lambda *a: sent.append(a))
    assert outbox.run(db) == 1 and sent[0][1] == "482913 is your FareFall code"
    assert db.query("SELECT kind FROM outbox")[0]["kind"] == "code"

"""School break calendars, shared with the website (data/schools.json)."""
import json
from datetime import date, timedelta
from pathlib import Path

_DATA = json.loads((Path(__file__).resolve().parent.parent / "data" / "schools.json").read_text())
SCHOOLS = _DATA["schools"]
SLACK_DAYS = 1  # a trip may leave a day before a break starts or come back a day after it ends


def breaks(school, today=None):
    """Upcoming breaks for a school key, as dicts with date objects."""
    s = SCHOOLS.get(school or "")
    if not s:
        return []
    today = today or date.today()
    out = []
    for b in s["breaks"]:
        start, end = date.fromisoformat(b["start"]), date.fromisoformat(b["end"])
        if end >= today:
            out.append({**b, "start": start, "end": end})
    return out


def fits(school, depart, ret, today=None):
    """True when the whole trip sits inside one of the school's breaks."""
    slack = timedelta(days=SLACK_DAYS)
    return any(b["start"] - slack <= depart and ret <= b["end"] + slack for b in breaks(school, today))


def break_departures(school_keys, months, nights, today=None):
    """Extra (depart, nights) searches so every break gets checked even if the
    regular every-10-days dates skip over it. A long break (summer, winter) gets its
    first day; a short one gets its first day with the trip cut to fit."""
    today = today or date.today()
    first = today + timedelta(days=7)
    last = today + timedelta(days=30 * months)
    out = set()
    for key in school_keys:
        for b in breaks(key, today):
            if b["start"] < first or b["start"] > last:
                continue
            length = (b["end"] - b["start"]).days
            out.add((b["start"], max(2, min(nights, length))))
    return sorted(out)

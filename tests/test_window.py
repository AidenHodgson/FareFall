from datetime import date

from flightwatch import airlines, window


def test_one_month():
    assert window.describe([date(2027, 10, 4), date(2027, 10, 14)], 17).startswith("October only")


def test_season_span():
    s = window.describe([date(2027, 1, 15), date(2027, 2, 4), date(2027, 2, 24)], 17)
    assert s == "mid-January to late-February (this winter)"
    assert window.share(3, 17) == "3 of 17 departure dates we checked"


def test_single_date():
    assert window.describe([date(2027, 5, 8)], 17).startswith("around May 8")


def test_airline_match_and_describe():
    opt = {"price": 1642, "airlines": ["DL", "KE"], "stops": 1}
    assert airlines.matches(opt, ["DL"])
    assert not airlines.matches(opt, ["UA"])
    assert airlines.describe(opt) == "Delta and Korean Air, 1 stop"
    assert airlines.describe({"airlines": ["DL"], "stops": 0}) == "Delta, nonstop"


def test_trend_verdicts():
    from flightwatch import trend
    flat = [(f"2026-10-{i:02d}", 1000) for i in range(1, 31)]
    assert trend.verdict(flat, 990)["label"] == "Lowest in 60 days"
    rising = [(f"d{i}", 800) for i in range(25)] + [(f"e{i}", 950) for i in range(7)]
    assert trend.verdict(rising, 960)["label"] == "Prices rising"
    falling = [(f"d{i}", 1000) for i in range(25)] + [(f"e{i}", 850) for i in range(7)]
    assert trend.verdict(falling, 870)["label"] == "Lowest in 60 days"  # cheapest wins over "dropping"
    wobbly = [(f"d{i}", 900 + (i % 5) * 40) for i in range(30)]
    assert trend.verdict(wobbly, 1000)["label"] == "Steady"
    assert trend.verdict(flat[:5], 900) is None

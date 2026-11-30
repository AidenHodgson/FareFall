"""Book now or wait: read Google's 60-day price history for a trip."""
from datetime import datetime, timezone
from statistics import median


def series_from_history(raw):
    """Google's [[ms_timestamp, price], ...] -> [["YYYY-MM-DD", price], ...], one point per day."""
    out = {}
    for item in raw or []:
        try:
            ms, price = item[0], item[1]
            day = datetime.fromtimestamp(ms / 1000, tz=timezone.utc).date().isoformat()
            out[day] = int(price)
        except (TypeError, ValueError, IndexError):
            continue
    return sorted(out.items())


def verdict(series, current):
    """Returns {"label", "detail", "tone"} or None. tone: good | wait | neutral | rising."""
    prices = [p for _, p in series]
    if len(prices) < 10 or not current:
        return None
    lo, med = min(prices), median(prices)
    srt = sorted(prices)
    p25 = srt[len(srt) // 4]
    recent = sum(prices[-7:]) / len(prices[-7:])
    prior_pts = prices[-30:-7] or prices[:-7]
    prior = sum(prior_pts) / len(prior_pts) if prior_pts else recent
    span = f"over the last {len(prices)} days"
    if current <= lo * 1.03:
        return {"label": "Lowest in 60 days", "tone": "good",
                "detail": f"${current:,} is at or near the lowest price for this trip {span} (low ${lo:,}). Good time to book."}
    if current <= p25:
        return {"label": "Good time to book", "tone": "good",
                "detail": f"${current:,} is cheaper than most of the last 60 days (usually around ${int(med):,})."}
    if recent > prior * 1.07:
        return {"label": "Prices rising", "tone": "rising",
                "detail": f"This trip has gotten pricier lately (about ${int(prior):,} before, ${int(recent):,} this week). Waiting may cost more."}
    if recent < prior * 0.93:
        return {"label": "Dropping lately", "tone": "wait",
                "detail": f"Prices have been falling (about ${int(prior):,} before, ${int(recent):,} this week). Could be worth waiting."}
    return {"label": "Steady", "tone": "neutral",
            "detail": f"About normal for this trip {span} (usually around ${int(med):,}). No rush either way."}

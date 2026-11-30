from datetime import date

from flightwatch import radar
from fli.models.google_flights.explore import ExploreRegion
from tests.test_run import FakeD1


class FakeRadar:
    def __init__(self, prices):
        self.prices, self.requests, self.failures = prices, 0, 0

    def scan(self, origin, region, depart):
        self.requests += 1
        return dict(self.prices)


def test_flags_route_well_below_its_usual_explore_price():
    db = FakeD1()
    for p in (700, 720, 690, 710):
        db.execute("INSERT INTO radar (origin, destination, depart_date, nights, price) VALUES ('ATL', 'DUB', '2027-03-01', 7, ?)", [p])
    flagged = radar.run_scan(db, {("ATL", "DUB"), ("ATL", "LHR")}, 0, FakeRadar({"DUB": 480, "LHR": 650, "XXX": 10}))
    assert list(flagged) == [("ATL", "DUB")]
    # only watched destinations get stored
    assert db.query("SELECT COUNT(*) n FROM radar WHERE destination = 'XXX'")[0]["n"] == 0


def test_no_flag_without_history():
    db = FakeD1()
    assert radar.run_scan(db, {("ATL", "DUB")}, 0, FakeRadar({"DUB": 300})) == {}


def test_one_request_covers_a_whole_region():
    db = FakeD1()
    fr = FakeRadar({"DUB": 500, "LHR": 600, "CDG": 650})
    radar.run_scan(db, {("ATL", "DUB"), ("ATL", "LHR"), ("ATL", "CDG")}, 0, fr)
    assert fr.requests == radar.DATES_PER_RUN  # 3 European routes, still one request per date


def test_dates_rotate():
    assert radar.scan_dates(0)[0] != radar.scan_dates(1)[0]
    assert radar.REGION_OF["LHR"] == ExploreRegion.EUROPE and radar.REGION_OF["HND"] == ExploreRegion.ASIA

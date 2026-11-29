// Airports, airlines, regions and the starter routes.

export const CABINS = ["ECONOMY", "PREMIUM_ECONOMY", "BUSINESS", "FIRST"];
export const CABIN_NAMES = { ECONOMY: "Economy", PREMIUM_ECONOMY: "Premium economy", BUSINESS: "Business", FIRST: "First" };

// [code, city, region]
export const AIRPORTS = [
  ["ATL", "Atlanta", "us"], ["BOS", "Boston", "us"], ["CLT", "Charlotte", "us"], ["ORD", "Chicago", "us"], ["DFW", "Dallas", "us"],
  ["DEN", "Denver", "us"], ["DTW", "Detroit", "us"], ["IAH", "Houston", "us"], ["LAS", "Las Vegas", "us"], ["LAX", "Los Angeles", "us"],
  ["MIA", "Miami", "us"], ["MSP", "Minneapolis", "us"], ["BNA", "Nashville", "us"], ["MSY", "New Orleans", "us"], ["JFK", "New York JFK", "us"],
  ["EWR", "Newark", "us"], ["MCO", "Orlando", "us"], ["PHL", "Philadelphia", "us"], ["PHX", "Phoenix", "us"], ["SAN", "San Diego", "us"],
  ["SFO", "San Francisco", "us"], ["SEA", "Seattle", "us"], ["TPA", "Tampa", "us"], ["DCA", "Washington Reagan", "us"], ["IAD", "Washington Dulles", "us"],
  ["HNL", "Honolulu", "us"], ["OGG", "Maui", "us"], ["ANC", "Anchorage", "us"], ["SJU", "San Juan", "caribbean"],
  ["YYZ", "Toronto", "canada"], ["YUL", "Montreal", "canada"], ["YVR", "Vancouver", "canada"], ["YYC", "Calgary", "canada"],
  ["CUN", "Cancun", "latam"], ["MEX", "Mexico City", "latam"], ["SJO", "San Jose, Costa Rica", "latam"], ["LIR", "Liberia, Costa Rica", "latam"],
  ["NAS", "Nassau", "caribbean"], ["MBJ", "Montego Bay", "caribbean"], ["PUJ", "Punta Cana", "caribbean"], ["AUA", "Aruba", "caribbean"],
  ["BOG", "Bogota", "latam"], ["LIM", "Lima", "latam"], ["GRU", "Sao Paulo", "latam"], ["EZE", "Buenos Aires", "latam"],
  ["LHR", "London", "europe"], ["DUB", "Dublin", "europe"], ["EDI", "Edinburgh", "europe"], ["CDG", "Paris", "europe"], ["AMS", "Amsterdam", "europe"],
  ["FRA", "Frankfurt", "europe"], ["MUC", "Munich", "europe"], ["BER", "Berlin", "europe"], ["ZRH", "Zurich", "europe"], ["FCO", "Rome", "europe"],
  ["MXP", "Milan", "europe"], ["VCE", "Venice", "europe"], ["BCN", "Barcelona", "europe"], ["MAD", "Madrid", "europe"], ["LIS", "Lisbon", "europe"],
  ["ATH", "Athens", "europe"], ["IST", "Istanbul", "europe"], ["CPH", "Copenhagen", "europe"], ["KEF", "Reykjavik", "europe"], ["PRG", "Prague", "europe"],
  ["VIE", "Vienna", "europe"], ["BRU", "Brussels", "europe"], ["NCE", "Nice", "europe"],
  ["DXB", "Dubai", "middle_east"], ["DOH", "Doha", "middle_east"], ["TLV", "Tel Aviv", "middle_east"], ["CPT", "Cape Town", "africa"],
  ["NRT", "Tokyo Narita", "asia"], ["HND", "Tokyo", "asia"], ["KIX", "Osaka", "asia"], ["ICN", "Seoul", "asia"], ["HKG", "Hong Kong", "asia"],
  ["TPE", "Taipei", "asia"], ["PVG", "Shanghai", "asia"], ["MNL", "Manila", "asia"], ["SGN", "Ho Chi Minh City", "asia"], ["HAN", "Hanoi", "asia"],
  ["BKK", "Bangkok", "asia"], ["SIN", "Singapore", "asia"], ["KUL", "Kuala Lumpur", "asia"], ["DPS", "Bali", "asia"], ["DEL", "Delhi", "asia"],
  ["BOM", "Mumbai", "asia"], ["SYD", "Sydney", "oceania"], ["AKL", "Auckland", "oceania"],
];
export const CITY = Object.fromEntries(AIRPORTS.map(([c, n]) => [c, n]));
export const REGION_OF = Object.fromEntries(AIRPORTS.map(([c, , r]) => [c, r]));
export const REGIONS = [
  ["all", "All"], ["europe", "Europe"], ["asia", "Asia"], ["canada", "Canada"],
  ["latam", "Latin America"], ["caribbean", "Caribbean"], ["us", "U.S."], ["other", "Other"],
];
export const regionOf = (code) => {
  const r = REGION_OF[code];
  return ["europe", "asia", "canada", "latam", "caribbean", "us"].includes(r) ? r : "other";
};

export const AIRLINES = [
  ["DL", "Delta"], ["AA", "American"], ["UA", "United"], ["WN", "Southwest"], ["B6", "JetBlue"],
  ["AS", "Alaska"], ["AC", "Air Canada"], ["AF", "Air France"], ["KL", "KLM"], ["VS", "Virgin Atlantic"],
  ["BA", "British Airways"], ["IB", "Iberia"], ["EI", "Aer Lingus"], ["LH", "Lufthansa"], ["LX", "Swiss"],
  ["TK", "Turkish"], ["QR", "Qatar"], ["EK", "Emirates"], ["KE", "Korean Air"], ["NH", "ANA"],
  ["JL", "Japan Airlines"], ["SQ", "Singapore Airlines"], ["CX", "Cathay Pacific"], ["BR", "EVA Air"],
];
export const AIRLINE_NAME = Object.fromEntries(AIRLINES);
export const AIRLINE_CODES = new Set(AIRLINES.map(([c]) => c));
export const airlineName = (c) => AIRLINE_NAME[c] || c;

// Starter routes every new person gets. Keep in sync with DEFAULT_ROUTES in flightwatch/manage.py.
export const DEFAULT_ORIGIN = "ATL";
export const DEFAULT_ROUTES = [
  ...["LHR", "CDG", "FCO", "AMS", "BCN", "MAD", "FRA", "DUB", "LIS", "ATH",
      "MUC", "ZRH", "VIE", "PRG", "CPH", "EDI", "MXP", "IST", "KEF", "BER"].map((d) => [d, 5, 10]),
  ...["YYZ", "YUL", "YVR"].map((d) => [d, 3, 7]),
  ...["HND", "ICN", "HKG", "SIN", "BKK", "TPE", "KIX", "MNL", "SGN", "DEL", "KUL", "PVG"].map((d) => [d, 7, 14]),
];
export const MAX_ROUTES = 50;

// Same sale rule as the checker (flightwatch/deals.py)
export const SALE_DROP = 30;
export const MIN_SAVINGS = 150;

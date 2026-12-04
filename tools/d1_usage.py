"""Which D1 queries read and write the most rows (Cloudflare GraphQL analytics).

Run by the manual "D1 usage" Action. Needs CF_ACCOUNT_ID and CF_API_TOKEN; the token
needs Account Analytics read. Prints totals per database, then the top queries.
"""
import json
import os
import urllib.error
import urllib.request
from datetime import date, timedelta

acct, token = os.environ["CF_ACCOUNT_ID"].strip(), os.environ["CF_API_TOKEN"].strip()
day = os.environ.get("DAY") or date.today().isoformat()
prev = (date.fromisoformat(day) - timedelta(days=1)).isoformat()


def gql(query, variables):
    req = urllib.request.Request(
        "https://api.cloudflare.com/client/v4/graphql",
        data=json.dumps({"query": query, "variables": variables}).encode(),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    try:
        out = json.load(urllib.request.urlopen(req, timeout=60))
    except urllib.error.HTTPError as e:
        print("HTTP error:", e.code, e.read()[:500])
        return {}
    if out.get("errors"):
        print("GraphQL errors:", json.dumps(out["errors"], indent=1))
    return out.get("data") or {}


def groups(data, name):
    accts = (data.get("viewer") or {}).get("accounts") or [{}]
    return accts[0].get(name) or []


totals = gql("""query($a:string!,$s:Date!,$e:Date!){viewer{accounts(filter:{accountTag:$a}){
  d1AnalyticsAdaptiveGroups(limit:50,filter:{date_geq:$s,date_leq:$e},orderBy:[date_ASC]){
    sum{readQueries writeQueries rowsRead rowsWritten} dimensions{date databaseId}}}}}""",
             {"a": acct, "s": prev, "e": day})
print(f"== Totals per database ({prev} to {day}, UTC) ==")
for g in groups(totals, "d1AnalyticsAdaptiveGroups"):
    d, s = g["dimensions"], g["sum"]
    print(f"{d['date']} {d['databaseId']}  read {s['rowsRead']:>11,}  written {s['rowsWritten']:>9,}  "
          f"queries {s['readQueries']:,}/{s['writeQueries']:,}")

for order in ("sum_rowsRead_DESC", "sum_rowsWritten_DESC"):
    top = gql("""query($a:string!,$s:Date!,$e:Date!){viewer{accounts(filter:{accountTag:$a}){
      d1QueriesAdaptiveGroups(limit:25,filter:{date_geq:$s,date_leq:$e},orderBy:[%s]){
        count sum{rowsRead rowsWritten queryDurationMs} dimensions{databaseId query}}}}}""" % order,
              {"a": acct, "s": day, "e": day})
    print(f"\n== Top queries on {day} by {order} ==")
    for g in groups(top, "d1QueriesAdaptiveGroups"):
        d, s = g["dimensions"], g["sum"]
        q = " ".join(d["query"].split())[:400]
        print(f"\nread {s['rowsRead']:>11,}  written {s['rowsWritten']:>8,}  runs {g['count']:>6,}  "
              f"db {d['databaseId'][:8]}\n  {q}")

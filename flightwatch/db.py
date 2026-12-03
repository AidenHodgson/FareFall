"""Tiny client for Cloudflare D1's HTTP query API."""
import os
import time

import httpx


class D1:
    def __init__(self, account_id=None, database_id=None, api_token=None):
        # .strip() because secrets pasted on a phone often pick up a trailing newline
        self.account_id = (account_id or os.environ["CF_ACCOUNT_ID"]).strip()
        self.database_id = (database_id or os.environ["D1_DATABASE_ID"]).strip()
        self.api_token = (api_token or os.environ["CF_API_TOKEN"]).strip()
        self.url = (
            f"https://api.cloudflare.com/client/v4/accounts/{self.account_id}"
            f"/d1/database/{self.database_id}/query"
        )
        self.http = httpx.Client(
            headers={"Authorization": f"Bearer {self.api_token}"}, timeout=30
        )
        self.rows_written = 0  # D1 bills writes per row (index entries included); see main.WRITE_BUDGET

    def query(self, sql, params=None):
        """Run one statement and return its rows as dicts.
        Waits and retries if Cloudflare says we're going too fast."""
        body = {"sql": sql, "params": [p for p in (params or [])]}
        for attempt in range(6):
            r = self.http.post(self.url, json=body)
            try:
                data = r.json()
            except ValueError:
                data = {"success": False, "errors": [{"code": r.status_code, "message": r.text[:200]}]}
            if data.get("success"):
                self.rows_written += int((data["result"][0].get("meta") or {}).get("rows_written") or 0)
                return data["result"][0].get("results", [])
            errors = data.get("errors") or []
            throttled = r.status_code == 429 or any(e.get("code") in (971, 10429) for e in errors)
            if throttled and attempt < 5:
                time.sleep(15 * (attempt + 1))
                continue
            raise RuntimeError(f"D1 query failed: {errors} for: {sql[:200]}")

    def execute(self, sql, params=None):
        self.query(sql, params)

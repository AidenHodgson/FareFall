# Seatdip connector for Claude

Seatdip has a remote MCP server, so Claude can look up fares and change your Seatdip setup when you ask.
MCP (Model Context Protocol) is the standard way Claude talks to outside apps. A "connector" is Claude's
name for one of those apps once you add it.

Address: `https://seatdip.aidentjhodgson.workers.dev/mcp`

## Add it to Claude

1. In Claude, open Settings, then Connectors, and choose **Add custom connector**.
2. Name it `Seatdip` and paste the address above. Leave the advanced OAuth fields empty.
3. Click **Connect**. A Seatdip page opens. Type the email you use for Seatdip and press
   **Email me a code**.
4. Type the 6-digit code from the email and press **Connect**. You land back in Claude.

It stays connected as long as it gets used at least once every 90 days. Each person signs in with their
own email, so friends can add it too and only ever see and change their own routes.

## What it can do

Fares (same data as the site):

- `search_deals` best current fare per route, sales first
- `get_route` one route: best fare, typical price, cheapest dates, trend, book-or-wait advice
- `fare_calendar` cheapest fare leaving each day of a month, or every place leaving one day
- `weekend_trips`, `find_trips`, `trip_finder_options`, `school_breaks`

Your account:

- `get_home`, `get_my_account` (routes, booked trips and budget watches, with ids), `get_settings`
- `add_routes`, `update_route` (trip length, cabin, alerts, pause), `remove_route`, `add_route_pack`
- `add_trip`, `remove_trip` (watch a booked flight for price drops)
- `add_budget_watch`, `remove_budget_watch`
- `update_settings` (emails, home airport, nearby airports, airlines, school)

Writes go through the same actions as the website's forms, so the same limits apply.

## How it works

- `web/src/oauth.js` wraps the whole Worker with `@cloudflare/workers-oauth-provider`. The library answers
  `/.well-known/*`, `/oauth/register` and `/oauth/token`, checks the access token on `/mcp`, and passes every
  other request to the site unchanged. Grants and tokens live in the KV namespace `seatdip-oauth`
  (binding `OAUTH_KV`).
- `/authorize` is our page: email, then the same 6-digit code as website sign-in (`auth.js`). The grant
  stores the Seatdip user id, and every tool acts as that user.
- `web/src/mcp.js` is a small hand-written JSON-RPC server (no SDK, no sessions), the same design as
  Basecamp's. Reads call the phone app's API (`api.js`); writes call `userAction` in `account.js`.
- The `global_fetch_strictly_public` flag in `wrangler.toml` lets the sign-in look up Claude's client
  metadata document.

## Testing locally

`npx wrangler dev --local`, then register a client at `/oauth/register`, open `/authorize` with PKCE, and
exchange the code at `/oauth/token`. Locally no email goes out, so put a code in `login_codes` by hand
(the hash is SHA-256 of `userId:code:ADMIN_KEY`, with `seatdip` when ADMIN_KEY isn't set).

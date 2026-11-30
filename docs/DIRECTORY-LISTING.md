# Listing Seatdip in Claude's Connectors Directory

Submit at https://claude.ai/directory/manage (Submit new, then MCP connector). Any paid Claude plan can
submit. After an automatic policy scan it's listed as a Community connector; Anthropic may later move it
to Verified review on its own.

## What to paste into each step

**1. Connection:** `https://seatdip.aidentjhodgson.workers.dev/mcp` (one URL for everyone)

**2. Tools:** syncs from the server. All 19 have a title and readOnlyHint, and every write tool has
destructiveHint (true for update_route, update_settings and the three remove tools).

**3. Listing**
- Name: Seatdip
- One-liner (200 max): Free flight sale alerts. Ask about current fares, price trends and cheap dates, and manage the routes and alerts Seatdip watches for you.
- Description (2,000 max):
  Seatdip checks real round-trip fares from Google Flights every hour on the routes people watch and emails them when one drops well under its normal price. With the connector, Claude can look up today's best fares from your airport, show one route's price history with book-or-wait advice, find the cheapest days in a month, list weekend trips, and suggest places for a school break that match a budget and a vibe. Signed in, Claude can also see and change your Seatdip setup: add, change, pause and remove routes, watch a flight you already booked for a price drop, set "anywhere under $X" budget alerts, and update your settings. Prices are round trip in US dollars and only come from fares Seatdip has actually checked.
- Categories: Travel (plus Productivity if offered)
- Documentation URL: https://seatdip.aidentjhodgson.workers.dev/claude
- Privacy policy URL: https://seatdip.aidentjhodgson.workers.dev/privacy
- Support contact: aidentjhodgson@gmail.com
- Icon: web/public/icon-512.png (also served at /icon-512.png)
- Slug: seatdip (permanent once published)

**4. Use cases:** finding flight deals from your airport; deciding whether to book now or wait; planning a
trip around school breaks or weekends; managing Seatdip fare alerts. Users need a free Seatdip account
(sign up at /start). Reads and writes data.

**5. Company:** Seatdip (personal project by Aiden Hodgson), website https://seatdip.aidentjhodgson.workers.dev

**6. Authentication:** Required. OAuth 2.0 with dynamic client registration and client ID metadata
documents. No client ID or secret to enter.

**7. Data handling:** Own API (fare data is checked from Google Flights by Seatdip's own jobs). No
health data, no sponsored content.

**8. Test & launch:** the reviewer account below. Instructions: "Connect, type the email on the Seatdip
page, press Email me a code, then type the fixed code. The account watches 15 routes from Atlanta, one
booked trip and one budget watch." The code is not in this repo; it's in the settings row
`review_login` (as a hash) and with Aiden. 10 wrong codes lock it for an hour.
- Email: aidentjhodgson+seatdipreview@gmail.com

**9. Compliance:** all seven apply cleanly (no money movement, no AI media, no conversation data).

## Things to know

- The workers.dev address works, but a custom domain would look more trustworthy and must stay the same
  once listed. Worth buying the domain before submitting.
- The review account has sale emails off.

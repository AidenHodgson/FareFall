# FareFall app

Expo (SDK 58) iPhone app for FareFall. It reads the website's `/api/v1`, signs in with a 6-digit email code,
and registers for push so sale alerts land on the phone as well as by email.

Tabs: Deals (your fares when signed in, everyone's otherwise), Calendar (cheapest day to leave), You (sign in,
push, booked trips, routes). Route detail has the book-or-wait call, every date, a bag estimate and Share.

```bash
npm install
npx expo start            # Expo Go works for everything but push
npm run typecheck
```

Push needs a real build: `npx eas-cli@latest init` (adds the EAS project id to app.json), then
`npx eas-cli@latest build --profile development --platform ios`. Bundle id: `com.aidenhodgson.farefall`.

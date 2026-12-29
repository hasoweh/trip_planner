# Trip Planner

Plan trips day by day: days off in a calendar, activities, bookings to make, and Google Maps routes.
An offline-first PWA, deployed like the workout tracker. All data stays on the device.

## On the phone

1. Once: in the repository's **Settings > Pages**, set Source to **GitHub Actions**. (On GitHub's free plan the repository has to be public.)
2. Push to `main`. `.github/workflows/deploy.yml` tests and deploys.
3. Open `https://hasoweh.github.io/trip_planner/` in Chrome, then ⋮ > **Install app**.

Updates download in the background and show the next time the app is opened.
Once installed, the app is also in Android's share sheet, so Google Maps places and routes can be shared to it.

## Code

Plain HTML, CSS and JavaScript in `site/`. There is no build step.

| File | What it is |
| --- | --- |
| `core.js` | Trip logic: dates, nights without a stay, Maps links. No UI. |
| `app.js`, `style.css` | The screens |
| `sw.js`, `manifest.webmanifest` | Offline use, installing, share target. New files must be added to the list in `sw.js`. |

```sh
npx serve site                  # try it on a computer
node --test test/core.test.js   # logic
node test/ui.js                 # walks through the app in a browser, needs Playwright
```

The share button on a trip sends the itinerary as text or saves a calendar file (`.ics`) to import into Google Calendar.

The font is Overpass (licence in `site/fonts`).

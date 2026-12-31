# Trip Planner

Plan trips day by day: days off in a calendar, activities, bookings to make, and Google Maps routes.
An offline-first PWA, deployed like the workout tracker. All data stays on the device, except place names, which go to Google if you turn on the map.

## On the phone

1. Once: in the repository's **Settings > Pages**, set Source to **GitHub Actions**. (On GitHub's free plan the repository has to be public.)
2. Push to `main`. `.github/workflows/deploy.yml` tests and deploys.
3. Open `https://hasoweh.github.io/trip_planner/` in Chrome, then ⋮ > **Install app**.

Updates download in the background and show the next time the app is opened.
Once installed, the app is also in Android's share sheet, so Google Maps places and routes can be shared to it.

## Map of each day

The Plan tab shows the day's places on a Google map once a Google Maps key is entered in the app's **Settings** (top right on the Calendar screen).
The key is stored on the device only. Never commit it: this repository is public.

The key needs **Maps JavaScript API** and **Places API (New)**. Restrict it to those two APIs and to the website `https://hasoweh.github.io/*`
(without `/trip_planner`: browsers only tell Google the first part of the address).

## Code

Plain HTML, CSS and JavaScript in `site/`. There is no build step.

| File | What it is |
| --- | --- |
| `core.js` | Trip logic: dates, nights without a stay, Maps links. No UI. |
| `map.js` | The map of a day: loads Google Maps, finds the places, draws the pins. |
| `app.js`, `style.css` | The screens |
| `sw.js`, `manifest.webmanifest` | Offline use, installing, share target. New files must be added to the list in `sw.js`. |

```sh
npx serve site                  # try it on a computer
node --test test/core.test.js   # logic
node test/ui.js                 # walks through the app in a browser, needs Playwright
```

The share button on a trip sends the itinerary as text or saves a calendar file (`.ics`) to import into Google Calendar.

The font is Overpass (licence in `site/fonts`).

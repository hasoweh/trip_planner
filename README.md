# Trip Planner

An Android app for planning trips: days off in a calendar, a plan for each day, bookings to make, and Google Maps routes.
It works offline and has no internet permission. Links open in Google Maps or the browser.

## Install on a phone

1. Open the latest successful run under **Actions > Build app** and download the `trip-planner` artifact.
2. Unzip it on the phone and tap `trip-planner.apk`. Android asks once to allow installs from that app.
   On Samsung phones, **Auto Blocker** (Settings > Security and privacy) has to be off while installing.

Newer builds install over older ones and keep all trips.

## Code

| Path | What it is |
| --- | --- |
| `app/src/main/assets/core.js` | Trip logic: dates, nights without a stay, Maps links, reminders. No UI. |
| `app/src/main/assets/app.js`, `style.css` | The screens |
| `app/src/main/java/...` | Android shell: storage, sharing, reminders, backup files |

```sh
node --test test/core.test.js   # logic
node test/ui.js                 # walks through the app in a browser, needs Playwright
gradle assembleRelease          # needs the Android SDK
```

To try the UI on a computer, open `app/src/main/assets/index.html` in a browser.

`app/sideload.keystore` signs every build so that updates install in place. Its password is public in `app/build.gradle`,
so make a new key before publishing the app or this repository. The font is Overpass (licence in `assets/fonts`).

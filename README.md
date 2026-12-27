# Platewise

> **Early concept, prototype and experiment.** This project explores what a photo-first food diary could look like. It is **still heavily untested** and not a finished product, its calorie estimates have not been validated, and it is not medical or dietary advice.

A food diary for iOS and Android. Take a photo or a short video, share a screenshot, scan a barcode, search, or type what you had. AI drafts the meal, the calories come from a food database, and nothing is logged until you have checked it.

| Log food any way you like | Check the draft | See the day |
| --- | --- | --- |
| ![Ways to log food](docs/screenshots/log-food.png) | ![A meal draft with an estimated calorie range](docs/screenshots/check-meal.png) | ![The diary for today](docs/screenshots/diary.png) |

The screenshots show demo mode, with sample data and a drawn test picture.

## What it does

- **Photo, short video or screenshot.** Point the camera, pick from the gallery, or share a picture from another app. Delivery orders, menus and nutrition labels are handled too.
- **Typing, barcode, search and manual entry** are always there. Search works offline, and none of the last three needs AI.
- **Estimates look like estimates.** Photo results show a calorie range and the source of every food.
- **Quick to correct.** Change an amount, add the cooking fat a camera cannot see, or write "it was turkey, not chicken".
- **Private by default.** No account. The diary stays on the phone, AI is off until you allow it, and you can export the diary as a CSV file or delete your data at any time. A privacy page in the app says what is stored and what is sent.
- **Calm.** The target is optional, there are no streaks or red warnings, and the numbers can be hidden.

## Status

An early concept and prototype (0.1), built as an experiment and still heavily untested. Expect bugs, rough edges and breaking changes. There are automated tests at every level (see [Tests](#tests)), but no one has used it day to day, and it has never run on a real phone.

- **Android:** built and tried on an emulator (Android 15).
- **iOS:** the JavaScript bundle builds, but the app has not been built or run on an iPhone or simulator yet.
- **AI analysis:** tested with fakes and in demo mode, not yet against the live models. Accuracy has not been measured.

"Platewise" is a working name and has not been checked for trademarks.

## Built with

Expo SDK 58, React Native 0.88, React 19.3 and TypeScript 6 for the app. Hono and the Anthropic SDK for the server. SQLite, Zustand, TanStack Query and Zod. Type is set in Instrument Serif and Instrument Sans.

## Run it

You need Node 24 (or 22.13+), pnpm 10 and, for native builds, JDK 17 with the Android SDK, or a Mac with Xcode 26.4+.

```sh
pnpm install
pnpm api       # http://localhost:8787
pnpm mobile    # the Expo dev server, in a second terminal
```

The app uses native modules, so it needs a development build: `pnpm --filter @platewise/mobile android` (or `ios`) builds and installs one.

Without an API key the server runs in **demo mode**: every analysis returns sample data, marked as such in the app. For real analysis copy `apps/api/.env.example` to `apps/api/.env` and set `ANTHROPIC_API_KEY`.

On Windows, turn on long paths and keep the project in a short folder such as `C:\dev\platewise`. `apps/mobile/plugins/with-cmake-version.js` selects a CMake that can handle the long file names React Native generates.

## Tests

```sh
pnpm check        # types, lint and every test except the ones on a device
pnpm e2e          # only the end-to-end tests of the server
pnpm e2e:device   # the app on an Android emulator
```

| Level | What it runs | Where |
| --- | --- | --- |
| Unit | Nutrition maths, meals, targets and the catalogue. The server's routes and analysis. The UI kit, colour contrast and formatting. | `packages/core`, `apps/api`, `apps/mobile/__tests__` |
| Integration | The whole app on its real routes, with a database in memory and stand-ins for camera, network and files. | `apps/mobile/__tests__` |
| End to end, server | The real server as a process, called by the app's own client. | `e2e/api` |
| End to end, device | The installed app on an Android emulator, driven through `adb`. | `e2e/device` |

No test reaches a paid AI service: the server under test runs in demo mode. The server suite refuses to go on with a server that is not in demo mode. The device suite checks the local server before it starts, and its AI journeys require the notice with which the app marks sample data. GitHub Actions runs the same three steps as `pnpm check` (type-check, lint, tests) on every push and pull request: `.github/workflows/ci.yml` lists them one by one. The device tests need an emulator with a development build, so they are run by hand: [e2e/README.md](e2e/README.md) says how.

## How it fits together

```
packages/core    Domain, no framework: nutrition maths, meals, targets, food catalogue, API contracts
apps/api         Hono server: the only place that talks to an AI provider
apps/mobile      Expo app: screens, on-device diary, camera, barcode lookup
e2e              End-to-end tests: the server as a process, and the app on an emulator
tools/catalog    Builds the bundled food catalogue from USDA FoodData Central
tools/licenses   Writes the list of open-source licences that the app shows
docs             Screenshots and the privacy notes
```

What happens to a photo:

1. The phone shrinks and re-encodes it, which drops location and other metadata. A video becomes three still frames.
2. A **vision model** (`VISION_MODEL`) names each food and gives a low, likely and high weight.
3. Plain code searches the USDA catalogue for each food, and a **small model** (`TEXT_MODEL`) picks the matching entry.
4. Plain code computes calories and macros. Only a food without a match falls back to the model's own estimate, and it is labelled so.
5. The user reviews the draft, corrects it if needed, and saves it on the phone.

The small model also handles typed descriptions and corrections such as "it was turkey, not chicken".

Design rules worth keeping:

- **Ports and adapters.** `apps/api/src/analysis/ports.ts` describes what the analysis needs from a model. `providers/` implements it. Another AI provider is one new folder and a change in `main.ts`.
- **One composition root per app**: `apps/api/src/main.ts` and `apps/mobile/src/services/create-app-services.ts`. Everything else receives what it needs, so tests use fakes.
- **One draft.** Every way of logging fills the same draft (`features/draft/draft-store.ts`) and ends on the same review screen.
- **Routes are thin.** Files in `src/app` only point to a feature. Lint rules stop features from importing routes and the UI kit from importing features.
- **One look.** Colours, type, spacing and every control come from `apps/mobile/src/ui`. Screens do not pick their own, and a test checks the contrast of each colour pair in light and dark.
- **Consent is enforced in the API client**, not only on screen: without it no request to the AI leaves the phone.

## Privacy

What the app stores and what it sends is written down in [docs/privacy-policy.md](docs/privacy-policy.md). The app shows the same text under Settings, and links to it before the first question it asks. The notes were written to match what the code does. No lawyer has reviewed them.

## Food data

- **USDA FoodData Central** (public domain) is bundled for offline search: the whole survey list of October 2024 (FNDDS 2021–2023), which is what people in the United States say they eat, and about 200 plain ingredients it does not have, such as raw fish. That makes about 5,600 foods, and still not every food there is. `tools/catalog/build.mjs` builds the bundle from the JSON downloads on <https://fdc.nal.usda.gov/download-datasets> and says how.
- **Open Food Facts** (Open Database License) is queried from the phone for barcodes. Its attribution on the About screen has to stay.

## If this became a real product

- [ ] Host the API behind HTTPS and set `EXPO_PUBLIC_API_URL` for the build. A release build without it stops with an error on start.
- [ ] Replace the in-memory quota (`InMemoryDailyQuota`) with a shared store if you run more than one server. It also resets on restart.
- [ ] Add app attestation (App Attest, Play Integrity). The device id is chosen by the client, so today only the per-connection limit slows down someone determined.
- [ ] Set a spending limit at your AI provider.
- [ ] Measure accuracy and cost on your own set of weighed meals before you make any claim about either.
- [ ] Have the privacy notes reviewed by a lawyer, publish them at a public address, and fill in the store privacy forms: photos, text and the foods of a corrected meal go to your server and to Anthropic. Google's ML Kit, which reads barcodes on Android, collects device and usage data that belongs in the Play Data safety form.
- [ ] Complete the Google Play health apps declaration, and set the 18+ audience in both stores.
- [ ] Have the safety texts and calorie limits reviewed by a dietitian.
- [x] Add a page to the app with the licences of the open-source parts it is built from. It opens from the About screen. `tools/licenses/build.mjs` writes its list from the installed packages, and a test fails when that is out of date.
- [ ] Choose your own name, bundle identifiers and icon.

## Not built yet

Accounts and sync, weight and water tracking, Apple Health and Health Connect, recipes, voice, reminders, subscriptions, and repairing a damaged diary: the app keeps its file and starts a new one.

## Copyright

Copyright © 2026 JCMazza. All rights reserved.

The code is public to read, but no licence to reuse it is granted. The bundled USDA data is in the public domain. Open Food Facts data is available under the Open Database License. The Instrument Serif and Instrument Sans typefaces are used under the SIL Open Font License, and the Material Symbols icons under the Apache License 2.0.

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
- **Private by default.** No account. The diary stays on the phone, AI is off until you allow it, and you can export or delete everything.
- **Calm.** The target is optional, there are no streaks or red warnings, and the numbers can be hidden.

## Status

An early concept and prototype (0.1), built as an experiment and still heavily untested. Expect bugs, rough edges and breaking changes. There are automated tests, but no one has used it day to day, and it has never run on a real phone.

- **Android:** built and tried on an emulator (Android 15).
- **iOS:** the JavaScript bundle builds, but the app has not been built or run on an iPhone or simulator yet.
- **AI analysis:** tested with fakes and in demo mode, not yet against the live models. Accuracy has not been measured.

"Platewise" is a working name and has not been checked for trademarks.

## Built with

Expo SDK 58, React Native 0.88, React 19.3 and TypeScript 6 for the app. Hono and the Anthropic SDK for the server. SQLite, Zustand, TanStack Query and Zod.

## Run it

You need Node 24 (or 22.13+), pnpm 10 and, for native builds, JDK 17 with the Android SDK, or a Mac with Xcode 26.4+.

```sh
pnpm install
pnpm api       # http://localhost:8787
pnpm mobile    # the Expo dev server, in a second terminal
```

The app uses native modules, so it needs a development build: `pnpm --filter @platewise/mobile android` (or `ios`) builds and installs one.

Without an API key the server runs in **demo mode**: every analysis returns sample data, marked as such in the app. For real analysis copy `apps/api/.env.example` to `apps/api/.env` and set `ANTHROPIC_API_KEY`.

```sh
pnpm check     # types, lint and tests for all packages
```

On Windows, turn on long paths and keep the project in a short folder such as `C:\dev\platewise`. `apps/mobile/plugins/with-cmake-version.js` selects a CMake that can handle the long file names React Native generates.

## How it fits together

```
packages/core    Domain, no framework: nutrition maths, meals, targets, food catalogue, API contracts
apps/api         Hono server: the only place that talks to an AI provider
apps/mobile      Expo app: screens, on-device diary, camera, barcode lookup
tools/catalog    Builds the bundled food catalogue from USDA FoodData Central
docs             Screenshots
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
- **Consent is enforced in the API client**, not only on screen: without it no request to the AI leaves the phone.

## Food data

- **USDA FoodData Central** (public domain) is bundled for offline search. The bundle is a starter set. `tools/catalog/build.mjs` also accepts the full JSON downloads from <https://fdc.nal.usda.gov/download-datasets>.
- **Open Food Facts** (Open Database Licence) is queried from the phone for barcodes. Its attribution on the About screen has to stay.

## If this became a real product

- [ ] Host the API behind HTTPS and set `EXPO_PUBLIC_API_URL` for the build. A release build without it stops with an error on start.
- [ ] Replace the in-memory quota (`InMemoryDailyQuota`) with a shared store if you run more than one server. It also resets on restart.
- [ ] Add app attestation (App Attest, Play Integrity). The device id is chosen by the client, so today only the per-connection limit slows down someone determined.
- [ ] Set a spending limit at your AI provider.
- [ ] Measure accuracy and cost on your own set of weighed meals before you make any claim about either.
- [ ] Publish a privacy policy and fill in the store privacy forms: photos, text and the foods of a corrected meal go to your server and to Anthropic.
- [ ] Complete the Google Play health apps declaration, and set the 18+ audience in both stores.
- [ ] Have the safety texts and calorie limits reviewed by a dietitian.
- [ ] Choose your own name, bundle identifiers and icon.

## Not built yet

Accounts and sync, weight and water tracking, Apple Health and Health Connect, recipes, voice, reminders, subscriptions.

## Copyright

Copyright © 2026 JCMazza. All rights reserved.

The code is public to read, but no licence to reuse it is granted. The bundled USDA data is in the public domain. Open Food Facts data is available under the Open Database Licence.

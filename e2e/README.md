# End-to-end tests

Platewise is tested in three layers. Each one catches what the layer before it cannot see.

| Layer | What it runs | Where it lives |
| --- | --- | --- |
| **Unit** | One module on its own, with fakes around it: nutrition maths, the catalogue search, stores, formatting. | Next to the code in `packages/core` and `apps/api`, and in `apps/mobile/__tests__`. |
| **Integration** | Several real parts together inside one test process, with nothing leaving it. The whole Hono app with the demo models and the catalogue is one example (`apps/api/src/http/app.test.ts`), the app's screens with navigation and fake services are another. | In the same places as the unit tests. |
| **End-to-end** | The product as it really runs: the API as a process of its own, spoken to over HTTP, and the app on a device. | This package. |

`pnpm test` runs the first two layers and the API part of the third. It is also what CI runs.

## What this package covers

```
e2e
├── api/                      The API as a real process, driven over HTTP
│   ├── server.ts             Starts and stops the API
│   ├── support.ts            The app's client, a sample photo, a fetch that records
│   └── *.e2e.test.ts
├── device/                   The app on a phone or an emulator
├── vitest.config.ts          Runs api/**/*.e2e.test.ts
└── vitest.device.config.ts   Runs device/**/*.e2e.test.ts
```

The tests in `api/` start the same entry point the product runs, `apps/api/src/main.ts`, on a free port. They talk to it with `HttpMealApi` from `apps/mobile/src/services/meal-api.ts`, the client the phone uses. So the two sides of the contract are tested against each other, and not each against its own idea of the other.

They check that:

- a photo, a description and a correction each come back as a valid draft, marked as sample data, with food values from the bundled catalogue
- nothing is sent until the user has allowed AI analysis
- every refusal reaches the app with the right meaning: a malformed device id, an invalid body, an unknown path, a body over the size limit
- the daily limits hold, for one phone and for one address, and say when to come back
- several phones are served at the same time
- the server sends its security headers
- the process frees its port when it stops, and the app then reports being offline
- a server that will not start says why, and the failing test shows it

### No test here can cost money

Without `ANTHROPIC_API_KEY` the API runs in demo mode and answers with sample data. `api/server.ts` makes sure of that in three ways:

1. It builds the environment of the server from nothing. A key in your shell or in a CI job is not handed down.
2. It reads no `.env` file. Only the API's own `dev` and `start` scripts load `apps/api/.env`.
3. It refuses to hand out a server whose `/health` does not say `demo: true`.

## Run it

```sh
pnpm e2e            # every API end-to-end test, 10 to 20 seconds
pnpm e2e limits     # only the files with "limits" in their name
```

Nothing has to be running first. Each test file starts the servers it needs and stops them again.

A start can take a few seconds on a cold or busy machine, because the API is compiled on the way. Files run one at a time for that reason.

## On a device

The tests in `device/` use the installed app the way a person does. They read what is on the screen from the accessibility tree, and they tap, type and swipe through `adb`. The driver is part of this package, and nothing is installed on the device.

They run on Android, by hand. They are never part of `pnpm test` or CI.

```
device
├── adb.ts, device.ts, screen.ts   The driver: runs adb, reads the screen, taps and types
├── config.ts, preflight.ts        The settings below, and the checks before the first tap
├── support.ts                     What the journeys share: the fresh start, the words of the app, common steps
├── driver.unit.test.ts            Tests of the driver that need no device. Part of `pnpm test`
└── *.e2e.test.ts                  One journey each
```

### What is covered

Each file is one journey. It wipes the data of the app first, so it begins like a fresh install and no file depends on another.

| File | Journey |
| --- | --- |
| `first-start` | The welcome screen, the privacy notes and back, the age question, the empty diary, and the open-source licences with the text of one. |
| `log-without-ai` | Search a food and add it, enter one by hand, and find both in the diary with the right total. |
| `log-with-ai` | The question before AI is used, a described meal whose estimates are typed over, then the camera with the question Android asks, and a photo. |
| `unfinished-meal` | A meal, or changes to one, that nobody saved: they wait in the diary, also after the app was closed, and can be opened, added to, kept or discarded. |
| `diary` | Change an amount, delete a meal, set a target, look at Trends, hide the numbers, and find it all again after a restart. |
| `shared-picture` | A picture shared from another app, also when Android has ended Platewise in the background. Only with a release build: a development build opens its own launcher first, and the picture gets lost there. |
| `other-days` | Move a meal to the day before, log it again today, and open a day of the chart in the diary. |
| `daily-target` | The form that suggests a target, in both kinds of units, and removing the target again. |
| `dark-mode` | The main screens in the dark theme, with a screenshot of each. |
| `delete-data-and-under-18` | "Delete all my data" leads back to the welcome screen. Someone under 18 is kept out, also after a restart and by a link. |

The tests in a file build on each other: each one starts on the screen the one before it left. When one fails, the rest of that file is skipped and says so. No step is tried a second time.

### What has to be running

1. An Android emulator, or a phone with USB debugging on. It has to be unlocked and set to English, because the tests look for the words on the screen, including the question Android asks before the camera is used.
2. A development build of the app on it. `pnpm --filter @platewise/mobile android` builds and installs one. A release build works too, see below.
3. Metro, which hands a development build its JavaScript: `pnpm mobile`.
4. The API without a model key, so that it runs in demo mode: `pnpm api`. That command reads `apps/api/.env`. If the file holds a key, move it away for the run.

Before the first tap the tests check that the app is installed, that the device is set to English, that the API is in demo mode and that Metro answers. If one of these is missing, the run stops and says which. They also let the device reach Metro and the API on this computer (`adb reverse`), and undo that at the end if it was not set up before.

### Run it

```sh
pnpm e2e:device                # every journey, 20 to 25 minutes on an emulator
pnpm e2e:device first-start    # one file
pnpm e2e:device diary dark     # two files
```

The settings come from the environment:

| Variable | Default | What it is |
| --- | --- | --- |
| `PLATEWISE_E2E_DEVICE` | the only device attached | The serial from `adb devices`. Needed when more than one is attached. |
| `PLATEWISE_E2E_METRO_URL` | `http://localhost:8081` | Where Metro runs. |
| `PLATEWISE_E2E_BUILD` | `dev` | `standalone` for a build with its JavaScript inside. It needs no Metro. |
| `PLATEWISE_E2E_APP_ID` | `app.platewise.mobile` | The Android package of the app. |
| `PLATEWISE_E2E_SCHEME` | `platewise` | The scheme of the links that open the app. |
| `ADB` | `adb` from the Android SDK (`ANDROID_HOME`, `ANDROID_SDK_ROOT` or the usual folder), then from the `PATH` | The adb program. |

With two emulators running and Metro on another port, for example:

```sh
PLATEWISE_E2E_DEVICE=emulator-5554 PLATEWISE_E2E_METRO_URL=http://localhost:8082 pnpm e2e:device
```

In PowerShell, set a variable first with `$env:PLATEWISE_E2E_DEVICE = 'emulator-5554'`.

### With a release build

A release build is not what you see during development. Its JavaScript is inside, its code is shrunk, and Android refuses plain HTTP in it. So run the journeys against one before a release:

```sh
cd apps/mobile
export EXPO_PUBLIC_API_URL=http://localhost:8787
npx expo prebuild --platform android --clean
npx expo run:android --variant release
cd ../..
PLATEWISE_E2E_BUILD=standalone pnpm e2e:device
```

The address has to be set for both `expo` commands. During `prebuild`, `apps/mobile/plugins/with-local-server.js` sees it and lets this one build talk to this computer over plain HTTP. `run:android` writes it into the JavaScript. No other build gets the exception, but it stays in `apps/mobile/android` until that folder is made again with `npx expo prebuild --clean`.

### Screenshots

They go to `e2e/artifacts/device/`, which is not committed.

- `<journey>-<number>-<what>.png`: one at each milestone, numbered in the order the journey reaches them. Running a journey replaces its pictures. The last file holds two journeys, `delete-data` and `under-18`.
- `failed-<what was expected>.png` and `.xml`: the screen at the moment a step failed, and everything that was read from it. The message of the failed test names both files.

The pictures that start with `dark-mode` are there to be looked at. A test can tell that a screen is dark and still says what it should. It cannot tell whether the screen looks right.

### What a run does to the device

- It wipes the data of the app, once for each file. Do not point it at a phone whose diary you want to keep.
- It switches animations off, and `dark-mode` switches the dark theme on. Both are put back at the end.

A run that is killed cannot put anything back. If the device stays dark or without animations:

```sh
adb shell cmd uimode night no
adb shell settings put global window_animation_scale 1
adb shell settings put global transition_animation_scale 1
adb shell settings put global animator_duration_scale 1
```

### Never in CI, never a paid service

CI has no device, so it leaves these tests out. It still checks their types, lints them and runs the unit tests of the driver.

No run is meant to reach an AI model, and three things stand in the way:

1. Before the first tap the driver asks the API for `/health`, and stops unless the answer says `demo: true`.
2. It only takes an API and a Metro on this computer.
3. The tests with AI wait for the words "Sample result", which the app shows only for an answer of the demo models.

The API is always looked for at `http://localhost:8787`, and there is no setting for it. That is where a development build looks too: port 8787 on the computer Metro runs on. So the server that is checked is the server the app talks to.

One thing the tests cannot see is whether the app was built to talk to another server. That happens only if `EXPO_PUBLIC_API_URL` was set to something else when Metro was started, or when a release build was made. So leave it unset for a development build, and make a release build as described above. If it pointed somewhere else, the first test with AI would fail at step 3, after one request.

### Good to know

- Reading the screen takes two to three seconds, because Android hands over the whole accessibility tree each time. Most of the run time goes there.
- On a busy computer `adb` now and then holds an answer back for half a minute, or loses the device for a moment. The driver waits and asks again where that is safe, opens the way to the local servers again, and prints a line when a command took long. A tap that was on its way at that moment is not sent a second time, so the test it belongs to fails.
- A day in the diary ends at midnight on the device. A run that is under way at that moment can fail.
- The camera of an emulator shows a made-up scene. That is enough here: the demo server answers the same for every picture.
- Leave the code of the app alone while a run is under way. When a file is saved, Metro refreshes the app, and that can take a journey off the screen it was on.
- Not covered on a device: scanning a barcode, importing a picture or a video, recording a video, and the export of the diary. They need a real picture, or a screen that belongs to Android. Some of what the app does with them is tested without a device in `apps/mobile/__tests__`.
- iOS is not covered. The driver speaks `adb`.

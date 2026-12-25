import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, it } from 'vitest';
import { Adb, quoteForDevice } from './adb';
import { readConfig } from './config';
import { absent, control } from './screen';
import { AI_QUESTION, ANSWER_MS, CHECK_YOUR_MEAL, COLD_START_MS, SAMPLE_RESULT, SAVE_MS, UP, addToDiary, dayTotal, journey } from './support';

const { appId, build } = readConfig();

/** What the demo server sees in every picture, whatever is on it. */
const ANSWER = {
  total: '665 kcal, estimated range 570–780 kcal',
  meal: 'Salmon, rice and broccoli, about 665 kcal · 3 items',
  kcal: 665,
} as const;

/** The row in the diary that leads back to a meal nobody has saved yet. */
const UNFINISHED = 'Unfinished meal, Not saved yet. Tap to continue.';

/** A picture that is part of this project, and where it goes among the pictures of the device. */
const PICTURE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../apps/mobile/assets/images/splash-icon.png');
const NAME = 'platewise-device-test.png';
const ON_DEVICE = `/sdcard/Pictures/${NAME}`;
const PICTURES = 'content://media/external/images/media';
const NAMED = `--where ${quoteForDevice(`_display_name='${NAME}'`)}`;

const KEY_HOME = 3;

/** Puts the picture where the phone keeps those of its user, and returns the address that other apps know it by. */
async function addToPictures(adb: Adb): Promise<string> {
  await adb.run(['push', PICTURE, ON_DEVICE]);
  await adb.shell(`content call --uri content://media --method scan_file --arg ${ON_DEVICE}`);
  const rows = await adb.shell(`content query --uri ${PICTURES} --projection _id ${NAMED}`);
  const id = /\b_id=(\d+)/.exec(rows)?.[1];
  if (!id) throw new Error(`The picture is not among those of the device. The device says: ${rows.trim().slice(0, 200)}`);
  return `${PICTURES}/${id}`;
}

async function removeFromPictures(adb: Adb): Promise<void> {
  await adb.shell(`content delete --uri ${PICTURES} ${NAMED}; rm -f ${ON_DEVICE}`);
}

/**
 * Shares the picture with the app, as the share sheet does. The address is there twice: the app reads the second one, and adb
 * passes on the right to open the picture only for the first.
 */
async function share(adb: Adb, picture: string): Promise<void> {
  await adb.shell(
    `am start -W -a android.intent.action.SEND -d ${picture} -t image/png --eu android.intent.extra.STREAM ${picture} --grant-read-uri-permission ${appId}/.MainActivity`,
  );
}

/** Goes to the home screen and ends the app there, as Android does by itself when it needs the memory. */
async function endInBackground(adb: Adb): Promise<void> {
  await adb.shell(`input keyevent ${KEY_HOME}`);
  for (let tries = 0; tries < 20; tries += 1) {
    // This ends an app only once it is out of view and has put away what it needs to come back.
    await adb.shell(`am kill ${appId}`);
    await sleep(500);
    if ((await adb.shell(`pidof ${appId} || true`)).trim() === '') return;
  }
  throw new Error('The app is still running in the background.');
}

// A development build that is not running opens its own launcher first, and what was shared does not get past that.
describe.skipIf(build === 'dev')('a picture shared from another app', () => {
  const app = journey('shared-picture');
  let adb: Adb;
  let picture: string;

  beforeAll(async () => {
    adb = await Adb.connect();
    picture = await addToPictures(adb);
    return () => removeFromPictures(adb);
  });

  it('starts the app, and ends in a meal to check once AI is allowed', async () => {
    const { device, shot } = app;
    await device.stop();
    await share(adb, picture);
    await device.waitFor(AI_QUESTION, { timeoutMs: COLD_START_MS });
    await device.tap('Allow AI analysis');
    await device.waitForAll([CHECK_YOUR_MEAL, 'Your picture', SAMPLE_RESULT, control('Add to diary', { enabled: true })], { timeoutMs: ANSWER_MS });
    await shot('check-your-meal');
  });

  it('is in the diary once, and does not come back when the app is opened again after Android has ended it', async () => {
    const { device, shot } = app;
    await addToDiary(device, ANSWER.meal);
    await endInBackground(adb);
    await device.launch();
    const diary = [ANSWER.meal, dayTotal(ANSWER.kcal, 1)];
    await device.waitForAll(diary, { timeoutMs: COLD_START_MS });
    await device.staysAs([...diary, absent(CHECK_YOUR_MEAL), absent(UNFINISHED)]);
    await shot('diary-after-a-restart');
  });

  it('gets through as well when Android had ended the app in the background', async () => {
    const { device, shot } = app;
    await endInBackground(adb);
    await share(adb, picture);
    await device.waitForAll([CHECK_YOUR_MEAL, SAMPLE_RESULT, control('Add to diary', { enabled: true })], { timeoutMs: COLD_START_MS });
    await shot('check-your-meal-after-a-restart');

    // It is a meal of its own, beside the one from before.
    await device.tap(UP);
    await device.waitForAll([UNFINISHED, ANSWER.meal, dayTotal(ANSWER.kcal, 1)], { timeoutMs: SAVE_MS });
  });
});

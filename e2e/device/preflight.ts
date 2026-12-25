import type { Adb } from './adb';
import type { DeviceTestConfig } from './config';

const REQUEST_TIMEOUT_MS = 5_000;

async function fetchText(url: string): Promise<string | undefined> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    return response.ok ? await response.text() : undefined;
  } catch {
    return undefined;
  }
}

/** Whether a health answer says the API runs without a model key. */
export function isDemoHealth(body: string | undefined): boolean {
  if (body === undefined) return false;
  try {
    const parsed: unknown = JSON.parse(body);
    return typeof parsed === 'object' && parsed !== null && (parsed as { demo?: unknown }).demo === true;
  } catch {
    return false;
  }
}

/** Whether a language such as "en-US" is English. An empty answer says nothing either way. */
export function isEnglish(language: string): boolean {
  return /^en([-_]|$)/i.test(language.trim());
}

/** The language the device is set to. A device that still has the language it shipped with reports only that one. */
async function deviceLanguage(adb: Adb): Promise<string> {
  const chosen = (await adb.shell('getprop persist.sys.locale').catch(() => '')).trim();
  return chosen || (await adb.shell('getprop ro.product.locale').catch(() => '')).trim();
}

/**
 * Stops with a plain reason when something the tests need is missing, instead of failing later
 * in the middle of a flow.
 */
export async function checkEnvironment(config: DeviceTestConfig, adb: Adb): Promise<void> {
  const installed = await adb.shell(`pm path ${config.appId}`).catch(() => '');
  if (!installed.includes('package:')) {
    throw new Error(
      `Platewise (${config.appId}) is not installed on ${adb.serial}. Build and install it first; e2e/README.md says how.`,
    );
  }

  const language = await deviceLanguage(adb);
  if (language !== '' && !isEnglish(language)) {
    throw new Error(
      `${adb.serial} is set to "${language}". The tests look for English words on the screen, the questions of Android included, and for numbers written like 2,000. Set the language of the device to English.`,
    );
  }

  const health = await fetchText(`${config.apiUrl}/health`);
  if (health === undefined) {
    throw new Error(
      `The Platewise API does not answer at ${config.apiUrl}. Start it without a model key, for example: pnpm --filter @platewise/api dev`,
    );
  }
  if (!isDemoHealth(health)) {
    throw new Error(
      `The API at ${config.apiUrl} is not in demo mode. These tests must never call a paid AI service: start the API without ANTHROPIC_API_KEY.`,
    );
  }

  if (config.build === 'dev') {
    const status = await fetchText(`${config.metroUrl}/status`);
    if (!status?.includes('packager-status:running')) {
      throw new Error(
        `Metro does not answer at ${config.metroUrl}. Start it with: pnpm --filter @platewise/mobile start (or set PLATEWISE_E2E_METRO_URL).`,
      );
    }
  }
}

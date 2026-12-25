import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/**
 * A command is done in a second or two. On a busy computer adb now and then holds an answer back
 * for half a minute, and a tap that was cut off there cannot be sent again without tapping twice.
 */
const DEFAULT_TIMEOUT_MS = 90_000;
/** No command of the tests takes this long by itself. One that does was held up, and the run says so. */
const HELD_UP_MS = 15_000;
/** A full-screen PNG of a large phone is a few megabytes. */
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;
const MAX_ERROR_CHARS = 600;
/** A connection to the device that dropped is back within a second or two. */
const RECONNECT_MS = 30_000;
const RECONNECT_POLL_MS = 500;

export interface RunOptions {
  timeoutMs?: number;
}

/** Places the Android SDK is usually installed, most specific first. */
function sdkRoots(): string[] {
  const home = homedir();
  const roots = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : undefined,
    path.join(home, 'Library', 'Android', 'sdk'),
    path.join(home, 'Android', 'Sdk'),
  ];
  return roots.filter((root): root is string => Boolean(root));
}

/** The adb program: `ADB` if set, then the Android SDK, then whatever is on the PATH. */
export function findAdb(): string {
  if (process.env.ADB) return process.env.ADB;
  const binary = process.platform === 'win32' ? 'adb.exe' : 'adb';
  for (const root of sdkRoots()) {
    const candidate = path.join(root, 'platform-tools', binary);
    if (existsSync(candidate)) return candidate;
  }
  return binary;
}

function execute(binary: string, args: readonly string[], timeoutMs: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile(
      binary,
      [...args],
      { timeout: timeoutMs, maxBuffer: MAX_OUTPUT_BYTES, encoding: 'buffer', windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          const detail = stderr.toString('utf8').trim() || stdout.toString('utf8').trim() || error.message;
          reject(new Error(`adb ${args.join(' ')} failed: ${detail.slice(0, MAX_ERROR_CHARS)}`));
          return;
        }
        resolve(stdout);
      },
    );
  });
}

/**
 * Whether adb says that a command never got to the device, because the connection to it had
 * dropped. Only such a command can be sent again without the risk of doing something twice.
 */
export function neverSent(problem: string): boolean {
  return /\bdevice offline\b|device '[^']*' not found|no devices\/emulators found/.test(problem);
}

/** Quotes one word for the shell on the device. */
export function quoteForDevice(word: string): string {
  return `'${word.replaceAll("'", `'\\''`)}'`;
}

/** Reads the serials of the devices that are ready from the output of `adb devices`. */
export function parseDeviceList(output: string): string[] {
  return output
    .split(/\r?\n/)
    .map((line) => line.trim().split(/\s+/))
    .filter((parts) => parts.length >= 2 && parts[1] === 'device')
    .map((parts) => parts[0] as string);
}

/** Picks the device to test on: the one asked for, or the only one attached. */
export function chooseDevice(ready: readonly string[], wanted: string | undefined): string {
  if (wanted) {
    if (!ready.includes(wanted)) {
      throw new Error(`The device "${wanted}" is not attached or not ready. Ready: ${ready.join(', ') || 'none'}.`);
    }
    return wanted;
  }
  if (ready.length === 0) {
    throw new Error('No Android device or emulator is attached. Start an emulator or plug in a phone with USB debugging on.');
  }
  if (ready.length > 1) {
    throw new Error(`Several devices are attached (${ready.join(', ')}). Set PLATEWISE_E2E_DEVICE to the one to test on.`);
  }
  return ready[0] as string;
}

/** One attached Android device, reached through adb. */
export class Adb {
  private constructor(
    private readonly binary: string,
    readonly serial: string,
  ) {}

  static async connect(wanted: string | undefined = process.env.PLATEWISE_E2E_DEVICE): Promise<Adb> {
    const binary = findAdb();
    let listing: Buffer;
    try {
      listing = await execute(binary, ['devices'], DEFAULT_TIMEOUT_MS);
    } catch (error) {
      throw new Error(
        `Could not run adb (${binary}). Install the Android platform tools, or set ADB to the adb program. ${String(error)}`,
        { cause: error },
      );
    }
    return new Adb(binary, chooseDevice(parseDeviceList(listing.toString('utf8')), wanted));
  }

  /**
   * Runs adb against this device and returns what it printed, byte for byte. On a busy computer the
   * connection to the device drops now and then and is back a moment later. A command that never
   * got to the device for that reason is sent again.
   */
  async run(args: readonly string[], options: RunOptions = {}): Promise<Buffer> {
    const started = Date.now();
    try {
      for (;;) {
        try {
          return await execute(this.binary, ['-s', this.serial, ...args], options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
        } catch (error) {
          if (!neverSent(String(error)) || Date.now() - started >= RECONNECT_MS) throw error;
          await sleep(RECONNECT_POLL_MS);
        }
      }
    } finally {
      const seconds = (Date.now() - started) / 1000;
      if (seconds * 1000 >= HELD_UP_MS) console.warn(`adb ${args.join(' ')} took ${seconds.toFixed(0)} s on ${this.serial}.`);
    }
  }

  /** Runs one command line in the shell on the device. */
  async shell(command: string, options: RunOptions = {}): Promise<string> {
    const output = await this.run(['shell', command], options);
    return output.toString('utf8');
  }

  /** Like `shell`, but the output is not changed on its way back, which binary data needs. */
  execOut(command: string, options: RunOptions = {}): Promise<Buffer> {
    return this.run(['exec-out', command], options);
  }
}

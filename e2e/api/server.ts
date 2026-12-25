import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const API_DIRECTORY = fileURLToPath(new URL('../../apps/api', import.meta.url));

/** The daily limits of `apps/api/src/config.ts`. One that is left out keeps the API's own default. */
const LIMITS = ['DAILY_SCANS_PER_DEVICE', 'DAILY_TEXT_REQUESTS_PER_DEVICE', 'DAILY_REQUESTS_PER_IP'] as const;
export type ApiLimits = Partial<Record<(typeof LIMITS)[number], number>>;

/** All a process needs from the operating system to run. Nothing else is handed down. */
const INHERITED = ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR'] as const;

/** Generous, because CI compiles the API from a cold cache while the other packages run their tests. */
const STARTUP_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 25;
const HEALTH_TIMEOUT_MS = 5_000;
const STOP_GRACE_MS = 5_000;
/** How often to pick a new port when another process took the one that had just been found free. */
const PORT_ATTEMPTS = 3;
const LOG_TAIL_CHARS = 20_000;

export interface ApiServer {
  /** What the app is given as its base URL: the loopback address, without a trailing slash. */
  readonly url: string;
  readonly port: number;
  /** Ends the process. Resolves once it is gone, which is when its port is free again. */
  stop(): Promise<void>;
}

/**
 * Starts the real API (`apps/api/src/main.ts`) as a process of its own, on a free port, and waits
 * until it answers. It always runs in demo mode: no test may reach a paid AI service, so a server
 * that does not say it is on sample data is stopped and never handed out.
 */
export async function startApiServer(limits: ApiLimits = {}): Promise<ApiServer> {
  for (let attempt = 1; ; attempt++) {
    const api = launch(await findFreePort(), limits);
    try {
      await api.ready();
      return { url: api.url, port: api.port, stop: api.stop };
    } catch (error) {
      await api.stop();
      if (attempt === PORT_ATTEMPTS || !api.lostItsPort()) throw error;
    }
  }
}

function launch(port: number, limits: ApiLimits) {
  const url = `http://127.0.0.1:${port}`;
  // `pnpm api` runs the `tsx` command, which is a launcher: it starts a second node process with
  // tsx's loader and waits for it. This starts that second process itself, without a launcher or a
  // shell in between, so the process it holds is the server. Once that has exited the port is free.
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], {
    cwd: API_DIRECTORY,
    env: environmentFor(port, limits),
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  const output = { stdout: '', stderr: '' };
  child.stdout.setEncoding('utf8').on('data', (text: string) => {
    output.stdout = (output.stdout + text).slice(-LOG_TAIL_CHARS);
  });
  child.stderr.setEncoding('utf8').on('data', (text: string) => {
    output.stderr = (output.stderr + text).slice(-LOG_TAIL_CHARS);
  });

  // Without a process id there is no process: it could not be started, and an error event says why.
  const started = child.pid !== undefined;
  let failure: Error | undefined;
  const gone = new Promise<void>((resolve) => {
    child.once('exit', () => {
      resolve();
    });
    child.on('error', (error) => {
      failure = error;
      // What never started will not exit either.
      if (!started) resolve();
    });
  });
  const isGone = () => !started || child.exitCode !== null || child.signalCode !== null;

  // A safety net: should the test process end without stopping the server, the server ends with it.
  const endWithTests = () => {
    child.kill('SIGKILL');
  };
  process.once('exit', endWithTests);
  void gone.then(() => process.off('exit', endWithTests));

  const report = (problem: string) =>
    [
      `The API on port ${port} ${problem}.`,
      ...(failure ? [`error: ${failure.message}`] : []),
      ...(started && child.exitCode !== null ? [`exit code: ${child.exitCode}`] : []),
      ...(child.signalCode === null ? [] : [`ended by: ${child.signalCode}`]),
      `stderr: ${output.stderr.trim() || '(nothing)'}`,
      `stdout: ${output.stdout.trim() || '(nothing)'}`,
    ].join('\n');

  async function ready(): Promise<void> {
    const deadline = performance.now() + STARTUP_TIMEOUT_MS;
    while (performance.now() < deadline) {
      if (isGone()) {
        // Why a start failed is only known a moment after it shows. Node then blames the program
        // even when it is the folder that is missing, so the message names the folder as well.
        await gone;
        throw new Error(report(started ? 'stopped before it was ready' : `could not be started in ${API_DIRECTORY}`));
      }
      // Its own word that it listens comes first. A health check alone could be answered by a
      // different server that took the port in the moment after it was found free.
      const demo = output.stdout.includes(`:${port}`) ? await demoModeOf(url) : undefined;
      if (demo === false) throw new Error(report('is not in demo mode, and these tests must never reach a paid AI service'));
      if (demo) return;
      await delay(POLL_INTERVAL_MS);
    }
    throw new Error(report(`did not print its address and answer GET /health within ${STARTUP_TIMEOUT_MS / 1000} s`));
  }

  async function goneWithin(ms: number): Promise<boolean> {
    const timer = new AbortController();
    const left = await Promise.race([gone.then(() => true), delay(ms, false, { signal: timer.signal }).catch(() => false)]);
    timer.abort();
    return left;
  }

  async function end(): Promise<void> {
    if (isGone()) return;
    // Windows ends the process at once. Elsewhere this asks, and the next step insists.
    child.kill();
    if (await goneWithin(STOP_GRACE_MS)) return;
    child.kill('SIGKILL');
    if (await goneWithin(STOP_GRACE_MS)) return;
    throw new Error(report(`could not be stopped (process ${child.pid ?? 'unknown'})`));
  }

  let stopping: Promise<void> | undefined;
  return {
    url,
    port,
    ready,
    stop: () => (stopping ??= end()),
    lostItsPort: () => output.stderr.includes('EADDRINUSE'),
  };
}

/**
 * Built from nothing rather than copied from this process: a shell or a CI job may well hold a
 * real `ANTHROPIC_API_KEY`, and it is the absence of one that keeps the API on its sample data.
 * No `.env` file is read either, because that is a flag of the start script and not of the API.
 */
function environmentFor(port: number, limits: ApiLimits): Record<string, string> {
  const environment: Record<string, string> = { PORT: String(port) };
  for (const name of INHERITED) {
    const value = process.env[name];
    if (value !== undefined) environment[name] = value;
  }
  for (const name of LIMITS) {
    const limit = limits[name];
    if (limit !== undefined) environment[name] = String(limit);
  }
  return environment;
}

/** A port nobody uses, found by binding the way the API does: every interface, and the system picks. */
async function findFreePort(): Promise<number> {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const address = probe.address();
  probe.close();
  await once(probe, 'close');
  if (address === null || typeof address === 'string') throw new Error('The system did not hand out a port.');
  return address.port;
}

/** Whether the server says it runs on sample data, or `undefined` while it does not answer. */
async function demoModeOf(url: string): Promise<boolean | undefined> {
  try {
    const response = await fetch(`${url}/health`, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
    const body: unknown = await response.json();
    if (!response.ok) return undefined;
    return typeof body === 'object' && body !== null && 'demo' in body && body.demo === true;
  } catch {
    return undefined;
  }
}

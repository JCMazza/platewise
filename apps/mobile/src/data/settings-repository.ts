import { bodyProfileSchema, targetSchema } from '@platewise/core';
import { z } from 'zod';
import type { SqlDatabase } from './sql-database';

/** Raise this when what is sent, or to whom, changes: everyone is then asked again. */
export const AI_CONSENT_VERSION = 1;

/** Every field falls back on its own, so one bad value never resets the others. */
const settingsSchema = z.object({
  ageGate: z.enum(['unknown', 'adult', 'minor']).catch('unknown'),
  hideNumbers: z.boolean().catch(false),
  aiConsent: z.object({ version: z.number(), at: z.string() }).nullable().catch(null),
  profile: bodyProfileSchema.nullable().catch(null),
  target: targetSchema.nullable().catch(null),
});
export type Settings = z.infer<typeof settingsSchema>;

export interface SettingsRepository {
  load(): Promise<Settings>;
  save(settings: Settings): Promise<void>;
  /** Back to the defaults. What was stored is not yet gone from the files of the database: see `deleting.ts`. */
  reset(): Promise<void>;
}

export const DEFAULT_SETTINGS: Settings = settingsSchema.parse({});

export function hasAiConsent(settings: Settings): boolean {
  return settings.aiConsent?.version === AI_CONSENT_VERSION;
}

export class SqliteSettingsRepository implements SettingsRepository {
  constructor(private readonly database: SqlDatabase) {}

  async load(): Promise<Settings> {
    const [row] = await this.database.all<{ value: string }>("SELECT value FROM settings WHERE key = 'app'");
    if (!row) return DEFAULT_SETTINGS;
    try {
      return settingsSchema.parse(JSON.parse(row.value));
    } catch {
      return DEFAULT_SETTINGS;
    }
  }

  async save(settings: Settings): Promise<void> {
    await this.database.run(
      "INSERT INTO settings (key, value) VALUES ('app', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      [JSON.stringify(settings)],
    );
  }

  async reset(): Promise<void> {
    await this.database.run('DELETE FROM settings');
  }
}

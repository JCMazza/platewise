const DAY_MS = 86_400_000;

export interface QuotaDecision {
  allowed: boolean;
  retryAfterSeconds: number;
}

export interface Quota {
  take(key: string, limit: number): QuotaDecision;
}

/**
 * Counts requests per key and UTC day in memory. Enough for one instance; run several behind a
 * load balancer and this needs an implementation backed by shared storage.
 */
export class InMemoryDailyQuota implements Quota {
  private day = -1;
  private readonly used = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  take(key: string, limit: number): QuotaDecision {
    const now = this.now();
    const day = Math.floor(now / DAY_MS);
    if (day !== this.day) {
      this.day = day;
      this.used.clear();
    }
    const used = this.used.get(key) ?? 0;
    if (used >= limit) return { allowed: false, retryAfterSeconds: Math.ceil(((day + 1) * DAY_MS - now) / 1000) };
    this.used.set(key, used + 1);
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

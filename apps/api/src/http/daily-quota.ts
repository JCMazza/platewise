const DAY_MS = 86_400_000;

export interface QuotaDecision {
  allowed: boolean;
  retryAfterSeconds: number;
}

export interface Quota {
  /**
   * Counts one request under each of these keys, which come with their limits. It counts under none of them when one has
   * reached its limit: a request that is refused must not use up what somebody else still has.
   */
  take(limits: Readonly<Record<string, number>>): QuotaDecision;
}

/**
 * Counts requests per key and UTC day in memory. Enough for one instance; run several behind a
 * load balancer and this needs an implementation backed by shared storage.
 */
export class InMemoryDailyQuota implements Quota {
  private day = -1;
  private readonly used = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  take(limits: Readonly<Record<string, number>>): QuotaDecision {
    const now = this.now();
    const day = Math.floor(now / DAY_MS);
    if (day !== this.day) {
      this.day = day;
      this.used.clear();
    }
    const counts = Object.entries(limits).map(([key, limit]) => ({ key, limit, used: this.used.get(key) ?? 0 }));
    if (counts.some(({ used, limit }) => used >= limit)) {
      return { allowed: false, retryAfterSeconds: Math.ceil(((day + 1) * DAY_MS - now) / 1000) };
    }
    for (const { key, used } of counts) this.used.set(key, used + 1);
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

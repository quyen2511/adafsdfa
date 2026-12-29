/** Token bucket: `burst` at once, refilled at `perSecond`. */
export class Bucket {
  private tokens: number;
  private last = Date.now();
  constructor(private readonly burst: number, private readonly perSecond: number) { this.tokens = burst; }
  private refill() {
    const now = Date.now();
    this.tokens = Math.min(this.burst, this.tokens + ((now - this.last) / 1000) * this.perSecond);
    this.last = now;
  }
  get full(): boolean { this.refill(); return this.tokens >= this.burst; }
  take(): boolean {
    this.refill();
    if (this.tokens < 1) return false;
    this.tokens--;
    return true;
  }
}

/** Buckets by key. Idle ones are dropped so memory does not grow. */
export class BucketMap {
  private readonly map = new Map<string, Bucket>();
  constructor(private readonly burst: number, private readonly perSecond: number) {
    setInterval(() => { for (const [k, b] of this.map) if (b.full) this.map.delete(k); }, 60_000).unref();
  }
  take(key: string): boolean {
    let b = this.map.get(key);
    if (!b) this.map.set(key, (b = new Bucket(this.burst, this.perSecond)));
    return b.take();
  }
}

// Tiny in-process job queue: N jobs in parallel, per-job timeout, and a job
// key so the same submission or cut is never queued twice.

export class JobQueue {
  private waiting: { key: string; run: () => Promise<void> }[] = [];
  private keys = new Set<string>();
  private active = 0;
  private idleWaiters: (() => void)[] = [];

  constructor(
    readonly name: string,
    private concurrency: number,
    private timeoutMs: number,
    private onError: (key: string, err: unknown) => Promise<void>,
  ) {}

  /** Returns false when a job with this key is already queued or running. */
  push(key: string, run: () => Promise<void>): boolean {
    if (this.keys.has(key)) return false;
    this.keys.add(key);
    this.waiting.push({ key, run });
    this.next();
    return true;
  }

  get size(): number {
    return this.keys.size;
  }

  /** Resolves when nothing is queued or running (used by tests and e2e). */
  idle(): Promise<void> {
    if (this.keys.size === 0) return Promise.resolve();
    return new Promise((res) => this.idleWaiters.push(res));
  }

  private next(): void {
    while (this.active < this.concurrency && this.waiting.length > 0) {
      const job = this.waiting.shift()!;
      this.active++;
      void this.execute(job).finally(() => {
        this.active--;
        this.keys.delete(job.key);
        if (this.keys.size === 0) this.idleWaiters.splice(0).forEach((f) => f());
        this.next();
      });
    }
  }

  private async execute(job: { key: string; run: () => Promise<void> }): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, rej) => {
      timer = setTimeout(
        () => rej(new Error(`${this.name} job timed out after ${this.timeoutMs / 1000}s`)),
        this.timeoutMs,
      );
    });
    try {
      await Promise.race([job.run(), timeout]);
    } catch (err) {
      console.error(`[${this.name}] ${job.key} failed:`, err);
      try {
        await this.onError(job.key, err);
      } catch (e) {
        console.error(`[${this.name}] ${job.key} error handler failed:`, e);
      }
    } finally {
      clearTimeout(timer);
    }
  }
}

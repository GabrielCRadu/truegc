// Tiny in-process job queue: N jobs in parallel, per-job timeout, and a job
// key so the same submission or cut is never queued twice.
//
// On timeout the job's AbortSignal fires and the error handler runs, but the
// slot stays taken until the job really stops (or a grace period ends), so a
// timed-out render cannot run alongside the next one.

const GRACE_MS = 30_000;

export type JobRun = (signal: AbortSignal) => Promise<void>;

export class JobQueue {
  private waiting: { key: string; run: JobRun }[] = [];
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
  push(key: string, run: JobRun): boolean {
    if (this.keys.has(key)) return false;
    this.keys.add(key);
    this.waiting.push({ key, run });
    this.next();
    return true;
  }

  has(key: string): boolean {
    return this.keys.has(key);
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

  private async execute(job: { key: string; run: JobRun }): Promise<void> {
    const ctrl = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<"timeout">((res) => {
      timer = setTimeout(() => res("timeout"), this.timeoutMs);
    });
    const running = job.run(ctrl.signal);
    try {
      const first = await Promise.race([running.then(() => "done" as const), timeout]);
      if (first === "timeout") {
        const err = new Error(`${this.name} job timed out after ${this.timeoutMs / 1000}s`);
        ctrl.abort(err);
        await this.fail(job.key, err);
        // Hold the slot until the job notices the abort (bounded).
        await Promise.race([running.catch(() => {}), sleep(GRACE_MS)]);
      }
    } catch (err) {
      await this.fail(job.key, err);
    } finally {
      clearTimeout(timer);
    }
  }

  private async fail(key: string, err: unknown): Promise<void> {
    console.error(`[${this.name}] ${key} failed:`, err instanceof Error ? err.message : err);
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await this.onError(key, err);
        return;
      } catch (e) {
        console.error(`[${this.name}] ${key} error handler failed (try ${attempt}):`, e);
        if (attempt < 2) await sleep(2000);
      }
    }
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

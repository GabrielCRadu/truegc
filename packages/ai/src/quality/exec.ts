import { spawn } from "node:child_process";

export type RunResult = { code: number; stdout: string; stderr: string };

/**
 * Run a command, capture output. Resolves on any exit code (ffmpeg writes most
 * of its useful output to stderr, and callers decide what a non-zero code
 * means). Rejects if the binary cannot start or the timeout is hit.
 */
export function run(
  cmd: string,
  args: string[],
  opts: { timeoutMs?: number; signal?: AbortSignal; cwd?: string } = {},
): Promise<RunResult> {
  const timeoutMs = opts.timeoutMs ?? 30_000;
  return new Promise((resolve, reject) => {
    if (opts.signal?.aborted) return reject(new Error(`${cmd} aborted`));
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], cwd: opts.cwd });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);

    const abort = () => child.kill("SIGKILL");
    opts.signal?.addEventListener("abort", abort, { once: true });

    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (err) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", abort);
      reject(new Error(`Failed to start ${cmd}: ${err.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", abort);
      if (opts.signal?.aborted) reject(new Error(`${cmd} aborted`));
      else if (timedOut) reject(new Error(`${cmd} timed out after ${timeoutMs}ms`));
      else resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

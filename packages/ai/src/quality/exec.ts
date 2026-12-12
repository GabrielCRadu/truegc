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
  opts: { timeoutMs?: number } = {},
): Promise<RunResult> {
  const timeoutMs = opts.timeoutMs ?? 30_000;
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);

    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(new Error(`Failed to start ${cmd}: ${err.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (timedOut) reject(new Error(`${cmd} timed out after ${timeoutMs}ms`));
      else resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

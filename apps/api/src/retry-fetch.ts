// fetch for the Supabase client: per-request timeout, and retries on network
// errors ("fetch failed") with backoff. The network to Supabase drops now
// and then; one dropped request should not fail a whole clip or render.
//
// Not retried: HTTP error responses, and database inserts (POST to
// /rest/v1), which could run twice if only the response was lost.
// Storage uploads use upsert, so retrying them is safe.

const DELAYS_MS = [1000, 3000, 8000, 15000];
const DB_TIMEOUT_MS = 30_000;
const STORAGE_TIMEOUT_MS = 10 * 60_000; // clips up to ~50 MB on a slow link

export const retryFetch: typeof fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const isStorage = url.includes("/storage/v1/");
  const retryable = !(method === "POST" && url.includes("/rest/v1/"));
  const timeoutMs = isStorage ? STORAGE_TIMEOUT_MS : DB_TIMEOUT_MS;

  for (let attempt = 0; ; attempt++) {
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    try {
      return await fetch(input, { ...init, signal });
    } catch (err) {
      if (init?.signal?.aborted || !retryable || attempt >= DELAYS_MS.length) throw err;
      console.warn(`fetch failed (${method} ${url.split("?")[0]}), retry ${attempt + 1}/${DELAYS_MS.length}`);
      await new Promise((r) => setTimeout(r, DELAYS_MS[attempt]));
    }
  }
};

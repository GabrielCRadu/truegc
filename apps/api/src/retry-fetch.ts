// fetch that retries network errors ("fetch failed") with backoff. The
// network to Supabase drops now and then; one dropped request should not
// fail a whole clip or render. HTTP error responses are not retried.

const DELAYS_MS = [1000, 3000, 8000, 15000];

export const retryFetch: typeof fetch = async (input, init) => {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetch(input, init);
    } catch (err) {
      const aborted = init?.signal?.aborted;
      if (aborted || attempt >= DELAYS_MS.length) throw err;
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      console.warn(`fetch failed (${url.split("?")[0]}), retry ${attempt + 1}/${DELAYS_MS.length}`);
      await new Promise((r) => setTimeout(r, DELAYS_MS[attempt]));
    }
  }
};

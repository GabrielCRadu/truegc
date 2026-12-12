import type {
  Brand,
  CreateQuestInput,
  Cut,
  Quest,
  Submission,
} from "@truegc/contracts";

// Thin fetch client over the trueGC HTTP API (see docs/api.md).

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export type Api = ReturnType<typeof createApi>;

export type ApiOptions = {
  // Base url used only for links shown to the user (watch urls). Defaults to baseUrl.
  publicBaseUrl?: string;
  // Per request timeout. POST /quests calls an LLM and gets the longer one.
  timeoutMs?: number;
  slowTimeoutMs?: number;
};

const trimSlash = (u: string) => u.replace(/\/+$/, "");

export function createApi(baseUrl: string, opts: ApiOptions = {}) {
  const base = trimSlash(baseUrl);
  const publicBase = trimSlash(opts.publicBaseUrl || baseUrl);
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const slowTimeoutMs = opts.slowTimeoutMs ?? 60_000;

  async function request<T>(
    method: string,
    path: string,
    body?: unknown,
    timeout = timeoutMs,
  ): Promise<T> {
    const signal = AbortSignal.timeout(timeout);
    const timeoutError = () =>
      new ApiError(
        `API did not answer within ${Math.round(timeout / 1000)}s (${method} ${path} at ${base})`,
        0,
      );
    let res: Response;
    let text: string;
    try {
      res = await fetch(base + path, {
        method,
        headers: body === undefined ? undefined : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
      });
    } catch (err) {
      if (signal.aborted) throw timeoutError();
      const msg = err instanceof Error ? err.message : String(err);
      throw new ApiError(`API unreachable at ${base} (${msg})`, 0);
    }
    try {
      text = await res.text();
    } catch (err) {
      if (signal.aborted) throw timeoutError();
      const msg = err instanceof Error ? err.message : String(err);
      throw new ApiError(`API ${method} ${path} response could not be read (${msg})`, res.status);
    }
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!res.ok) {
      const apiMsg =
        data && typeof data === "object" && "error" in data
          ? String((data as { error: unknown }).error)
          : text || res.statusText;
      throw new ApiError(`API ${method} ${path} failed (${res.status}): ${apiMsg}`, res.status);
    }
    return data as T;
  }

  return {
    baseUrl: base,
    publicBaseUrl: publicBase,
    listQuests: () => request<Quest[]>("GET", "/quests"),
    getQuest: (id: string) => request<Quest>("GET", `/quests/${encodeURIComponent(id)}`),
    createQuest: (input: CreateQuestInput) =>
      request<Quest>("POST", "/quests", input, slowTimeoutMs),
    listQuestSubmissions: (questId: string) =>
      request<Submission[]>("GET", `/quests/${encodeURIComponent(questId)}/submissions`),
    createCut: (questId: string) =>
      request<Cut>("POST", `/quests/${encodeURIComponent(questId)}/cuts`),
    getCut: (cutId: string) => request<Cut>("GET", `/cuts/${encodeURIComponent(cutId)}`),
    approveCut: (cutId: string) =>
      request<Cut>("POST", `/cuts/${encodeURIComponent(cutId)}/approve`),
    // Link for the user, so it uses the public base url.
    videoUrl: (submissionId: string) =>
      `${publicBase}/submissions/${encodeURIComponent(submissionId)}/video`,
  };
}

export type { Brand, Cut, Quest, Submission };

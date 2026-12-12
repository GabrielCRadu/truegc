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

export function createApi(baseUrl: string) {
  const base = baseUrl.replace(/\/+$/, "");

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(base + path, {
        method,
        headers: body === undefined ? undefined : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new ApiError(`API unreachable at ${base} (${msg})`, 0);
    }
    const text = await res.text();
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
    listQuests: () => request<Quest[]>("GET", "/quests"),
    getQuest: (id: string) => request<Quest>("GET", `/quests/${encodeURIComponent(id)}`),
    createQuest: (input: CreateQuestInput) => request<Quest>("POST", "/quests", input),
    listQuestSubmissions: (questId: string) =>
      request<Submission[]>("GET", `/quests/${encodeURIComponent(questId)}/submissions`),
    createCut: (questId: string) =>
      request<Cut>("POST", `/quests/${encodeURIComponent(questId)}/cuts`),
    getCut: (cutId: string) => request<Cut>("GET", `/cuts/${encodeURIComponent(cutId)}`),
    videoUrl: (submissionId: string) =>
      `${base}/submissions/${encodeURIComponent(submissionId)}/video`,
  };
}

export type { Brand, Cut, Quest, Submission };

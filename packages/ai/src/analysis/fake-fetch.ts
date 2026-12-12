// Test helper: a Gemini endpoint that returns the given answers in order.
import type { GeminiOptions } from "./gemini";

/** A number is an HTTP status, a string is raw model text, anything else is sent as JSON. */
export function fakeGemini(...answers: unknown[]): { options: GeminiOptions; calls: string[] } {
  const calls: string[] = [];
  const http = (async (_url: unknown, init?: RequestInit) => {
    const answer = answers[calls.length];
    calls.push(String(init?.body));
    if (typeof answer === "number") return new Response("error", { status: answer });
    const text = typeof answer === "string" ? answer : JSON.stringify(answer);
    return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
  }) as typeof fetch;
  return { options: { apiKey: "test", fetch: http, retryMs: 0 }, calls };
}

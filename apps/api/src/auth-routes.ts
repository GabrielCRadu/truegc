// Sign-in for the attendee app. Demo level: there are no session tokens, the
// phone keeps the returned user and sends its id, like the rest of the API.

import type { Hono } from "hono";
import { z } from "zod";
import type { Auth } from "./auth.ts";
import { ApiError, badRequest, conflict, notFound } from "./errors.ts";
import type { Store } from "./ports.ts";

const email = z.string().trim().toLowerCase().pipe(z.email());
const CodeInput = z.object({ email });
const VerifyInput = z.object({
  email,
  code: z.string().trim().regex(/^\d{6,10}$/),
  name: z.string().trim().min(1).max(60),
  termsVersion: z.string().min(1),
});
const ConsentInput = z.object({ userId: z.guid(), termsVersion: z.string().min(1) });

type Parse = <T extends z.ZodType>(req: Request, schema: T) => Promise<z.infer<T>>;

export function registerAuthRoutes(app: Hono, deps: { store: Store; auth?: Auth }, parseBody: Parse) {
  const { store } = deps;
  const auth = () => {
    if (!deps.auth) throw new ApiError(501, "sign-in is not configured");
    return deps.auth;
  };
  // No account without agreeing to the terms in force.
  const requireCurrentTerms = async (version: string) => {
    const terms = await store.getTerms("ro");
    if (!terms) throw notFound("terms");
    if (terms.version !== version) throw conflict("the terms changed, read them again");
  };

  app.post("/auth/code", async (c) => {
    const input = await parseBody(c.req.raw, CodeInput);
    await auth().sendCode(input.email);
    return c.body(null, 204);
  });

  app.post("/auth/verify", async (c) => {
    const input = await parseBody(c.req.raw, VerifyInput);
    await requireCurrentTerms(input.termsVersion);
    if (!(await auth().verifyCode(input.email, input.code))) throw badRequest("wrong or expired code");
    return c.json(await store.signIn(input.email, input.name, input.termsVersion));
  });

  app.post("/auth/consent", async (c) => {
    const input = await parseBody(c.req.raw, ConsentInput);
    await requireCurrentTerms(input.termsVersion);
    await store.acceptTerms(input.userId, input.termsVersion);
    return c.body(null, 204);
  });
}

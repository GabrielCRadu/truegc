// Email one-time codes. Supabase Auth sends and checks them; the account
// itself is a row in public.users.

import { createClient } from "@supabase/supabase-js";
import { ApiError } from "./errors.ts";

export interface Auth {
  sendCode(email: string): Promise<void>;
  /** False when the code is wrong or expired. */
  verifyCode(email: string, code: string): Promise<boolean>;
}

export function createSupabaseAuth(url: string, key: string): Auth {
  // A new client per call: verifying signs the client in, which must never
  // happen to the service client used for the database.
  const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    async sendCode(email) {
      const { error } = await client().auth.signInWithOtp({ email });
      if (!error) return;
      console.error(`sign-in code: ${error.message}`);
      if (error.status === 429) throw new ApiError(429, "too many codes, wait a minute");
      throw new ApiError(502, "the code could not be sent");
    },
    async verifyCode(email, code) {
      const { error } = await client().auth.verifyOtp({ email, token: code, type: "email" });
      return !error;
    },
  };
}

/** Running without keys and tests: no mail, the code is always 000000. */
export const createLocalAuth = (): Auth => ({
  async sendCode() {},
  async verifyCode(_email, code) {
    return code === "000000";
  },
});

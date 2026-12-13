import { createWriteStream } from "node:fs";
import { access, copyFile, mkdir, readFile, rm } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Files } from "./ports.ts";
import { ApiError, badRequest, notFound } from "./errors.ts";

const UPLOADS = "uploads";
const RENDERS = "renders";
const BRAND = "brand";
export const BUCKETS = [UPLOADS, RENDERS, BRAND] as const;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Render uploads are expensive to redo: retry a few times. */
async function withRetry<T>(what: string, fn: () => Promise<T>, tries = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= tries) throw err;
      console.warn(`${what} failed (try ${attempt}/${tries}): ${err instanceof Error ? err.message : err}`);
      await sleep(3000 * attempt);
    }
  }
}

export function createSupabaseFiles(db: SupabaseClient): Files {
  return {
    async createUploadUrl(storagePath) {
      const { data, error } = await db.storage
        .from(UPLOADS)
        .createSignedUploadUrl(storagePath, { upsert: true });
      if (error || !data) throw new ApiError(500, `signed upload url: ${error?.message}`);
      return data.signedUrl;
    },
    async removeUpload(storagePath) {
      const { error } = await db.storage.from(UPLOADS).remove([storagePath]);
      if (error) throw new Error(`remove ${storagePath}: ${error.message}`);
    },
    async exists(storagePath) {
      const { data, error } = await db.storage.from(UPLOADS).exists(storagePath);
      if (error) {
        // storage-js reports a missing object as an error on some versions
        if (/not.?found|404/i.test(error.message)) return false;
        throw new ApiError(500, `storage exists: ${error.message}`);
      }
      return data;
    },
    async downloadUpload(storagePath, destPath, signal) {
      // Stream to disk (clips can be ~50 MB) through a short-lived signed url.
      const { data, error } = await db.storage.from(UPLOADS).createSignedUrl(storagePath, 3600);
      if (error || !data) throw new Error(`signed url ${storagePath}: ${error?.message ?? "no data"}`);
      await mkdir(dirname(destPath), { recursive: true });
      const res = await fetch(data.signedUrl, { signal });
      if (!res.ok || !res.body) throw new Error(`download ${storagePath}: HTTP ${res.status}`);
      await pipeline(Readable.fromWeb(res.body as any), createWriteStream(destPath), { signal });
    },
    async playbackUrl(storagePath, expiresInSec) {
      const { data, error } = await db.storage
        .from(UPLOADS)
        .createSignedUrl(storagePath, expiresInSec);
      if (error || !data) throw new ApiError(500, `signed url: ${error?.message}`);
      return data.signedUrl;
    },
    async uploadRender(localPath, key) {
      const bytes = await readFile(localPath);
      await withRetry("upload render", async () => {
        const { error } = await db.storage
          .from(RENDERS)
          .upload(key, bytes, { contentType: "video/mp4", upsert: true });
        if (error) throw new Error(`upload render: ${error.message}`);
      });
      return db.storage.from(RENDERS).getPublicUrl(key).data.publicUrl;
    },
    async createBrandUploadUrl(key) {
      const { data, error } = await db.storage.from(BRAND).createSignedUploadUrl(key, { upsert: true });
      if (error || !data) throw new ApiError(500, `signed upload url: ${error?.message}`);
      return { uploadUrl: data.signedUrl, url: db.storage.from(BRAND).getPublicUrl(key).data.publicUrl };
    },
  };
}

/**
 * Local disk storage for running without Supabase. Files live under `root`
 * and are served by the API itself at /local-files/:bucket/:path.
 */
export function createLocalFiles(root: string, baseUrl: string): Files & {
  pathFor(bucket: string, key: string): string;
} {
  const rootDir = resolve(root);
  const pathFor = (bucket: string, key: string) => {
    if (!(BUCKETS as readonly string[]).includes(bucket)) throw notFound("bucket");
    const base = resolve(rootDir, bucket);
    const p = resolve(base, key);
    if (!p.startsWith(base + sep)) throw badRequest("bad path");
    return p;
  };
  const urlFor = (bucket: string, key: string) =>
    `${baseUrl}/local-files/${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;

  return {
    pathFor,
    async createUploadUrl(storagePath) {
      return urlFor(UPLOADS, storagePath);
    },
    async removeUpload(storagePath) {
      await rm(pathFor(UPLOADS, storagePath), { force: true });
    },
    async exists(storagePath) {
      return access(pathFor(UPLOADS, storagePath)).then(
        () => true,
        () => false,
      );
    },
    async downloadUpload(storagePath, destPath) {
      await mkdir(dirname(destPath), { recursive: true });
      await copyFile(pathFor(UPLOADS, storagePath), destPath);
    },
    async playbackUrl(storagePath) {
      return urlFor(UPLOADS, storagePath);
    },
    async uploadRender(localPath, key) {
      const dest = pathFor(RENDERS, key);
      await mkdir(dirname(dest), { recursive: true });
      await copyFile(localPath, dest);
      return urlFor(RENDERS, key);
    },
    async createBrandUploadUrl(key) {
      const url = urlFor(BRAND, key);
      return { uploadUrl: url, url };
    },
  };
}

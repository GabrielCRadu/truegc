import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Files } from "./ports.ts";
import { ApiError, badRequest } from "./errors.ts";

const UPLOADS = "uploads";
const RENDERS = "renders";

export function createSupabaseFiles(db: SupabaseClient): Files {
  return {
    async createUploadUrl(storagePath) {
      const { data, error } = await db.storage
        .from(UPLOADS)
        .createSignedUploadUrl(storagePath, { upsert: true });
      if (error || !data) throw new ApiError(500, `signed upload url: ${error?.message}`);
      return data.signedUrl;
    },
    async downloadUpload(storagePath, destPath) {
      const { data, error } = await db.storage.from(UPLOADS).download(storagePath);
      if (error || !data) throw new Error(`download ${storagePath}: ${error?.message ?? "no data"}`);
      await mkdir(dirname(destPath), { recursive: true });
      await writeFile(destPath, Buffer.from(await data.arrayBuffer()));
    },
    async playbackUrl(storagePath, expiresInSec) {
      const { data, error } = await db.storage
        .from(UPLOADS)
        .createSignedUrl(storagePath, expiresInSec);
      if (error || !data) throw new ApiError(500, `signed url: ${error?.message}`);
      return data.signedUrl;
    },
    async uploadRender(localPath, key) {
      const { error } = await db.storage
        .from(RENDERS)
        .upload(key, await readFile(localPath), { contentType: "video/mp4", upsert: true });
      if (error) throw new Error(`upload render: ${error.message}`);
      return db.storage.from(RENDERS).getPublicUrl(key).data.publicUrl;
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
  const pathFor = (bucket: string, key: string) => {
    const base = resolve(root, bucket);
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
  };
}


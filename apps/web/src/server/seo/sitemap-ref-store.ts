import type { SitemapRefFile } from "@eduatlas/seo";
import { BlobNotFoundError, head, put } from "@vercel/blob";
import { isVercelBlobConfigured } from "@/server/media/vercel-blob-object-storage";

const PATH = "seo/sitemap-refs.json";
const MEMORY_TTL_MS = 3_600_000;

let memory: { at: number; file: SitemapRefFile } | undefined;

/** Null when there is no file yet; throws when it exists but cannot be read. */
export async function readSitemapRefFile(): Promise<SitemapRefFile | null> {
  if (!isVercelBlobConfigured()) return null;

  let meta: Awaited<ReturnType<typeof head>>;
  try {
    meta = await head(PATH);
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  }

  // The query string skips the CDN copy of the previous version.
  const response = await fetch(`${meta.url}?v=${meta.uploadedAt.getTime()}`, {
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Sitemap ref file read failed: ${response.status}`);
  const file = (await response.json()) as SitemapRefFile;
  if (file.version !== 1 || !file.refs) throw new Error("Sitemap ref file is not readable.");
  return file;
}

/** For the sitemap routes: keeps the file in memory and never fails a request. */
export async function readSitemapRefFileCached(): Promise<SitemapRefFile | null> {
  if (memory && Date.now() - memory.at < MEMORY_TTL_MS) return memory.file;
  try {
    const file = await readSitemapRefFile();
    if (file) memory = { at: Date.now(), file };
    return file;
  } catch (error) {
    console.error("[eduatlas] sitemap ref file", error instanceof Error ? error.message : error);
    return memory?.file ?? null;
  }
}

export async function writeSitemapRefFile(file: SitemapRefFile): Promise<void> {
  await put(PATH, JSON.stringify(file), {
    access: "public",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
  });
  memory = { at: Date.now(), file };
}

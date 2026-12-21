import type { ObjectStorage, ObjectStoragePutInput } from "@eduatlas/application";
import { del, head, put } from "@vercel/blob";
import sharp from "sharp";

const MAX_EDGE = 1600;
const QUALITY = 80;

const IMAGE_FORMATS = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

type BlobClient = Readonly<{
  put: (
    path: string,
    body: Buffer,
    options: {
      access: "public";
      contentType: string;
      addRandomSuffix: boolean;
      cacheControlMaxAge: number;
    },
  ) => Promise<{ url: string }>;
  del: (path: string) => Promise<void>;
  head: (path: string) => Promise<{ url: string }>;
}>;

/** True when a Blob store is connected to the deployment. */
export function isVercelBlobConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.BLOB_READ_WRITE_TOKEN?.trim() || env.BLOB_STORE_ID?.trim());
}

/**
 * Keeps uploads small: longest edge 1600px, same format so the file extension stays true.
 * Returns the original bytes for non-images, unreadable input, or when nothing is saved.
 */
export async function optimizeImage(data: Uint8Array, contentType: string): Promise<Uint8Array> {
  const format = IMAGE_FORMATS[contentType as keyof typeof IMAGE_FORMATS];
  if (!format) {
    return data;
  }

  try {
    const output = await sharp(data)
      .rotate()
      .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
      .toFormat(format, { quality: QUALITY })
      .toBuffer();
    return output.byteLength < data.byteLength ? output : data;
  } catch {
    return data;
  }
}

export function createVercelBlobObjectStorage(
  client: BlobClient = { put, del, head },
): ObjectStorage {
  return {
    async put(input: ObjectStoragePutInput) {
      const data = await optimizeImage(input.data, input.contentType);
      const result = await client.put(input.path, Buffer.from(data), {
        access: "public",
        contentType: input.contentType,
        addRandomSuffix: false,
        cacheControlMaxAge: 31_536_000,
      });
      return { path: input.path, url: result.url };
    },

    async delete(path: string) {
      try {
        await client.del(path);
      } catch {
        // Deleting is idempotent; older objects live in another store.
      }
    },

    async getUrl(path: string) {
      return (await client.head(path)).url;
    },
  };
}

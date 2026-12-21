import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { storagePathFromDownloadUrl } from "../owner/owner-institution-object-storage";
import { createVercelBlobObjectStorage, optimizeImage } from "./vercel-blob-object-storage";

async function noisyJpeg(width: number, height: number): Promise<Uint8Array> {
  const raw = Buffer.alloc(width * height * 3);
  for (let i = 0; i < raw.length; i += 1) {
    raw[i] = (i * 31) % 251;
  }
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 100 })
    .toBuffer();
}

describe("optimizeImage", () => {
  it("shrinks large images to 1600px and keeps the format", async () => {
    const source = await noisyJpeg(2400, 1200);
    const result = await optimizeImage(source, "image/jpeg");
    const meta = await sharp(result).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(1600);
    expect(result.byteLength).toBeLessThan(source.byteLength);
  });

  it("leaves other files and unreadable images untouched", async () => {
    const data = new Uint8Array([1, 2, 3]);
    expect(await optimizeImage(data, "application/pdf")).toBe(data);
    expect(await optimizeImage(data, "image/png")).toBe(data);
  });
});

describe("createVercelBlobObjectStorage", () => {
  it("stores a public object under the given path and returns its URL", async () => {
    const put = vi.fn(async (path: string) => ({ url: `https://x.public.blob/${path}` }));
    const del = vi.fn(async () => undefined);
    const storage = createVercelBlobObjectStorage({ put, del, head: vi.fn() });

    const result = await storage.put({
      path: "institutions/a/logo/b.pdf",
      contentType: "application/pdf",
      data: new Uint8Array([1]),
    });

    expect(result).toEqual({
      path: "institutions/a/logo/b.pdf",
      url: "https://x.public.blob/institutions/a/logo/b.pdf",
    });
    expect(put).toHaveBeenCalledWith(
      "institutions/a/logo/b.pdf",
      expect.anything(),
      expect.objectContaining({ access: "public", addRandomSuffix: false }),
    );
  });

  it("ignores delete failures", async () => {
    const del = vi.fn(async () => {
      throw new Error("missing");
    });
    const storage = createVercelBlobObjectStorage({ put: vi.fn(), del, head: vi.fn() });
    await expect(storage.delete("gone")).resolves.toBeUndefined();
  });
});

describe("storagePathFromDownloadUrl", () => {
  it("recovers the path of a Blob URL so old files can be deleted", () => {
    expect(
      storagePathFromDownloadUrl(
        "https://abc.public.blob.vercel-storage.com/institutions/a/logo/b.png",
      ),
    ).toBe("institutions/a/logo/b.png");
  });
});

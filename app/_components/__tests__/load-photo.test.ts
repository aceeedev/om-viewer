import { afterEach, describe, expect, it, vi } from "vitest";
import { buildJpeg, buildOmJpeg, buildTiff } from "@/lib/exif/__tests__/helpers/build-jpeg";
import { loadPhotoFile, loadPhotoUrl } from "../load-photo";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const omJpeg = () => new Response(new Uint8Array(buildOmJpeg()), { headers: { "content-type": "image/jpeg" } });

describe("loadPhotoFile", () => {
  it("turns an OM System JPEG into its recipe", async () => {
    const file = new File([buildOmJpeg()], "P1010042.JPG", { type: "image/jpeg" });
    const result = await loadPhotoFile(file);
    if (!result.ok) throw new Error(result.message);
    expect(result.fileName).toBe("P1010042.JPG");
    expect(result.file).toBe(file);
    expect(result.recipe.camera.model).toBeTruthy();
  });

  it("explains a file it can't read", async () => {
    const result = await loadPhotoFile(new File(["hello"], "notes.txt"));
    expect(result).toEqual({ ok: false, fileName: "notes.txt", reason: "not-jpeg", message: "This file isn't a JPEG." });
  });

  it("gives the reason as a fixed code, without the camera make the message names", async () => {
    const tiff = buildTiff([
      { tag: 0x010f, type: "ascii", value: "Canon" },
      {
        tag: 0x8769,
        type: "ifd",
        as: "long",
        value: [{ tag: 0x927c, type: "undefined", value: new Uint8Array(64).fill(7) }],
      },
    ]);
    const result = await loadPhotoFile(new File([buildJpeg(tiff)], "IMG_0001.JPG"));
    expect(result).toMatchObject({ ok: false, reason: "unsupported-makernote" });
    if (!result.ok) expect(result.message).toContain("Canon");
  });

  it("gives an unexpected reason when the file can't be read at all", async () => {
    // As when the file is moved or deleted after it was chosen.
    vi.spyOn(Blob.prototype, "arrayBuffer").mockRejectedValue(new DOMException("Can't read", "NotReadableError"));
    const result = await loadPhotoFile(new File([buildOmJpeg()], "P1010042.JPG"));
    expect(result).toEqual({
      ok: false,
      fileName: "P1010042.JPG",
      reason: "unexpected",
      message: "Something went wrong reading this photo.",
    });
  });
});

describe("loadPhotoUrl", () => {
  it("opens a link exactly like a dropped file", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof globalThis.fetch>(async () => omJpeg()));
    const fromUrl = await loadPhotoUrl("https://example.com/photos/P1010042.JPG?dl=1");
    const fromFile = await loadPhotoFile(new File([buildOmJpeg()], "P1010042.JPG"));
    if (!fromUrl.ok || !fromFile.ok) throw new Error("expected both to open");
    expect(fromUrl.fileName).toBe("P1010042.JPG");
    expect(fromUrl.recipe).toEqual(fromFile.recipe);
  });

  it("labels a failed download with the link itself", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof globalThis.fetch>(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    const result = await loadPhotoUrl("  https://example.com/a.jpg ");
    expect(result).toMatchObject({ ok: false, fileName: "https://example.com/a.jpg", reason: "blocked" });
    if (!result.ok) {
      expect(result.message).toContain("drop it here instead");
      expect(result.phoneMessage).toContain("open it here instead");
    }
  });

  it("labels a downloaded file that isn't a photo with its name", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof globalThis.fetch>(async () => new Response("hello")));
    const result = await loadPhotoUrl("https://example.com/files/readme");
    expect(result).toEqual({ ok: false, fileName: "readme", reason: "not-jpeg", message: "This file isn't a JPEG." });
  });
});

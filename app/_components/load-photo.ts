import { readPhotoMetadata, type ReadErrorCode } from "@/lib/exif";
import { buildRecipe, type Recipe } from "@/lib/recipe";
import { fetchImageFromUrl, type FetchImageErrorCode } from "./fetch-image";

/**
 * Why a photo didn't open, as a fixed code: the photo's own error code, the link's, or `unexpected`
 * when reading it threw. Unlike the message, which can name the camera's make, it never holds anything
 * from the photo or the link, so it's safe to count.
 */
export type LoadFailureReason = ReadErrorCode | FetchImageErrorCode | "unexpected";

/**
 * A photo turned into its recipe, or why it couldn't be. `fileName` labels either one on the page.
 * `phoneMessage`, when there is one, replaces `message` on phones (see `FetchImageError`).
 */
export type LoadResult =
  | { ok: true; fileName: string; recipe: Recipe; file: File }
  | { ok: false; fileName: string; reason: LoadFailureReason; message: string; phoneMessage?: string };

/** Read a dropped or chosen file. Never throws. */
export async function loadPhotoFile(file: File): Promise<LoadResult> {
  try {
    const result = await readPhotoMetadata(file);
    if (!result.ok) return { ok: false, fileName: file.name, reason: result.error.code, message: result.error.message };
    return { ok: true, fileName: file.name, recipe: buildRecipe(result.metadata), file };
  } catch {
    return {
      ok: false,
      fileName: file.name,
      reason: "unexpected",
      message: "Something went wrong reading this photo.",
    };
  }
}

/** Download a pasted link in the browser, then read it like a file. Never throws. */
export async function loadPhotoUrl(url: string, signal?: AbortSignal): Promise<LoadResult> {
  const fetched = await fetchImageFromUrl(url, { signal });
  if (!fetched.ok) {
    const { code, message, phoneMessage } = fetched.error;
    return { ok: false, fileName: url.trim(), reason: code, message, phoneMessage };
  }
  return loadPhotoFile(fetched.file);
}

/**
 * Test-only helpers for cross-checking against exiftool on real photos in `samples/`
 * (gitignored). Tests using these should skip when `samplesRunnable` is false.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

export const SAMPLES_DIR = path.resolve(process.cwd(), "samples");

/** JPEGs anywhere under samples/, as paths relative to it (e.g. "OM-1MarkII/foo.jpg"). */
export const sampleFiles: string[] = existsSync(SAMPLES_DIR)
  ? readdirSync(SAMPLES_DIR, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.jpe?g$/i.test(f))
      .sort()
  : [];

export const hasExiftool = spawnSync("exiftool", ["-ver"]).status === 0;

export const samplesRunnable = hasExiftool && sampleFiles.length > 0;

export type ExiftoolRecord = Record<string, unknown>;

/** Run exiftool once over `files` (relative to samples/) with JSON output; keyed by that relative path. */
export function runExiftool(args: string[], files: string[] = sampleFiles): Map<string, ExiftoolRecord> {
  if (!samplesRunnable) return new Map();
  const json = execFileSync("exiftool", ["-q", "-j", ...args, ...files], {
    cwd: SAMPLES_DIR,
    maxBuffer: 64 * 1024 * 1024,
  }).toString();
  const records = JSON.parse(json) as ExiftoolRecord[];
  return new Map(records.map((r) => [String(r.SourceFile), r]));
}

/** A tag from `exiftool -D` JSON output. */
export interface ExiftoolTag {
  id: number;
  val: unknown;
}

/**
 * Tags of one maker-note sub-IFD, sliced out of exiftool's file-ordered `-D -G1` JSON:
 * from `versionKey` (e.g. "Olympus:CameraSettingsVersion") up to the next "*Version" tag, or
 * until an IFD-level tag ID (0x0100 and up) drops below the one before it.
 *
 * The ID check is needed because JSON keeps one key per tag name, so a sub-IFD's version tag can
 * be missing where it starts. OM Workspace exports have two sub-IFDs whose version tags are both
 * RawDevVersion, so CameraSettings would otherwise run on into RawDevEditStatus (0x010b). IDs
 * below 0x0100 are fields inside binary tags and start over at 0 within a sub-IFD.
 */
export function exiftoolSection(record: ExiftoolRecord, versionKey: string): (ExiftoolTag & { key: string })[] {
  const out: (ExiftoolTag & { key: string })[] = [];
  let inside = false;
  let lastIfdTag = -1;
  for (const [key, value] of Object.entries(record)) {
    if (typeof value !== "object" || value === null || !("id" in value)) continue;
    const tag = value as ExiftoolTag;
    if (key === versionKey) inside = true;
    else if (inside && tag.id === 0 && key.endsWith("Version")) break;
    else if (inside && tag.id >= 0x0100 && tag.id < lastIfdTag) break;
    if (!inside) continue;
    out.push({ ...tag, key });
    if (tag.id >= 0x0100) lastIfdTag = tag.id;
  }
  return out;
}

/**
 * Cross-checks the parser against exiftool on real photos in `samples/` (gitignored).
 * Skipped when exiftool isn't installed or there are no samples.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  entryNumber,
  readPhotoMetadata,
  type Ifd,
  type IfdEntry,
  type PhotoMetadata,
  type ReadResult,
} from "@/lib/exif";
import {
  exiftoolSection,
  runExiftool,
  SAMPLES_DIR,
  sampleFiles,
  samplesRunnable,
  type ExiftoolTag,
} from "@/lib/test-utils/samples";

/** Our entry as exiftool -n would print it, one token per value. */
function tokens(entry: IfdEntry): string[] {
  const v = entry.value;
  switch (v.kind) {
    case "int":
    case "float":
      return v.values.map(String);
    case "rational":
      return v.values.map(({ num, den }) =>
        den === 0 ? (num === 0 ? "undef" : num > 0 ? "inf" : "-inf") : String(num / den),
      );
    case "ascii":
      return [v.text];
    case "bytes":
      return [String.fromCharCode(...v.bytes)];
  }
}

function expectSameValue(entry: IfdEntry, expected: unknown, label: string) {
  if (entry.value.kind === "ascii") {
    expect(entry.value.text.trim(), label).toBe(String(expected).trim());
    return;
  }
  const ours = tokens(entry);
  // exiftool prints a tag with no values (RawDevelopment2's 0x0108) as "".
  const theirs =
    typeof expected === "number" ? [String(expected)] : expected === "" ? [] : String(expected).split(" ");
  expect(ours.length, `${label} value count`).toBe(theirs.length);
  ours.forEach((token, i) => {
    const a = Number(token);
    const b = Number(theirs[i]);
    if (Number.isFinite(a) && Number.isFinite(b)) {
      expect(Math.abs(a - b), `${label}[${i}]: ${token} vs ${theirs[i]}`).toBeLessThanOrEqual(
        1e-9 * Math.max(1, Math.abs(b)),
      );
    } else {
      expect(token, `${label}[${i}]`).toBe(theirs[i]);
    }
  });
}

const hex = (id: number) => `0x${id.toString(16).padStart(4, "0")}`;

/** ImageProcessing tags ExifTool reads as signed, though they're stored unsigned: ColorMatrix and CameraTemperature. */
const SIGNED_IN_EXIFTOOL = new Set([0x0200, 0x1306]);

/**
 * An ImageProcessing entry as ExifTool reads it, where that differs from how it's stored: it reads
 * ColorMatrix and CameraTemperature as signed, prints a one-byte "undefined" tag as a number (the
 * TG-4's 0x101d), and strips the nulls ending ImageProcessingVersion ("010\0" on some compacts).
 * Undefined where ExifTool prints nothing to compare: FaceDetectArea as "(Binary data 191 bytes, …)",
 * and other "undefined" data as text with "?" for the bytes it can't show (0x111b).
 */
function asExiftoolReads(entry: IfdEntry, expected: unknown): IfdEntry | undefined {
  if (typeof expected === "string" && expected.startsWith("(Binary data ")) return undefined;
  const v = entry.value;
  if (v.kind === "int" && SIGNED_IN_EXIFTOOL.has(entry.tag)) {
    return { ...entry, value: { kind: "int", values: v.values.map((n) => (n > 0x7fff ? n - 0x10000 : n)) } };
  }
  if (v.kind !== "bytes") return entry;
  if (typeof expected === "number") return { ...entry, value: { kind: "int", values: [...v.bytes] } };
  if (entry.tag !== 0x0000) return undefined;
  let end = v.bytes.length;
  while (end > 0 && v.bytes[end - 1] === 0) end--;
  return { ...entry, value: { kind: "bytes", bytes: v.bytes.subarray(0, end) } };
}

describe.skipIf(!samplesRunnable)("samples match exiftool", () => {
  // JSON, numeric values (-n), tag IDs (-D), group-1 prefixes.
  const exiftool = runExiftool(["-a", "-u", "-n", "-D", "-G1", "-EXIF:all", "-MakerNotes:all"]);

  describe.each(sampleFiles)("%s", (file) => {
    const record = exiftool.get(file)!;
    const hasCameraSettings = "Olympus:CameraSettingsVersion" in record;
    const hasEquipment = "Olympus:EquipmentVersion" in record;
    // OM Workspace's exports only. exiftool's JSON keeps one key per tag name, so look for names
    // that RawDevelopment2 has and RawDevelopment doesn't. An export whose edits weren't saved has
    // only 0x0001 (0) in it.
    const hasRawDevelopment2 = ["Olympus:RawDevPictureMode", "Olympus:Olympus_RawDevelopment2_0x0001"].some(
      (key) => key in record,
    );
    const hasImageProcessing = "Olympus:ImageProcessingVersion" in record;
    let result: ReadResult;
    let metadata: PhotoMetadata;

    beforeAll(async () => {
      const bytes = readFileSync(path.join(SAMPLES_DIR, file));
      result = await readPhotoMetadata(new Blob([bytes]));
      if (!result.ok) throw new Error(`${file}: ${result.error.message}`);
      metadata = result.metadata;
    });

    it("parses as an OM System JPEG", () => {
      expect(result.ok).toBe(true);
      // OM System bodies write "OM SYSTEM", Olympus ones from 2007 on "OLYMPUS", and older ones
      // "OLYMP". The tests below check the values found under any of them against exiftool.
      expect(["OM SYSTEM", "OLYMPUS", "OLYMP"]).toContain(metadata.makerNote.header);
      // The E-10, E-20 and older compacts keep all their settings in the main maker-note IFD.
      expect(metadata.makerNote.cameraSettings !== undefined).toBe(hasCameraSettings);
      expect(metadata.makerNote.equipment !== undefined).toBe(hasEquipment);
      expect(metadata.makerNote.rawDevelopment2 !== undefined).toBe(hasRawDevelopment2);
      expect(metadata.makerNote.imageProcessing !== undefined).toBe(hasImageProcessing);
    });

    it("EXIF basics match", () => {
      const e = metadata.exif;
      // exiftool prints a blank text tag as "", and an unknown date or offset as spaces around
      // colons ("   :  ") or as zeros ("0000:00:00 00:00:00"); the parser leaves them all out.
      const want = (key: string) => {
        const val = (record[key] as ExiftoolTag | undefined)?.val;
        return typeof val === "string" && /^[\s:0]*$/.test(val) ? undefined : val;
      };
      expect(e.make).toBe(want("IFD0:Make"));
      expect(e.model).toBe(want("IFD0:Model"));
      // exiftool's JSON turns firmware like "1.0" (older compacts) into the number 1.
      const software = want("IFD0:Software");
      if (typeof software === "number") expect(Number(e.software)).toBe(software);
      else expect(e.software).toBe(software);
      expect(e.lensModel).toBe(want("ExifIFD:LensModel"));
      // Only in photos whose EXIF software rewrote (12 samples), as text even when it's all digits.
      const serial = (key: string) => {
        const val = want(key);
        return val === undefined ? undefined : String(val);
      };
      expect(e.bodySerialNumber).toBe(serial("ExifIFD:SerialNumber"));
      expect(e.lensSerialNumber).toBe(serial("ExifIFD:LensSerialNumber"));
      expect(e.exposureTime).toBeCloseTo(want("ExifIFD:ExposureTime") as number, 9);
      // exiftool -n rounds to 10 significant digits, which shows on odd rationals (1.1990033591975868).
      expect(e.fNumber).toBeCloseTo(want("ExifIFD:FNumber") as number, 9);
      expect(e.iso).toBe(want("ExifIFD:ISO"));
      expect(e.focalLength).toBeCloseTo(want("ExifIFD:FocalLength") as number, 9);
      expect(e.exposureCompensation).toBeCloseTo(want("ExifIFD:ExposureCompensation") as number, 9);
      expect(e.dateTimeOriginal).toBe(want("ExifIFD:DateTimeOriginal"));
      expect(e.offsetTimeOriginal).toBe(want("ExifIFD:OffsetTimeOriginal"));
    });

    it.skipIf(!hasCameraSettings)("every CameraSettings tag in 0x0500-0x05ff matches", () => {
      const expected = exiftoolSection(record, "Olympus:CameraSettingsVersion").filter(
        (t) => t.id >= 0x0500 && t.id <= 0x05ff,
      );
      const ours = [...metadata.makerNote.cameraSettings!.values()].filter(
        (e) => e.tag >= 0x0500 && e.tag <= 0x05ff,
      );
      // Bodies with "OLYMP" maker notes record far fewer (14 on the E-1, none on the μ820).
      if (metadata.makerNote.header !== "OLYMP") {
        expect(expected.length, "exiftool CameraSettings 0x05xx tags").toBeGreaterThan(20);
      }
      expect(ours.map((e) => hex(e.tag)).sort()).toEqual(expected.map((t) => hex(t.id)).sort());
      for (const t of expected) {
        expectSameValue(metadata.makerNote.cameraSettings!.get(t.id)!, t.val, `CameraSettings ${hex(t.id)}`);
      }
    });

    it("RawDevEditStatus matches", () => {
      // Only in RawDevelopment (0x2030): OM Workspace changes it when it edits a photo.
      const expected = (record["Olympus:RawDevEditStatus"] as ExiftoolTag | undefined)?.val;
      expect(entryNumber(metadata.makerNote.rawDevelopment?.get(0x010b))).toBe(expected);
    });

    it.skipIf(!hasRawDevelopment2)("every RawDevelopment2 tag matches", () => {
      const block = metadata.makerNote.rawDevelopment2!;
      // The section runs on into RawDevSubIFD, a block inside this one (its pointer is 0x8000).
      const expected = exiftoolSection(record, "Olympus:RawDevVersion").filter((t) => !t.key.includes("RawDevSubIFD"));
      const ours = [...block.values()].filter((e) => e.tag !== 0x8000);
      if (entryNumber(block.get(0x0001)) === 1) {
        expect(expected.length, "exiftool RawDevelopment2 tags").toBeGreaterThan(40);
      }
      expect(ours.map((e) => hex(e.tag)).sort()).toEqual(expected.map((t) => hex(t.id)).sort());
      for (const t of expected) {
        expectSameValue(block.get(t.id)!, t.val, `RawDevelopment2 ${hex(t.id)}`);
      }
    });

    it.skipIf(!hasImageProcessing)("every ImageProcessing tag matches", () => {
      const block = metadata.makerNote.imageProcessing!;
      const expected = exiftoolSection(record, "Olympus:ImageProcessingVersion");
      for (const t of expected) {
        const entry = block.get(t.id);
        expect(entry, `ImageProcessing ${hex(t.id)} present`).toBeDefined();
        const ours = asExiftoolReads(entry!, t.val);
        if (ours) expectSameValue(ours, t.val, `ImageProcessing ${hex(t.id)}`);
      }
    });

    it.skipIf(!hasEquipment)("Equipment text tags match", () => {
      const equipment: Ifd = metadata.makerNote.equipment!;
      const expected = exiftoolSection(record, "Olympus:EquipmentVersion");
      const textTags = [...equipment.values()].filter((e) => e.value.kind === "ascii");
      expect(textTags.length).toBeGreaterThan(0);
      for (const entry of textTags) {
        const t = expected.find((x) => x.id === entry.tag);
        expect(t, `Equipment ${hex(entry.tag)} present in exiftool`).toBeDefined();
        expectSameValue(entry, t!.val, `Equipment ${hex(entry.tag)}`);
      }
    });
  });
});

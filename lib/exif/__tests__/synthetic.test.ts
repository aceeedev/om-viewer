import { describe, expect, it } from "vitest";
import { entryNumbers, entryText, parseJpeg, readPhotoMetadata, type PhotoMetadata } from "@/lib/exif";
import { ascii, buildOmJpeg, type Field } from "./helpers/build-jpeg";

function parseOk(bytes: Uint8Array): PhotoMetadata {
  const result = parseJpeg(bytes);
  if (!result.ok) throw new Error(`expected ok, got ${result.error.code}`);
  return result.metadata;
}

function expectSampleSettings(metadata: PhotoMetadata) {
  const cs = metadata.makerNote.cameraSettings;
  expect(cs).toBeDefined();
  const nums = (tag: number) => entryNumbers(cs!.get(tag));

  expect(nums(0x0520)).toEqual([9, 2]); // PictureMode: Color Profile 1
  expect(nums(0x0521)).toEqual([0, -2, 2]);
  expect(nums(0x0539)).toEqual([-5, 5, 4, 4, 4, 4, 0, -1, 1, 4, 4, 4, 4, 1]); // signed int16
  expect(nums(0x052e)?.slice(0, 12)).toEqual([-31999, 4, -7, 7, -31998, -4, -7, 7, -31997, 0, -7, 7]);
  expect(nums(0x0532)).toEqual([0, 0, 29, 0, -4, 3]);
  expect(nums(0x0537)).toEqual([0, 0, 8, 2, 0, 3]);
  expect(nums(0x0538)).toEqual([3]);
  expect(nums(0x053a)).toEqual([-3]);
  expect(nums(0x053b)).toEqual([1]);
  expect(nums(0x050d)).toEqual([2.7]);
  expect(nums(0x0535)).toEqual([NaN]); // 0/0 rational
  expect(entryText(cs!.get(0x0000))).toBe("0100");

  const eq = metadata.makerNote.equipment;
  expect(entryText(eq?.get(0x0100))).toBe("S0131");
  expect(entryText(eq?.get(0x0203))).toBe("OM 14-42mm F3.5-5.6 III");
}

describe("synthetic OM System / Olympus JPEGs", () => {
  const variants = [
    { header: "OM SYSTEM", le: true },
    { header: "OM SYSTEM", le: false },
    { header: "OLYMPUS", le: true },
    { header: "OLYMPUS", le: false },
    { header: "OLYMP", le: true },
    { header: "OLYMP", le: false },
  ] as const;
  const versions = { "OM SYSTEM": 4, OLYMPUS: 3, OLYMP: 2 };

  it.each(variants)("decodes $header maker notes (littleEndian=$le)", ({ header, le }) => {
    const metadata = parseOk(buildOmJpeg({ header, le }));
    expect(metadata.makerNote.header).toBe(header);
    expect(metadata.makerNote.littleEndian).toBe(le);
    expect(metadata.makerNote.version).toBe(versions[header]);
    expectSampleSettings(metadata);
  });

  it.each(["ifd", "long", "embedded"] as const)("follows sub-IFDs stored as %s", (subIfdAs) => {
    expectSampleSettings(parseOk(buildOmJpeg({ subIfdAs })));
  });

  it.each([true, false])("follows OLYMP sub-IFDs stored inline, as the E-1 to E-500 do (littleEndian=%s)", (le) => {
    const metadata = parseOk(buildOmJpeg({ header: "OLYMP", le, subIfdAs: "embedded" }));
    expect(metadata.makerNote.littleEndian).toBe(le);
    expectSampleSettings(metadata);
  });

  it.each([true, false])("reads an OLYMP maker note in the other byte order from the TIFF header (TIFF littleEndian=%s)", (le) => {
    // Software that rewrites the EXIF can change the TIFF header's order and leave the maker note.
    const metadata = parseOk(buildOmJpeg({ header: "OLYMP", le, makerNoteLe: !le, subIfdAs: "embedded" }));
    expect(metadata.makerNote.littleEndian).toBe(!le);
    expectSampleSettings(metadata);
  });

  it("reads the RawDevelopment2 block of an OM Workspace export", () => {
    // From a PEN raw file developed in Color Profile 1 (issue #53).
    const rawDevelopment2: Field[] = [
      { tag: 0x0000, type: "undefined", value: ascii("0110") },
      { tag: 0x0001, type: "u16", value: [1] },
      { tag: 0x010c, type: "u16", value: [9] },
      { tag: 0x0127, type: "s16", value: [-7, 7, 1, 2, -3, 2, 0, -1, 5, 2, 2, 2, 2, 1] },
    ];
    const block = parseOk(buildOmJpeg({ rawDevelopment2 })).makerNote.rawDevelopment2;
    expect(entryText(block?.get(0x0000))).toBe("0110");
    expect(entryNumbers(block?.get(0x0001))).toEqual([1]);
    expect(entryNumbers(block?.get(0x010c))).toEqual([9]);
    expect(entryNumbers(block?.get(0x0127))).toEqual([-7, 7, 1, 2, -3, 2, 0, -1, 5, 2, 2, 2, 2, 1]);
  });

  it("leaves RawDevelopment2 out when the maker note has none, as in camera JPEGs", () => {
    expect(parseOk(buildOmJpeg()).makerNote.rawDevelopment2).toBeUndefined();
  });

  it("reads the ImageProcessing block", () => {
    // From an OM-3 shot at 3:2: AspectRatio and AspectFrame (issue #75).
    const imageProcessing: Field[] = [
      { tag: 0x0000, type: "undefined", value: ascii("0112") },
      { tag: 0x1112, type: "u8", value: [2, 2] },
      { tag: 0x1113, type: "u16", value: [0, 0, 5183, 3455] },
    ];
    const block = parseOk(buildOmJpeg({ imageProcessing })).makerNote.imageProcessing;
    expect(entryText(block?.get(0x0000))).toBe("0112");
    expect(entryNumbers(block?.get(0x1112))).toEqual([2, 2]);
    expect(entryNumbers(block?.get(0x1113))).toEqual([0, 0, 5183, 3455]);
  });

  it("leaves ImageProcessing out when the maker note has none, as the E-10 and older compacts do", () => {
    expect(parseOk(buildOmJpeg()).makerNote.imageProcessing).toBeUndefined();
  });

  it("reads the standard EXIF basics", () => {
    expect(parseOk(buildOmJpeg()).exif).toEqual({
      make: "OM Digital Solutions",
      model: "PEN",
      software: "Version 1.0",
      lensModel: "OM 14-42mm F3.5-5.6 III",
      exposureTime: 0.004,
      fNumber: 4,
      iso: 200,
      focalLength: 20,
      exposureCompensation: -0.7,
      dateTimeOriginal: "2026:10:23 13:57:06",
      offsetTimeOriginal: "-08:00",
    });
  });

  it("reads the body and lens serial numbers, trimmed, when the EXIF has them", () => {
    // Cameras keep theirs in the maker note; software that rewrites the EXIF may copy them here.
    const exif = parseOk(
      buildOmJpeg({
        exifFields: [
          { tag: 0xa431, type: "ascii", value: "BJXA03231 " },
          { tag: 0xa435, type: "ascii", value: "A0GA0429700" },
        ],
      }),
    ).exif;
    expect(exif.bodySerialNumber).toBe("BJXA03231");
    expect(exif.lensSerialNumber).toBe("A0GA0429700");
  });

  it("leaves out a date and offset written as unknown", () => {
    // EXIF writes an unknown one as spaces around the colons; the E-M10 Mark IV does for its offset.
    const exif = parseOk(
      buildOmJpeg({
        exifFields: [
          { tag: 0x9003, type: "ascii", value: "    :  :     :  :  " },
          { tag: 0x9011, type: "ascii", value: "   :  " },
        ],
      }),
    ).exif;
    expect(exif.dateTimeOriginal).toBeUndefined();
    expect(exif.offsetTimeOriginal).toBeUndefined();
    expect(exif.model).toBe("PEN");
  });

  it("leaves out a date written as zeros, by a camera whose clock was never set", () => {
    // The C-5050 does.
    const exif = parseOk(buildOmJpeg({ exifFields: [{ tag: 0x9003, type: "ascii", value: "0000:00:00 00:00:00" }] })).exif;
    expect(exif.dateTimeOriginal).toBeUndefined();
  });

  it("reads a Blob the same way as an in-memory buffer", async () => {
    const bytes = buildOmJpeg();
    const fromBlob = await readPhotoMetadata(new Blob([bytes]));
    expect(fromBlob).toEqual(parseJpeg(bytes));
  });

  it("re-reads the whole Blob when the Exif segment starts past the first 1 MB", async () => {
    const bytes = buildOmJpeg({ fillerBytes: 1_300_000 });
    expect(bytes.indexOf(0xe1)).toBeGreaterThan(1024 * 1024); // APP1 really is past 1 MB
    const result = await readPhotoMetadata(new Blob([bytes]));
    expect(result.ok).toBe(true);
    if (result.ok) expectSampleSettings(result.metadata);
  });
});

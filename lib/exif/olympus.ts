import { ByteReader } from "./byte-reader";
import { readIfd, TiffType, type Ifd } from "./tiff";

/**
 * OM Digital Solutions / Olympus maker notes.
 *
 * Layouts (from ExifTool's MakerNotes.pm, confirmed on samples):
 *   "OM SYSTEM\0" 00 00 <II|MM> <u16 version>  then IFD at +16   (OM System bodies)
 *   "OLYMPUS\0"   <II|MM> <u16 version>        then IFD at +12   (E-410 and E-510 on: E-M, PEN, TG)
 *   "OLYMP\0"     <2 version bytes>            then IFD at +8    (E-1 to E-500, E-10, E-20, compacts to 2007)
 * In the first two, value offsets are relative to the start of the maker note. "OLYMP\0" has no
 * byte-order mark, and its value offsets are relative to the TIFF header, like the rest of EXIF.
 */

export const MakerNoteTag = {
  Equipment: 0x2010,
  CameraSettings: 0x2020,
  RawDevelopment: 0x2030,
  RawDevelopment2: 0x2031,
  ImageProcessing: 0x2040,
} as const;

export type MakerNoteHeader = "OM SYSTEM" | "OLYMPUS" | "OLYMP";

export interface OlympusMakerNote {
  header: MakerNoteHeader;
  /** The u16 after the byte-order mark; for "OLYMP", the first version byte (1 or 2). */
  version: number;
  littleEndian: boolean;
  main: Ifd;
  equipment?: Ifd;
  cameraSettings?: Ifd;
  /** Cameras write it; OM Workspace rewrites it in its exports, saying there whether it edited the photo. */
  rawDevelopment?: Ifd;
  /**
   * OM Workspace's exports only: the settings it developed the raw file with, while CameraSettings
   * keeps the camera's (issue #53). Holds them only when its tag 0x0001 is 1.
   */
  rawDevelopment2?: Ifd;
  /** The camera's image processing values, among them the aspect ratio it was set to (issue #75). */
  imageProcessing?: Ifd;
}

export type MakerNoteResult =
  | { kind: "ok"; makerNote: OlympusMakerNote }
  | { kind: "unsupported"; signature: string };

/** `orderAt` is where the byte-order mark is, for the layouts that have one. */
const LAYOUTS: { header: MakerNoteHeader; signature: string; orderAt?: number; ifdAt: number }[] = [
  { header: "OM SYSTEM", signature: "OM SYSTEM\0", orderAt: 12, ifdAt: 16 },
  { header: "OLYMPUS", signature: "OLYMPUS\0", orderAt: 8, ifdAt: 12 },
  { header: "OLYMP", signature: "OLYMP\0", ifdAt: 8 },
];

/**
 * Parse an Olympus-family maker note that starts at `start` in `tiff`, a reader over the whole
 * TIFF block with its byte order set. Values may sit just beyond the maker note's declared length.
 * Throws OutOfBoundsError/RangeError if the main IFD itself is unreadable.
 */
export function parseOlympusMakerNote(tiff: ByteReader, start: number): MakerNoteResult {
  const note = tiff.sub(start, tiff.length - start);
  const layout = LAYOUTS.find((l) => note.startsWith(0, l.signature));
  if (!layout) return { kind: "unsupported", signature: note.ascii(0, Math.min(10, note.length)) };

  // Offsets inside the maker note count from its start, or for "OLYMP" from the TIFF header.
  let r: ByteReader;
  let ifdAt: number;
  let version: number;
  if (layout.orderAt === undefined) {
    r = tiff.sub(0, tiff.length);
    ifdAt = start + layout.ifdAt;
    r.littleEndian = guessLittleEndian(r, ifdAt);
    version = note.u8(6);
  } else {
    r = note;
    ifdAt = layout.ifdAt;
    if (r.startsWith(layout.orderAt, "II")) r.littleEndian = true;
    else if (r.startsWith(layout.orderAt, "MM")) r.littleEndian = false;
    else throw new RangeError(`${layout.header} maker note has no byte-order mark`);
    version = r.u16(layout.orderAt + 2);
  }
  const main = readIfd(r, ifdAt, 0);

  return {
    kind: "ok",
    makerNote: {
      header: layout.header,
      version,
      littleEndian: r.littleEndian,
      main,
      equipment: readSubIfd(r, main, MakerNoteTag.Equipment),
      cameraSettings: readSubIfd(r, main, MakerNoteTag.CameraSettings),
      rawDevelopment: readSubIfd(r, main, MakerNoteTag.RawDevelopment),
      rawDevelopment2: readSubIfd(r, main, MakerNoteTag.RawDevelopment2),
      imageProcessing: readSubIfd(r, main, MakerNoteTag.ImageProcessing),
    },
  };
}

/**
 * The byte order of an "OLYMP" maker note, which has no mark. It's normally the TIFF block's (the
 * E-10 and E-20 write both big-endian), but software that rewrites the EXIF can change that
 * without touching the maker note, so ExifTool guesses too. Keep `r`'s order unless the IFD
 * only makes sense the other way.
 */
function guessLittleEndian(r: ByteReader, ifdAt: number): boolean {
  const tiffOrder = r.littleEndian;
  if (looksLikeIfd(r, ifdAt)) return tiffOrder;
  r.littleEndian = !tiffOrder;
  const swapped = looksLikeIfd(r, ifdAt);
  r.littleEndian = tiffOrder;
  return swapped ? !tiffOrder : tiffOrder;
}

/** A sane entry count, a table that fits, and a known TIFF type in the first entry. */
function looksLikeIfd(r: ByteReader, at: number): boolean {
  if (!r.has(at, 2 + 12)) return false;
  const count = r.u16(at);
  const firstType = r.u16(at + 4);
  const knownType = firstType >= TiffType.BYTE && firstType <= TiffType.IFD;
  return count > 0 && count <= 512 && r.has(at + 2, count * 12) && knownType;
}

/** Follow a sub-IFD stored either as a pointer (IFD/LONG) or embedded (UNDEFINED). */
function readSubIfd(r: ByteReader, main: Ifd, tag: number): Ifd | undefined {
  const entry = main.get(tag);
  if (!entry) return undefined;

  let offset: number | undefined;
  if ((entry.type === TiffType.IFD || entry.type === TiffType.LONG) && entry.value.kind === "int") {
    offset = entry.value.values[0];
  } else if (entry.type === TiffType.UNDEFINED) {
    offset = entry.valueOffset;
  }
  if (offset === undefined) return undefined;

  try {
    return readIfd(r, offset, 0);
  } catch {
    return undefined;
  }
}

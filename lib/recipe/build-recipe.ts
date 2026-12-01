import { entryText, type Ifd, type IfdEntry, type PhotoMetadata } from "../exif";
import {
  ART_FILTER_EFFECTS,
  ART_FILTERS,
  BW_FILTERS,
  CAMERA_SETTINGS_TAG_NAMES,
  CameraSettingsTag as Tag,
  COLOR_PROFILE_HUES,
  COLOR_SPACES,
  E1_SATURATIONS,
  FILM_GRAIN,
  GRADATION_SELECTION,
  GRADATIONS,
  MODIFIED_SATURATIONS,
  MONOCHROME_COLORS,
  MONOCHROME_FILTERS,
  NOISE_FILTERS,
  NOISE_REDUCTION_BITS,
  PICTURE_MODE_EFFECTS,
  PICTURE_MODES,
  PICTURE_TONES,
  TONE_LEVEL_TYPES,
  WHITE_BALANCE_MODES,
} from "./tags";
import type {
  Choice,
  Gradation,
  LabeledRange,
  PictureMode,
  PictureSettingsProfile,
  Processing,
  Profile,
  Ranged,
  RawSetting,
  Recipe,
  ToneLevels,
  WhiteBalance,
  WhiteBalanceFineTune,
} from "./types";

const EQUIPMENT_CAMERA_TYPE = 0x0100;
const EQUIPMENT_LENS_MODEL = 0x0203;

const SHADING_RANGE = { min: -5, max: 5 };

/** White balance compensation goes up to 7 steps each way on both axes (OM System specs). */
const WB_FINE_TUNE_RANGE = { min: -7, max: 7 };

/** WhiteBalance2 IDs of Auto with Keep Warm Color on and off. */
const WB_AUTO = 0;
const WB_AUTO_KEEP_WARM_OFF = 1;

/** Turn parsed maker notes into labeled settings. Missing tags become undefined fields. */
export function buildRecipe(metadata: PhotoMetadata): Recipe {
  const cs: Ifd = metadata.makerNote.cameraSettings ?? new Map();
  const equipment: Ifd = metadata.makerNote.equipment ?? new Map();
  const { exif } = metadata;
  const gradation = readGradation(cs);
  // The cameras that write "OLYMP" maker notes (the E-500 and older) predate Keep Warm Color.
  const hasKeepWarmColor = metadata.makerNote.header !== "OLYMP";
  const firmware = exif.software !== undefined && isCameraFirmware(exif.software);
  const software = firmware ? undefined : exif.software;

  return {
    profile: readProfile(cs, gradation, exif.model),
    tone: readTone(ints(cs, Tag.ToneLevel)),
    whiteBalance: readWhiteBalance(cs, hasKeepWarmColor),
    processing: readProcessing(cs, gradation),
    exposure: {
      exposureTime: exif.exposureTime,
      fNumber: exif.fNumber,
      iso: exif.iso,
      focalLength: exif.focalLength,
      exposureCompensation: exif.exposureCompensation,
      dateTimeOriginal: exif.dateTimeOriginal,
      offsetTimeOriginal: exif.offsetTimeOriginal,
    },
    camera: {
      make: exif.make,
      model: exif.model,
      firmware: firmware ? exif.software : undefined,
      software,
      cameraType: entryText(equipment.get(EQUIPMENT_CAMERA_TYPE))?.trim() || undefined,
    },
    lens: {
      model: exif.lensModel ?? (entryText(equipment.get(EQUIPMENT_LENS_MODEL))?.trim() || undefined),
    },
    editedIn: readEditedIn(software, metadata.makerNote.rawDevelopment),
    raw: [...cs.values()].sort((a, b) => a.tag - b.tag).map(toRawSetting),
  };
}

// ---- picture mode / profile ----------------------------------------------

function readPictureMode(cs: Ifd): PictureMode {
  const id = ints(cs, Tag.PictureMode)?.[0];
  if (id === undefined) return { id: -1, label: "Unknown" };
  if (isColorProfile4(cs, id)) return { id, label: "Color Profile 4", slot: 4 };
  const mode: PictureMode = { id, label: PICTURE_MODES[id] ?? `Unknown (${id})` };
  const slot = pictureModeSlot(id);
  if (slot !== undefined) mode.slot = slot;
  return mode;
}

function pictureModeSlot(id: number): number | undefined {
  if (id >= 9 && id <= 11) return id - 8; // Color Profile 1-3
  if (id >= 12 && id <= 14) return id - 11; // Monochrome Profile 1-3
  if (id === 18) return 4; // Monochrome Profile 4
  return undefined;
}

/**
 * COLOR4 is stored as picture mode 17, which ExifTool calls "Art Mode", with the art filter Off
 * (checked on PEN photos shot in COLOR4, with and without hues changed, issue #45). With an art
 * filter set, `readProfile` reads any picture mode as Art.
 */
function isColorProfile4(cs: Ifd, id: number): boolean {
  return id === 17 && !artFilterId(cs);
}

/**
 * The art filter's ID, or 0 for none. The TG-4 stores some filters in Magic Filter instead of Art
 * Filter, with picture mode 0 (Fragmented in a sample shot). Both use the same filter IDs.
 */
function artFilterId(cs: Ifd): number {
  return ints(cs, Tag.ArtFilter)?.[0] || ints(cs, Tag.MagicFilter)?.[0] || 0;
}

function readProfile(cs: Ifd, gradation: Gradation | undefined, model: string | undefined): Profile {
  const mode = readPictureMode(cs);
  const contrast = rangedAt(ints(cs, Tag.PictureModeContrast));
  const sharpness = rangedAt(ints(cs, Tag.PictureModeSharpness));
  const id = mode.id;

  // An art filter decides the look whatever picture mode is stored with it: the E-M10 Mark IV
  // stores Natural, older bodies may store 17 ("Art Mode") and the TG-4 0 with a Magic Filter.
  const artFilter = artFilterId(cs);
  if (artFilter) {
    return {
      kind: "art",
      mode,
      filter: choice(artFilter, ART_FILTERS),
      effect: choice(ints(cs, Tag.ArtFilterEffect)?.[4], ART_FILTER_EFFECTS),
    };
  }

  if (id === -1) {
    const settings = readPictureSettings(cs, gradation, model);
    if (settings) return settings;
  }

  if ((id >= 9 && id <= 11) || isColorProfile4(cs, id)) {
    const cp = ints(cs, Tag.ColorProfileSettings);
    return {
      kind: "colorProfile",
      mode,
      contrast,
      sharpness,
      hues:
        cp && cp.length >= 2 + COLOR_PROFILE_HUES.length
          ? COLOR_PROFILE_HUES.map((hue, i) => ({ hue, value: cp[2 + i], min: cp[0], max: cp[1] }))
          : [],
      shading: readShading(cs),
    };
  }

  if ((id >= 12 && id <= 14) || id === 18) {
    const mp = ints(cs, Tag.MonochromeProfileSettings);
    return {
      kind: "monochromeProfile",
      mode,
      contrast,
      sharpness,
      filter: choice(mp?.[0], MONOCHROME_FILTERS),
      filterStrength: rangedAt(mp, 3),
      filmGrain: choice(int(cs, Tag.FilmGrainEffect), FILM_GRAIN),
      shading: readShading(cs),
      toning: choice(int(cs, Tag.MonochromeColor), MONOCHROME_COLORS),
    };
  }

  if (id === 7) {
    const cc = ints(cs, Tag.ColorCreatorEffect);
    return {
      kind: "colorCreator",
      mode,
      contrast,
      sharpness,
      color: rangedAt(cc, 0),
      strength: rangedAt(cc, 3),
    };
  }

  if (id === 256 || id === 512) {
    return {
      kind: "monotone",
      mode,
      contrast,
      sharpness,
      bwFilter: choice(int(cs, Tag.PictureModeBWFilter), BW_FILTERS),
      pictureTone: choice(int(cs, Tag.PictureModeTone), PICTURE_TONES),
      gradation,
    };
  }

  if (id in PICTURE_MODES) {
    return {
      kind: "standard",
      mode,
      contrast,
      sharpness,
      saturation: rangedAt(ints(cs, Tag.PictureModeSaturation)),
      gradation,
      effect: id === 5 ? labeledRange(ints(cs, Tag.PictureModeEffect), PICTURE_MODE_EFFECTS) : undefined,
    };
  }

  return { kind: "unknown", mode };
}

/**
 * The settings of a camera without picture modes (the E-1, E-300 and some compacts), which record
 * their own saturation, contrast and sharpness instead. Undefined when none of them has a range,
 * as on compacts that couldn't change them.
 */
function readPictureSettings(
  cs: Ifd,
  gradation: Gradation | undefined,
  model: string | undefined,
): PictureSettingsProfile | undefined {
  const settable = <T extends Ranged>(r: T | undefined) => (r && r.max > r.min ? r : undefined);
  const saturationValues = ints(cs, Tag.CustomSaturation);
  const saturation = settable(
    model === "E-1" ? labeledRange(saturationValues, E1_SATURATIONS) : rangedAt(saturationValues),
  );
  const contrast = settable(rangedAt(ints(cs, Tag.ContrastSetting)));
  const sharpness = settable(rangedAt(ints(cs, Tag.SharpnessSetting)));
  if (!saturation && !contrast && !sharpness) return undefined;

  const modified = int(cs, Tag.ModifiedSaturation);
  return {
    kind: "pictureSettings",
    mode: readPictureMode(cs),
    saturation,
    modifiedSaturation: modified ? choice(modified, MODIFIED_SATURATIONS) : undefined,
    contrast,
    sharpness,
    gradation: settable(gradation),
  };
}

/**
 * Shading Effect, for Color and Monochrome Profiles alike. ExifTool names the tag after
 * Monochrome Profiles, but Color Profile shots keep their shading there too (checked on two
 * OM-3 Color Profile photos with shading −1, issue #9).
 */
function readShading(cs: Ifd): Ranged | undefined {
  const shading = int(cs, Tag.MonochromeVignetting);
  return shading === undefined ? undefined : { value: shading, ...SHADING_RANGE };
}

// ---- shared sections -------------------------------------------------------

/** ToneLevel is groups of [type, value, min, max]; unused groups have type 0. */
function readTone(values: number[] | undefined): ToneLevels {
  const tone: ToneLevels = {};
  if (!values) return tone;
  for (let i = 0; i + 3 < values.length; i += 4) {
    const key = TONE_LEVEL_TYPES[values[i]];
    if (key) tone[key] = { value: values[i + 1], min: values[i + 2], max: values[i + 3] };
  }
  return tone;
}

function readGradation(cs: Ifd): Gradation | undefined {
  const values = ints(cs, Tag.Gradation);
  const base = labeledRange(values, GRADATIONS);
  if (!base || !values) return undefined;
  return values.length > 3
    ? { ...base, selection: GRADATION_SELECTION[values[3]] ?? `Unknown (${values[3]})` }
    : base;
}

function readWhiteBalance(cs: Ifd, hasKeepWarmColor: boolean): WhiteBalance {
  const mode = int(cs, Tag.WhiteBalance2);
  const temperature = int(cs, Tag.WhiteBalanceTemperature);
  const keepWarmColor = mode === WB_AUTO ? true : mode === WB_AUTO_KEEP_WARM_OFF ? false : undefined;
  return {
    mode: choice(mode, WHITE_BALANCE_MODES),
    keepWarmColor: hasKeepWarmColor ? keepWarmColor : undefined,
    temperature: temperature ? temperature : undefined,
    fineTune: readFineTune(ints(cs, Tag.WhiteBalanceFineTune)),
  };
}

/**
 * Tag 0x0502 holds two values on OM System bodies: [blue↔amber, magenta↔green]. This was
 * confirmed on the OM-3 by shooting one known shift per frame (exiftool/exiftool#462), and
 * ExifTool 13.60 reads it the same way. Older bodies write a single value of unknown meaning
 * (ExifTool's "WhiteBalanceBracket"), which is left to the raw table.
 */
function readFineTune(values: number[] | undefined): WhiteBalanceFineTune | undefined {
  if (values?.length !== 2) return undefined;
  return {
    amber: { value: values[0], ...WB_FINE_TUNE_RANGE },
    green: { value: values[1], ...WB_FINE_TUNE_RANGE },
  };
}

function readProcessing(cs: Ifd, gradation: Gradation | undefined): Processing {
  const noiseReduction = int(cs, Tag.NoiseReduction);
  const onOff = (tag: number) => {
    const v = int(cs, tag);
    return v === undefined ? undefined : v === 1;
  };
  return {
    colorSpace: choice(int(cs, Tag.ColorSpace), COLOR_SPACES),
    noiseFilter: labeledRange(ints(cs, Tag.NoiseFilter), NOISE_FILTERS),
    noiseReduction: noiseReduction === undefined ? undefined : bitLabels(noiseReduction, NOISE_REDUCTION_BITS),
    gradation,
    distortionCorrection: onOff(Tag.DistortionCorrection),
    shadingCompensation: onOff(Tag.ShadingCompensation),
    customSaturation: rangedAt(ints(cs, Tag.CustomSaturation)),
    contrastSetting: rangedAt(ints(cs, Tag.ContrastSetting)),
    sharpnessSetting: rangedAt(ints(cs, Tag.SharpnessSetting)),
  };
}

// ---- camera ------------------------------------------------------------------

/**
 * Camera firmware as Olympus and OM System bodies write it in EXIF Software: "Version 1.0" (also
 * "Version1.0" and "Version B.0"), "1.0" on some compacts, and "v558-76" or "42-0119" on the E-10,
 * E-20 and older compacts. Software that saves the photo writes its own name there instead, e.g.
 * "OM Workspace 2.4.1W" or "Adobe Photoshop Lightroom 6.3 (Macintosh)". Matching the camera's
 * forms rather than a list of editors labels an editor we haven't seen as software too.
 */
const CAMERA_FIRMWARE = /^(?:Version ?[0-9A-Z]+\.\d+|\d+(?:\.\d+)+|v[0-9a-z]+-[0-9a-z]+|\d{2}-\d{4})$/i;

function isCameraFirmware(software: string): boolean {
  return CAMERA_FIRMWARE.test(software);
}

/** RawDevelopment's RawDevEditStatus: 0 is Original, anything else Edited (ExifTool). */
const RAW_DEV_EDIT_STATUS = 0x010b;

/** OM SYSTEM's raw developer, by the name it writes in EXIF Software ("OM Workspace 2.4.1W"). */
const OM_WORKSPACE = /^OM Workspace /;

/**
 * `software` (EXIF Software, when it isn't the camera's firmware) if the photo was edited there.
 * OM Workspace copies the camera's settings into its exports unchanged, stores its edits apart and
 * marks RawDevEditStatus Edited (checked on a PEN raw file, issue #52); an export it didn't edit
 * gets no name. Other editors, such as Lightroom, leave the maker note as the camera wrote it, so
 * it never shows their edits.
 */
function readEditedIn(software: string | undefined, rawDevelopment: Ifd | undefined): string | undefined {
  if (software === undefined) return undefined;
  if (!OM_WORKSPACE.test(software)) return software;
  return rawDevelopment && int(rawDevelopment, RAW_DEV_EDIT_STATUS) ? software : undefined;
}

// ---- raw table ---------------------------------------------------------------

const TYPE_NAMES: Record<number, string> = {
  1: "int8u",
  2: "string",
  3: "int16u",
  4: "int32u",
  5: "rational64u",
  6: "int8s",
  7: "undef",
  8: "int16s",
  9: "int32s",
  10: "rational64s",
  11: "float",
  12: "double",
  13: "ifd",
};

const MAX_RAW_BYTES = 64;

function toRawSetting(entry: IfdEntry): RawSetting {
  return {
    tag: entry.tag,
    id: `0x${entry.tag.toString(16).padStart(4, "0")}`,
    name: CAMERA_SETTINGS_TAG_NAMES[entry.tag],
    type: TYPE_NAMES[entry.type] ?? `type ${entry.type}`,
    count: entry.count,
    display: displayValue(entry),
  };
}

function displayValue(entry: IfdEntry): string {
  const v = entry.value;
  switch (v.kind) {
    case "int":
    case "float":
      return v.values.join(" ");
    case "rational":
      return v.values
        .map(({ num, den }) => (den === 0 ? (num === 0 ? "undef" : "inf") : String(num / den)))
        .join(" ");
    case "ascii":
      return v.text.trim();
    case "bytes": {
      const printable = v.bytes.every((b) => b === 0 || (b >= 0x20 && b < 0x7f));
      if (printable) return entryText(entry)?.trim() ?? "";
      const shown = [...v.bytes.subarray(0, MAX_RAW_BYTES)].map((b) => b.toString(16).padStart(2, "0"));
      return shown.join(" ") + (v.bytes.length > MAX_RAW_BYTES ? ` … (${v.bytes.length} bytes)` : "");
    }
  }
}

// ---- value helpers -------------------------------------------------------------

/** Integer values of a tag, or undefined if missing or not an integer type. */
function ints(cs: Ifd, tag: number): number[] | undefined {
  const entry = cs.get(tag);
  return entry?.value.kind === "int" ? entry.value.values : undefined;
}

function int(cs: Ifd, tag: number): number | undefined {
  return ints(cs, tag)?.[0];
}

function rangedAt(values: number[] | undefined, start = 0): Ranged | undefined {
  if (!values || values.length < start + 3) return undefined;
  return { value: values[start], min: values[start + 1], max: values[start + 2] };
}

function choice(id: number | undefined, labels: Record<number, string>): Choice | undefined {
  return id === undefined ? undefined : { id, label: labels[id] ?? `Unknown (${id})` };
}

function labeledRange(values: number[] | undefined, labels: Record<string, string>): LabeledRange | undefined {
  const ranged = rangedAt(values);
  if (!ranged || !values) return undefined;
  const key = values.slice(0, 3).join(" ");
  return { ...ranged, label: labels[key] ?? `Unknown (${key})` };
}

/** The label of each bit that's set. An unknown bit is "[4]", as ExifTool prints it (bit 4 on the TG-7). */
function bitLabels(value: number, labels: Record<number, string>): string[] {
  const out: string[] = [];
  for (let bit = 0; bit < 16; bit++) {
    if (value & (1 << bit)) out.push(labels[bit] ?? `[${bit}]`);
  }
  return out;
}

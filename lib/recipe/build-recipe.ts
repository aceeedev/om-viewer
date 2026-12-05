import { entryText, ExifTag, type Ifd, type IfdEntry, type PhotoMetadata } from "../exif";
import {
  ART_FILTER_EFFECTS,
  ART_FILTERS,
  ASPECT_RATIOS,
  BW_FILTERS,
  BW_MODE_ON,
  CAMERA_SETTINGS_TAG_NAMES,
  CameraSettingsTag as Tag,
  COLOR_PROFILE_HUES,
  COLOR_SPACES,
  COMPACT_RANGE,
  CONTRAST_LEVELS,
  DATA_DUMP_CAMERAS,
  type DataDumpSetting,
  E1_SATURATIONS,
  EXIF_LEVEL_CAMERAS,
  EXIF_LEVEL_STEPS,
  EXIF_LEVELS,
  EXIF_SHARPNESS_LEVELS,
  FILM_GRAIN,
  GRADATION_SELECTION,
  GRADATIONS,
  ImageProcessingTag,
  MAIN_SCENE_MODES,
  MAIN_TAG_NAMES,
  MainTag,
  MODIFIED_SATURATIONS,
  MONOCHROME_COLORS,
  MONOCHROME_FILTERS,
  NOISE_FILTERS,
  NOISE_REDUCTION_BITS,
  ONE_TOUCH_WB,
  PICTURE_MODE_EFFECTS,
  PICTURE_MODES,
  PICTURE_TONES,
  RAW_DEV_WHITE_BALANCE,
  RAW_DEVELOPMENT2_TAG_NAMES,
  RawDevelopment2Tag as Dev,
  SCENE_MODES,
  SHARPNESS_LEVELS,
  TONE_LEVEL_TYPES,
  WB_MODES,
  WHITE_BALANCE_MODES,
} from "./tags";
import type {
  Choice,
  DevelopedRecipe,
  Gradation,
  LabeledRange,
  Level,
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

/** Equipment tags, by ExifTool's names. */
const Equipment = {
  CameraType: 0x0100,
  SerialNumber: 0x0101,
  InternalSerialNumber: 0x0102,
  LensSerialNumber: 0x0202,
  LensModel: 0x0203,
  ExtenderSerialNumber: 0x0302,
  FlashSerialNumber: 0x1003,
} as const;

const SHADING_RANGE = { min: -5, max: 5 };

/** White balance compensation goes up to 7 steps each way on both axes (OM System specs). */
const WB_FINE_TUNE_RANGE = { min: -7, max: 7 };

/** WhiteBalance2 IDs of Auto with Keep Warm Color on and off. */
const WB_AUTO = 0;
const WB_AUTO_KEEP_WARM_OFF = 1;

/** Turn parsed maker notes into labeled settings. Missing tags become undefined fields. */
export function buildRecipe(metadata: PhotoMetadata): Recipe {
  const cs: Ifd = metadata.makerNote.cameraSettings ?? new Map();
  const { main } = metadata.makerNote;
  const equipment: Ifd = metadata.makerNote.equipment ?? new Map();
  const { exif } = metadata;
  const gradation = readGradation(cs);
  // The cameras that write "OLYMP" maker notes (the E-500 and older) predate Keep Warm Color.
  const hasKeepWarmColor = metadata.makerNote.header !== "OLYMP";
  const firmware = exif.software !== undefined && isCameraFirmware(exif.software);
  const software = firmware ? undefined : exif.software;
  const { rawDevelopment, rawDevelopment2 } = metadata.makerNote;
  // Without a CameraSettings block (the E-10, E-20 and most older compacts), list the main one.
  const rawBlock = metadata.makerNote.cameraSettings ? "cameraSettings" : "main";

  return {
    profile: readProfile(cs, gradation, exif.model, main, metadata.exifIfd),
    tone: readTone(ints(cs, Tag.ToneLevel)),
    whiteBalance: readWhiteBalance(cs, main, hasKeepWarmColor),
    processing: readProcessing(cs, gradation, metadata.makerNote.imageProcessing),
    exposure: {
      exposureTime: exif.exposureTime,
      fNumber: exif.fNumber,
      iso: exif.iso,
      focalLength: exif.focalLength,
      exposureCompensation: exif.exposureCompensation,
      dateTimeOriginal: exif.dateTimeOriginal,
      offsetTimeOriginal: exif.offsetTimeOriginal,
      sceneMode: readSceneMode(cs, main),
    },
    camera: {
      make: exif.make,
      model: exif.model,
      firmware: firmware ? exif.software : undefined,
      software,
      cameraType: entryText(equipment.get(Equipment.CameraType))?.trim() || undefined,
      serialNumber:
        serial(equipment.get(Equipment.SerialNumber)) ??
        serial(main.get(MainTag.SerialNumber)) ??
        serial(main.get(MainTag.OldSerialNumber)) ??
        serialText(exif.bodySerialNumber),
      internalSerialNumber: serial(equipment.get(Equipment.InternalSerialNumber)),
      flashSerialNumber: serial(equipment.get(Equipment.FlashSerialNumber)),
    },
    lens: {
      model: exif.lensModel ?? (entryText(equipment.get(Equipment.LensModel))?.trim() || undefined),
      serialNumber: serial(equipment.get(Equipment.LensSerialNumber)) ?? serialText(exif.lensSerialNumber),
      extenderSerialNumber: serial(equipment.get(Equipment.ExtenderSerialNumber)),
    },
    editedIn: readEditedIn(software, rawDevelopment, rawDevelopment2),
    developed: readDeveloped(rawDevelopment2, exif.model),
    raw: rawBlock === "main" ? rawTable(main, MAIN_TAG_NAMES) : rawTable(cs, CAMERA_SETTINGS_TAG_NAMES),
    rawBlock,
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

/**
 * `main` is the main maker-note IFD, where the E-10, E-20 and some older compacts keep their
 * settings, and `exifIfd` holds EXIF's summary of the settings the C-5050Z and others keep in
 * DataDump, and of those other compacts record nowhere else.
 */
function readProfile(
  cs: Ifd,
  gradation: Gradation | undefined,
  model: string | undefined,
  main: Ifd = new Map(),
  exifIfd: Ifd = new Map(),
): Profile {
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
    const settings =
      readPictureSettings(cs, gradation, model) ??
      readMainNoteSettings(main, mode) ??
      readDataDumpSettings(main, exifIfd, model, mode) ??
      readExifLevelSettings(exifIfd, model, mode);
    // Black and white mode turns the shot monochrome whatever else is set, so it's a setting of
    // its own, even on a camera that records no others.
    if (int(main, MainTag.BWMode) === BW_MODE_ON) {
      return { ...(settings ?? { kind: "pictureSettings", mode }), blackAndWhite: true };
    }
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
 * The contrast and sharpness the E-10, E-20 and some older compacts record by name in the main
 * maker note, for a camera whose CameraSettings hold none it can change. Undefined when neither is
 * there.
 */
function readMainNoteSettings(main: Ifd, mode: PictureMode): PictureSettingsProfile | undefined {
  const contrastLevel = choice(int(main, MainTag.Contrast), CONTRAST_LEVELS);
  const sharpnessLevel = choice(int(main, MainTag.Sharpness), SHARPNESS_LEVELS);
  if (!contrastLevel && !sharpnessLevel) return undefined;
  return { kind: "pictureSettings", mode, contrastLevel, sharpnessLevel };
}

/**
 * The settings of a camera in DATA_DUMP_CAMERAS (the C-5050Z, C-770UZ, C-7000Z and others): the
 * step DataDump holds, where it holds one, and otherwise EXIF's Low, Normal or High. Undefined for
 * any other camera, or when none of them is recorded.
 */
function readDataDumpSettings(
  main: Ifd,
  exifIfd: Ifd,
  model: string | undefined,
  mode: PictureMode,
): PictureSettingsProfile | undefined {
  const camera = model === undefined ? undefined : DATA_DUMP_CAMERAS[model];
  if (!camera) return undefined;
  const entry = main.get(MainTag.DataDump);
  // Another length would be another layout, from firmware or software we haven't seen.
  const dump =
    entry?.value.kind === "bytes" && entry.value.bytes.length === camera.length ? entry.value.bytes : undefined;
  const contrast = dataDumpStep(dump, camera.contrast);
  const sharpness = dataDumpStep(dump, camera.sharpness);
  const levels = exifLevels(exifIfd);
  const settings = {
    contrast,
    contrastLevel: contrast ? undefined : pastMaxStep(levels.contrastLevel, dump, camera.contrast),
    saturationLevel: levels.saturationLevel,
    sharpness,
    sharpnessLevel: sharpness ? undefined : pastMaxStep(levels.sharpnessLevel, dump, camera.sharpness),
  };
  if (Object.values(settings).every((setting) => setting === undefined)) return undefined;
  return { kind: "pictureSettings", mode, ...settings };
}

/**
 * The settings of a compact in EXIF_LEVEL_CAMERAS (the SP-310, SP-550UZ and others), from EXIF's
 * Low, Normal or High. Undefined for any other camera, or when EXIF has none of them.
 */
function readExifLevelSettings(
  exifIfd: Ifd,
  model: string | undefined,
  mode: PictureMode,
): PictureSettingsProfile | undefined {
  if (model === undefined || !EXIF_LEVEL_CAMERAS.has(model)) return undefined;
  const levels = exifLevels(exifIfd);
  if (Object.values(levels).every((level) => level === undefined)) return undefined;
  return { kind: "pictureSettings", mode, ...levels };
}

/**
 * EXIF's own Contrast, Saturation and Sharpness: Low, Normal or High (Soft or Hard for sharpness),
 * with the steps of the compact's menu each covers.
 */
function exifLevels(
  exifIfd: Ifd,
): Pick<PictureSettingsProfile, "contrastLevel" | "saturationLevel" | "sharpnessLevel"> {
  const level = (tag: number, labels: Record<number, string>): Level | undefined => {
    const named = choice(int(exifIfd, tag), labels);
    const steps = named && EXIF_LEVEL_STEPS[named.id];
    return named && steps ? { ...named, steps } : named;
  };
  return {
    contrastLevel: level(ExifTag.Contrast, EXIF_LEVELS),
    saturationLevel: level(ExifTag.Saturation, EXIF_LEVELS),
    sharpnessLevel: level(ExifTag.Sharpness, EXIF_SHARPNESS_LEVELS),
  };
}

/**
 * Where a setting sits in DataDump, in steps from 0: between two steps when the value isn't one
 * of them. Undefined when there's no DataDump or the camera keeps no step of the setting.
 */
function dataDumpPosition(dump: Uint8Array | undefined, at: DataDumpSetting | undefined): number | undefined {
  if (!dump || !at || at.offset + at.size > dump.length) return undefined;
  const raw = at.size === 1 ? dump[at.offset] : (dump[at.offset] << 8) | dump[at.offset + 1];
  return (raw - at.zero) / at.perStep;
}

/**
 * A setting's step in DataDump, or undefined when the value there isn't one of the steps it tells
 * apart (past the camera's maxStep, the value is clipped).
 */
function dataDumpStep(dump: Uint8Array | undefined, at: DataDumpSetting | undefined): Ranged | undefined {
  const step = dataDumpPosition(dump, at);
  const max = at?.maxStep ?? COMPACT_RANGE.max;
  if (step === undefined || !Number.isInteger(step) || step < COMPACT_RANGE.min || step > max) return undefined;
  return { value: step, ...COMPACT_RANGE, ...(at?.unverified && { unverified: true }) };
}

/**
 * EXIF's High, narrowed to the steps past the camera's maxStep when DataDump's value is clipped
 * there: +4 to +5 for the C-770UZ's contrast and others'. Any other level is left as it is.
 */
function pastMaxStep(
  level: Level | undefined,
  dump: Uint8Array | undefined,
  at: DataDumpSetting | undefined,
): Level | undefined {
  const position = dataDumpPosition(dump, at);
  if (!level?.steps || at?.maxStep === undefined || position === undefined) return level;
  if (level.steps.from < 1 || position <= at.maxStep || position > COMPACT_RANGE.max) return level;
  return { ...level, steps: { from: at.maxStep + 1, to: COMPACT_RANGE.max } };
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

/**
 * From CameraSettings, or on a camera without them from the main maker note: WBMode on the E-10,
 * E-20 and some older compacts, or OneTouchWB on the others.
 */
function readWhiteBalance(cs: Ifd, main: Ifd, hasKeepWarmColor: boolean): WhiteBalance {
  const mode = int(cs, Tag.WhiteBalance2);
  if (mode === undefined) {
    const wbMode = ints(main, MainTag.WBMode);
    if (wbMode) return readWBMode(wbMode);
    const oneTouchWB = int(main, MainTag.OneTouchWB);
    if (oneTouchWB !== undefined) return { oneTouchWB: choice(oneTouchWB, ONE_TOUCH_WB) };
  }
  return {
    mode: choice(mode, WHITE_BALANCE_MODES),
    keepWarmColor: hasKeepWarmColor ? keepWarmColor(mode) : undefined,
    temperature: temperatureOf(int(cs, Tag.WhiteBalanceTemperature), mode),
    fineTune: readFineTune(ints(cs, Tag.WhiteBalanceFineTune)),
  };
}

/**
 * The color temperature in Kelvin, or "auto" with a WhiteBalance2 ID of Auto. Every other mode
 * gets none without a Kelvin value: One Touch WB and Underwater record 0, the same as Auto, but
 * the camera didn't pick their temperature (issue #59).
 */
function temperatureOf(kelvin: number | undefined, mode: number | undefined): WhiteBalance["temperature"] {
  if (kelvin) return kelvin;
  return mode === WB_AUTO || mode === WB_AUTO_KEEP_WARM_OFF ? "auto" : undefined;
}

/**
 * WBMode, where the E-10, E-20 and some older compacts record white balance. A preset is named by
 * its temperature, as newer bodies' presets are ("3000K" where ExifTool says "3000 Kelvin"). The
 * mode's ID packs its two values, the kind and which one: 0x0202 for "2 2".
 */
function readWBMode(values: number[]): WhiteBalance {
  const key = values.join(" ");
  const label = WB_MODES[key] ?? `Unknown (${key})`;
  const id = (values[0] << 8) | (values[1] ?? 0);
  const kelvin = /^(\d+) Kelvin$/.exec(label)?.[1];
  if (kelvin === undefined) return { mode: { id, label } };
  return { mode: { id, label: `${kelvin}K` }, temperature: Number(kelvin) };
}

/** Keep Warm Color, which a WhiteBalance2 ID of Auto records; undefined for every other mode. */
function keepWarmColor(mode: number | undefined): boolean | undefined {
  return mode === WB_AUTO ? true : mode === WB_AUTO_KEEP_WARM_OFF ? false : undefined;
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

/** `imageProcessing` is the ImageProcessing block, which holds the aspect ratio; none for OM Workspace's development. */
function readProcessing(cs: Ifd, gradation: Gradation | undefined, imageProcessing?: Ifd): Processing {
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
    aspectRatio: imageProcessing && readAspectRatio(imageProcessing),
  };
}

/**
 * The aspect ratio the camera was set to (issue #75). Its ID packs its two values as readWBMode's
 * does: 0x0202 for "2 2", 3:2. Undefined for the 0 0 OM Workspace's exports write.
 */
function readAspectRatio(imageProcessing: Ifd): Choice | undefined {
  const values = ints(imageProcessing, ImageProcessingTag.AspectRatio);
  if (values?.length !== 2 || values.every((v) => v === 0)) return undefined;
  const key = values.join(" ");
  return { id: (values[0] << 8) | values[1], label: ASPECT_RATIOS[key] ?? `Unknown (${key})` };
}

/** SceneMode ID in CameraSettings of Standard, recorded when no scene mode was used. */
const SCENE_STANDARD = 0;

/**
 * The scene mode: older compacts record it in the main maker note, and every other camera in
 * CameraSettings. Bodies with picture modes record Standard on almost every photo; it's left out
 * there, since it means no scene mode was used and reads like a second picture mode. Cameras
 * without picture modes keep it.
 */
function readSceneMode(cs: Ifd, main: Ifd): Choice | undefined {
  const fromMain = choice(int(main, MainTag.SceneMode), MAIN_SCENE_MODES);
  if (fromMain) return fromMain;
  const id = int(cs, Tag.SceneMode);
  if (id === SCENE_STANDARD && int(cs, Tag.PictureMode) !== undefined) return undefined;
  return choice(id, SCENE_MODES);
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

/** A serial number stored in a maker-note entry, or undefined when it isn't one (see `serialText`). */
function serial(entry: IfdEntry | undefined): string | undefined {
  return serialText(entryText(entry));
}

/**
 * A stored serial number, trimmed: older compacts pad theirs with spaces ("152005614   ") or end
 * it with a line break. Undefined unless it's printable ASCII with a digit in it and isn't all
 * zeros, which leaves out what some cameras store in its place: "OLYMPUS DIGITAL CAMERA" (the
 * C-2500L), "000000000000" (the SP-565UZ, μ1200 and others), a lens serial of "000000000" (an
 * E-300 and an E-500), and the FE-120's, which points into the JPEG data. "000000001", which an
 * OM-1 Mark II and an OM-3 ASTRO stored, is kept: it's what the camera recorded.
 */
function serialText(text: string | undefined): string | undefined {
  const value = text?.trim();
  if (!value || !/^[\x20-\x7e]+$/.test(value) || !/\d/.test(value) || /^0+$/.test(value)) return undefined;
  return value;
}

/** RawDevelopment's RawDevEditStatus: 0 is Original, anything else Edited (ExifTool). */
const RAW_DEV_EDIT_STATUS = 0x010b;

/** OM SYSTEM's raw developer, by the name it writes in EXIF Software ("OM Workspace 2.4.1W"). */
const OM_WORKSPACE = /^OM Workspace /;

/**
 * `software` (EXIF Software, when it isn't the camera's firmware) if the photo was edited there.
 * OM Workspace copies the camera's settings into its exports unchanged and stores its edits apart,
 * in RawDevelopment2 (issues #52 and #53). It marks RawDevEditStatus Edited, though not always: an
 * OM Workspace 2.3M export says Original with edits recorded. So either counts, and an export with
 * neither gets no name. Other editors, such as Lightroom, leave the maker note as the camera wrote
 * it, so it never shows their edits.
 */
function readEditedIn(
  software: string | undefined,
  rawDevelopment: Ifd | undefined,
  rawDevelopment2: Ifd | undefined,
): string | undefined {
  if (software === undefined) return undefined;
  if (!OM_WORKSPACE.test(software)) return software;
  const marked = Boolean(rawDevelopment && int(rawDevelopment, RAW_DEV_EDIT_STATUS));
  return marked || hasDevelopedSettings(rawDevelopment2) ? software : undefined;
}

// ---- OM Workspace's development ------------------------------------------------

/** Whether OM Workspace recorded the settings it developed the raw file with. */
function hasDevelopedSettings(rawDevelopment2: Ifd | undefined): rawDevelopment2 is Ifd {
  return rawDevelopment2 !== undefined && int(rawDevelopment2, Dev.HasSettings) === 1;
}

/**
 * RawDevelopment2 tags in the same layout as these CameraSettings tags, so the camera's readers
 * read them too. Checked on PEN exports where each was changed (issue #53), except the art filter,
 * B&W filter, picture tone, color space and noise reduction, which ExifTool decodes with the
 * camera's labels.
 */
const DEVELOPED_AS_CAMERA_SETTINGS: [developed: number, camera: number][] = [
  [Dev.PictureMode, Tag.PictureMode],
  [Dev.ContrastValue, Tag.PictureModeContrast],
  [Dev.SharpnessValue, Tag.PictureModeSharpness],
  [Dev.SaturationEmphasis, Tag.PictureModeSaturation],
  [Dev.BWFilter, Tag.PictureModeBWFilter],
  [Dev.PictureTone, Tag.PictureModeTone],
  [Dev.ArtFilter, Tag.ArtFilter],
  [Dev.ColorCreatorEffect, Tag.ColorCreatorEffect],
  [Dev.ToneLevel, Tag.ToneLevel],
  [Dev.MonochromeProfileSettings, Tag.MonochromeProfileSettings],
  [Dev.ColorSpace, Tag.ColorSpace],
  [Dev.NoiseReduction, Tag.NoiseReduction],
];

/** The tag with each Color Profile's hues, by picture mode. One per profile, where the camera has one. */
const DEVELOPED_COLOR_PROFILES: Record<number, number> = {
  9: Dev.ColorProfile1Settings,
  10: Dev.ColorProfile2Settings,
  11: Dev.ColorProfile3Settings,
};

/**
 * The settings OM Workspace developed the raw file with, when its export records them. Film grain,
 * shading and toning aren't read: where it stores them isn't known yet.
 */
function readDeveloped(rawDevelopment2: Ifd | undefined, model: string | undefined): DevelopedRecipe | undefined {
  if (!hasDevelopedSettings(rawDevelopment2)) return undefined;
  const dev = rawDevelopment2;

  // The tags with a camera layout, under the camera's IDs.
  const cs: Ifd = new Map();
  const copy = (from: number, to: number) => {
    const entry = dev.get(from);
    if (entry) cs.set(to, { ...entry, tag: to });
  };
  for (const [from, to] of DEVELOPED_AS_CAMERA_SETTINGS) copy(from, to);
  const mode = int(dev, Dev.PictureMode);
  const colorProfile = mode === undefined ? undefined : DEVELOPED_COLOR_PROFILES[mode];
  if (colorProfile !== undefined) copy(colorProfile, Tag.ColorProfileSettings);

  let profile = readProfile(cs, undefined, model);
  if (profile.kind === "colorProfile" && colorProfile !== Dev.ColorProfile1Settings) {
    // Unverified: only Color Profile 1 has been seen in an export (0x0127). Profiles 2 and 3 are
    // assumed to be 0x012c and 0x012d, which have the same layout: the range, then 12 hues
    // (issue #53).
    profile = { ...profile, hues: profile.hues.map((h) => ({ ...h, unverified: true })) };
  }
  return {
    profile,
    tone: readTone(ints(cs, Tag.ToneLevel)),
    whiteBalance: readDevelopedWhiteBalance(dev),
    processing: readProcessing(cs, undefined),
    raw: rawTable(dev, RAW_DEVELOPMENT2_TAG_NAMES),
  };
}

const DEV_WB_KELVIN = 1;
const DEV_WB_PRESET = 3;

/**
 * White balance as OM Workspace records it (0x0101): a Kelvin value, a gray point, or a preset with
 * the camera's WhiteBalance2 ID (Auto is 0).
 */
function readDevelopedWhiteBalance(dev: Ifd): WhiteBalance {
  const kind = int(dev, Dev.WhiteBalance);
  const preset = kind === DEV_WB_PRESET ? int(dev, Dev.WhiteBalancePreset) : undefined;
  const kelvin = kind === DEV_WB_KELVIN ? int(dev, Dev.WhiteBalanceValue) : undefined;
  return {
    mode: kind === DEV_WB_PRESET ? choice(preset, WHITE_BALANCE_MODES) : choice(kind, RAW_DEV_WHITE_BALANCE),
    keepWarmColor: keepWarmColor(preset),
    temperature: temperatureOf(kelvin, preset),
    fineTune: readDevelopedFineTune(ints(dev, Dev.WBFineAdjustment)),
  };
}

/**
 * OM Workspace's fine adjustment, in the camera's steps (its 1/1 carries over as 1/1) but going
 * past the camera's ±7 (to 15 in one export), so the range widens to fit.
 */
function readDevelopedFineTune(values: number[] | undefined): WhiteBalanceFineTune | undefined {
  const fineTune = readFineTune(values);
  if (!fineTune) return undefined;
  const { amber, green } = fineTune;
  const reach = Math.max(WB_FINE_TUNE_RANGE.max, Math.abs(amber.value), Math.abs(green.value));
  // Unverified: the values are read in the camera's order, amber first, which hasn't been
  // confirmed (the export made to test it set both to 15), and how far OM Workspace's slider
  // goes isn't known beyond reaching 15 (issue #53).
  const widen = ({ value }: Ranged): Ranged => ({ value, min: -reach, max: reach, unverified: true });
  return { amber: widen(amber), green: widen(green) };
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

/** Every entry of a maker-note block, sorted, with names where known. */
function rawTable(block: Ifd, names: Record<number, string>): RawSetting[] {
  return [...block.values()].sort((a, b) => a.tag - b.tag).map((entry) => toRawSetting(entry, names));
}

function toRawSetting(entry: IfdEntry, names: Record<number, string>): RawSetting {
  return {
    tag: entry.tag,
    id: `0x${entry.tag.toString(16).padStart(4, "0")}`,
    name: names[entry.tag],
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

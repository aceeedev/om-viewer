/**
 * OM System / Olympus maker-note tag IDs and value labels.
 * Names and labels follow ExifTool (Image::ExifTool::Olympus, v13.50) so output can be
 * cross-checked against it; presentation-friendly wording belongs in the UI layer.
 */

/**
 * Settings the E-10, E-20 and some older compacts (the C-720UZ, C-5000, X-1, μ-10D to μ-25D and
 * others) record in the main maker-note IFD, as they have no CameraSettings block (issue #51). The
 * E-1 and E-300 write Contrast and Sharpness here too, but only as a summary of their
 * CameraSettings values (High for +1 and +2). Cameras without an Equipment block record their
 * serial number here as well (issue #61).
 */
export const MainTag = {
  /** Every camera with an "OLYMP" maker note writes it, Off unless black and white mode is on. */
  BWMode: 0x0203,
  /** Older compacts that don't write WBMode. */
  OneTouchWB: 0x0302,
  /** Older compacts; the E-300 and newer bodies write SceneMode in CameraSettings instead. */
  SceneMode: 0x0403,
  /**
   * The body's serial number on later compacts without an Equipment block (the C-7070WZ, the FE
   * and SP series and some μ models). ExifTool names 0x101a the same.
   */
  SerialNumber: 0x0404,
  /**
   * A block of the camera's processing values, which ExifTool doesn't decode. The C-5050Z, C-7070WZ
   * and C-8080WZ keep a setting there (see DATA_DUMP_CAMERAS).
   */
  DataDump: 0x0f00,
  Sharpness: 0x100f,
  WBMode: 0x1015,
  /** The body's serial number on the E-10, E-20 and earlier compacts (the C-720UZ, X-1 and μ-10D). */
  OldSerialNumber: 0x101a,
  Contrast: 0x1029,
} as const;

/**
 * ExifTool's names for the main maker-note IFD's tags, for the raw table of a camera without
 * CameraSettings. 0x0400 and 0x0401 are left out: ExifTool names them only in Epson's raw files,
 * and the sub-IFD pointers from 0x2010 on because their names depend on how they're stored.
 */
export const MAIN_TAG_NAMES: Record<number, string> = {
  0x0000: "MakerNoteVersion",
  0x0001: "MinoltaCameraSettingsOld",
  0x0003: "MinoltaCameraSettings",
  0x0040: "CompressedImageSize",
  0x0081: "PreviewImageData",
  0x0088: "PreviewImageStart",
  0x0089: "PreviewImageLength",
  0x0100: "ThumbnailImage",
  0x0104: "BodyFirmwareVersion",
  0x0200: "SpecialMode",
  0x0201: "Quality",
  0x0202: "Macro",
  0x0203: "BWMode",
  0x0204: "DigitalZoom",
  0x0205: "FocalPlaneDiagonal",
  0x0206: "LensDistortionParams",
  0x0207: "CameraType",
  0x0208: "TextInfo",
  0x0209: "CameraID",
  0x020b: "EpsonImageWidth",
  0x020c: "EpsonImageHeight",
  0x020d: "EpsonSoftware",
  0x0280: "PreviewImage",
  0x0300: "PreCaptureFrames",
  0x0301: "WhiteBoard",
  0x0302: "OneTouchWB",
  0x0303: "WhiteBalanceBracket",
  0x0304: "WhiteBalanceBias",
  0x0403: "SceneMode",
  0x0404: "SerialNumber",
  0x0405: "Firmware",
  0x0e00: "PrintIM",
  0x0f00: "DataDump",
  0x0f01: "DataDump2",
  0x0f04: "ZoomedPreviewStart",
  0x0f05: "ZoomedPreviewLength",
  0x0f06: "ZoomedPreviewSize",
  0x1000: "ShutterSpeedValue",
  0x1001: "ISOValue",
  0x1002: "ApertureValue",
  0x1003: "BrightnessValue",
  0x1004: "FlashMode",
  0x1005: "FlashDevice",
  0x1006: "ExposureCompensation",
  0x1007: "SensorTemperature",
  0x1008: "LensTemperature",
  0x1009: "LightCondition",
  0x100a: "FocusRange",
  0x100b: "FocusMode",
  0x100c: "ManualFocusDistance",
  0x100d: "ZoomStepCount",
  0x100e: "FocusStepCount",
  0x100f: "Sharpness",
  0x1010: "FlashChargeLevel",
  0x1011: "ColorMatrix",
  0x1012: "BlackLevel",
  0x1013: "ColorTemperatureBG",
  0x1014: "ColorTemperatureRG",
  0x1015: "WBMode",
  0x1017: "RedBalance",
  0x1018: "BlueBalance",
  0x1019: "ColorMatrixNumber",
  0x101a: "SerialNumber",
  0x101b: "ExternalFlashAE1_0",
  0x101c: "ExternalFlashAE2_0",
  0x101d: "InternalFlashAE1_0",
  0x101e: "InternalFlashAE2_0",
  0x101f: "ExternalFlashAE1",
  0x1020: "ExternalFlashAE2",
  0x1021: "InternalFlashAE1",
  0x1022: "InternalFlashAE2",
  0x1023: "FlashExposureComp",
  0x1024: "InternalFlashTable",
  0x1025: "ExternalFlashGValue",
  0x1026: "ExternalFlashBounce",
  0x1027: "ExternalFlashZoom",
  0x1028: "ExternalFlashMode",
  0x1029: "Contrast",
  0x102a: "SharpnessFactor",
  0x102b: "ColorControl",
  0x102c: "ValidBits",
  0x102d: "CoringFilter",
  0x102e: "OlympusImageWidth",
  0x102f: "OlympusImageHeight",
  0x1030: "SceneDetect",
  0x1031: "SceneArea",
  0x1033: "SceneDetectData",
  0x1034: "CompressionRatio",
  0x1035: "PreviewImageValid",
  0x1036: "PreviewImageStart",
  0x1037: "PreviewImageLength",
  0x1038: "AFResult",
  0x1039: "CCDScanMode",
  0x103a: "NoiseReduction",
  0x103b: "FocusStepInfinity",
  0x103c: "FocusStepNear",
  0x103d: "LightValueCenter",
  0x103e: "LightValuePeriphery",
  0x103f: "FieldCount",
};

/** BWMode (main 0x0203): 0 is Off and 6 "(none)". */
export const BW_MODE_ON = 1;

/** OneTouchWB (main 0x0302). */
export const ONE_TOUCH_WB: Record<number, string> = {
  0: "Off",
  1: "On",
  2: "On (Preset)",
};

/** SceneMode in the main maker note (0x0403), as older compacts record it. */
export const MAIN_SCENE_MODES: Record<number, string> = {
  0: "Normal",
  1: "Standard",
  2: "Auto",
  3: "Intelligent Auto",
  4: "Portrait",
  5: "Landscape+Portrait",
  6: "Landscape",
  7: "Night Scene",
  8: "Night+Portrait",
  9: "Sport",
  10: "Self Portrait",
  11: "Indoor",
  12: "Beach & Snow",
  13: "Beach",
  14: "Snow",
  15: "Self Portrait+Self Timer",
  16: "Sunset",
  17: "Cuisine",
  18: "Documents",
  19: "Candle",
  20: "Fireworks",
  21: "Available Light",
  22: "Vivid",
  23: "Underwater Wide1",
  24: "Underwater Macro",
  25: "Museum",
  26: "Behind Glass",
  27: "Auction",
  28: "Shoot & Select1",
  29: "Shoot & Select2",
  30: "Underwater Wide2",
  31: "Digital Image Stabilization",
  32: "Face Portrait",
  33: "Pet",
  34: "Smile Shot",
  35: "Quick Shutter",
  43: "Hand-held Starlight",
  100: "Panorama",
  101: "Magic Filter",
  103: "HDR",
};

/** SceneMode in CameraSettings (0x0509), with different IDs from the main maker note's. */
export const SCENE_MODES: Record<number, string> = {
  0: "Standard",
  6: "Auto",
  7: "Sport",
  8: "Portrait",
  9: "Landscape+Portrait",
  10: "Landscape",
  11: "Night Scene",
  12: "Self Portrait",
  13: "Panorama",
  14: "2 in 1",
  15: "Movie",
  16: "Landscape+Portrait",
  17: "Night+Portrait",
  18: "Indoor",
  19: "Fireworks",
  20: "Sunset",
  21: "Beauty Skin",
  22: "Macro",
  23: "Super Macro",
  24: "Food",
  25: "Documents",
  26: "Museum",
  27: "Shoot & Select",
  28: "Beach & Snow",
  29: "Self Portrait+Timer", // ExifTool misspells it "Self Protrait+Timer"
  30: "Candle",
  31: "Available Light",
  32: "Behind Glass",
  33: "My Mode",
  34: "Pet",
  35: "Underwater Wide1",
  36: "Underwater Macro",
  37: "Shoot & Select1",
  38: "Shoot & Select2",
  39: "High Key",
  40: "Digital Image Stabilization",
  41: "Auction",
  42: "Beach",
  43: "Snow",
  44: "Underwater Wide2",
  45: "Low Key",
  46: "Children",
  47: "Vivid",
  48: "Nature Macro",
  49: "Underwater Snapshot",
  50: "Shooting Guide",
  54: "Face Portrait",
  57: "Bulb",
  59: "Smile Shot",
  60: "Quick Shutter",
  63: "Slow Shutter",
  64: "Bird Watching",
  65: "Multiple Exposure",
  66: "e-Portrait",
  67: "Soft Background Shot",
  142: "Hand-held Starlight",
  154: "HDR",
  // ExifTool doesn't name 189, 191, 199 or 213; these are OM Workspace's names (issue #60).
  189: "Focus Stacking",
  191: "Microscope",
  197: "Panning",
  199: "Live Composite",
  203: "Light Trails",
  204: "Backlight HDR",
  205: "Silent",
  206: "Multi Focus Shot",
  213: "Keystone Compensation", // "Keystone Comp." in OM Workspace
};

/** Contrast (main 0x1029). */
export const CONTRAST_LEVELS: Record<number, string> = {
  0: "High",
  1: "Normal",
  2: "Low",
};

/** Sharpness (main 0x100f). */
export const SHARPNESS_LEVELS: Record<number, string> = {
  0: "Normal",
  1: "Hard",
  2: "Soft",
};

/**
 * EXIF's own Contrast (0xa408) and Saturation (0xa409), a three-way summary most cameras write.
 * The C-5050Z, C-7070WZ, C-8080WZ and SP-350 write Low for −1 to −5 and High for +1 to +5
 * (checked on every step of Imaging Resource's captioned test shots, issue #62), and so do the
 * 13 compacts whose captioned test shots were checked in issues #66 and #69.
 */
export const EXIF_LEVELS: Record<number, string> = {
  0: "Normal",
  1: "Low",
  2: "High",
};

/** EXIF's own Sharpness (0xa40a), a three-way summary like EXIF_LEVELS. */
export const EXIF_SHARPNESS_LEVELS: Record<number, string> = {
  0: "Normal",
  1: "Soft",
  2: "Hard",
};

/** Where a camera keeps one setting in DataDump: a value of `zero + perStep × step`. */
export interface DataDumpSetting {
  offset: number;
  /** 1 for a byte, 2 for a big-endian u16, whatever the maker note's byte order. */
  size: 1 | 2;
  zero: number;
  perStep: number;
  /**
   * The highest step DataDump tells apart, where the value is clipped above it: +5 reads just past
   * +3, so +4 likely reads the same. A higher step is left to EXIF's summary.
   */
  maxStep?: number;
  /** Set when the steps rest on a reading of the test shots' captions that isn't confirmed. */
  unverified?: true;
}

export interface DataDumpCamera {
  /** The length of the camera's DataDump. Another length would be another layout. */
  length: number;
  contrast?: DataDumpSetting;
  sharpness?: DataDumpSetting;
}

/**
 * The cameras that keep contrast, saturation and sharpness in DataDump (main 0x0f00) rather than
 * in tags ExifTool decodes (issues #62 and #69), by EXIF Model. Every setting goes from −5 to +5
 * (Imaging Resource's test shots and the cameras' manuals).
 *
 * The values were found by comparing Imaging Resource's test shots, each captioned with the step
 * it was shot at. Each one here agrees with EXIF's three-way summary on every test shot of its
 * camera, at every ISO. Only these are stored as a step: the rest are values the camera works out
 * from the setting (a color matrix for saturation, a tone curve for contrast), or that change with
 * the ISO too (the C-5050Z's, C-5060WZ's and C-730UZ's sharpness). Those settings, and all of the
 * SP-350's, are read from EXIF's summary instead.
 */
export const DATA_DUMP_CAMERAS: Record<string, DataDumpCamera> = {
  C5050Z: { length: 254, contrast: { offset: 0x0b1, size: 1, zero: 91, perStep: 4 } },
  C730UZ: { length: 254, contrast: { offset: 0x0b1, size: 1, zero: 91, perStep: 4 } },
  "C4100Z,C4000Z": { length: 254, contrast: { offset: 0x0b1, size: 1, zero: 93, perStep: 4 } },
  C740UZ: { length: 494, contrast: { offset: 0x09d, size: 1, zero: 93, perStep: 4 } },
  C750UZ: { length: 494, contrast: { offset: 0x09d, size: 1, zero: 93, perStep: 4 } },
  // Contrast +5 reads 106, 103 and 103 on these, just past +3, so +4 can't be told from +5.
  C765UZ: { length: 494, contrast: { offset: 0x09d, size: 1, zero: 93, perStep: 4, maxStep: 3 } },
  C770UZ: { length: 494, contrast: { offset: 0x09d, size: 1, zero: 93, perStep: 4, maxStep: 3 } },
  C5060WZ: { length: 494, contrast: { offset: 0x09d, size: 1, zero: 90, perStep: 4, maxStep: 3 } },
  "C55Z,C5500Z": { length: 614, contrast: { offset: 0x09d, size: 1, zero: 89, perStep: 4, maxStep: 3 } },
  C7070WZ: { length: 734, sharpness: { offset: 0x0a4, size: 2, zero: 58, perStep: 6 } },
  "C70Z,C7000Z": { length: 734, sharpness: { offset: 0x0a4, size: 2, zero: 64, perStep: 6 } },
  // Unverified: Imaging Resource captions the seven sharpness shots −3 to +3, but the values only
  // fit the steps the C-7070WZ's seven are captioned with (−5, −3, −1, 0, +1, +3, +5), and the
  // C-8080WZ goes to ±5 too. Its saturation's color matrix moves by 5% a step only on that reading,
  // as the C-5050Z's does.
  C8080WZ: { length: 494, sharpness: { offset: 0x0a4, size: 2, zero: 10, perStep: 1, unverified: true } },
  SP350: { length: 1502 },
};

/**
 * The range of contrast, saturation and sharpness on the DATA_DUMP_CAMERAS and EXIF_LEVEL_CAMERAS:
 * −5 to +5, ±0 by default (their manuals).
 */
export const COMPACT_RANGE = { min: -5, max: 5 };

/**
 * The steps of COMPACT_RANGE that EXIF's Low, Normal and High (Soft, Normal, Hard for sharpness)
 * cover, by EXIF value: Low is −5 to −1, High +1 to +5 (checked on every captioned step, issues
 * #62, #66 and #69).
 */
export const EXIF_LEVEL_STEPS: Record<number, { from: number; to: number }> = {
  0: { from: 0, to: 0 },
  1: { from: COMPACT_RANGE.min, to: -1 },
  2: { from: 1, to: COMPACT_RANGE.max },
};

/**
 * The older compacts that record contrast, saturation and sharpness only as EXIF's three-way
 * summary (EXIF_LEVELS), by EXIF Model. Each can set all three from −5 to +5, by its manual, a
 * review or Imaging Resource's captioned test shots (issue #66). Nothing in the SP models'
 * DataDump is stored as a step, and the others have no captioned test shots to find one with
 * (issue #69).
 *
 * Most other compacts write the summary too, but can't change these settings (their manuals'
 * shooting menus don't have them), so it says Normal on every shot. They're left out, as is a
 * compact no manual or review could be found for, such as the C-745UZ.
 */
export const EXIF_LEVEL_CAMERAS: ReadonlySet<string> = new Set([
  "C755UZ",
  "C760UZ",
  "SP310",
  "SP320",
  "SP500UZ",
  "SP510UZ",
  "SP550UZ",
  "SP560UZ",
  "SP565UZ",
  "SP570UZ",
]);

/**
 * WBMode (main 0x1015), keyed by its values as ExifTool does: the kind (1 Auto, 2 a preset, 3
 * One-touch), then which one.
 */
export const WB_MODES: Record<string, string> = {
  "1": "Auto",
  "1 0": "Auto",
  "1 2": "Auto (2)",
  "1 4": "Auto (4)",
  "2 2": "3000 Kelvin",
  "2 3": "3700 Kelvin",
  "2 4": "4000 Kelvin",
  "2 5": "4500 Kelvin",
  "2 6": "5500 Kelvin",
  "2 7": "6500 Kelvin",
  "2 8": "7500 Kelvin",
  "3 0": "One-touch",
};

export const CameraSettingsTag = {
  WhiteBalance2: 0x0500,
  WhiteBalanceTemperature: 0x0501,
  WhiteBalanceFineTune: 0x0502,
  CustomSaturation: 0x0503,
  ModifiedSaturation: 0x0504,
  ContrastSetting: 0x0505,
  SharpnessSetting: 0x0506,
  ColorSpace: 0x0507,
  SceneMode: 0x0509,
  NoiseReduction: 0x050a,
  DistortionCorrection: 0x050b,
  ShadingCompensation: 0x050c,
  CompressionFactor: 0x050d,
  Gradation: 0x050f,
  PictureMode: 0x0520,
  PictureModeSaturation: 0x0521,
  PictureModeHue: 0x0522,
  PictureModeContrast: 0x0523,
  PictureModeSharpness: 0x0524,
  PictureModeBWFilter: 0x0525,
  PictureModeTone: 0x0526,
  NoiseFilter: 0x0527,
  ArtFilter: 0x0529,
  MagicFilter: 0x052c,
  PictureModeEffect: 0x052d,
  ToneLevel: 0x052e,
  ArtFilterEffect: 0x052f,
  ColorCreatorEffect: 0x0532,
  MonochromeProfileSettings: 0x0537,
  FilmGrainEffect: 0x0538,
  ColorProfileSettings: 0x0539,
  /** Shading Effect of Color Profiles too, despite ExifTool's name. */
  MonochromeVignetting: 0x053a,
  MonochromeColor: 0x053b,
} as const;

/** Names for the raw maker-note table. Tags not listed are shown by ID only. */
export const CAMERA_SETTINGS_TAG_NAMES: Record<number, string> = {
  0x0000: "CameraSettingsVersion",
  0x0100: "PreviewImageValid",
  0x0101: "PreviewImageStart",
  0x0102: "PreviewImageLength",
  0x0200: "ExposureMode",
  0x0201: "AELock",
  0x0202: "MeteringMode",
  0x0203: "ExposureShift",
  0x0204: "NDFilter",
  0x0300: "MacroMode",
  0x0301: "FocusMode",
  0x0302: "FocusProcess",
  0x0303: "AFSearch",
  0x0304: "AFAreas",
  0x0305: "AFPointSelected",
  0x0306: "AFFineTune",
  0x0307: "AFFineTuneAdj",
  0x0308: "FocusBracketStepSize",
  0x0309: "AISubjectTrackingMode",
  0x030a: "AFTargetInfo",
  0x030b: "SubjectDetectInfo",
  0x0400: "FlashMode",
  0x0401: "FlashExposureComp",
  0x0403: "FlashRemoteControl",
  0x0404: "FlashControlMode",
  0x0405: "FlashIntensity",
  0x0406: "ManualFlashStrength",
  ...Object.fromEntries(Object.entries(CameraSettingsTag).map(([name, id]) => [id, name])),
  0x0600: "DriveMode",
  0x0601: "PanoramaMode",
  0x0603: "ImageQuality2",
  0x0604: "ImageStabilization",
  0x0804: "StackedImage",
  0x0821: "ISOAutoSettings",
  0x0900: "ManometerPressure",
  0x0901: "ManometerReading",
  0x0902: "ExtendedWBDetect",
  0x0903: "RollAngle",
  0x0904: "PitchAngle",
  0x0908: "DateTimeUTC",
};

export const PICTURE_MODES: Record<number, string> = {
  1: "Vivid",
  2: "Natural",
  3: "Muted",
  4: "Portrait",
  5: "i-Enhance",
  6: "e-Portrait",
  7: "Color Creator",
  8: "Underwater",
  9: "Color Profile 1",
  10: "Color Profile 2",
  11: "Color Profile 3",
  12: "Monochrome Profile 1",
  13: "Monochrome Profile 2",
  14: "Monochrome Profile 3",
  17: "Art Mode", // Color Profile 4 when no art filter is set: see isColorProfile4 in build-recipe.ts
  18: "Monochrome Profile 4",
  256: "Monotone",
  512: "Sepia",
};

/** The 12 Color Profile Control hues, in the order the camera stores them (0x0539 values 2-13). */
export const COLOR_PROFILE_HUES = [
  "Yellow",
  "Orange",
  "Orange-red",
  "Red",
  "Magenta",
  "Violet",
  "Blue",
  "Blue-cyan",
  "Cyan",
  "Green-cyan",
  "Green",
  "Yellow-green",
] as const;

export type ColorProfileHue = (typeof COLOR_PROFILE_HUES)[number];

/** Monochrome Profile color filter (0x0537 value 0). */
export const MONOCHROME_FILTERS: Record<number, string> = {
  0: "No Filter",
  1: "Yellow Filter",
  2: "Orange Filter",
  3: "Red Filter",
  4: "Magenta Filter",
  5: "Blue Filter",
  6: "Cyan Filter",
  7: "Green Filter",
  8: "Yellow-green Filter",
};

export const FILM_GRAIN: Record<number, string> = {
  0: "Off",
  1: "Low",
  2: "Medium",
  3: "High",
};

/** Monochrome Profile toning (0x053b). */
export const MONOCHROME_COLORS: Record<number, string> = {
  0: "(none)",
  1: "Normal",
  2: "Sepia",
  3: "Blue",
  4: "Purple",
  5: "Green",
};

/** Monotone picture mode B&W filter (0x0525). */
export const BW_FILTERS: Record<number, string> = {
  0: "n/a",
  1: "Neutral",
  2: "Yellow",
  3: "Orange",
  4: "Red",
  5: "Green",
};

/** Monotone picture mode toning (0x0526). */
export const PICTURE_TONES: Record<number, string> = {
  0: "n/a",
  1: "Neutral",
  2: "Sepia",
  3: "Blue",
  4: "Purple",
  5: "Green",
};

export const WHITE_BALANCE_MODES: Record<number, string> = {
  0: "Auto",
  1: "Auto (Keep Warm Color Off)",
  16: "7500K (Fine Weather with Shade)",
  17: "6000K (Cloudy)",
  18: "5300K (Fine Weather)",
  20: "3000K (Tungsten light)",
  21: "3600K (Tungsten light-like)",
  22: "Auto Setup",
  23: "5500K (Flash)",
  33: "6600K (Daylight fluorescent)",
  34: "4500K (Neutral white fluorescent)",
  35: "4000K (Cool white fluorescent)",
  36: "White Fluorescent",
  48: "3600K (Tungsten light-like)",
  67: "Underwater",
  // The TG-6 and TG-7's shallow-water preset, which ExifTool doesn't name; OM Workspace's name (issue #49).
  68: "Underwater: Shallow",
  256: "One Touch WB 1",
  257: "One Touch WB 2",
  258: "One Touch WB 3",
  259: "One Touch WB 4",
  512: "Custom WB 1",
  513: "Custom WB 2",
  514: "Custom WB 3",
  515: "Custom WB 4",
};

export const COLOR_SPACES: Record<number, string> = {
  0: "sRGB",
  1: "Adobe RGB",
  2: "Pro Photo RGB",
};

/** Bit flags of NoiseReduction (0x050a). */
export const NOISE_REDUCTION_BITS: Record<number, string> = {
  0: "Noise Reduction",
  1: "Noise Filter",
  2: "Noise Filter (ISO Boost)",
  3: "Auto",
};

/** Keyed by the full "value min max" triple, as ExifTool does. */
export const NOISE_FILTERS: Record<string, string> = {
  "0 0 0": "n/a",
  "-2 -2 1": "Off",
  "-1 -2 1": "Low",
  "0 -2 1": "Standard",
  "1 -2 1": "High",
};

/** i-Enhance effect (0x052d), keyed by "value min max". */
export const PICTURE_MODE_EFFECTS: Record<string, string> = {
  "0 0 0": "n/a",
  "-1 -1 1": "Low",
  "0 -1 1": "Standard",
  "1 -1 1": "High",
};

/** Gradation (0x050f) values 0-2, keyed by "value min max". */
export const GRADATIONS: Record<string, string> = {
  "-1 -1 1": "Low Key",
  "0 -1 1": "Normal",
  "0 0 0": "n/a",
  "1 -1 1": "High Key",
};

/** Gradation value 3. */
export const GRADATION_SELECTION: Record<number, string> = {
  0: "User-Selected",
  1: "Auto-Override",
};

/**
 * The E-1's saturation (0x0503), keyed by "value min max". ExifTool names its steps CS0 to CS4,
 * counting up from the minimum; other bodies print the plain level.
 */
export const E1_SATURATIONS: Record<string, string> = {
  "-2 -2 2": "CS0",
  "-1 -2 2": "CS1",
  "0 -2 2": "CS2",
  "1 -2 2": "CS3",
  "2 -2 2": "CS4",
};

/** ModifiedSaturation (0x0504): the E-1's color modes. */
export const MODIFIED_SATURATIONS: Record<number, string> = {
  0: "Off",
  1: "CM1 (Red Enhance)",
  2: "CM2 (Green Enhance)",
  3: "CM3 (Blue Enhance)",
  4: "CM4 (Skin Tones)",
};

export const ART_FILTERS: Record<number, string> = {
  0: "Off",
  1: "Soft Focus",
  2: "Pop Art",
  3: "Pale & Light Color",
  4: "Light Tone",
  5: "Pin Hole",
  6: "Grainy Film",
  8: "Underwater",
  9: "Diorama",
  10: "Cross Process",
  12: "Fish Eye",
  13: "Drawing",
  14: "Gentle Sepia",
  15: "Pale & Light Color II",
  16: "Pop Art II",
  17: "Pin Hole II",
  18: "Pin Hole III",
  19: "Grainy Film II",
  20: "Dramatic Tone",
  21: "Punk",
  22: "Soft Focus 2",
  23: "Sparkle",
  24: "Watercolor",
  25: "Key Line",
  26: "Key Line II",
  27: "Miniature",
  28: "Reflection",
  29: "Fragmented",
  31: "Cross Process II",
  32: "Dramatic Tone II",
  33: "Watercolor I",
  34: "Watercolor II",
  35: "Diorama II",
  36: "Vintage",
  37: "Vintage II",
  38: "Vintage III",
  39: "Partial Color",
  40: "Partial Color II",
  41: "Partial Color III",
  42: "Bleach Bypass",
  43: "Bleach Bypass II",
  44: "Instant Film",
};

/** Art filter effect (0x052f value 4). */
export const ART_FILTER_EFFECTS: Record<number, string> = {
  0x0000: "No Effect",
  0x8010: "Star Light",
  0x8020: "Pin Hole",
  0x8030: "Frame",
  0x8040: "Soft Focus",
  0x8050: "White Edge",
  0x8060: "B&W",
  0x8080: "Blur Top and Bottom",
  0x8081: "Blur Left and Right",
};

/** ToneLevel (0x052e) group type markers. */
export const TONE_LEVEL_TYPES: Record<number, "highlights" | "shadows" | "midtones"> = {
  [-31999]: "highlights",
  [-31998]: "shadows",
  [-31997]: "midtones",
};

/**
 * RawDevelopment2 (0x2031) tag IDs: the settings OM Workspace developed a raw file with. ExifTool
 * names some; the rest were worked out from PEN exports with one setting changed in each, and are
 * named for what they hold (issue #53).
 */
export const RawDevelopment2Tag = {
  /** 1 when the block holds the settings, 0 when it doesn't (an export saved without its edits). */
  HasSettings: 0x0001,
  WhiteBalance: 0x0101,
  /** Kelvin, with WhiteBalance 1. */
  WhiteBalanceValue: 0x0102,
  WBFineAdjustment: 0x0103,
  ContrastValue: 0x0105,
  SharpnessValue: 0x0106,
  SaturationEmphasis: 0x0107,
  ColorSpace: 0x0109,
  NoiseReduction: 0x010a,
  PictureMode: 0x010c,
  BWFilter: 0x0110,
  PictureTone: 0x0111,
  ArtFilter: 0x0121,
  /** A WhiteBalance2 ID, with WhiteBalance 3. */
  WhiteBalancePreset: 0x0123,
  ColorCreatorEffect: 0x0125,
  ToneLevel: 0x0126,
  ColorProfile1Settings: 0x0127,
  MonochromeProfileSettings: 0x0128,
  /** Inferred: the same layout as ColorProfile1Settings, set alongside it. */
  ColorProfile2Settings: 0x012c,
  ColorProfile3Settings: 0x012d,
} as const;

/** ImageProcessing (0x2040) tag IDs, by ExifTool's names. */
export const ImageProcessingTag = {
  AspectRatio: 0x1112,
} as const;

/**
 * AspectRatio (ImageProcessing 0x1112), keyed by its two values as ExifTool names them (issue
 * #75). A raw file is always recorded at the sensor's 4:3, with the aspect set on the camera in a
 * tag (the PEN's and OM-3's manuals): ExifTool's "(RAW)" pairs. OM Workspace's exports write 0 0,
 * which ExifTool doesn't name. The PEN's and OM-3's menus call square "1:1", where ExifTool says
 * "6:6".
 */
export const ASPECT_RATIOS: Record<string, string> = {
  "1 1": "4:3",
  "1 4": "1:1", // ExifTool saw it on an E-P5 shot with the Storyboard art filter effect
  "2 1": "3:2 (RAW)",
  "2 2": "3:2",
  "3 1": "16:9 (RAW)",
  "3 3": "16:9",
  "4 1": "1:1 (RAW)",
  "4 4": "6:6",
  "5 5": "5:4",
  "6 6": "7:6",
  "7 7": "6:5",
  "8 8": "7:5",
  "9 1": "3:4 (RAW)",
  "9 9": "3:4",
};

/** RawDevelopment2's white balance kinds (0x0101): ExifTool's labels, and 3 for a preset. */
export const RAW_DEV_WHITE_BALANCE: Record<number, string> = {
  1: "Color Temperature",
  2: "Gray Point",
  3: "Preset",
};

/** ExifTool's names for RawDevelopment2 tags, for the raw maker-note table. */
export const RAW_DEVELOPMENT2_TAG_NAMES: Record<number, string> = {
  0x0000: "RawDevVersion",
  0x0100: "RawDevExposureBiasValue",
  0x0101: "RawDevWhiteBalance",
  0x0102: "RawDevWhiteBalanceValue",
  0x0103: "RawDevWBFineAdjustment",
  0x0104: "RawDevGrayPoint",
  0x0105: "RawDevContrastValue",
  0x0106: "RawDevSharpnessValue",
  0x0107: "RawDevSaturationEmphasis",
  0x0108: "RawDevMemoryColorEmphasis",
  0x0109: "RawDevColorSpace",
  0x010a: "RawDevNoiseReduction",
  0x010b: "RawDevEngine",
  0x010c: "RawDevPictureMode",
  0x010d: "RawDevPMSaturation",
  0x010e: "RawDevPMContrast",
  0x010f: "RawDevPMSharpness",
  0x0110: "RawDevPM_BWFilter",
  0x0111: "RawDevPMPictureTone",
  0x0112: "RawDevGradation",
  0x0113: "RawDevSaturation3",
  0x0119: "RawDevAutoGradation",
  0x0120: "RawDevPMNoiseFilter",
  0x0121: "RawDevArtFilter",
  0x8000: "RawDevSubIFD",
};

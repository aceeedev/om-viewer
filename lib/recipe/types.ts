import type { ColorProfileHue } from "./tags";

/** A setting the camera stores together with its allowed range. */
export interface Ranged {
  value: number;
  min: number;
  max: number;
  /**
   * Set when where this value is stored, or what it means, hasn't been confirmed. The page only
   * marks it; the code that sets it says why.
   */
  unverified?: boolean;
}

/** An enumerated setting: the stored ID and its label. */
export interface Choice {
  id: number;
  label: string;
}

/**
 * A setting recorded only by name, such as EXIF's Low, Normal or High. `steps` is set where the
 * name covers known steps of the camera's menu: on the older compacts, whose menus go from −5 to
 * +5, Low is −5 to −1, Normal ±0 and High +1 to +5.
 */
export interface Level extends Choice {
  steps?: { from: number; to: number };
}

/** A ranged setting whose value also has a name, e.g. i-Enhance effect "Standard". */
export interface LabeledRange extends Ranged {
  label: string;
}

export interface Gradation extends LabeledRange {
  /** "User-Selected" or "Auto-Override", when stored. */
  selection?: string;
}

export interface PictureMode extends Choice {
  /** Slot number for numbered modes, e.g. 2 for "Color Profile 2". */
  slot?: number;
}

export interface HueSaturation extends Ranged {
  hue: ColorProfileHue;
}

/** Highlight & Shadow control (plus midtones on newer bodies). */
export interface ToneLevels {
  highlights?: Ranged;
  shadows?: Ranged;
  midtones?: Ranged;
}

interface ProfileBase {
  mode: PictureMode;
  contrast?: Ranged;
  sharpness?: Ranged;
}

export interface ColorProfile extends ProfileBase {
  kind: "colorProfile";
  /** Saturation of each of the 12 hues, in the camera's order. */
  hues: HueSaturation[];
  shading?: Ranged;
}

export interface MonochromeProfile extends ProfileBase {
  kind: "monochromeProfile";
  filter?: Choice;
  filterStrength?: Ranged;
  filmGrain?: Choice;
  shading?: Ranged;
  toning?: Choice;
}

export interface ColorCreatorProfile extends ProfileBase {
  kind: "colorCreator";
  /** Hue step around the color wheel. */
  color?: Ranged;
  strength?: Ranged;
}

/** Vivid, Natural, Muted, Portrait, i-Enhance, e-Portrait, Underwater. */
export interface StandardProfile extends ProfileBase {
  kind: "standard";
  saturation?: Ranged;
  gradation?: Gradation;
  /** i-Enhance only. */
  effect?: LabeledRange;
}

/** Monotone and Sepia picture modes. */
export interface MonotoneProfile extends ProfileBase {
  kind: "monotone";
  bwFilter?: Choice;
  pictureTone?: Choice;
  gradation?: Gradation;
}

/** A shot with an art filter set, whatever picture mode was stored with it. */
export interface ArtProfile {
  kind: "art";
  /** The picture mode stored with the shot, which the art filter overrides (Natural on the E-M10 Mark IV). */
  mode: PictureMode;
  filter?: Choice;
  effect?: Choice;
}

/**
 * A camera without picture modes (the E-1, E-300 and some compacts of the time): its own
 * saturation, contrast and sharpness settings, and Gradation where it has one. Settings the camera
 * can't change (stored with no range) are left out. `mode` is always the missing picture mode.
 *
 * The E-10, E-20 and some older compacts record only contrast and sharpness, by name, in the main
 * maker note: `contrastLevel` and `sharpnessLevel` in place of the ranged settings. The C-5050Z,
 * C-770UZ, C-7000Z and other compacts in DATA_DUMP_CAMERAS keep a setting's step in DataDump where
 * it's been found, and otherwise have EXIF's Low, Normal or High for it: the `…Level` fields again,
 * saturation included. The SP-310, SP-550UZ and other compacts in EXIF_LEVEL_CAMERAS have only
 * EXIF's, for all three.
 */
export interface PictureSettingsProfile extends ProfileBase {
  kind: "pictureSettings";
  /** A LabeledRange on the E-1, whose steps are named CS0 to CS4. */
  saturation?: Ranged | LabeledRange;
  /** The E-1's color modes (CM1 to CM4), when one is set. */
  modifiedSaturation?: Choice;
  gradation?: Gradation;
  /**
   * High, Normal or Low. On the E-10, how many steps the camera has isn't recorded, so it has no
   * steps. On the compacts, EXIF's Low and High each cover several of the menu's steps, given in
   * `steps`: +4 to +5 where contrast is clipped past +3 (the C-770UZ and others).
   */
  contrastLevel?: Level;
  /** Hard, Normal or Soft, the same way. */
  sharpnessLevel?: Level;
  /** High, Normal or Low, from EXIF on the compacts that keep their settings in DataDump or EXIF. */
  saturationLevel?: Level;
  /**
   * True when the camera's black and white mode was on. Every camera of the time records it, so
   * it's left out when off.
   */
  blackAndWhite?: boolean;
}

export interface UnknownProfile {
  kind: "unknown";
  mode: PictureMode;
}

/** The shot's picture mode with only the controls that mode lets you edit. */
export type Profile =
  | ColorProfile
  | MonochromeProfile
  | ColorCreatorProfile
  | StandardProfile
  | MonotoneProfile
  | ArtProfile
  | PictureSettingsProfile
  | UnknownProfile;

export interface WhiteBalance {
  mode?: Choice;
  /**
   * Auto white balance's Keep Warm Color option, which the mode records: "Auto" has it on,
   * "Auto (Keep Warm Color Off)" has it off. Undefined for every other mode.
   */
  keepWarmColor?: boolean;
  /**
   * Kelvin, or "auto" with a mode of Auto, which leaves the temperature to the camera. Undefined
   * when there's none to show: One Touch WB and Underwater record 0 too, which isn't the
   * temperature they used (issue #59).
   */
  temperature?: number | "auto";
  /** The white balance compensation, in steps along the camera's two axes. */
  fineTune?: WhiteBalanceFineTune;
  /**
   * OneTouchWB, as older compacts without a white balance mode record it: Off, On or "On
   * (Preset)". What On means isn't known, so it isn't read as the mode.
   */
  oneTouchWB?: Choice;
}

export interface WhiteBalanceFineTune {
  /** Positive toward amber (A), negative toward blue (B). */
  amber: Ranged;
  /** Positive toward green (G), negative toward magenta (M). */
  green: Ranged;
}

export interface Processing {
  colorSpace?: Choice;
  noiseFilter?: LabeledRange;
  /** Active noise-reduction flags, e.g. ["Auto"]; empty when none. */
  noiseReduction?: string[];
  gradation?: Gradation;
  distortionCorrection?: boolean;
  shadingCompensation?: boolean;
  /** Second copies of saturation/contrast/sharpness on a -5..+5 scale (0x0503/05/06). */
  customSaturation?: Ranged;
  contrastSetting?: Ranged;
  sharpnessSetting?: Ranged;
  /** The aspect ratio the camera was set to, by ExifTool's name: "3:2", or "6:6" for square. */
  aspectRatio?: Choice;
}

export interface Exposure {
  /** Seconds. */
  exposureTime?: number;
  fNumber?: number;
  iso?: number;
  /** Millimetres. */
  focalLength?: number;
  /** EV. */
  exposureCompensation?: number;
  dateTimeOriginal?: string;
  offsetTimeOriginal?: string;
  /** Left out when a body with picture modes records Standard, meaning no scene mode was used. */
  sceneMode?: Choice;
}

export interface Camera {
  make?: string;
  model?: string;
  /** EXIF Software when the camera wrote it: its firmware, e.g. "Version 1.0". */
  firmware?: string;
  /** EXIF Software when other software saved the photo, e.g. "OM Workspace 2.4.1W". */
  software?: string;
  /** OM internal model code (Equipment 0x0100), e.g. "S0131". */
  cameraType?: string;
  /** The body's serial number, e.g. "BJXA03231". */
  serialNumber?: string;
  /** ExifTool's InternalSerialNumber (Equipment 0x0102), 16 digits, e.g. "4250607002099000". */
  internalSerialNumber?: string;
  /** The serial number of the flash on the camera, when it records one. */
  flashSerialNumber?: string;
}

export interface Lens {
  model?: string;
  serialNumber?: string;
  /** The serial number of a teleconverter on the lens, when it records one. */
  extenderSerialNumber?: string;
}

/** One maker-note entry, for the "all values" table: CameraSettings, or RawDevelopment2 when developed. */
export interface RawSetting {
  tag: number;
  /** e.g. "0x0539". */
  id: string;
  name?: string;
  type: string;
  count: number;
  /** Values as text, space-separated. */
  display: string;
}

export interface Recipe {
  profile: Profile;
  /** Highlight & Shadow control; applies on top of every mode except Art. */
  tone: ToneLevels;
  whiteBalance: WhiteBalance;
  processing: Processing;
  exposure: Exposure;
  camera: Camera;
  lens: Lens;
  /**
   * The software the photo was edited in, as EXIF Software names it, e.g. "OM Workspace 2.4.1W".
   * Set when the photo looks different from these settings: they're the camera's, not the edits.
   */
  editedIn?: string;
  /**
   * The settings OM Workspace developed the raw file with, when its export records them: what the
   * photo looks like, where the rest of the recipe is the camera's.
   */
  developed?: DevelopedRecipe;
  raw: RawSetting[];
  /** The block `raw` lists: CameraSettings, or on a camera without them (the E-10) the main maker-note IFD. */
  rawBlock: "cameraSettings" | "main";
}

/**
 * The parts of a recipe OM Workspace develops a raw file with, in place of the camera's (issue #53).
 * Settings it doesn't record are left out rather than taken from the camera.
 */
export type DevelopedRecipe = Pick<Recipe, "profile" | "tone" | "whiteBalance" | "processing" | "raw">;

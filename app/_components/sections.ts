/**
 * Turns a Recipe into titled sections of display rows. Shared by the Simple and Full views so
 * both always describe a setting the same way. Pure functions, no React.
 */
import {
  E1_SATURATIONS,
  type Choice,
  type Gradation,
  type LabeledRange,
  type Level,
  type PictureMode,
  type Profile,
  type Ranged,
  type Recipe,
  type ToneLevels,
  type WhiteBalance,
} from "@/lib/recipe";
import * as fmt from "./format";

/**
 * The page's note for a setting that hasn't been confirmed. Why each one is unconfirmed is in a
 * comment where it's marked, not on the page.
 */
export const UNVERIFIED = "Read from the photo, but not confirmed yet";

export interface Row {
  label: string;
  value: string;
  /** The camera's range for this setting, e.g. "−5 to +5". */
  range?: string;
  /** Set when this value hasn't been confirmed; UNVERIFIED is shown under it. */
  unverified?: boolean;
  /** CSS color for a small swatch next to the label (Color Profile hues). */
  swatch?: string;
}

export interface Section {
  title: string;
  rows: Row[];
}

/**
 * Display colors for the 12 Color Profile Control hues. Our own palette, picked in OKLCH so the
 * hues read as evenly bright as each name allows (yellow stays light, violet and blue deep).
 */
export const HUE_SWATCHES: Record<string, string> = {
  Yellow: "#fbe405", // oklch(0.91 0.19 102)
  Orange: "#ffa839", // oklch(0.80 0.156 68)
  "Orange-red": "#fa5f29", // oklch(0.68 0.20 38)
  Red: "#eb3062", // oklch(0.62 0.22 12)
  Magenta: "#d227b0", // oklch(0.60 0.24 338)
  Violet: "#8e3de8", // oklch(0.56 0.24 300)
  Blue: "#3a66ed", // oklch(0.56 0.21 266)
  "Blue-cyan": "#339fee", // oklch(0.68 0.15 245)
  Cyan: "#50d9ef", // oklch(0.82 0.12 210)
  "Green-cyan": "#15e5b4", // oklch(0.82 0.16 170)
  Green: "#59de65", // oklch(0.80 0.20 145)
  "Yellow-green": "#baed3f", // oklch(0.88 0.20 125)
};

function ranged(label: string, r: Ranged | undefined): Row | undefined {
  if (!r) return undefined;
  return {
    label,
    value: fmt.rangedValue(r.value, r.min),
    range: fmt.rangeText(r.min, r.max),
    unverified: r.unverified,
  };
}

/** A setting whose steps have names, e.g. the E-1's saturation "CS2" (CS0 to CS4). */
function namedRange(label: string, r: LabeledRange, names: Record<string, string>): Row {
  const name = (v: number) => names[`${v} ${r.min} ${r.max}`] ?? String(v);
  return { label, value: r.label, range: `${name(r.min)} to ${name(r.max)}` };
}

/** Saturation, by its step names on the E-1 (CS0 to CS4), otherwise as a level. */
export function saturationRow(r: Ranged | LabeledRange | undefined): Row | undefined {
  return r && "label" in r ? namedRange("Saturation", r, E1_SATURATIONS) : ranged("Saturation", r);
}

/** A setting the camera could change: one stored with no range ("0 0 0", on older compacts) is left out. */
function settable(r: Ranged | undefined): Ranged | undefined {
  return r && r.max > r.min ? r : undefined;
}

function choice(label: string, c: Choice | undefined): Row | undefined {
  return c ? { label, value: c.label } : undefined;
}

/** A setting recorded only by name, as the steps it covers where they're known (fmt.levelText). */
function level(label: string, named: Level | undefined): Row | undefined {
  return named ? { label, value: fmt.levelText(named) } : undefined;
}

function gradation(g: Gradation | undefined): Row | undefined {
  if (!g) return undefined;
  return { label: "Gradation", value: g.selection === "Auto-Override" ? `${g.label} (auto-override)` : g.label };
}

const rows = (...items: (Row | undefined)[]): Row[] => items.filter((r): r is Row => r !== undefined);

/**
 * The white balance mode as a name and its details, e.g. "Auto" with "Keep Warm Color On" (the
 * Off mode's label already says so), "7500K" with "Fine Weather with Shade", or "Custom WB 1"
 * with a temperature the label doesn't already give ("5800K").
 */
export function whiteBalanceMode(wb: WhiteBalance): { name: string; details: string[] } | undefined {
  if (!wb.mode) return undefined;
  const { label } = wb.mode;
  // Labels carry their detail in parentheses: "7500K (Fine Weather with Shade)".
  const m = /^(.*?) \((.*)\)$/.exec(label);
  const name = m ? m[1] : label;
  const details = m ? [m[2]] : [];
  if (wb.keepWarmColor && label === "Auto") details.push("Keep Warm Color On");
  if (typeof wb.temperature === "number" && !label.includes(`${wb.temperature}K`)) details.push(`${wb.temperature}K`);
  return { name, details };
}

/**
 * Picture modes the PEN's manual names differently from ExifTool, whose names the recipe keeps so
 * it can be checked against ExifTool's output.
 */
const MANUAL_MODE_NAMES: Record<number, string> = {
  256: "Monochrome", // ExifTool's "Monotone"
};

/** The picture mode as the camera's manual names it: "Monochrome" where ExifTool says "Monotone". */
export function pictureModeName(mode: PictureMode): string {
  return MANUAL_MODE_NAMES[mode.id] ?? mode.label;
}

/** Aspect ratios the PEN's and OM-3's manuals name differently from ExifTool, by the recipe's ID. */
const MANUAL_ASPECT_NAMES: Record<number, string> = {
  0x0404: "1:1", // ExifTool's "6:6", which older bodies' menus called it
};

/** The aspect ratio as the PEN's and OM-3's manuals name it: "1:1" where ExifTool says "6:6". */
export function aspectRatioName(aspect: Choice): string {
  return MANUAL_ASPECT_NAMES[aspect.id] ?? aspect.label;
}

/**
 * The shot's mode as the page names it: "Art Mode" for every art-filter shot, whatever picture
 * mode the camera stored with it (the E-M10 Mark IV stores Natural), "Picture settings" for a
 * camera without picture modes that records its own settings, "Not recorded" for one that records
 * neither, and otherwise the picture mode.
 */
export function profileName(profile: Profile): string {
  if (profile.kind === "art") return "Art Mode";
  if (profile.kind === "pictureSettings") return "Picture settings";
  if (!pictureModeRecorded(profile)) return "Not recorded";
  return pictureModeName(profile.mode);
}

/** False for a camera that doesn't record a picture mode (the E-10, E-20 and older compacts). */
export function pictureModeRecorded(profile: Profile): boolean {
  return profile.mode.id !== -1;
}

/** The controls the shot's picture mode lets you edit, grouped as on the camera. */
export function profileSections(profile: Profile): Section[] {
  const picture = (extra: (Row | undefined)[] = []): Section => ({
    title: "Picture settings",
    rows: rows(
      ...extra,
      "contrast" in profile ? ranged("Contrast", profile.contrast) : undefined,
      "sharpness" in profile ? ranged("Sharpness", profile.sharpness) : undefined,
    ),
  });

  switch (profile.kind) {
    case "colorProfile":
      return [
        {
          title: "Color Profile Control",
          rows: rows(
            ...profile.hues.map((h) => ({
              label: h.hue,
              value: fmt.rangedValue(h.value, h.min),
              range: fmt.rangeText(h.min, h.max),
              unverified: h.unverified,
              swatch: HUE_SWATCHES[h.hue],
            })),
            ranged("Shading", profile.shading),
          ),
        },
        picture(),
      ];
    case "monochromeProfile":
      return [
        {
          title: "Monochrome Profile Control",
          rows: rows(
            choice("Color filter", profile.filter),
            ranged("Filter strength", profile.filterStrength),
            choice("Film grain", profile.filmGrain),
            ranged("Shading", profile.shading),
            choice("Toning", profile.toning),
          ),
        },
        picture(),
      ];
    case "colorCreator":
      return [
        {
          title: "Color Creator",
          rows: rows(ranged("Color", profile.color), ranged("Strength", profile.strength)),
        },
        picture(),
      ];
    case "standard":
      return [
        {
          title: "Picture settings",
          rows: rows(
            ranged("Saturation", profile.saturation),
            ranged("Contrast", profile.contrast),
            ranged("Sharpness", profile.sharpness),
            gradation(profile.gradation),
            profile.effect ? { label: "Effect", value: profile.effect.label } : undefined,
          ),
        },
      ];
    case "monotone":
      return [
        picture([
          choice("B&W filter", profile.bwFilter),
          choice("Picture tone", profile.pictureTone),
        ]),
        { title: "Tone", rows: rows(gradation(profile.gradation)) },
      ].filter((s) => s.rows.length > 0);
    case "art":
      return [
        { title: "Art filter", rows: rows(choice("Filter", profile.filter), choice("Effect", profile.effect)) },
      ];
    case "pictureSettings":
      return [
        {
          title: "Picture settings",
          rows: rows(
            profile.blackAndWhite ? { label: "Black & white", value: "On" } : undefined,
            saturationRow(profile.saturation),
            // With no range: the steps EXIF's Low, Normal or High covers on the C-5050Z and others
            // that keep their settings in DataDump, where a setting's step isn't known, and on the
            // SP-310 and other compacts that record them only in EXIF.
            level("Saturation", profile.saturationLevel),
            choice("Modified saturation", profile.modifiedSaturation),
            ranged("Contrast", profile.contrast),
            // By name, with no range, on the E-10, E-20 and some older compacts, and as above.
            level("Contrast", profile.contrastLevel),
            ranged("Sharpness", profile.sharpness),
            level("Sharpness", profile.sharpnessLevel),
            gradation(profile.gradation),
          ),
        },
      ];
    case "unknown":
      return [];
  }
}

export function toneSection(tone: ToneLevels): Section {
  return {
    title: "Highlight & Shadow",
    rows: rows(
      ranged("Highlights", tone.highlights),
      ranged("Shadows", tone.shadows),
      ranged("Midtones", tone.midtones),
    ),
  };
}

/** Every section for the Full view, except the raw maker-note table. */
export function fullSections(recipe: Recipe): Section[] {
  const { profile, whiteBalance: wb, processing: pr, exposure: ex, camera, lens } = recipe;
  const profileHasGradation = ["standard", "monotone", "pictureSettings"].includes(profile.kind);
  // Without picture modes, the camera's own saturation, contrast and sharpness are the profile.
  const noPictureModes = profile.kind === "pictureSettings";

  const sections: Section[] = [
    {
      title: "Picture mode",
      rows: noPictureModes ? [] : [{ label: "Mode", value: profileName(profile) }],
    },
    ...profileSections(profile),
    toneSection(recipe.tone),
    {
      title: "White balance",
      rows: rows(
        choice("Mode", wb.mode),
        wb.keepWarmColor === undefined ? undefined : { label: "Keep Warm Color", value: fmt.onOff(wb.keepWarmColor) },
        wb.temperature === undefined
          ? undefined
          : { label: "Color temperature", value: wb.temperature === "auto" ? "Auto" : `${wb.temperature} K` },
        ranged("Fine-tune, amber (+) / blue (−)", wb.fineTune?.amber),
        ranged("Fine-tune, green (+) / magenta (−)", wb.fineTune?.green),
        choice("One-touch WB", wb.oneTouchWB),
      ),
    },
    {
      title: "Processing",
      rows: rows(
        choice("Color space", pr.colorSpace),
        pr.aspectRatio ? { label: "Aspect ratio", value: aspectRatioName(pr.aspectRatio) } : undefined,
        pr.noiseFilter ? { label: "Noise filter", value: pr.noiseFilter.label } : undefined,
        pr.noiseReduction
          ? { label: "Noise reduction", value: pr.noiseReduction.length ? pr.noiseReduction.join(", ") : "None" }
          : undefined,
        profileHasGradation ? undefined : gradation(pr.gradation),
        pr.distortionCorrection === undefined
          ? undefined
          : { label: "Distortion correction", value: fmt.onOff(pr.distortionCorrection) },
        pr.shadingCompensation === undefined
          ? undefined
          : { label: "Lens shading compensation", value: fmt.onOff(pr.shadingCompensation) },
        noPictureModes ? undefined : ranged("Saturation (−5 to +5 copy)", settable(pr.customSaturation)),
        noPictureModes ? undefined : ranged("Contrast (−5 to +5 copy)", settable(pr.contrastSetting)),
        noPictureModes ? undefined : ranged("Sharpness (−5 to +5 copy)", settable(pr.sharpnessSetting)),
      ),
    },
    {
      title: "Exposure",
      rows: rows(
        choice("Scene mode", ex.sceneMode),
        ex.exposureTime === undefined ? undefined : { label: "Shutter speed", value: fmt.shutterSpeed(ex.exposureTime) },
        ex.fNumber === undefined ? undefined : { label: "Aperture", value: fmt.aperture(ex.fNumber) },
        ex.iso === undefined ? undefined : { label: "ISO", value: String(ex.iso) },
        ex.focalLength === undefined ? undefined : { label: "Focal length", value: fmt.focalLength(ex.focalLength) },
        ex.exposureCompensation === undefined
          ? undefined
          : { label: "Exposure compensation", value: fmt.exposureCompensation(ex.exposureCompensation) },
        ex.dateTimeOriginal === undefined
          ? undefined
          : { label: "Taken", value: fmt.dateTime(ex.dateTimeOriginal, ex.offsetTimeOriginal) },
      ),
    },
    {
      title: "Camera & lens",
      rows: rows(
        camera.make ? { label: "Make", value: camera.make } : undefined,
        camera.model ? { label: "Model", value: camera.model } : undefined,
        camera.serialNumber ? { label: "Serial number", value: camera.serialNumber } : undefined,
        camera.internalSerialNumber
          ? { label: "Internal serial number", value: camera.internalSerialNumber }
          : undefined,
        camera.firmware ? { label: "Firmware", value: camera.firmware } : undefined,
        camera.software ? { label: "Software", value: camera.software } : undefined,
        camera.cameraType ? { label: "Camera type code", value: camera.cameraType } : undefined,
        lens.model ? { label: "Lens", value: lens.model } : undefined,
        lens.serialNumber ? { label: "Lens serial number", value: lens.serialNumber } : undefined,
        lens.extenderSerialNumber
          ? { label: "Extender serial number", value: lens.extenderSerialNumber }
          : undefined,
        camera.flashSerialNumber ? { label: "Flash serial number", value: camera.flashSerialNumber } : undefined,
      ),
    },
  ];
  return sections.filter((s) => s.rows.length > 0);
}

/**
 * For a photo edited in other software, which settings the recipe shows: "Edited in OM Workspace
 * 2.4.1W. The recipe shows the camera's settings, not these edits." Where OM Workspace recorded
 * the settings it developed the raw file with, the Edited / As shot switch says which are showing,
 * so the note only names the software.
 */
export function editedNote(recipe: Recipe): string | undefined {
  if (!recipe.editedIn) return undefined;
  if (recipe.developed) return `Edited in ${recipe.editedIn}.`;
  return `Edited in ${recipe.editedIn}. The recipe shows the camera's settings, not these edits.`;
}

/** One-line shooting summary, e.g. "1/250 s · f/4 · ISO 200 · 20 mm". */
export function exposureSummary(recipe: Recipe): string {
  const ex = recipe.exposure;
  return [
    ex.exposureTime === undefined ? undefined : fmt.shutterSpeed(ex.exposureTime),
    ex.fNumber === undefined ? undefined : fmt.aperture(ex.fNumber),
    ex.iso === undefined ? undefined : `ISO ${ex.iso}`,
    ex.focalLength === undefined ? undefined : fmt.focalLength(ex.focalLength),
  ]
    .filter(Boolean)
    .join(" · ");
}

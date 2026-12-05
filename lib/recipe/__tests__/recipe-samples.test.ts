/**
 * Checks the decoded recipe against exiftool's printed (labeled) values for each photo in
 * `samples/`. Skipped when exiftool isn't installed or there are no samples.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { readPhotoMetadata, type ExifBasics, type MakerNoteHeader } from "@/lib/exif";
import {
  buildRecipe,
  type Choice,
  type Gradation,
  type Profile,
  type Ranged,
  type Recipe,
  type ToneLevels,
} from "@/lib/recipe";
import {
  exiftoolSection,
  runExiftool,
  SAMPLES_DIR,
  sampleFiles,
  samplesRunnable,
  type ExiftoolTag,
} from "@/lib/test-utils/samples";

/** Parse ExifTool's "0 (min -2, max 2)" print format. */
function parseRanged(text: string): Ranged {
  const m = /^(-?\d+) \(min (-?\d+), max (-?\d+)\)$/.exec(text);
  if (!m) throw new Error(`unexpected ranged value: ${text}`);
  return { value: Number(m[1]), min: Number(m[2]), max: Number(m[3]) };
}

/** Parse ExifTool's ToneLevel print: "Highlights; 4; -7; 7; Shadows; ...". */
function parseToneLevel(text: string): ToneLevels {
  const parts = text.split("; ");
  const tone: ToneLevels = {};
  for (let i = 0; i + 3 < parts.length; i += 4) {
    const key = ({ Highlights: "highlights", Shadows: "shadows", Midtones: "midtones" } as const)[
      parts[i] as "Highlights" | "Shadows" | "Midtones"
    ];
    if (key) tone[key] = { value: Number(parts[i + 1]), min: Number(parts[i + 2]), max: Number(parts[i + 3]) };
  }
  return tone;
}

/**
 * A setting as ExifTool prints it: "0 (min -2, max 2)", or on the E-1's saturation "CS2 (min CS0,
 * max CS4)", which counts the steps up from the minimum. In picture settings (`inProfile`),
 * settings stored with no range are left out and the E-1's saturation steps are named.
 */
function expectSetting(ours: Ranged | undefined, printed: string | undefined, inProfile = false) {
  const cs = printed && /^CS(\d) \(min CS(\d), max CS(\d)\)$/.exec(printed);
  if (cs) {
    expect(ours && [ours.value - ours.min, 0, ours.max - ours.min]).toEqual(cs.slice(1).map(Number));
    if (inProfile) expect(ours && "label" in ours ? ours.label : undefined).toBe(`CS${cs[1]}`);
    return;
  }
  const theirs = printed === undefined ? undefined : parseRanged(printed);
  const settable = theirs && (!inProfile || theirs.max > theirs.min) ? theirs : undefined;
  expect(ours && { value: ours.value, min: ours.min, max: ours.max }).toEqual(settable);
}

type DataDumpSetting = "contrast" | "saturation" | "sharpness";

/**
 * The cameras that keep their settings in DataDump (#62, #69), by EXIF Model, with the settings
 * each keeps a step of there. EXIF's summary gives the others.
 */
const STEPS_IN_DATA_DUMP: Record<string, DataDumpSetting[]> = {
  C5050Z: ["contrast"],
  C730UZ: ["contrast"],
  "C4100Z,C4000Z": ["contrast"],
  C740UZ: ["contrast"],
  C750UZ: ["contrast"],
  C765UZ: ["contrast"],
  C770UZ: ["contrast"],
  C5060WZ: ["contrast"],
  "C55Z,C5500Z": ["contrast"],
  C7070WZ: ["sharpness"],
  "C70Z,C7000Z": ["sharpness"],
  C8080WZ: ["sharpness"],
  SP350: [],
};

/**
 * The cameras whose contrast step is clipped past +3 (#69), so +4 and +5 are left to EXIF's
 * summary: High, with no step.
 */
const CLIPPED_PAST_3 = new Set(["C765UZ", "C770UZ", "C5060WZ", "C55Z,C5500Z"]);

/**
 * The compacts that record contrast, saturation and sharpness only as EXIF's summary (#66), by EXIF
 * Model: those whose manual or reviews say they can change all three. Other compacts write the
 * summary too, but can't change these settings, so the recipe leaves it out.
 */
const SUMMARY_ONLY = new Set([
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
 * Imaging Resource's test shots of those cameras, with the setting and step each one's caption
 * gives. Checked when the shot is in samples/.
 */
const CAPTIONED_STEPS: Record<string, [DataDumpSetting, number]> = {
  "older-compacts/imaging-resource_C55FARCON01.JPG": ["contrast", -5],
  "older-compacts/imaging-resource_C55FARCON03.JPG": ["contrast", -3],
  "older-compacts/imaging-resource_C55FARCON06.JPG": ["contrast", 0],
  "older-compacts/imaging-resource_C55FARCON09.JPG": ["contrast", 3],
  "older-compacts/imaging-resource_C55FARCON11.JPG": ["contrast", 5],
  "older-compacts/imaging-resource_C55FARSAT09.JPG": ["saturation", 3],
  "older-compacts/imaging-resource_C55FARS03.JPG": ["sharpness", -3],
  "older-compacts/imaging-resource_C55FARS11.JPG": ["sharpness", 5],
  "older-compacts/imaging-resource_7070DBCON1.JPG": ["contrast", -5],
  "older-compacts/imaging-resource_7070DBCON5.JPG": ["contrast", 5],
  "older-compacts/imaging-resource_7070FARSAT6.JPG": ["saturation", 3],
  "older-compacts/imaging-resource_7070OUTCOL03.JPG": ["saturation", -3],
  "older-compacts/imaging-resource_7070FARSH1.JPG": ["sharpness", -5],
  "older-compacts/imaging-resource_7070FARSH2.JPG": ["sharpness", -3],
  "older-compacts/imaging-resource_7070FARSH3.JPG": ["sharpness", -1],
  "older-compacts/imaging-resource_7070FARSH4.JPG": ["sharpness", 0],
  "older-compacts/imaging-resource_7070FARSH5.JPG": ["sharpness", 1],
  "older-compacts/imaging-resource_7070FARSH6.JPG": ["sharpness", 3],
  "older-compacts/imaging-resource_7070FARSH7.JPG": ["sharpness", 5],
  "older-compacts/imaging-resource_8080DBCON1.JPG": ["contrast", -3],
  "older-compacts/imaging-resource_8080FARSAT1.JPG": ["saturation", -3],
  // Captioned −3 to +3, but the C-8080WZ goes to ±5 and these fit the steps of the C-7070WZ's
  // seven, so the recipe marks them unverified (see DATA_DUMP_CAMERAS).
  "older-compacts/imaging-resource_8080FARSH1.JPG": ["sharpness", -5],
  "older-compacts/imaging-resource_8080FARSH2.JPG": ["sharpness", -3],
  "older-compacts/imaging-resource_8080FARSH3.JPG": ["sharpness", -1],
  "older-compacts/imaging-resource_8080FARSH4.JPG": ["sharpness", 0],
  "older-compacts/imaging-resource_8080FARSH5.JPG": ["sharpness", 1],
  "older-compacts/imaging-resource_8080FARSH6.JPG": ["sharpness", 3],
  "older-compacts/imaging-resource_8080FARSH7.JPG": ["sharpness", 5],
  "older-compacts/imaging-resource_SP35DBCON5.JPG": ["contrast", 5],
  "older-compacts/imaging-resource_SP35FARSAT5.JPG": ["saturation", 5],
  // The compacts that keep contrast or sharpness in DataDump too (#66, #69). The C-730UZ's are
  // captioned Lowest and Highest, its −5 and +5.
  "older-compacts/imaging-resource_C73FARCON01.JPG": ["contrast", -5],
  "older-compacts/imaging-resource_C73FARCON11.JPG": ["contrast", 5],
  "older-compacts/imaging-resource_C40FARCONM5.JPG": ["contrast", -5],
  "older-compacts/imaging-resource_C40FARCONP5.JPG": ["contrast", 5],
  "older-compacts/imaging-resource_C40FARSATM5.JPG": ["saturation", -5],
  "older-compacts/imaging-resource_C40FARSATP5.JPG": ["saturation", 5],
  "older-compacts/imaging-resource_C40RESWS1.JPG": ["sharpness", -4],
  "older-compacts/imaging-resource_C40RESWS7.JPG": ["sharpness", 4],
  "older-compacts/imaging-resource_C74FARCONM5.JPG": ["contrast", -5],
  "older-compacts/imaging-resource_C74FARCONP5.JPG": ["contrast", 5],
  "older-compacts/imaging-resource_C74FARSATM5.JPG": ["saturation", -5],
  "older-compacts/imaging-resource_C74FARSATP5.JPG": ["saturation", 5],
  "older-compacts/imaging-resource_C74FARSHPM5.JPG": ["sharpness", -5],
  "older-compacts/imaging-resource_C74FARSHPP5.JPG": ["sharpness", 5],
  "older-compacts/imaging-resource_C75FARCONM5.JPG": ["contrast", -5],
  "older-compacts/imaging-resource_C75FARCONP5.JPG": ["contrast", 5],
  "older-compacts/imaging-resource_C75FARSATM5.JPG": ["saturation", -5],
  "older-compacts/imaging-resource_C75FARSATP5.JPG": ["saturation", 5],
  "older-compacts/imaging-resource_C75RESWS01.JPG": ["sharpness", -5],
  "older-compacts/imaging-resource_C75RESWS11.JPG": ["sharpness", 5],
  "older-compacts/imaging-resource_C765DBCON1.JPG": ["contrast", -5],
  "older-compacts/imaging-resource_C765DBCON7.JPG": ["contrast", 5],
  "older-compacts/imaging-resource_C765DBSAT1.JPG": ["saturation", -5],
  "older-compacts/imaging-resource_C765DBSAT7.JPG": ["saturation", 5],
  "older-compacts/imaging-resource_C77DBCON1.JPG": ["contrast", -5],
  "older-compacts/imaging-resource_C77FARCON1.JPG": ["contrast", -5],
  "older-compacts/imaging-resource_C77FARCON2.JPG": ["contrast", -3],
  "older-compacts/imaging-resource_C77FARCON7.JPG": ["contrast", 5],
  "older-compacts/imaging-resource_C77FARSAT1.JPG": ["saturation", -5],
  "older-compacts/imaging-resource_C77FARSAT7.JPG": ["saturation", 5],
  "older-compacts/imaging-resource_C77FARS1.JPG": ["sharpness", -5],
  "older-compacts/imaging-resource_C77FARS3.JPG": ["sharpness", -1],
  "older-compacts/imaging-resource_C77FARS6.JPG": ["sharpness", 3],
  "older-compacts/imaging-resource_C77FARS7.JPG": ["sharpness", 5],
  "older-compacts/imaging-resource_C56FARCON01.JPG": ["contrast", -5],
  "older-compacts/imaging-resource_C56FARCON11.JPG": ["contrast", 5],
  "older-compacts/imaging-resource_C56FARSAT01.JPG": ["saturation", -5],
  "older-compacts/imaging-resource_C56FARSAT11.JPG": ["saturation", 5],
  "older-compacts/imaging-resource_C56FARS01.JPG": ["sharpness", -5],
  "older-compacts/imaging-resource_C56FARS03.JPG": ["sharpness", -3],
  "older-compacts/imaging-resource_C56FARS11.JPG": ["sharpness", 5],
  // The C-5500SZ's, whose names start C55 like the C-5050Z's above.
  "older-compacts/imaging-resource_C55OUTCON01.JPG": ["contrast", -5],
  "older-compacts/imaging-resource_C55OUTCON11.JPG": ["contrast", 5],
  "older-compacts/imaging-resource_C55OUTSAT01.JPG": ["saturation", -5],
  "older-compacts/imaging-resource_C55OUTSAT11.JPG": ["saturation", 5],
  "older-compacts/imaging-resource_C7KFARCON1.JPG": ["contrast", -5],
  "older-compacts/imaging-resource_C7KFARCON2.JPG": ["contrast", -3],
  "older-compacts/imaging-resource_C7KFARCON7.JPG": ["contrast", 5],
  "older-compacts/imaging-resource_C7KFARSAT1.JPG": ["saturation", -5],
  "older-compacts/imaging-resource_C7KFARSAT6.JPG": ["saturation", 3],
  "older-compacts/imaging-resource_C7KFARSAT7.JPG": ["saturation", 5],
  "older-compacts/imaging-resource_C7KFARSH1.JPG": ["sharpness", -5],
  "older-compacts/imaging-resource_C7KFARSH7.JPG": ["sharpness", 5],
  // Compacts that summarize their settings only in EXIF (#66, #69).
  "older-compacts/imaging-resource_SP31DBCON1.JPG": ["contrast", -5],
  "older-compacts/imaging-resource_SP31DBCON7.JPG": ["contrast", 5],
  "older-compacts/imaging-resource_SP31DBSAT1.JPG": ["saturation", -5],
  "older-compacts/imaging-resource_SP31DBSAT7.JPG": ["saturation", 5],
  "older-compacts/imaging-resource_SP31RESSH1.JPG": ["sharpness", -5],
  "older-compacts/imaging-resource_SP31RESSH5.JPG": ["sharpness", 1],
  "older-compacts/imaging-resource_SP31RESSH7.JPG": ["sharpness", 5],
  // Captioned −3 and +3, though the SP-550UZ goes to ±5: only the side of 0 counts here.
  "older-compacts/imaging-resource_SP550OUTCON01.JPG": ["contrast", -3],
  "older-compacts/imaging-resource_SP550OUTCON11.JPG": ["contrast", 3],
  "older-compacts/imaging-resource_SP570FARCON01.JPG": ["contrast", -5],
  "older-compacts/imaging-resource_SP570FARCON11.JPG": ["contrast", 5],
  "older-compacts/imaging-resource_SP570OUTBSAT01.JPG": ["saturation", -5],
  "older-compacts/imaging-resource_SP570OUTBSAT11.JPG": ["saturation", 5],
};

/**
 * A setting such a camera keeps in DataDump: a step on the side of 0 that EXIF's summary says
 * (`below` for −1 to −5, "Normal" for 0, `above` for +1 to +5), or where there's no step, the
 * summary itself.
 */
function expectStepOrSummary(
  step: Ranged | undefined,
  level: Choice | undefined,
  summary: string | undefined,
  [below, above]: [string, string],
) {
  if (step === undefined) {
    expect(level?.label).toBe(summary);
    return;
  }
  expect(level).toBeUndefined();
  const side = summary === undefined ? undefined : { [below]: -1, Normal: 0, [above]: 1 }[summary];
  expect(Math.sign(step.value), `step ${step.value} with EXIF's ${summary}`).toBe(side);
}

/**
 * ExifTool prints Gradation as "Normal; User-Selected", or as just "Normal" where the camera
 * records no selection (the E-330 to E-500).
 */
function expectGradation(gradation: Gradation | undefined, printed: string | undefined) {
  if (printed === undefined) {
    expect(gradation).toBeUndefined();
    return;
  }
  const [label, selection] = printed.split("; ");
  expect(gradation?.label).toBe(label);
  expect(gradation?.selection).toBe(selection);
}

/** Scene modes ExifTool prints as "Unknown (n)", by the names OM Workspace shows (#60). */
const SCENE_MODES_EXIFTOOL_DOESNT_NAME: Record<string, string> = {
  "Unknown (189)": "Focus Stacking",
  "Unknown (191)": "Microscope",
  "Unknown (199)": "Live Composite",
  "Unknown (213)": "Keystone Compensation",
};

/** Samples whose scene mode ExifTool doesn't name, with the name OM Workspace showed for each (#60). */
const SCENE_MODES_SEEN_IN_OM_WORKSPACE: Record<string, string> = {
  "TG-5/imaging-resource_YE-210348-FS-OFF.JPG": "Focus Stacking",
  "TG-6/imaging-resource_Y-DP-0157.JPG": "Microscope",
  "TG-7/5633360259.jpg": "Microscope",
  "TG-4/imaging-resource_YP6100008.JPG": "Live Composite",
  "TG-7/9740116836.jpg": "Live Composite",
  "E-M10 Mark III/imaging-resource_YP8270525.JPG": "Keystone Compensation",
};

/** Tag 0x0502: ExifTool 13.60 and later call it WhiteBalanceFineTune; earlier versions, WhiteBalanceBracket. */
const FINE_TUNE_NAMES = ["WhiteBalanceFineTune", "WhiteBalanceBracket"];

/**
 * The software that saved photos in samples/, by the name it writes in EXIF Software. Every other
 * sample came straight from a camera, which writes its firmware there. A sample from a new editor
 * fails the Software test until it's added here.
 */
const EDITORS = /^(?:OM Workspace|Adobe Photoshop Lightroom) /;

/**
 * A stored serial number as the recipe has it: trimmed, and left out unless it's printable ASCII
 * with a digit in it and isn't all zeros. Some cameras store "OLYMPUS DIGITAL CAMERA" (the
 * C-2500L) or zeros in its place. exiftool's JSON prints bytes that aren't UTF-8 as "?" (two in
 * the FE-120's, which points into the JPEG data), so a "?" counts as one of those.
 */
function asSerial(stored: unknown): string | undefined {
  const value = stored === undefined ? "" : String(stored).trim();
  const printable = /^[\x20-\x3e\x40-\x7e]*\d[\x20-\x3e\x40-\x7e]*$/;
  return printable.test(value) && !/^0+$/.test(value) ? value : undefined;
}

/** `artFilter` is the filter's name from `shotArtFilter`, if one is set. */
function expectedKind(label: string, artFilter: string | undefined): Profile["kind"] {
  // An art filter sets the look whatever picture mode is stored with it (Natural on the E-M10 Mark IV).
  if (artFilter !== undefined) return "art";
  if (label.startsWith("Color Profile")) return "colorProfile";
  if (label.startsWith("Monochrome Profile")) return "monochromeProfile";
  if (label === "Color Creator") return "colorCreator";
  if (label === "Monotone" || label === "Sepia") return "monotone";
  return "standard";
}

describe.skipIf(!samplesRunnable)("recipe matches exiftool labels", () => {
  // Printed values (no -n), with tag IDs (-D) and group-1 prefixes.
  const exiftool = runExiftool(["-a", "-u", "-D", "-G1", "-MakerNotes:all"]);
  /** RawDevelopment2's 0x0001, which ExifTool doesn't name: 1 when it holds OM Workspace's settings. */
  const developedFlag = (file: string) =>
    Number((exiftool.get(file)!["Olympus:Olympus_RawDevelopment2_0x0001"] as ExiftoolTag | undefined)?.val);
  /**
   * For the photos without CameraSettings, whose raw table lists the main maker note: their tags
   * grouped by where they're stored (-G5), so the main IFD's ("JPEG-APP1-IFD0-ExifIFD-MakerNotes")
   * are told apart from the sub-IFDs' some of them have ("…-MakerNotes-RawDevelopment").
   */
  const withoutCameraSettings = sampleFiles.filter((file) => {
    const record = exiftool.get(file);
    return record !== undefined && exiftoolSection(record, "Olympus:CameraSettingsVersion").length === 0;
  });
  const mainNotes =
    withoutCameraSettings.length > 0
      ? runExiftool(["-a", "-u", "-D", "-G5", "-MakerNotes:all"], withoutCameraSettings)
      : new Map();
  /**
   * EXIF's own Contrast, Saturation and Sharpness, which the cameras in STEPS_IN_DATA_DUMP and
   * SUMMARY_ONLY summarize their settings in, for every photo without a picture mode (the SP-550UZ
   * and some others have CameraSettings). Run apart, as adding them to the run above would put them
   * in exiftoolSection's slices, and with a second -q, so the maker-note warnings the runs above
   * print aren't printed twice.
   */
  const withoutPictureMode = sampleFiles.filter((file) => {
    const record = exiftool.get(file);
    return record !== undefined && !("Olympus:PictureMode" in record);
  });
  const exifSummaries =
    withoutPictureMode.length > 0
      ? runExiftool(["-q", "-G1", "-ExifIFD:Contrast", "-ExifIFD:Saturation", "-ExifIFD:Sharpness"], withoutPictureMode)
      : new Map();

  describe.each(Object.entries(CAPTIONED_STEPS).filter(([file]) => sampleFiles.includes(file)))(
    "%s, captioned with its step",
    (file, [setting, step]) => {
      /** EXIF's summary of the step, as ExifTool prints it: Low or Soft for −1 to −5, High or Hard for +1 to +5. */
      const [below, above] = setting === "sharpness" ? ["Soft", "Hard"] : ["Low", "High"];
      const summary = step < 0 ? below : step > 0 ? above : "Normal";

      it("has EXIF's summary of it", () => {
        const name = `ExifIFD:${setting[0].toUpperCase()}${setting.slice(1)}`;
        expect(exifSummaries.get(file)?.[name]).toBe(summary);
      });

      it("has it in the recipe: the step where DataDump holds one, or EXIF's summary", async () => {
        const result = await readPhotoMetadata(new Blob([readFileSync(path.join(SAMPLES_DIR, file))]));
        if (!result.ok) throw new Error(`${file}: ${result.error.message}`);
        const p = buildRecipe(result.metadata).profile;
        if (p.kind !== "pictureSettings") throw new Error(`${file}: a ${p.kind} profile`);
        const model = result.metadata.exif.model ?? "";
        const clipped = setting === "contrast" && step > 3 && CLIPPED_PAST_3.has(model);
        if (STEPS_IN_DATA_DUMP[model]?.includes(setting) && !clipped) {
          expect(p[setting]?.value).toBe(step);
        } else {
          const level = { contrast: p.contrastLevel, saturation: p.saturationLevel, sharpness: p.sharpnessLevel }[setting];
          expect(level?.label).toBe(summary);
          // The steps shown in its place: +4 to +5 where contrast is clipped, and otherwise those
          // EXIF's summary covers, the caption's among them.
          if (clipped) expect(level?.steps).toEqual({ from: 4, to: 5 });
          const { from, to } = level?.steps ?? {};
          expect(from !== undefined && to !== undefined && from <= step && step <= to, `${step} in ${from} to ${to}`).toBe(
            true,
          );
        }
      });
    },
  );

  describe.each(sampleFiles)("%s", (file) => {
    let recipe: Recipe;
    let header: MakerNoteHeader;
    /** EXIF Software, as the parser read it (checked against exiftool in the exif samples test). */
    let software: string | undefined;
    let exif: ExifBasics;
    let section: ReturnType<typeof exiftoolSection>;
    const printed = (name: string): string => printedAny([name]);
    /** The printed value, or undefined when the camera doesn't record the tag (older bodies). */
    const printedIfAny = (name: string): string | undefined => {
      const tag = section.find((t) => t.key === `Olympus:${name}`);
      return tag === undefined ? undefined : String(tag.val);
    };
    /**
     * The art filter's name from ExifTool's ArtFilter, or from MagicFilter where the TG-4 stores
     * some filters, or undefined when neither is set.
     */
    const shotArtFilter = (): string | undefined =>
      ["ArtFilter", "MagicFilter"]
        .map((name) => section.find((t) => t.key === `Olympus:${name}`)?.val)
        .map((val) => (val === undefined ? undefined : String(val).split("; ")[0]))
        .find((name) => name !== undefined && name !== "Off");
    /**
     * A main maker-note tag as ExifTool prints it, or undefined when the camera doesn't write it.
     * Checked by ID too, as `section` holds only CameraSettings.
     */
    const printedMain = (name: string, id: number): string | undefined => {
      const tag = exiftool.get(file)![`Olympus:${name}`] as ExiftoolTag | undefined;
      return tag?.id === id ? String(tag.val) : undefined;
    };
    /** On a camera without picture modes, whether CameraSettings hold a setting it can change. */
    const cameraSettingsSettable = (): boolean =>
      ["CustomSaturation", "ContrastSetting", "SharpnessSetting"].some((name) => {
        const printedValue = printedIfAny(name);
        const range = printedValue && /\(min (\S+), max (\S+)\)$/.exec(printedValue);
        return Boolean(range && range[1] !== range[2]);
      });
    /** The contrast or sharpness the E-10, E-20 and some older compacts write in the main maker note. */
    const mainContrast = () => printedMain("Contrast", 0x1029);
    const mainSharpness = () => printedMain("Sharpness", 0x100f);
    /** Whether black and white mode was on; every camera with an "OLYMP" maker note records it. */
    const blackAndWhite = () => printedMain("BWMode", 0x0203) === "On";
    /**
     * For a camera that summarizes its settings in EXIF, those it keeps a step of in DataDump (none
     * on the SUMMARY_ONLY compacts). Undefined for any other camera.
     */
    const stepsInDataDump = (): DataDumpSetting[] | undefined => {
      const model = exif.model ?? "";
      return STEPS_IN_DATA_DUMP[model] ?? (SUMMARY_ONLY.has(model) ? [] : undefined);
    };
    /** EXIF's Contrast, Saturation or Sharpness as ExifTool prints it: Low, Normal, High (Soft, Hard). */
    const exifSummary = (name: string): string | undefined => {
      const value = exifSummaries.get(file)?.[`ExifIFD:${name}`];
      return value === undefined ? undefined : String(value);
    };
    /** The value of whichever of these tag names this exiftool version uses. */
    const printedAny = (names: string[]): string => {
      const tag = section.find((t) => names.some((name) => t.key === `Olympus:${name}`));
      if (!tag) throw new Error(`exiftool reported none of ${names.join(", ")}`);
      return String(tag.val);
    };

    beforeAll(async () => {
      const result = await readPhotoMetadata(new Blob([readFileSync(path.join(SAMPLES_DIR, file))]));
      if (!result.ok) throw new Error(`${file}: ${result.error.message}`);
      recipe = buildRecipe(result.metadata);
      header = result.metadata.makerNote.header;
      software = result.metadata.exif.software;
      exif = result.metadata.exif;
      section = exiftoolSection(exiftool.get(file)!, "Olympus:CameraSettingsVersion");
    });

    it("picture mode and profile kind", () => {
      if (printedIfAny("PictureMode") === undefined) {
        // A camera without picture modes: picture settings if it can change any in CameraSettings,
        // records contrast or sharpness in the main maker note, keeps them in DataDump or can change
        // them and summarizes them in EXIF, or was in black and white mode.
        const summarized =
          stepsInDataDump() !== undefined &&
          ["Contrast", "Saturation", "Sharpness"].some((name) => exifSummary(name) !== undefined);
        const settings =
          cameraSettingsSettable() ||
          mainContrast() !== undefined ||
          mainSharpness() !== undefined ||
          summarized ||
          blackAndWhite();
        expect(recipe.profile.kind).toBe(settings ? "pictureSettings" : "unknown");
        expect(recipe.profile.mode).toEqual({ id: -1, label: "Unknown" });
        return;
      }
      let label = printed("PictureMode").split("; ")[0];
      // ExifTool calls picture mode 17 "Art Mode", but with the art filter Off it's COLOR4 (#45).
      if (label === "Art Mode" && shotArtFilter() === undefined) label = "Color Profile 4";
      expect(recipe.profile.mode.label).toBe(label);
      expect(recipe.profile.kind).toBe(expectedKind(label, shotArtFilter()));
      const slot = /(\d)$/.exec(label)?.[1];
      expect(recipe.profile.mode.slot).toBe(slot === undefined ? undefined : Number(slot));
    });

    it("profile controls", () => {
      const p = recipe.profile;
      if (p.kind !== "art" && p.kind !== "unknown" && p.kind !== "pictureSettings") {
        expect(p.contrast).toEqual(parseRanged(printed("PictureModeContrast")));
        expect(p.sharpness).toEqual(parseRanged(printed("PictureModeSharpness")));
      }

      switch (p.kind) {
        case "colorProfile": {
          const parts = printed("ColorProfileSettings").split("; ");
          expect(p.hues).toHaveLength(12);
          expect(parts.slice(0, 2)).toEqual([`Min ${p.hues[0].min}`, `Max ${p.hues[0].max}`]);
          expect(p.hues.map((h) => `${h.hue} ${h.value}`)).toEqual(parts.slice(2));
          expect(p.shading).toEqual({ value: Number(printed("MonochromeVignetting")), min: -5, max: 5 });
          break;
        }
        case "monochromeProfile": {
          const parts = printed("MonochromeProfileSettings").split("; ");
          expect(p.filter?.label).toBe(parts[0]);
          expect(`Strength ${p.filterStrength?.value}`).toBe(parts[3]);
          expect([p.filterStrength?.min, p.filterStrength?.max]).toEqual([Number(parts[4]), Number(parts[5])]);
          expect(p.filmGrain?.label).toBe(printed("FilmGrainEffect"));
          expect(p.toning?.label).toBe(printed("MonochromeColor"));
          expect(p.shading?.value).toBe(Number(printed("MonochromeVignetting")));
          break;
        }
        case "colorCreator": {
          const parts = printed("ColorCreatorEffect").split("; ");
          expect(`Color ${p.color?.value}`).toBe(parts[0]);
          expect(`Strength ${p.strength?.value}`).toBe(parts[3]);
          break;
        }
        case "standard": {
          expect(p.saturation).toEqual(parseRanged(printed("PictureModeSaturation")));
          expectGradation(p.gradation, printed("Gradation"));
          if (p.mode.label === "i-Enhance") expect(p.effect?.label).toBe(printed("PictureModeEffect"));
          else expect(p.effect).toBeUndefined();
          break;
        }
        case "monotone": {
          expect(p.bwFilter?.label).toBe(printed("PictureModeBWFilter"));
          expect(p.pictureTone?.label).toBe(printed("PictureModeTone"));
          break;
        }
        case "art": {
          expect(p.filter?.label).toBe(shotArtFilter());
          expect(p.effect?.label).toBe(printed("ArtFilterEffect").split("; ")[4]);
          break;
        }
        case "pictureSettings": {
          expect(p.blackAndWhite).toBe(blackAndWhite() || undefined);
          const steps = stepsInDataDump();
          if (steps) {
            // A step for each setting the camera keeps one of in DataDump, and only for those, but
            // for contrast past +3 on the cameras that clip it.
            const clipped = CLIPPED_PAST_3.has(exif.model ?? "") && p.contrastLevel?.label === "High";
            expect(p.contrast !== undefined, "contrast step").toBe(steps.includes("contrast") && !clipped);
            expect(p.sharpness !== undefined, "sharpness step").toBe(steps.includes("sharpness"));
            expect(p.saturation).toBeUndefined();
            // ExifTool doesn't decode DataDump, so a step is checked against EXIF's summary.
            expectStepOrSummary(p.contrast, p.contrastLevel, exifSummary("Contrast"), ["Low", "High"]);
            expect(p.saturationLevel?.label).toBe(exifSummary("Saturation"));
            expectStepOrSummary(p.sharpness, p.sharpnessLevel, exifSummary("Sharpness"), ["Soft", "Hard"]);
            break;
          }
          expect(p.saturationLevel).toBeUndefined();
          expectSetting(p.saturation, printedIfAny("CustomSaturation"), true);
          expectSetting(p.contrast, printedIfAny("ContrastSetting"), true);
          expectSetting(p.sharpness, printedIfAny("SharpnessSetting"), true);
          const modified = printedIfAny("ModifiedSaturation");
          expect(p.modifiedSaturation?.label).toBe(modified === "Off" ? undefined : modified);
          const gradation = printedIfAny("Gradation");
          expectGradation(p.gradation, gradation === "n/a" ? undefined : gradation);
          // The main maker note's, only when CameraSettings hold none: the E-1 and E-300 write both.
          const fromMain = cameraSettingsSettable() ? undefined : { contrast: mainContrast(), sharpness: mainSharpness() };
          expect(p.contrastLevel?.label).toBe(fromMain?.contrast);
          expect(p.sharpnessLevel?.label).toBe(fromMain?.sharpness);
          break;
        }
        case "unknown":
          // Only a camera that records no picture mode (the E-10, E-20 and older compacts) has none.
          expect(p.mode, "unknown picture mode").toEqual({ id: -1, label: "Unknown" });
          break;
      }
    });

    it("scene mode", () => {
      // From the main maker note on older compacts, or CameraSettings on every other camera.
      const printedScene = printedMain("SceneMode", 0x0403) ?? printedIfAny("SceneMode");
      const scene = (printedScene && SCENE_MODES_EXIFTOOL_DOESNT_NAME[printedScene]) ?? printedScene;
      // Bodies with picture modes leave out Standard, which means no scene mode was used.
      const pictureModes = printedIfAny("PictureMode") !== undefined;
      expect(recipe.exposure.sceneMode?.label).toBe(pictureModes && scene === "Standard" ? undefined : scene);
      const seenInOmWorkspace = SCENE_MODES_SEEN_IN_OM_WORKSPACE[file];
      if (seenInOmWorkspace) expect(recipe.exposure.sceneMode?.label).toBe(seenInOmWorkspace);
    });

    it("highlight & shadow tone", () => {
      // The E-330 to E-500 have no Highlight & Shadow control.
      const toneLevel = printedIfAny("ToneLevel");
      expect(recipe.tone).toEqual(toneLevel === undefined ? {} : parseToneLevel(toneLevel));
    });

    it("white balance", () => {
      const wb = recipe.whiteBalance;
      // ExifTool doesn't name 68, the TG-6 and TG-7's shallow underwater preset; OM Workspace does (#49).
      const printedMode = printedIfAny("WhiteBalance2");
      // Without it, the E-10, E-20 and some older compacts' WBMode, with a preset ("3000 Kelvin")
      // named by its temperature.
      const wbMode = printedMode === undefined ? printedMain("WBMode", 0x1015) : undefined;
      const kelvin = wbMode === undefined ? undefined : /^(\d+) Kelvin$/.exec(wbMode)?.[1];
      const mainLabel = kelvin === undefined ? wbMode : `${kelvin}K`;
      expect(wb.mode?.label).toBe(printedMode === "Unknown (68)" ? "Underwater: Shallow" : (printedMode ?? mainLabel));
      // ExifTool prints a temperature of 0 as "Auto", but only a mode of Auto leaves it to the
      // camera: One Touch WB and Underwater record 0 too (#59).
      const temperature = printedIfAny("WhiteBalanceTemperature");
      const recorded = temperature === undefined || temperature === "Auto" ? undefined : Number(temperature);
      const auto = printedMode === "Auto" || printedMode === "Auto (Keep Warm Color Off)" ? "auto" : undefined;
      expect(wb.temperature).toBe(kelvin === undefined ? (recorded ?? auto) : Number(kelvin));
      // Older compacts with neither record OneTouchWB, read as it is.
      const oneTouchWB = (printedMode ?? wbMode) === undefined ? printedMain("OneTouchWB", 0x0302) : undefined;
      expect(wb.oneTouchWB?.label).toBe(oneTouchWB);
      const keepWarmColor: Record<string, boolean> = { Auto: true, "Auto (Keep Warm Color Off)": false };
      // The E-330 to E-500 write Auto but predate Keep Warm Color.
      expect(wb.keepWarmColor).toBe(header === "OLYMP" ? undefined : keepWarmColor[printed("WhiteBalance2")]);
      // Only a two-value 0x0502 is a fine-tune; the E-1 and E-300 write one value (ExifTool's bracket).
      const fineTune = wb.fineTune && `${wb.fineTune.amber.value} ${wb.fineTune.green.value}`;
      const printedFineTune = FINE_TUNE_NAMES.map(printedIfAny).find((v) => v !== undefined);
      expect(fineTune).toBe(printedFineTune?.includes(" ") ? printedFineTune : undefined);
    });

    it("processing", () => {
      const pr = recipe.processing;
      const onOff = (on: boolean | undefined) => (on === undefined ? undefined : on ? "On" : "Off");
      expect(pr.colorSpace?.label).toBe(printedIfAny("ColorSpace"));
      expect(pr.noiseFilter?.label).toBe(printedIfAny("NoiseFilter"));
      const noiseReduction = pr.noiseReduction && (pr.noiseReduction.length ? pr.noiseReduction.join(", ") : "(none)");
      expect(noiseReduction).toBe(printedIfAny("NoiseReduction"));
      expectGradation(pr.gradation, printedIfAny("Gradation"));
      expect(onOff(pr.distortionCorrection)).toBe(printedIfAny("DistortionCorrection"));
      expect(onOff(pr.shadingCompensation)).toBe(printedIfAny("ShadingCompensation"));
      expectSetting(pr.customSaturation, printedIfAny("CustomSaturation"));
      expectSetting(pr.contrastSetting, printedIfAny("ContrastSetting"));
      expectSetting(pr.sharpnessSetting, printedIfAny("SharpnessSetting"));
    });

    it("aspect ratio", () => {
      // ImageProcessing's, checked by ID too, as `section` holds only CameraSettings. OM Workspace's
      // exports write 0 0, which ExifTool prints as "Unknown (0 0)" and the recipe leaves out.
      const tag = exiftool.get(file)!["Olympus:AspectRatio"] as ExiftoolTag | undefined;
      const printedAspect = tag?.id === 0x1112 ? String(tag.val) : undefined;
      expect(recipe.processing.aspectRatio?.label).toBe(printedAspect === "Unknown (0 0)" ? undefined : printedAspect);
    });

    it("EXIF Software is the camera's firmware, or the software that saved the photo", () => {
      const editor = software !== undefined && EDITORS.test(software);
      expect(recipe.camera.firmware).toBe(editor ? undefined : software);
      expect(recipe.camera.software).toBe(editor ? software : undefined);
    });

    it("serial numbers, from the maker note or else EXIF", () => {
      /** A tag exiftool printed, by its name and ID: "SerialNumber" is at three IDs (issue #61). */
      const stored = (name: string, id: number) => {
        const tag = exiftool.get(file)![`Olympus:${name}`] as ExiftoolTag | undefined;
        return tag?.id === id ? tag.val : undefined;
      };
      // Equipment on the E-1 and later, the main maker note's 0x0404 or 0x101a on older compacts.
      const body = [0x0101, 0x0404, 0x101a].map((id) => asSerial(stored("SerialNumber", id))).find(Boolean);
      expect(recipe.camera.serialNumber).toBe(body ?? asSerial(exif.bodySerialNumber));
      expect(recipe.camera.internalSerialNumber).toBe(asSerial(stored("InternalSerialNumber", 0x0102)));
      expect(recipe.camera.flashSerialNumber).toBe(asSerial(stored("FlashSerialNumber", 0x1003)));
      const lens = asSerial(stored("LensSerialNumber", 0x0202));
      expect(recipe.lens.serialNumber).toBe(lens ?? asSerial(exif.lensSerialNumber));
      expect(recipe.lens.extenderSerialNumber).toBe(asSerial(stored("ExtenderSerialNumber", 0x0302)));
    });

    it("names the software the photo was edited in", () => {
      // OM Workspace marks the exports it edits, though not always, and flags the settings it
      // developed them with (issues #52 and #53); other editors leave the camera's status.
      const status = (exiftool.get(file)!["Olympus:RawDevEditStatus"] as ExiftoolTag | undefined)?.val;
      const editor = software !== undefined && EDITORS.test(software);
      const omWorkspace = software?.startsWith("OM Workspace ") ?? false;
      const edited = editor && (!omWorkspace || String(status).startsWith("Edited") || developedFlag(file) === 1);
      expect(recipe.editedIn).toBe(edited ? software : undefined);
    });

    it("has developed settings only where OM Workspace flags that it recorded them", () => {
      expect(recipe.developed !== undefined).toBe(developedFlag(file) === 1);
    });

    it.skipIf(developedFlag(file) !== 1)("developed settings match ExifTool's RawDevelopment2", () => {
      const { profile, tone, whiteBalance: wb, processing } = recipe.developed!;
      const record = exiftool.get(file)!;
      /** A RawDevelopment2 tag as ExifTool prints it. The ones it doesn't name go by ID ("Olympus_RawDevelopment2_0x0126"). */
      const rawDev = (name: string) => String((record[`Olympus:${name}`] as ExiftoolTag | undefined)?.val);
      const numbers = (name: string) => rawDev(name).split(" ").map(Number);
      /** Three numbers from `at` on: value, min, max. */
      const rangedAt = (values: number[], at = 0): Ranged => ({ value: values[at], min: values[at + 1], max: values[at + 2] });
      const bare = (r: Ranged | undefined) => r && { value: r.value, min: r.min, max: r.max };

      // ExifTool names Vivid, Natural, Muted, Monotone and Sepia, and prints the camera's other IDs as unknown.
      const mode = rawDev("RawDevPictureMode");
      const unknownMode = /^Unknown \((\d+)\)$/.exec(mode)?.[1];
      if (unknownMode) expect(profile.mode.id).toBe(Number(unknownMode));
      else expect(profile.mode.label).toBe(mode);
      if ("contrast" in profile) {
        expect(bare(profile.contrast)).toEqual(rangedAt(numbers("RawDevContrastValue")));
        expect(bare(profile.sharpness)).toEqual(rangedAt(numbers("RawDevSharpnessValue")));
      }
      if (profile.kind === "standard") {
        expect(bare(profile.saturation)).toEqual(rangedAt(numbers("RawDevSaturationEmphasis")));
      }
      switch (profile.kind) {
        case "colorProfile": {
          const settings = numbers("Olympus_RawDevelopment2_0x0127");
          if (profile.mode.id === 9) expect(profile.hues.map((h) => [h.value, h.min, h.max])).toEqual(settings.slice(2).map((v) => [v, settings[0], settings[1]]));
          break;
        }
        case "monochromeProfile": {
          const settings = numbers("Olympus_RawDevelopment2_0x0128");
          expect(profile.filter?.id).toBe(settings[0]);
          expect(bare(profile.filterStrength)).toEqual(rangedAt(settings, 3));
          break;
        }
        case "colorCreator": {
          const settings = numbers("Olympus_RawDevelopment2_0x0125");
          expect([bare(profile.color), bare(profile.strength)]).toEqual([rangedAt(settings), rangedAt(settings, 3)]);
          break;
        }
      }

      // Highlight & Shadow, in the camera's ToneLevel groups of four.
      const levels = numbers("Olympus_RawDevelopment2_0x0126");
      expect(levels.filter((_, i) => i % 4 === 0)).toEqual([-31999, -31998, -31997]);
      expect([tone.highlights, tone.shadows, tone.midtones].map(bare)).toEqual([1, 5, 9].map((at) => rangedAt(levels, at)));

      // White balance: a Kelvin value, or a preset (3, which ExifTool doesn't name) by the camera's ID.
      const kind = rawDev("RawDevWhiteBalance");
      if (kind === "Color Temperature") {
        expect([wb.mode?.label, wb.temperature]).toEqual([kind, Number(rawDev("RawDevWhiteBalanceValue"))]);
      } else {
        expect(kind).toBe("Unknown (3)");
        const preset = Number(rawDev("Olympus_RawDevelopment2_0x0123"));
        expect(wb.mode?.id).toBe(preset);
        // A preset records no temperature. Only Auto's (0, or 1 with Keep Warm Color off) is the
        // camera's to pick; Underwater's isn't (#59).
        expect(wb.temperature).toBe(preset === 0 || preset === 1 ? "auto" : undefined);
      }
      expect(wb.fineTune && [wb.fineTune.amber.value, wb.fineTune.green.value]).toEqual(numbers("RawDevWBFineAdjustment"));

      expect(processing.colorSpace?.label).toBe(rawDev("RawDevColorSpace"));
      const noiseReduction = processing.noiseReduction && (processing.noiseReduction.join(", ") || "(none)");
      expect(noiseReduction).toBe(rawDev("RawDevNoiseReduction"));
    });

    it("raw table names agree with exiftool", () => {
      // The E-10, E-20 and most older compacts have no CameraSettings block, so the table lists the
      // main maker note: each tag exiftool lists there, under the same name, or none where exiftool
      // has none ("Olympus_0x0306").
      if (section.length === 0) {
        expect(recipe.rawBlock).toBe("main");
        const mainTags = Object.entries(mainNotes.get(file) ?? {}).filter(
          (entry): entry is [string, ExiftoolTag] => /-MakerNotes:/.test(entry[0]),
        );
        expect(mainTags.length).toBeGreaterThan(0);
        for (const [key, tag] of mainTags) {
          const theirName = key.split(":")[1];
          const ours = recipe.raw.find((r) => r.tag === tag.id);
          expect(ours, `raw entry for ${theirName}`).toBeDefined();
          expect(ours?.name, `name of ${ours?.id}`).toBe(/^Olympus_0x/.test(theirName) ? undefined : theirName);
        }
        return;
      }
      expect(recipe.rawBlock).toBe("cameraSettings");
      // Bodies with "OLYMP" maker notes record 4 (FE series) to about 40 CameraSettings tags; newer
      // bodies over 50. The loop below checks each one exiftool lists is there.
      expect(recipe.raw.length).toBeGreaterThan(header === "OLYMP" ? 0 : 50);
      // Skip exiftool's decoded sub-structures (AF/subject-detect info), whose IDs restart at 0.
      const topLevel = section.filter((t) => t.id >= 0x0100);
      for (const tag of topLevel) {
        const ours = recipe.raw.find((r) => r.tag === tag.id);
        expect(ours, `raw entry for ${tag.key}`).toBeDefined();
        const theirName = tag.key.replace(/^Olympus:/, "");
        if (theirName.startsWith("Olympus_CameraSettings_")) expect(ours?.name, theirName).toBeUndefined();
        else if (FINE_TUNE_NAMES.includes(theirName)) expect(ours?.name).toBe("WhiteBalanceFineTune");
        else expect(ours?.name, `name of ${ours?.id}`).toBe(theirName);
      }
    });
  });
});

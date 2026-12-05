import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readPhotoMetadata } from "@/lib/exif";
import { buildRecipe, COLOR_PROFILE_HUES, type ColorProfile, type Profile, type Ranged, type Recipe } from "@/lib/recipe";
import { runExiftool, SAMPLES_DIR, sampleFiles, samplesRunnable } from "@/lib/test-utils/samples";
import { recipeText } from "../recipe-text";

const r = (value: number, min = -5, max = 5): Ranged => ({ value, min, max });

function recipe(profile: Profile, overrides: Partial<Recipe> = {}): Recipe {
  return {
    profile,
    tone: {},
    whiteBalance: {},
    processing: {},
    exposure: {},
    camera: { make: "OM Digital Solutions", model: "PEN" },
    lens: {},
    raw: [],
    rawBlock: "cameraSettings",
    ...overrides,
  };
}

/** The issue's example (#28): Color Profile 2 with every kind of value. */
const HUE_VALUES = [1, 0, 2, 1, 0, -1, 2, 0, 1, 0, -2, 0];
const colorProfile: ColorProfile = {
  kind: "colorProfile",
  mode: { id: 10, label: "Color Profile 2", slot: 2 },
  hues: COLOR_PROFILE_HUES.map((hue, i) => ({ hue, ...r(HUE_VALUES[i]) })),
  shading: r(-1),
  contrast: r(1, -2, 2),
  sharpness: r(0, -2, 2),
};
const example = recipe(colorProfile, {
  tone: { shadows: r(-1, -7, 7), midtones: r(0, -7, 7), highlights: r(1, -7, 7) },
  whiteBalance: {
    mode: { id: 0, label: "Auto" },
    keepWarmColor: true,
    fineTune: { amber: r(2, -7, 7), green: r(0, -7, 7) },
  },
  exposure: { exposureCompensation: 1 / 3 },
});

/** Every setting name the text can have. */
const LABELS = [
  "Image Aspect",
  "Color",
  "Shading",
  "Color Filter",
  "Film Grain",
  "Toning",
  "Hue",
  "Saturation",
  "Shadows",
  "Midtones",
  "Highlights",
  "Effect",
  "Contrast",
  "Sharpness",
  "Gradation",
  "Modified Saturation",
  "Black & White",
  "Art Filter",
  "White Balance",
  "Exposure Compensation",
];
const SETTING_LINE = new RegExp(`^(${LABELS.join("|")}): [ -~]+$`);

/** Fails unless the text is a title line, then only setting lines, in plain text. */
function expectPlainRecipe(text: string) {
  const [titleLine, ...settings] = text.split("\n");
  // The title is printable ASCII apart from the " · " between camera and mode.
  expect(titleLine.replace(" · ", " ")).toMatch(/^[ -~]+$/);
  for (const line of settings) expect(line).toMatch(SETTING_LINE);
  // Nothing a chat app or Markdown would format: no emphasis, code, headings, quotes or lists.
  expect(text).not.toMatch(/[*_`~#>|]/);
  expect(text).not.toMatch(/^\s*(-|\+|\d+\.)\s/m);
}

describe("recipeText", () => {
  it("writes the issue's example, with exposure compensation last", () => {
    expect(recipeText(example)).toBe(
      [
        "OM SYSTEM PEN · Color Profile 2",
        "Color: Yellow +1, Orange 0, Orange-red +2, Red +1, Magenta 0, Violet -1, Blue +2, Blue-cyan 0, Cyan +1, Green-cyan 0, Green -2, Yellow-green 0",
        "Shading: -1",
        "Shadows: -1",
        "Midtones: 0",
        "Highlights: +1",
        "Contrast: +1",
        "Sharpness: 0",
        "White Balance: Auto, A2 G0",
        "Exposure Compensation: +0.3",
      ].join("\n"),
    );
    expectPlainRecipe(recipeText(example));
  });

  it("writes the image aspect last, after exposure compensation, as the Settings screen ends", () => {
    const text = recipeText({ ...example, processing: { aspectRatio: { id: 0x0202, label: "3:2" } } });
    expect(text.split("\n").slice(-3)).toEqual([
      "White Balance: Auto, A2 G0",
      "Exposure Compensation: +0.3",
      "Image Aspect: 3:2",
    ]);
    expectPlainRecipe(text);
  });

  it("writes a Monochrome Profile's filter, grain and toning before the tone", () => {
    const text = recipeText(
      recipe(
        {
          kind: "monochromeProfile",
          mode: { id: 12, label: "Monochrome Profile 1", slot: 1 },
          filter: { id: 3, label: "Red Filter" },
          filterStrength: r(2, 0, 3),
          filmGrain: { id: 1, label: "Low" },
          shading: r(-2),
          toning: { id: 2, label: "Sepia" },
          contrast: r(-1, -2, 2),
          sharpness: r(1, -2, 2),
        },
        {
          tone: { shadows: r(2, -7, 7), midtones: r(0, -7, 7), highlights: r(-3, -7, 7) },
          whiteBalance: { mode: { id: 1, label: "Auto (Keep Warm Color Off)" }, keepWarmColor: false },
          exposure: { exposureCompensation: 0 },
        },
      ),
    );
    expect(text).toBe(
      [
        "OM SYSTEM PEN · Monochrome Profile 1",
        "Color Filter: Red, Level 2",
        "Shading: -2",
        "Film Grain: Low",
        "Toning: Sepia",
        "Shadows: +2",
        "Midtones: 0",
        "Highlights: -3",
        "Contrast: -1",
        "Sharpness: +1",
        "White Balance: Auto (Keep Warm Color Off)",
        "Exposure Compensation: 0.0",
      ].join("\n"),
    );
    expectPlainRecipe(text);
  });

  it("names a Monochrome Profile without a filter as the camera does", () => {
    const text = recipeText(
      recipe({
        kind: "monochromeProfile",
        mode: { id: 12, label: "Monochrome Profile 1", slot: 1 },
        filter: { id: 0, label: "No Filter" },
        filterStrength: r(0, 0, 3),
      }),
    );
    expect(text).toBe("OM SYSTEM PEN · Monochrome Profile 1\nColor Filter: No Filter");
  });

  it("writes Color Creator's hue and saturation, and a custom white balance's temperature", () => {
    const text = recipeText(
      recipe(
        {
          kind: "colorCreator",
          mode: { id: 7, label: "Color Creator" },
          color: r(12, 0, 29),
          strength: r(2, -4, 4),
          contrast: r(0, -2, 2),
          sharpness: r(0, -2, 2),
        },
        {
          whiteBalance: {
            mode: { id: 512, label: "Custom WB 1" },
            temperature: 5800,
            fineTune: { amber: r(-3, -7, 7), green: r(-2, -7, 7) },
          },
        },
      ),
    );
    expect(text).toBe(
      [
        "OM SYSTEM PEN · Color Creator",
        "Hue: 12",
        "Saturation: +2",
        "Contrast: 0",
        "Sharpness: 0",
        "White Balance: Custom WB 1 (5800K), B3 M2",
      ].join("\n"),
    );
    expectPlainRecipe(text);
  });

  it("writes a standard mode's settings after the tone, and a preset white balance by its temperature", () => {
    const text = recipeText(
      recipe(
        {
          kind: "standard",
          mode: { id: 5, label: "i-Enhance" },
          effect: { value: 1, min: -1, max: 1, label: "High" },
          saturation: r(1, -2, 2),
          contrast: r(-2, -2, 2),
          sharpness: r(0, -2, 2),
          gradation: { value: -1, min: -1, max: 1, label: "Low Key", selection: "User-Selected" },
        },
        {
          tone: { highlights: r(1, -7, 7) },
          whiteBalance: { mode: { id: 18, label: "5300K (Fine Weather)" }, temperature: 5300 },
          exposure: { exposureCompensation: -2 / 3 },
        },
      ),
    );
    expect(text).toBe(
      [
        "OM SYSTEM PEN · i-Enhance",
        "Highlights: +1",
        "Effect: High",
        "Saturation: +1",
        "Contrast: -2",
        "Sharpness: 0",
        "Gradation: Low Key",
        "White Balance: 5300K",
        "Exposure Compensation: -0.7",
      ].join("\n"),
    );
    expectPlainRecipe(text);
  });

  it("writes the Monochrome mode's filter and toning as the page names them, skipping unrecorded ones", () => {
    const monotone = (bwFilter: number, pictureTone: number) =>
      recipeText(
        recipe({
          kind: "monotone",
          mode: { id: 256, label: "Monotone" },
          bwFilter: { id: bwFilter, label: "" },
          pictureTone: { id: pictureTone, label: "" },
          contrast: r(1, -2, 2),
          sharpness: r(0, 0, 0),
          gradation: { value: 0, min: -1, max: 1, label: "Normal" },
        }),
      );
    expect(monotone(1, 1)).toBe(
      ["OM SYSTEM PEN · Monochrome", "Color Filter: None", "Toning: Normal", "Contrast: +1", "Gradation: Normal"].join("\n"),
    );
    expect(monotone(0, 0)).toBe(["OM SYSTEM PEN · Monochrome", "Contrast: +1", "Gradation: Normal"].join("\n"));
  });

  it("writes a camera without picture modes as its picture settings, with the E-1's step names", () => {
    const text = recipeText(
      recipe(
        {
          kind: "pictureSettings",
          mode: { id: -1, label: "Unknown" },
          saturation: { value: 0, min: -2, max: 2, label: "CS2" },
          modifiedSaturation: { id: 1, label: "CM1 (Red Enhance)" },
          contrast: r(1, -2, 2),
          sharpness: r(-3, -3, 3),
        },
        {
          camera: { make: "OLYMPUS OPTICAL CO.,LTD", model: "E-1" },
          whiteBalance: { mode: { id: 256, label: "One Touch WB 1" } },
        },
      ),
    );
    expect(text).toBe(
      [
        "OLYMPUS E-1 · Picture settings",
        "Saturation: CS2",
        "Modified Saturation: CM1 (Red Enhance)",
        "Contrast: +1",
        "Sharpness: -3",
        "White Balance: One Touch WB 1",
      ].join("\n"),
    );
    expectPlainRecipe(text);
  });

  it("writes the E-10's settings by name and black and white mode when it's on, but not its scene mode", () => {
    const text = recipeText(
      recipe(
        {
          kind: "pictureSettings",
          mode: { id: -1, label: "Unknown" },
          blackAndWhite: true,
          contrastLevel: { id: 0, label: "High" },
          sharpnessLevel: { id: 2, label: "Soft" },
        },
        {
          camera: { make: "OLYMPUS OPTICAL CO.,LTD", model: "E-10" },
          whiteBalance: { mode: { id: 0x0207, label: "6500K" }, temperature: 6500 },
          exposure: { sceneMode: { id: 4, label: "Portrait" } },
          rawBlock: "main",
        },
      ),
    );
    expect(text).toBe(
      [
        "OLYMPUS E-10 · Picture settings",
        "Black & White: On",
        "Contrast: High",
        "Sharpness: Soft",
        "White Balance: 6500K",
      ].join("\n"),
    );
    expectPlainRecipe(text);
  });

  it("writes a setting by name in its slider's place, where the camera has a step for another", () => {
    // The C-7070WZ: a sharpness step from DataDump, and EXIF's names for its saturation and contrast.
    const text = recipeText(
      recipe(
        {
          kind: "pictureSettings",
          mode: { id: -1, label: "Unknown" },
          saturationLevel: { id: 0, label: "Normal" },
          contrastLevel: { id: 2, label: "High" },
          sharpness: r(5),
        },
        { camera: { make: "OLYMPUS IMAGING CORP.", model: "C7070WZ" }, rawBlock: "main" },
      ),
    );
    expect(text.split("\n").slice(1)).toEqual(["Saturation: Normal", "Contrast: High", "Sharpness: +5"]);
    expectPlainRecipe(text);
  });

  it("writes an Art filter without Highlight & Shadow, which doesn't apply to it", () => {
    const text = recipeText(
      recipe(
        { kind: "art", mode: { id: 17, label: "Art Mode" }, filter: { id: 19, label: "Grainy Film II" }, effect: { id: 0, label: "No Effect" } },
        { tone: { shadows: r(3, -7, 7) }, whiteBalance: { mode: { id: 0, label: "Auto" }, keepWarmColor: true } },
      ),
    );
    expect(text).toBe(
      ["OM SYSTEM PEN · Art Mode", "Art Filter: Grainy Film II", "Effect: Off", "White Balance: Auto"].join("\n"),
    );
    expectPlainRecipe(text);
  });

  it("names an art filter stored with Natural Art Mode, not Natural", () => {
    const text = recipeText(
      recipe(
        { kind: "art", mode: { id: 2, label: "Natural" }, filter: { id: 6, label: "Grainy Film" } },
        { whiteBalance: { mode: { id: 0, label: "Auto" }, keepWarmColor: true } },
      ),
    );
    expect(text.split("\n").slice(0, 2)).toEqual(["OM SYSTEM PEN · Art Mode", "Art Filter: Grainy Film"]);
  });

  it("writes only what applies to every mode for a mode it doesn't know", () => {
    const text = recipeText(
      recipe(
        { kind: "unknown", mode: { id: 99, label: "Unknown (99)" } },
        {
          tone: { midtones: r(-1, -7, 7) },
          whiteBalance: { fineTune: { amber: r(0, -7, 7), green: r(4, -7, 7) } },
          exposure: { exposureCompensation: 1 },
        },
      ),
    );
    expect(text).toBe(
      ["OM SYSTEM PEN · Unknown (99)", "Midtones: -1", "White Balance: A0 G4", "Exposure Compensation: +1.0"].join("\n"),
    );
  });

  it("names only the camera when it records no picture mode", () => {
    const text = recipeText(
      recipe(
        { kind: "unknown", mode: { id: -1, label: "Unknown" } },
        { camera: { make: "OLYMPUS OPTICAL CO.,LTD", model: "E-10" }, exposure: { exposureCompensation: -1 } },
      ),
    );
    expect(text).toBe(["OLYMPUS E-10", "Exposure Compensation: -1.0"].join("\n"));
  });

  it("keeps zeros but leaves out settings stored with no range, as the Simple view does", () => {
    const text = recipeText(recipe({ ...colorProfile, contrast: r(0, -2, 2), sharpness: r(0, 0, 0) }));
    expect(text).toContain("Contrast: 0");
    expect(text).not.toContain("Sharpness");
  });

  it("names the camera by the brand printed on it and the model as it's sold", () => {
    const mode = { kind: "unknown", mode: { id: 99, label: "Unknown (99)" } } as const;
    const title = (make: string | undefined, model: string) => recipeText(recipe(mode, { camera: { make, model } }));
    expect(title("OLYMPUS CORPORATION", "E-M10MarkIV")).toBe("OLYMPUS OM-D E-M10 Mark IV · Unknown (99)");
    expect(title("OM Digital Solutions", "OM-1MarkII")).toBe("OM SYSTEM OM-1 Mark II · Unknown (99)");
    expect(title("OM Digital Solutions", "OM-3ASTRO")).toBe("OM SYSTEM OM-3 ASTRO · Unknown (99)");
    expect(title(undefined, "OM-3")).toBe("OM-3 · Unknown (99)");
    expect(recipeText(recipe(mode, { camera: {} }))).toBe("Unknown (99)");
  });

  it("leaves out the editing software", () => {
    const text = recipeText({ ...example, camera: { ...example.camera, software: "OM Workspace 2.4.1W" } });
    expect(text).toBe(recipeText(example));
  });

  it("leaves out the lens, date, firmware, camera code and raw values", () => {
    const text = recipeText({
      ...example,
      exposure: { ...example.exposure, exposureTime: 1 / 250, fNumber: 4, iso: 200, focalLength: 20, dateTimeOriginal: "2026:10:23 13:57:06" },
      camera: { ...example.camera, firmware: "Version 1.0", cameraType: "S0131" },
      lens: { model: "OM 14-42mm F3.5-5.6 III" },
      raw: [{ tag: 0x0539, id: "0x0539", name: "ColorProfileSettings", type: "int16s", count: 14, display: "-5 5 1 0" }],
    });
    expect(text).toBe(recipeText(example));
  });
});

describe.skipIf(sampleFiles.length === 0)("recipeText on every sample", () => {
  /** Each sample's serial numbers (body, internal, lens, extender and flash), when exiftool is installed. */
  const serials = runExiftool([
    "-SerialNumber",
    "-InternalSerialNumber",
    "-LensSerialNumber",
    "-ExtenderSerialNumber",
    "-FlashSerialNumber",
  ]);

  it.each(sampleFiles)("%s", async (file) => {
    const result = await readPhotoMetadata(new Blob([readFileSync(path.join(SAMPLES_DIR, file))]));
    if (!result.ok) throw new Error(result.error.message);
    const r = buildRecipe(result.metadata);
    const text = recipeText(r);

    expectPlainRecipe(text);
    const leftOut = [
      file,
      path.parse(file).name,
      r.lens.model,
      r.camera.firmware,
      r.camera.software,
      r.camera.cameraType,
      r.camera.serialNumber,
      r.camera.internalSerialNumber,
      r.camera.flashSerialNumber,
      r.lens.serialNumber,
      r.lens.extenderSerialNumber,
      r.exposure.dateTimeOriginal?.slice(0, 10), // the date: "2026:10:23"
    ];
    for (const value of leftOut) if (value) expect(text).not.toContain(value);
    if (samplesRunnable) {
      const record = serials.get(file) ?? {};
      for (const value of Object.values(record)) {
        const serial = String(value).trim();
        if (serial.length >= 4 && serial !== file) expect(text).not.toContain(serial);
      }
    }
  });
});

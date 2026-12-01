import { describe, expect, it } from "vitest";
import { parseJpeg } from "@/lib/exif";
import { buildRecipe, type Recipe } from "@/lib/recipe";
import {
  buildMakerNote,
  buildOmJpeg,
  sampleCameraSettings,
  type Field,
  type OmJpegOptions,
} from "@/lib/exif/__tests__/helpers/build-jpeg";

/** sampleCameraSettings with some tags replaced or added. */
function withSettings(overrides: Field[]): Field[] {
  const replaced = new Set(overrides.map((f) => f.tag));
  return [...sampleCameraSettings.filter((f) => !replaced.has(f.tag)), ...overrides];
}

function recipeFor(cameraSettings: Field[], options: OmJpegOptions = {}): Recipe {
  const result = parseJpeg(buildOmJpeg({ cameraSettings, ...options }));
  if (!result.ok) throw new Error(result.error.message);
  return buildRecipe(result.metadata);
}

const mode = (id: number): Field => ({ tag: 0x0520, type: "u16", value: [id, 2] });

describe("buildRecipe on synthetic maker notes", () => {
  it("decodes a Color Profile with all 12 hues and shading", () => {
    const recipe = recipeFor(withSettings([mode(11)]));
    expect(recipe.profile).toMatchObject({
      kind: "colorProfile",
      mode: { id: 11, label: "Color Profile 3", slot: 3 },
      contrast: { value: -2, min: -2, max: 2 },
    });
    if (recipe.profile.kind !== "colorProfile") throw new Error("wrong kind");
    expect(recipe.profile.shading).toEqual({ value: -3, min: -5, max: 5 });
    expect(recipe.profile.hues[0]).toEqual({ hue: "Yellow", value: 4, min: -5, max: 5 });
    expect(recipe.profile.hues[11]).toEqual({ hue: "Yellow-green", value: 1, min: -5, max: 5 });
  });

  it("reads picture mode 17 with no art filter as Color Profile 4", () => {
    const hues: Field = { tag: 0x0539, type: "s16", value: [-5, 5, 0, 0, 3, 0, 0, 0, -2, 0, 0, 0, 0, 0] };
    // The art filter Off, as COLOR4 photos store it, or no art filter tag at all.
    const artFilterOff: Field[][] = [[{ tag: 0x0529, type: "u16", value: [0, 0, 0, 0] }], []];
    for (const artFilter of artFilterOff) {
      const recipe = recipeFor(withSettings([mode(17), hues, ...artFilter]));
      expect(recipe.profile).toMatchObject({
        kind: "colorProfile",
        mode: { id: 17, label: "Color Profile 4", slot: 4 },
        shading: { value: -3, min: -5, max: 5 },
      });
      if (recipe.profile.kind !== "colorProfile") throw new Error("wrong kind");
      expect(recipe.profile.hues.filter((h) => h.value !== 0)).toEqual([
        { hue: "Orange-red", value: 3, min: -5, max: 5 },
        { hue: "Blue", value: -2, min: -5, max: 5 },
      ]);
    }
  });

  it("decodes Monochrome Profile 4 with filter, strength, grain, shading and toning", () => {
    const recipe = recipeFor(
      withSettings([mode(18), { tag: 0x0537, type: "s16", value: [3, 0, 8, 1, 0, 3] }]),
    );
    expect(recipe.profile).toEqual({
      kind: "monochromeProfile",
      mode: { id: 18, label: "Monochrome Profile 4", slot: 4 },
      contrast: { value: -2, min: -2, max: 2 },
      sharpness: { value: -1, min: -2, max: 2 },
      filter: { id: 3, label: "Red Filter" },
      filterStrength: { value: 1, min: 0, max: 3 },
      filmGrain: { id: 3, label: "High" },
      shading: { value: -3, min: -5, max: 5 },
      toning: { id: 1, label: "Normal" },
    });
  });

  it("decodes Color Creator color and strength", () => {
    const recipe = recipeFor(
      withSettings([mode(7), { tag: 0x0532, type: "s16", value: [12, 0, 29, -2, -4, 3] }]),
    );
    expect(recipe.profile).toMatchObject({
      kind: "colorCreator",
      color: { value: 12, min: 0, max: 29 },
      strength: { value: -2, min: -4, max: 3 },
    });
  });

  it("decodes Monotone filter and tone", () => {
    const recipe = recipeFor(
      withSettings([
        mode(256),
        { tag: 0x0525, type: "s16", value: [4] },
        { tag: 0x0526, type: "s16", value: [2] },
      ]),
    );
    expect(recipe.profile).toMatchObject({
      kind: "monotone",
      bwFilter: { id: 4, label: "Red" },
      pictureTone: { id: 2, label: "Sepia" },
      gradation: { label: "Normal", selection: "User-Selected" },
    });
  });

  it("decodes Art Mode filter and effect when picture mode 17 has an art filter set", () => {
    const effect = new Array(20).fill(0);
    effect[4] = 0x8030;
    const recipe = recipeFor(
      withSettings([
        mode(17),
        { tag: 0x0529, type: "u16", value: [23, 0, 0, 0] },
        { tag: 0x052f, type: "u16", value: effect },
      ]),
    );
    expect(recipe.profile).toEqual({
      kind: "art",
      mode: { id: 17, label: "Art Mode" },
      filter: { id: 23, label: "Sparkle" },
      effect: { id: 0x8030, label: "Frame" },
    });
  });

  it("reads an art filter stored with another picture mode as Art", () => {
    // The E-M10 Mark IV stores Natural with the art filter (Grainy Film here).
    const recipe = recipeFor(withSettings([mode(2), { tag: 0x0529, type: "u16", value: [6, 1280, 0, 0] }]));
    expect(recipe.profile).toMatchObject({
      kind: "art",
      mode: { id: 2, label: "Natural" },
      filter: { id: 6, label: "Grainy Film" },
    });
  });

  it("reads a Magic Filter as Art when the art filter is Off", () => {
    // The TG-4 stores some filters this way, with picture mode 0 (Fragmented here).
    const recipe = recipeFor(
      withSettings([
        mode(0),
        { tag: 0x0529, type: "u16", value: [0, 0, 0, 0] },
        { tag: 0x052c, type: "u16", value: [29, 2304, 0, 0] },
      ]),
    );
    expect(recipe.profile).toMatchObject({
      kind: "art",
      mode: { id: 0, label: "Unknown (0)" },
      filter: { id: 29, label: "Fragmented" },
    });
  });

  describe("a camera without picture modes", () => {
    /** CameraSettings as the E-1 to E-300 write them: no picture mode, their own settings. */
    const settings = (...overrides: Field[]): Field[] => {
      const base: Field[] = [
        { tag: 0x0500, type: "u16", value: [0] },
        { tag: 0x0503, type: "s16", value: [1, -2, 2] },
        { tag: 0x0504, type: "u16", value: [0] },
        { tag: 0x0505, type: "s16", value: [-1, -2, 2] },
        { tag: 0x0506, type: "s16", value: [0, -2, 2] },
      ];
      const replaced = new Set(overrides.map((f) => f.tag));
      return [...base.filter((f) => !replaced.has(f.tag)), ...overrides];
    };
    const olymp = { header: "OLYMP", subIfdAs: "embedded" } as const;

    it("reads its saturation, contrast, sharpness and Gradation as picture settings", () => {
      const recipe = recipeFor(settings({ tag: 0x050f, type: "s16", value: [1, -1, 1] }), { ...olymp, model: "E-300" });
      expect(recipe.profile).toEqual({
        kind: "pictureSettings",
        mode: { id: -1, label: "Unknown" },
        saturation: { value: 1, min: -2, max: 2 },
        modifiedSaturation: undefined,
        contrast: { value: -1, min: -2, max: 2 },
        sharpness: { value: 0, min: -2, max: 2 },
        gradation: { value: 1, min: -1, max: 1, label: "High Key" },
      });
    });

    it("names the E-1's saturation steps CS0 to CS4, and reads its color mode", () => {
      const recipe = recipeFor(
        settings(
          { tag: 0x0503, type: "s16", value: [-2, -2, 2] },
          { tag: 0x0504, type: "u16", value: [4] },
          { tag: 0x0506, type: "s16", value: [-3, -3, 3] },
        ),
        { ...olymp, model: "E-1" },
      );
      expect(recipe.profile).toMatchObject({
        kind: "pictureSettings",
        saturation: { value: -2, min: -2, max: 2, label: "CS0" },
        modifiedSaturation: { id: 4, label: "CM4 (Skin Tones)" },
        sharpness: { value: -3, min: -3, max: 3 },
      });
    });

    it("leaves out settings stored with no range, and has no picture settings without one", () => {
      const noRange = (tag: number): Field => ({ tag, type: "s16", value: [0, 0, 0] });
      // The C-60Z can't change its saturation; the AZ-1 can't change any of the three.
      const c60z = recipeFor(settings(noRange(0x0503), { tag: 0x050f, type: "s16", value: [0, 0, 0] }), olymp);
      expect(c60z.profile).toMatchObject({ kind: "pictureSettings", saturation: undefined, gradation: undefined });
      expect(c60z.profile).toMatchObject({ contrast: { value: -1 } });
      const az1 = recipeFor(settings(noRange(0x0503), noRange(0x0505), noRange(0x0506)), olymp);
      expect(az1.profile).toEqual({ kind: "unknown", mode: { id: -1, label: "Unknown" } });
    });
  });

  it("gives i-Enhance its effect and other standard modes none", () => {
    const effect: Field = { tag: 0x052d, type: "s16", value: [1, -1, 1] };
    const iEnhance = recipeFor(withSettings([mode(5), effect]));
    expect(iEnhance.profile).toMatchObject({
      kind: "standard",
      saturation: { value: 0, min: -2, max: 2 },
      effect: { value: 1, min: -1, max: 1, label: "High" },
    });
    const natural = recipeFor(withSettings([mode(2), effect]));
    expect(natural.profile).toMatchObject({ kind: "standard", effect: undefined });
  });

  it("decodes tone levels, white balance and processing", () => {
    const recipe = recipeFor(
      withSettings([
        { tag: 0x0500, type: "u16", value: [512] },
        { tag: 0x0501, type: "u16", value: [5800] },
        { tag: 0x0502, type: "s16", value: [2, 2] },
        { tag: 0x050a, type: "u16", value: [3] },
        { tag: 0x0527, type: "s16", value: [-1, -2, 1] },
      ]),
    );
    expect(recipe.tone).toEqual({
      highlights: { value: 4, min: -7, max: 7 },
      shadows: { value: -4, min: -7, max: 7 },
      midtones: { value: 0, min: -7, max: 7 },
    });
    expect(recipe.whiteBalance).toEqual({
      mode: { id: 512, label: "Custom WB 1" },
      temperature: 5800,
      fineTune: { amber: { value: 2, min: -7, max: 7 }, green: { value: 2, min: -7, max: 7 } },
    });
    expect(recipe.whiteBalance.keepWarmColor).toBeUndefined(); // only Auto has the option
    expect(recipe.processing).toMatchObject({
      noiseFilter: { label: "Low" },
      noiseReduction: ["Noise Reduction", "Noise Filter"],
      gradation: { value: 0, min: -1, max: 1, label: "Normal", selection: "User-Selected" },
    });
  });

  it("labels a noise reduction bit it doesn't know the way ExifTool does", () => {
    // The TG-7 sets bit 4, which ExifTool doesn't name either.
    const recipe = recipeFor(withSettings([{ tag: 0x050a, type: "u16", value: [0b10001] }]));
    expect(recipe.processing.noiseReduction).toEqual(["Noise Reduction", "[4]"]);
  });

  it("reads Keep Warm Color from the Auto white balance mode", () => {
    const wb = (id: number) => recipeFor(withSettings([{ tag: 0x0500, type: "u16", value: [id] }])).whiteBalance;
    expect(wb(0)).toMatchObject({ mode: { label: "Auto" }, keepWarmColor: true });
    expect(wb(1)).toMatchObject({ mode: { label: "Auto (Keep Warm Color Off)" }, keepWarmColor: false });
  });

  it("leaves out Keep Warm Color for cameras with OLYMP maker notes, which predate it", () => {
    const cameraSettings = withSettings([{ tag: 0x0500, type: "u16", value: [0] }]);
    const result = parseJpeg(buildOmJpeg({ header: "OLYMP", subIfdAs: "embedded", cameraSettings }));
    if (!result.ok) throw new Error(result.error.message);
    const { whiteBalance } = buildRecipe(result.metadata);
    expect(whiteBalance.mode?.label).toBe("Auto");
    expect(whiteBalance.keepWarmColor).toBeUndefined();
  });

  it("reads the white balance fine-tune as [amber, green], each signed", () => {
    const fineTune = (value: number[]) =>
      recipeFor(withSettings([{ tag: 0x0502, type: "s16", value }])).whiteBalance.fineTune;
    // The OM-3 frames from exiftool/exiftool#462: B+1 M+2 and A+4 G+2.
    expect(fineTune([-1, -2])).toMatchObject({ amber: { value: -1 }, green: { value: -2 } });
    expect(fineTune([4, 2])).toMatchObject({ amber: { value: 4 }, green: { value: 2 } });
    // Older bodies write one value of unknown meaning: not read as a fine-tune.
    expect(fineTune([3])).toBeUndefined();
  });

  it("treats a 0 K white balance temperature as auto", () => {
    const recipe = recipeFor(withSettings([{ tag: 0x0501, type: "u16", value: [0] }]));
    expect(recipe.whiteBalance.temperature).toBeUndefined();
  });

  it("labels unknown values instead of failing", () => {
    const recipe = recipeFor(withSettings([mode(99), { tag: 0x0500, type: "u16", value: [999] }]));
    expect(recipe.profile).toEqual({ kind: "unknown", mode: { id: 99, label: "Unknown (99)" } });
    expect(recipe.whiteBalance.mode).toEqual({ id: 999, label: "Unknown (999)" });
  });

  it("copes with a maker note that has no CameraSettings", () => {
    const makerNote = buildMakerNote("OM SYSTEM", [{ tag: 0x0209, type: "ascii", value: "OM SYSTEM CAMERA" }]);
    const result = parseJpeg(buildOmJpeg({ makerNote }));
    if (!result.ok) throw new Error(result.error.message);
    const recipe = buildRecipe(result.metadata);
    expect(recipe.profile).toEqual({ kind: "unknown", mode: { id: -1, label: "Unknown" } });
    expect(recipe.tone).toEqual({});
    expect(recipe.raw).toEqual([]);
    expect(recipe.camera.model).toBe("PEN");
    expect(recipe.lens.model).toBe("OM 14-42mm F3.5-5.6 III");
  });

  it("reads EXIF Software as firmware when the camera wrote it, and as software otherwise", () => {
    const camera = (software: string) => recipeFor(sampleCameraSettings, { software }).camera;
    for (const firmware of ["Version 1.0", "Version1.0", "Version B.0", "1.0", "v558-76", "V151-77", "v553u-A77", "42-0119"]) {
      expect(camera(firmware), firmware).toMatchObject({ firmware, software: undefined });
    }
    for (const software of ["OM Workspace 2.4.1W", "OM Workspace 2.4M", "Adobe Photoshop Lightroom 6.3 (Macintosh)"]) {
      expect(camera(software), software).toMatchObject({ firmware: undefined, software });
    }
  });

  describe("names the software a photo was edited in", () => {
    /** A RawDevelopment block with RawDevEditStatus (0x010b): 0 Original, 1 Edited (Landscape). */
    const rawDevelopment = (status: number): Field[] => [{ tag: 0x010b, type: "u16", value: [status] }];
    const editedIn = (options: OmJpegOptions) => recipeFor(sampleCameraSettings, options).editedIn;

    it("for an OM Workspace export marked Edited", () => {
      expect(editedIn({ software: "OM Workspace 2.5W", rawDevelopment: rawDevelopment(1) })).toBe("OM Workspace 2.5W");
    });

    it("not for an OM Workspace export marked Original, or with no RawDevelopment block", () => {
      expect(editedIn({ software: "OM Workspace 2.4M", rawDevelopment: rawDevelopment(0) })).toBeUndefined();
      expect(editedIn({ software: "OM Workspace 2.4M" })).toBeUndefined();
    });

    it("for another editor, which leaves the camera's Original", () => {
      const software = "Adobe Photoshop Lightroom 6.3 (Macintosh)";
      expect(editedIn({ software, rawDevelopment: rawDevelopment(0) })).toBe(software);
      expect(editedIn({ software })).toBe(software);
    });

    it("not for a photo straight from the camera, whatever its RawDevEditStatus", () => {
      expect(editedIn({ rawDevelopment: rawDevelopment(0) })).toBeUndefined();
      expect(editedIn({ rawDevelopment: rawDevelopment(1) })).toBeUndefined();
      expect(editedIn({})).toBeUndefined();
    });
  });

  it("lists every CameraSettings entry in the raw table, sorted, with names where known", () => {
    const recipe = recipeFor(sampleCameraSettings);
    expect(recipe.raw.map((r) => r.tag)).toEqual([...sampleCameraSettings.map((f) => f.tag)].sort((a, b) => a - b));
    expect(recipe.raw.find((r) => r.tag === 0x0539)).toEqual({
      tag: 0x0539,
      id: "0x0539",
      name: "ColorProfileSettings",
      type: "int16s",
      count: 14,
      display: "-5 5 4 4 4 4 0 -1 1 4 4 4 4 1",
    });
    expect(recipe.raw.find((r) => r.tag === 0x0535)?.display).toBe("undef");
    expect(recipe.raw.find((r) => r.tag === 0x0000)?.display).toBe("0100");
  });
});

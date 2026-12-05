import { describe, expect, it } from "vitest";
import { parseJpeg } from "@/lib/exif";
import { buildRecipe, type Recipe } from "@/lib/recipe";
import {
  buildMakerNote,
  buildOmJpeg,
  developedMode,
  sampleCameraSettings,
  sampleEquipment,
  sampleRawDevelopment2,
  withFields,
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

/** sampleRawDevelopment2 with some tags replaced or added. */
const developedBlock = (overrides: Field[] = []) => withFields(sampleRawDevelopment2, overrides);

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

    describe("that records its settings in the main maker note", () => {
      /** A photo with only main maker-note tags and no CameraSettings, as the E-10 writes it. */
      const mainNoteRecipe = (...main: Field[]): Recipe => {
        const makerNote = buildMakerNote("OLYMP", [{ tag: 0x0201, type: "u16", value: [2] }, ...main], false);
        const result = parseJpeg(buildOmJpeg({ header: "OLYMP", le: false, model: "E-10", makerNote }));
        if (!result.ok) throw new Error(result.error.message);
        return buildRecipe(result.metadata);
      };
      const contrast = (id: number): Field => ({ tag: 0x1029, type: "u16", value: [id] });
      const sharpness = (id: number): Field => ({ tag: 0x100f, type: "u16", value: [id] });
      const wbMode = (...values: number[]): Field => ({ tag: 0x1015, type: "u16", value: values });

      it("reads its contrast and sharpness by name, with no range", () => {
        const recipe = mainNoteRecipe(contrast(0), sharpness(2));
        expect(recipe.profile).toEqual({
          kind: "pictureSettings",
          mode: { id: -1, label: "Unknown" },
          contrastLevel: { id: 0, label: "High" },
          sharpnessLevel: { id: 2, label: "Soft" },
        });
        const one = mainNoteRecipe(sharpness(1)); // the C-2500L records only sharpness
        expect(one.profile).toMatchObject({ contrastLevel: undefined, sharpnessLevel: { label: "Hard" } });
        expect(mainNoteRecipe(contrast(7)).profile).toMatchObject({ contrastLevel: { id: 7, label: "Unknown (7)" } });
      });

      it("reads white balance from WBMode, naming a preset by its temperature", () => {
        const wb = (...values: number[]) => mainNoteRecipe(contrast(1), wbMode(...values)).whiteBalance;
        expect(wb(2, 7)).toEqual({ mode: { id: 0x0207, label: "6500K" }, temperature: 6500 });
        expect(wb(1, 0)).toEqual({ mode: { id: 0x0100, label: "Auto" } });
        expect(wb(1, 4)).toEqual({ mode: { id: 0x0104, label: "Auto (4)" } });
        expect(wb(3, 0)).toEqual({ mode: { id: 0x0300, label: "One-touch" } });
        // The C-160 and D-390 write "1 1", which ExifTool doesn't name either.
        expect(wb(1, 1)).toEqual({ mode: { id: 0x0101, label: "Unknown (1 1)" } });
      });

      it("has no picture settings without contrast or sharpness", () => {
        const recipe = mainNoteRecipe(wbMode(1, 0));
        expect(recipe.profile).toEqual({ kind: "unknown", mode: { id: -1, label: "Unknown" } });
        expect(recipe.whiteBalance.mode?.label).toBe("Auto");
        expect(mainNoteRecipe().whiteBalance).toEqual({
          mode: undefined,
          keepWarmColor: undefined,
          temperature: undefined,
          fineTune: undefined,
        });
      });

      it("prefers CameraSettings, where the E-1 writes the same settings in finer steps", () => {
        // The E-1 also writes Contrast and Sharpness in the main maker note, as High for +1 and +2.
        const recipe = recipeFor(settings({ tag: 0x0505, type: "s16", value: [2, -2, 2] }), {
          ...olymp,
          model: "E-1",
          mainFields: [contrast(0), sharpness(0), wbMode(2, 2)],
        });
        expect(recipe.profile).toMatchObject({ kind: "pictureSettings", contrast: { value: 2 } });
        expect(recipe.profile).not.toHaveProperty("contrastLevel");
        expect(recipe.profile).not.toHaveProperty("sharpnessLevel");
        expect(recipe.whiteBalance.mode).toEqual({ id: 0, label: "Auto" }); // WhiteBalance2, not WBMode
      });

      it("reads black and white mode only when it's on, even with no other settings", () => {
        const bw = (id: number): Field => ({ tag: 0x0203, type: "u16", value: [id] });
        expect(mainNoteRecipe(contrast(1), bw(1)).profile).toMatchObject({
          contrastLevel: { label: "Normal" },
          blackAndWhite: true,
        });
        expect(mainNoteRecipe(bw(1)).profile).toEqual({
          kind: "pictureSettings",
          mode: { id: -1, label: "Unknown" },
          blackAndWhite: true,
        });
        // Off, and "(none)" on some compacts.
        for (const off of [0, 6]) {
          expect(mainNoteRecipe(contrast(1), bw(off)).profile).not.toHaveProperty("blackAndWhite");
          expect(mainNoteRecipe(bw(off)).profile.kind).toBe("unknown");
        }
        // With CameraSettings too, as the E-1 has, but not on a camera with picture modes.
        const e1 = recipeFor(settings(), { ...olymp, model: "E-1", mainFields: [bw(1)] });
        expect(e1.profile).toMatchObject({ contrast: { value: -1 }, blackAndWhite: true });
        const natural = recipeFor(withSettings([mode(2)]), { mainFields: [bw(1)] });
        expect(natural.profile).not.toHaveProperty("blackAndWhite");
      });

      it("reads OneTouchWB as recorded, where there's no WBMode", () => {
        const oneTouch = (id: number): Field => ({ tag: 0x0302, type: "u16", value: [id] });
        expect(mainNoteRecipe(oneTouch(1)).whiteBalance).toEqual({ oneTouchWB: { id: 1, label: "On" } });
        expect(mainNoteRecipe(oneTouch(2)).whiteBalance).toEqual({ oneTouchWB: { id: 2, label: "On (Preset)" } });
        expect(mainNoteRecipe(oneTouch(1), wbMode(1, 0)).whiteBalance).toEqual({ mode: { id: 0x0100, label: "Auto" } });
      });

      it("reads the scene mode, which isn't a picture setting", () => {
        const scene = (id: number): Field => ({ tag: 0x0403, type: "u16", value: [id] });
        const portrait = mainNoteRecipe(scene(4));
        expect(portrait.exposure.sceneMode).toEqual({ id: 4, label: "Portrait" });
        expect(portrait.profile.kind).toBe("unknown");
        // The E-300 and the compacts with CameraSettings record it there, under other IDs.
        const landscape: Field = { tag: 0x0509, type: "u16", value: [10] };
        const e300 = recipeFor(settings(landscape), { ...olymp, model: "E-300" });
        expect(e300.exposure.sceneMode).toEqual({ id: 10, label: "Landscape" });
        // Without picture modes, Standard is kept.
        const standard = recipeFor(settings({ tag: 0x0509, type: "u16", value: [0] }), { ...olymp, model: "E-300" });
        expect(standard.exposure.sceneMode).toEqual({ id: 0, label: "Standard" });
      });
    });

    /** EXIF's three-way Contrast, Saturation and Sharpness: 0 is Normal, 1 Low (Soft), 2 High (Hard). */
    const exifLevels = (contrast: number, saturation: number, sharpness: number): Field[] => [
      { tag: 0xa408, type: "u16", value: [contrast] },
      { tag: 0xa409, type: "u16", value: [saturation] },
      { tag: 0xa40a, type: "u16", value: [sharpness] },
    ];
    /**
     * EXIF's level as the recipe gives it on these compacts: its name and the steps of the −5 to +5
     * menu it covers (Low −5 to −1, Normal ±0, High +1 to +5).
     */
    const exifLevel = (id: 0 | 1 | 2, label: string) => ({
      id,
      label,
      steps: [
        { from: 0, to: 0 },
        { from: -5, to: -1 },
        { from: 1, to: 5 },
      ][id],
    });
    const unknownMode = { id: -1, label: "Unknown" };

    describe("that keeps its settings in DataDump", () => {
      /** A DataDump (main 0x0f00) of `length` zero bytes, with `bytes` written from `offset` on. */
      const dataDump = (length: number, offset = 0, ...bytes: number[]): Field => {
        const value = new Uint8Array(length);
        value.set(bytes, offset);
        return { tag: 0x0f00, type: "undefined", value };
      };
      /** A photo with no CameraSettings, as these cameras write it, with these main and EXIF fields. */
      const dataDumpRecipe = (model: string, mainFields: Field[], exifFields: Field[] = []): Recipe => {
        const jpeg = buildOmJpeg({ ...olymp, model, cameraSettings: null, equipment: null, mainFields, exifFields });
        const result = parseJpeg(jpeg);
        if (!result.ok) throw new Error(result.error.message);
        return buildRecipe(result.metadata);
      };

      it("reads the C-5050Z's contrast step, and its saturation and sharpness from EXIF", () => {
        const recipe = dataDumpRecipe("C5050Z", [dataDump(254, 0x0b1, 91 - 4 * 3)], exifLevels(1, 2, 1));
        expect(recipe.profile).toEqual({
          kind: "pictureSettings",
          mode: unknownMode,
          contrast: { value: -3, min: -5, max: 5 },
          saturationLevel: exifLevel(2, "High"),
          sharpnessLevel: exifLevel(1, "Soft"),
        });
      });

      it("reads the C-7070WZ's and C-8080WZ's sharpness step, a big-endian u16", () => {
        const c7070 = dataDumpRecipe("C7070WZ", [dataDump(734, 0x0a4, 0, 58 + 6 * 5)], exifLevels(2, 0, 2));
        expect(c7070.profile).toEqual({
          kind: "pictureSettings",
          mode: unknownMode,
          contrastLevel: exifLevel(2, "High"),
          saturationLevel: exifLevel(0, "Normal"),
          sharpness: { value: 5, min: -5, max: 5 },
        });
        // Unverified on the C-8080WZ, whose test shots' captions give other steps.
        const c8080 = dataDumpRecipe("C8080WZ", [dataDump(494, 0x0a4, 0, 10 - 5)], exifLevels(0, 1, 1));
        expect(c8080.profile).toMatchObject({
          contrastLevel: { label: "Normal" },
          saturationLevel: { label: "Low" },
          sharpness: { value: -5, min: -5, max: 5, unverified: true },
          sharpnessLevel: undefined,
        });
      });

      it("reads the contrast step the C-730UZ, C-4000Z, C-740UZ and C-750UZ keep, from −5 to +5", () => {
        const layouts: [string, number, number, number][] = [
          ["C730UZ", 254, 0x0b1, 91],
          ["C4100Z,C4000Z", 254, 0x0b1, 93],
          ["C740UZ", 494, 0x09d, 93],
          ["C750UZ", 494, 0x09d, 93],
        ];
        for (const [model, length, offset, zero] of layouts) {
          for (const step of [-5, 5]) {
            const recipe = dataDumpRecipe(model, [dataDump(length, offset, zero + 4 * step)], exifLevels(1, 0, 2));
            expect(recipe.profile, `${model} ${step}`).toEqual({
              kind: "pictureSettings",
              mode: unknownMode,
              contrast: { value: step, min: -5, max: 5 },
              saturationLevel: exifLevel(0, "Normal"),
              sharpnessLevel: exifLevel(2, "Hard"),
            });
          }
        }
      });

      it("reads contrast to +3 on the C-765UZ, C-770UZ, C-5060WZ and C-5500SZ, and +4 to +5 past it", () => {
        // The value each camera writes for +5, clipped just past +3.
        const layouts: [string, number, number, number][] = [
          ["C765UZ", 494, 93, 106],
          ["C770UZ", 494, 93, 106],
          ["C5060WZ", 494, 90, 103],
          ["C55Z,C5500Z", 614, 89, 103],
        ];
        const contrastOf = (model: string, length: number, value: number) => {
          const p = dataDumpRecipe(model, [dataDump(length, 0x09d, value)], exifLevels(2, 0, 0)).profile;
          return p.kind === "pictureSettings" ? (p.contrast ?? p.contrastLevel) : undefined;
        };
        // EXIF's High, narrowed to the steps the clipped value can be.
        const top = { id: 2, label: "High", steps: { from: 4, to: 5 } };
        for (const [model, length, zero, clipped] of layouts) {
          expect(contrastOf(model, length, zero - 4 * 5), model).toEqual({ value: -5, min: -5, max: 5 });
          expect(contrastOf(model, length, zero + 4 * 3), model).toEqual({ value: 3, min: -5, max: 5 });
          expect(contrastOf(model, length, clipped), model).toEqual(top);
          // +4 can't be told from +5, so a value on that step's line is clipped too.
          expect(contrastOf(model, length, zero + 4 * 4), model).toEqual(top);
          // Past +5, or with no DataDump, it's a value we haven't seen: EXIF's High as it is.
          expect(contrastOf(model, length, zero + 4 * 6), model).toEqual(exifLevel(2, "High"));
        }
        const noDump = dataDumpRecipe("C770UZ", [], exifLevels(2, 0, 0)).profile;
        expect(noDump.kind === "pictureSettings" && noDump.contrastLevel).toEqual(exifLevel(2, "High"));
      });

      it("reads the C-7000Z's sharpness step, a big-endian u16 like the C-7070WZ's", () => {
        const recipe = dataDumpRecipe("C70Z,C7000Z", [dataDump(734, 0x0a4, 0, 64 - 6 * 3)], exifLevels(0, 2, 1));
        expect(recipe.profile).toEqual({
          kind: "pictureSettings",
          mode: unknownMode,
          contrastLevel: exifLevel(0, "Normal"),
          saturationLevel: exifLevel(2, "High"),
          sharpness: { value: -3, min: -5, max: 5 },
        });
      });

      it("reads all of the SP-350's from EXIF", () => {
        const recipe = dataDumpRecipe("SP350", [dataDump(1502, 0x0a4, 0, 92)], exifLevels(0, 2, 2));
        expect(recipe.profile).toEqual({
          kind: "pictureSettings",
          mode: unknownMode,
          contrastLevel: exifLevel(0, "Normal"),
          saturationLevel: exifLevel(2, "High"),
          sharpnessLevel: exifLevel(2, "Hard"),
        });
      });

      it("falls back to EXIF when DataDump doesn't hold one of the camera's steps", () => {
        const contrastOf = (dump: Field[]) => {
          const p = dataDumpRecipe("C5050Z", dump, exifLevels(2, 0, 0)).profile;
          return p.kind === "pictureSettings" ? (p.contrast ?? p.contrastLevel) : undefined;
        };
        const high = exifLevel(2, "High");
        expect(contrastOf([])).toEqual(high); // no DataDump
        expect(contrastOf([dataDump(253, 0x0b1, 91)])).toEqual(high); // another layout
        expect(contrastOf([dataDump(254, 0x0b1, 92)])).toEqual(high); // between steps
        expect(contrastOf([dataDump(254, 0x0b1, 91 + 4 * 6)])).toEqual(high); // past +5
        expect(contrastOf([dataDump(254, 0x0b1, 91 + 4 * 5)])).toEqual({ value: 5, min: -5, max: 5 });
      });

      it("has no picture settings with neither, and reads only these cameras", () => {
        expect(dataDumpRecipe("SP350", [dataDump(1502)]).profile).toEqual({ kind: "unknown", mode: unknownMode });
        // Other compacts write EXIF's summary too, but many can't change these settings (issue #66).
        const other = dataDumpRecipe("C2040Z", [dataDump(254, 0x0b1, 91)], exifLevels(1, 1, 1));
        expect(other.profile).toEqual({ kind: "unknown", mode: unknownMode });
      });
    });

    describe("that records its settings only in EXIF's summary", () => {
      /**
       * A photo from a compact with these EXIF fields: with no CameraSettings, as the C-760UZ
       * writes it, or with CameraSettings that hold none of these settings, as the SP-550UZ's do.
       */
      const levelsRecipe = (model: string, exifFields: Field[], options: OmJpegOptions = {}): Recipe => {
        const jpeg = buildOmJpeg({ ...olymp, model, cameraSettings: null, equipment: null, exifFields, ...options });
        const result = parseJpeg(jpeg);
        if (!result.ok) throw new Error(result.error.message);
        return buildRecipe(result.metadata);
      };

      it("reads all three on the compacts that can change them", () => {
        expect(levelsRecipe("C760UZ", exifLevels(1, 2, 1)).profile).toEqual({
          kind: "pictureSettings",
          mode: unknownMode,
          contrastLevel: exifLevel(1, "Low"),
          saturationLevel: exifLevel(2, "High"),
          sharpnessLevel: exifLevel(1, "Soft"),
        });
        const scene: Field = { tag: 0x0509, type: "u16", value: [0] };
        const sp550 = levelsRecipe("SP550UZ", exifLevels(2, 0, 2), { cameraSettings: [scene] });
        expect(sp550.profile).toEqual({
          kind: "pictureSettings",
          mode: unknownMode,
          contrastLevel: exifLevel(2, "High"),
          saturationLevel: exifLevel(0, "Normal"),
          sharpnessLevel: exifLevel(2, "Hard"),
        });
      });

      it("leaves out a setting EXIF doesn't have, and has no picture settings with none", () => {
        const sharpnessOnly: Field[] = [{ tag: 0xa40a, type: "u16", value: [0] }];
        expect(levelsRecipe("SP310", sharpnessOnly).profile).toEqual({
          kind: "pictureSettings",
          mode: unknownMode,
          contrastLevel: undefined,
          saturationLevel: undefined,
          sharpnessLevel: exifLevel(0, "Normal"),
        });
        expect(levelsRecipe("SP310", []).profile).toEqual({ kind: "unknown", mode: unknownMode });
      });

      it("keeps black and white mode alongside them", () => {
        const bw: Field = { tag: 0x0203, type: "u16", value: [1] };
        expect(levelsRecipe("C755UZ", exifLevels(0, 0, 0), { mainFields: [bw] }).profile).toMatchObject({
          kind: "pictureSettings",
          saturationLevel: { label: "Normal" },
          blackAndWhite: true,
        });
      });

      it("reads only these cameras, as other compacts can't change these settings", () => {
        for (const model of ["FE190/X750", "u1000/S1000", "SP700", "C745UZ"]) {
          const recipe = levelsRecipe(model, exifLevels(1, 1, 1));
          expect(recipe.profile, model).toEqual({ kind: "unknown", mode: unknownMode });
        }
      });
    });
  });

  it("reads the scene mode newer bodies record, leaving out Standard", () => {
    const scene = (id: number): Field => ({ tag: 0x0509, type: "u16", value: [id] });
    expect(recipeFor(withSettings([mode(2), scene(49)])).exposure.sceneMode).toEqual({
      id: 49,
      label: "Underwater Snapshot",
    });
    // Standard means no scene mode was used, and reads like a second picture mode.
    expect(recipeFor(withSettings([mode(2), scene(0)])).exposure.sceneMode).toBeUndefined();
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

  describe("reads the aspect ratio the camera was set to", () => {
    /** The recipe's aspect ratio for an ImageProcessing AspectRatio of `values`, or with no ImageProcessing. */
    const aspect = (values?: number[]) =>
      recipeFor(sampleCameraSettings, {
        imageProcessing: values && [{ tag: 0x1112, type: "u8", value: values }],
      }).processing.aspectRatio;

    it("names it as ExifTool does, with an ID that packs its two values", () => {
      expect(aspect([1, 1])).toEqual({ id: 0x0101, label: "4:3" });
      expect(aspect([2, 2])).toEqual({ id: 0x0202, label: "3:2" });
      expect(aspect([4, 4])).toEqual({ id: 0x0404, label: "6:6" });
      // A raw file's: recorded at 4:3, with the aspect set on the camera.
      expect(aspect([9, 1])).toEqual({ id: 0x0901, label: "3:4 (RAW)" });
    });

    it("leaves out the 0 0 OM Workspace's exports write, and a photo without ImageProcessing", () => {
      expect(aspect([0, 0])).toBeUndefined();
      expect(aspect()).toBeUndefined();
    });

    it("labels a pair it doesn't know the way ExifTool does", () => {
      expect(aspect([10, 10])).toEqual({ id: 0x0a0a, label: "Unknown (10 10)" });
    });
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

  it("names the TG-6 and TG-7's shallow underwater white balance as OM Workspace does", () => {
    const wb = (id: number) => recipeFor(withSettings([{ tag: 0x0500, type: "u16", value: [id] }])).whiteBalance;
    expect(wb(67)).toMatchObject({ mode: { id: 67, label: "Underwater" }, keepWarmColor: undefined });
    expect(wb(68)).toMatchObject({ mode: { id: 68, label: "Underwater: Shallow" }, keepWarmColor: undefined });
  });

  it("treats a 0 K white balance temperature as auto only with a mode of Auto", () => {
    const temperature = (mode: number, kelvin: number) =>
      recipeFor(
        withSettings([
          { tag: 0x0500, type: "u16", value: [mode] },
          { tag: 0x0501, type: "u16", value: [kelvin] },
        ]),
      ).whiteBalance.temperature;
    expect(temperature(0, 0)).toBe("auto");
    expect(temperature(1, 0)).toBe("auto"); // Keep Warm Color Off
    // One Touch WB 1, Underwater and Underwater: Shallow record 0 too, but the camera didn't pick it (#59).
    for (const mode of [256, 67, 68]) expect(temperature(mode, 0), `mode ${mode}`).toBeUndefined();
    expect(temperature(512, 5800)).toBe(5800);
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
    // The raw table lists the main maker note instead.
    expect(recipe.rawBlock).toBe("main");
    expect(recipe.raw.map((r) => [r.id, r.name, r.display])).toEqual([["0x0209", "CameraID", "OM SYSTEM CAMERA"]]);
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

  describe("reads serial numbers", () => {
    const text = (tag: number, value: string): Field => ({ tag, type: "ascii", value });
    const equipment = (...fields: Field[]) => withFields(sampleEquipment, fields);
    /** EXIF's body and lens serials, as software that rewrites the EXIF may copy them there. */
    const exifSerials = [text(0xa431, "EXIF-BODY-1"), text(0xa435, "EXIF-LENS-1")];
    /** A photo from a camera without an Equipment block, with these main maker-note fields. */
    const mainNoteRecipe = (...mainFields: Field[]): Recipe =>
      recipeFor(sampleCameraSettings, {
        header: "OLYMP",
        subIfdAs: "embedded",
        model: "C7070WZ",
        equipment: null,
        mainFields,
      });

    it("from the Equipment block, before EXIF's", () => {
      const recipe = recipeFor(sampleCameraSettings, {
        equipment: equipment(
          text(0x0101, "BJXA03231"),
          text(0x0102, "4250607002099000"),
          text(0x0202, "A0GA0429700"),
          text(0x0302, "ABC123"),
          text(0x1003, "01018921"),
        ),
        exifFields: exifSerials,
      });
      expect(recipe.camera).toMatchObject({
        serialNumber: "BJXA03231",
        internalSerialNumber: "4250607002099000",
        flashSerialNumber: "01018921",
      });
      expect(recipe.lens).toMatchObject({ serialNumber: "A0GA0429700", extenderSerialNumber: "ABC123" });
    });

    it("from the main maker note on a camera without an Equipment block, trimmed", () => {
      // 0x0404 on later compacts (the C-7070WZ), 0x101a padded with spaces on the E-10 and early ones.
      expect(mainNoteRecipe(text(0x0404, "000740701182")).camera.serialNumber).toBe("000740701182");
      expect(mainNoteRecipe(text(0x101a, "152005614".padEnd(31))).camera.serialNumber).toBe("152005614");
      expect(mainNoteRecipe(text(0x101a, "s404028227 \r\n")).camera.serialNumber).toBe("s404028227");
    });

    it("from EXIF when the maker note has none", () => {
      const recipe = recipeFor(sampleCameraSettings, { exifFields: exifSerials });
      expect(recipe.camera.serialNumber).toBe("EXIF-BODY-1");
      expect(recipe.lens.serialNumber).toBe("EXIF-LENS-1");
    });

    it("none when the photo records none, and none of the others", () => {
      const recipe = recipeFor(sampleCameraSettings);
      expect(recipe.camera).toMatchObject({
        serialNumber: undefined,
        internalSerialNumber: undefined,
        flashSerialNumber: undefined,
      });
      expect(recipe.lens).toMatchObject({ serialNumber: undefined, extenderSerialNumber: undefined });
    });

    it("leaving out what cameras store that isn't a serial number", () => {
      const bodySerial = (value: string) =>
        recipeFor(sampleCameraSettings, { equipment: equipment(text(0x0101, value)) }).camera.serialNumber;
      expect(bodySerial("")).toBeUndefined(); // blanked, as in the "Try a sample" photos
      expect(bodySerial("         ")).toBeUndefined();
      expect(bodySerial("000000000000")).toBeUndefined(); // the SP-565UZ and others
      expect(bodySerial(":4>0563\xff\xdb")).toBeUndefined(); // the FE-120's points into the JPEG data
      expect(bodySerial("SERIAL\x01NO1")).toBeUndefined();
      // What the camera recorded, though no real serial number.
      expect(bodySerial("000000001")).toBe("000000001");
      expect(mainNoteRecipe(text(0x101a, "OLYMPUS DIGITAL CAMERA")).camera.serialNumber).toBeUndefined(); // the C-2500L
      // An E-300's lens: EXIF's serial is read in its place.
      const lens = recipeFor(sampleCameraSettings, { equipment: equipment(text(0x0202, "000000000")) }).lens;
      expect(lens.serialNumber).toBeUndefined();
      const withExif = recipeFor(sampleCameraSettings, {
        equipment: equipment(text(0x0202, "000000000")),
        exifFields: exifSerials,
      });
      expect(withExif.lens.serialNumber).toBe("EXIF-LENS-1");
    });
  });

  describe("names the software a photo was edited in", () => {
    /** A RawDevelopment block with RawDevEditStatus (0x010b): 0 Original, 1 Edited (Landscape). */
    const rawDevelopment = (status: number): Field[] => [{ tag: 0x010b, type: "u16", value: [status] }];
    const editedIn = (options: OmJpegOptions) => recipeFor(sampleCameraSettings, options).editedIn;

    it("for an OM Workspace export marked Edited", () => {
      expect(editedIn({ software: "OM Workspace 2.5W", rawDevelopment: rawDevelopment(1) })).toBe("OM Workspace 2.5W");
    });

    it("not for an OM Workspace export marked Original, or with no RawDevelopment block or status", () => {
      expect(editedIn({ software: "OM Workspace 2.4M", rawDevelopment: rawDevelopment(0) })).toBeUndefined();
      expect(editedIn({ software: "OM Workspace 2.4M" })).toBeUndefined();
      const noStatus: Field[] = [{ tag: 0x0100, type: "rational", value: [[0, 1]] }];
      expect(editedIn({ software: "OM Workspace 2.4M", rawDevelopment: noStatus })).toBeUndefined();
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

    it("for an OM Workspace export marked Original that records developed settings, as 2.3M wrote one", () => {
      const options = { software: "OM Workspace 2.3M", rawDevelopment: rawDevelopment(0) };
      expect(editedIn({ ...options, rawDevelopment2: developedBlock() })).toBe("OM Workspace 2.3M");
      expect(editedIn({ ...options, rawDevelopment2: [{ tag: 0x0001, type: "u16", value: [0] }] })).toBeUndefined();
    });
  });

  describe("reads the settings OM Workspace developed a raw file with", () => {
    const developed = (overrides: Field[] = []) =>
      recipeFor(sampleCameraSettings, { software: "OM Workspace 2.5W", rawDevelopment2: developedBlock(overrides) })
        .developed;
    const profileOf = (overrides: Field[]) => developed(overrides)?.profile;

    it("not when the block says it holds none, as in an export saved without its edits", () => {
      const rawDevelopment2: Field[] = [{ tag: 0x0001, type: "u16", value: [0] }];
      expect(recipeFor(sampleCameraSettings, { software: "OM Workspace 2.5W", rawDevelopment2 }).developed).toBeUndefined();
      expect(recipeFor(sampleCameraSettings, { software: "OM Workspace 2.4M" }).developed).toBeUndefined();
      expect(recipeFor(sampleCameraSettings).developed).toBeUndefined();
    });

    it("and leaves the camera's settings as the recipe", () => {
      const recipe = recipeFor(sampleCameraSettings, { rawDevelopment2: developedBlock([developedMode(1)]) });
      expect(recipe.profile.mode.label).toBe("Color Profile 1");
      expect(recipe.developed?.profile.mode.label).toBe("Vivid");
    });

    it("in a standard picture mode, with its saturation, contrast and sharpness", () => {
      const profile = profileOf([
        developedMode(1),
        { tag: 0x0105, type: "s16", value: [2, -2, 2] },
        { tag: 0x0106, type: "s16", value: [-1, -2, 2] },
        { tag: 0x0107, type: "s16", value: [1, -2, 2] },
      ]);
      expect(profile).toEqual({
        kind: "standard",
        mode: { id: 1, label: "Vivid" },
        saturation: { value: 1, min: -2, max: 2 },
        contrast: { value: 2, min: -2, max: 2 },
        sharpness: { value: -1, min: -2, max: 2 },
        gradation: undefined,
        effect: undefined,
      });
    });

    it("in Color Profile 1, with OM Workspace's ±7 hues and no shading", () => {
      const profile = profileOf([
        developedMode(9),
        { tag: 0x0127, type: "s16", value: [-7, 7, 1, 2, -3, 2, 0, -1, 5, 2, 2, 2, 2, 1] },
      ]);
      if (profile?.kind !== "colorProfile") throw new Error(`wrong kind: ${profile?.kind}`);
      expect(profile.mode).toEqual({ id: 9, label: "Color Profile 1", slot: 1 });
      expect(profile.hues.map((h) => h.value)).toEqual([1, 2, -3, 2, 0, -1, 5, 2, 2, 2, 2, 1]);
      expect(profile.hues[0]).toEqual({ hue: "Yellow", value: 1, min: -7, max: 7 });
      expect(profile.shading).toBeUndefined();
    });

    it("in Color Profiles 2 and 3, from their own tags, marked as inferred", () => {
      const hues = (tag: number, first: number): Field => ({ tag, type: "s16", value: [-7, 7, first, ...Array(11).fill(0)] });
      for (const [id, tag] of [
        [10, 0x012c],
        [11, 0x012d],
      ]) {
        const profile = profileOf([developedMode(id), hues(0x0127, 7), hues(tag, -4)]);
        if (profile?.kind !== "colorProfile") throw new Error(`wrong kind: ${profile?.kind}`);
        expect(profile.hues[0]).toMatchObject({ hue: "Yellow", value: -4, min: -7, max: 7 });
        expect(profile.hues[0].unverified).toBe(true);
      }
    });

    it("in a Monochrome Profile, with its filter but not the settings it isn't known to store", () => {
      const profile = profileOf([developedMode(12), { tag: 0x0128, type: "s16", value: [5, 0, 8, 3, 0, 3] }]);
      expect(profile).toEqual({
        kind: "monochromeProfile",
        mode: { id: 12, label: "Monochrome Profile 1", slot: 1 },
        contrast: { value: -2, min: -2, max: 2 },
        sharpness: { value: -2, min: -2, max: 2 },
        filter: { id: 5, label: "Blue Filter" },
        filterStrength: { value: 3, min: 0, max: 3 },
        filmGrain: undefined,
        shading: undefined,
        toning: undefined,
      });
    });

    it("in Color Creator", () => {
      const profile = profileOf([developedMode(7), { tag: 0x0125, type: "s16", value: [8, 0, 29, 2, -4, 3] }]);
      expect(profile).toMatchObject({
        kind: "colorCreator",
        color: { value: 8, min: 0, max: 29 },
        strength: { value: 2, min: -4, max: 3 },
      });
    });

    it("with an art filter, as ExifTool reads it", () => {
      const profile = profileOf([{ tag: 0x0121, type: "u16", value: [6, 0, 0, 0] }]);
      expect(profile).toMatchObject({ kind: "art", filter: { id: 6, label: "Grainy Film" } });
    });

    it("with Highlight & Shadow on OM Workspace's ±14", () => {
      expect(developed()?.tone).toEqual({
        highlights: { value: 4, min: -14, max: 14 },
        shadows: { value: -4, min: -14, max: 14 },
        midtones: { value: 0, min: -14, max: 14 },
      });
    });

    describe("with white balance", () => {
      const whiteBalance = (overrides: Field[]) => developed(overrides)?.whiteBalance;
      const preset = (id: number): Field[] => [
        { tag: 0x0101, type: "u16", value: [3] },
        { tag: 0x0123, type: "u16", value: [id] },
      ];

      it("as a preset, with the camera's IDs", () => {
        expect(whiteBalance(preset(67))).toMatchObject({ mode: { id: 67, label: "Underwater" }, keepWarmColor: undefined });
        expect(whiteBalance(preset(0))).toMatchObject({ mode: { id: 0, label: "Auto" }, keepWarmColor: true });
        expect(whiteBalance(preset(1))).toMatchObject({ keepWarmColor: false });
      });

      it("with an auto temperature only for the Auto presets", () => {
        expect(whiteBalance(preset(0))?.temperature).toBe("auto");
        expect(whiteBalance(preset(1))?.temperature).toBe("auto");
        for (const id of [256, 67, 68]) expect(whiteBalance(preset(id))?.temperature, `preset ${id}`).toBeUndefined();
      });

      it("in Kelvin", () => {
        const wb = whiteBalance([
          { tag: 0x0101, type: "u16", value: [1] },
          { tag: 0x0102, type: "u16", value: [4000] },
        ]);
        expect(wb).toMatchObject({ mode: { id: 1, label: "Color Temperature" }, temperature: 4000 });
      });

      it("with a fine adjustment on the camera's ±7, widened past it, and marked unconfirmed", () => {
        const fineTune = (amber: number, green: number) =>
          whiteBalance([{ tag: 0x0103, type: "s16", value: [amber, green] }])?.fineTune;
        expect(fineTune(1, 1)?.amber).toMatchObject({ value: 1, min: -7, max: 7 });
        expect(fineTune(15, 15)?.green).toMatchObject({ value: 15, min: -15, max: 15 });
        expect(fineTune(-11, -4)).toMatchObject({ amber: { value: -11, min: -11, max: 11 }, green: { value: -4 } });
        expect(fineTune(1, 1)?.amber.unverified).toBe(true);
      });
    });

    it("with its color space and noise reduction, as ExifTool reads them", () => {
      const processing = developed([
        { tag: 0x0109, type: "u16", value: [1] },
        { tag: 0x010a, type: "u16", value: [2] },
      ])?.processing;
      expect(processing?.colorSpace).toEqual({ id: 1, label: "Adobe RGB" });
      expect(processing?.noiseReduction).toEqual(["Noise Filter"]);
      expect(processing?.gradation).toBeUndefined();
    });

    it("listing every RawDevelopment2 entry in its raw table, with ExifTool's names", () => {
      const raw = developed()?.raw ?? [];
      expect(raw.map((r) => r.tag)).toEqual(developedBlock().map((f) => f.tag).sort((a, b) => a - b));
      expect(raw.find((r) => r.tag === 0x010c)).toMatchObject({ name: "RawDevPictureMode", display: "2" });
      expect(raw.find((r) => r.tag === 0x0127)?.name).toBeUndefined();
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

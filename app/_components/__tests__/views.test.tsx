import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseJpeg, readPhotoMetadata } from "@/lib/exif";
import {
  buildMakerNote,
  buildOmJpeg,
  developedMode,
  sampleCameraSettings,
  sampleEquipment,
  sampleRawDevelopment2,
  withFields,
  type Field,
} from "@/lib/exif/__tests__/helpers/build-jpeg";
import { buildRecipe, type Recipe } from "@/lib/recipe";
import { SAMPLES_DIR, sampleFiles } from "@/lib/test-utils/samples";
import { FullView } from "../full-view";
import { LoadError, RecipeViewer, recipeToShow, SettingsSwitch } from "../recipe-viewer";
import { recipeText } from "../recipe-text";
import { editedNote, profileName, profileSections } from "../sections";
import { SimpleView } from "../simple-view";
import { DIMMED_TEXT } from "../simple/panel-column";
import { SCREEN_BACKGROUND, WHITE, contrast, hex, over, themeColor, type Rgb } from "./helpers/contrast";

/** The committed "Try a sample" photos. */
const PUBLIC_SAMPLES_DIR = path.join(import.meta.dirname, "..", "..", "..", "public", "samples");

function publicSampleRecipe(name: string): Recipe {
  const result = parseJpeg(new Uint8Array(readFileSync(path.join(PUBLIC_SAMPLES_DIR, name))));
  if (!result.ok) throw new Error(`${name}: ${result.error.message}`);
  return buildRecipe(result.metadata);
}

/** Markup as text: tags stripped and whitespace collapsed. */
function plain(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");
}

/** Rendered text with tags stripped and whitespace collapsed. */
function text(element: React.ReactElement): string {
  return plain(renderToStaticMarkup(element));
}

/**
 * The markup without the elements marked aria-hidden, or anything inside them: what a screen
 * reader can reach. React closes every element but the void ones, which end in "/>".
 */
function withoutHidden(html: string): string {
  const open: boolean[] = []; // for each element we're inside, whether it's hidden
  return html.replace(/<(\/?)[a-zA-Z][^>]*?(\/?)>|[^<]+/g, (token, closing: string, selfClosing: string) => {
    const inHidden = open.includes(true);
    if (!token.startsWith("<")) return inHidden ? "" : token;
    if (closing) return open.pop() || inHidden ? "" : token;
    const hides = /\saria-hidden="true"/.test(token);
    if (!selfClosing) open.push(hides);
    return inHidden || hides ? "" : token;
  });
}

/** What a screen reader reads, with whitespace collapsed. */
function spoken(element: React.ReactElement): string {
  return plain(withoutHidden(renderToStaticMarkup(element)));
}

/** Each heading as "level text", e.g. "3 White balance". */
function headings(element: React.ReactElement): string[] {
  const html = renderToStaticMarkup(element);
  return [...html.matchAll(/<h([1-6])[^>]*>(.*?)<\/h\1>/g)].map(([, level, inner]) => `${level} ${plain(inner).trim()}`);
}

function syntheticRecipe(overrides: Field[]): Recipe {
  const replaced = new Set(overrides.map((f) => f.tag));
  const cameraSettings = [...sampleCameraSettings.filter((f) => !replaced.has(f.tag)), ...overrides];
  const result = parseJpeg(buildOmJpeg({ cameraSettings }));
  if (!result.ok) throw new Error(result.error.message);
  return buildRecipe(result.metadata);
}

const mode = (id: number): Field => ({ tag: 0x0520, type: "u16", value: [id, 2] });

/**
 * An export OM Workspace 2.5W developed in Vivid (saturation +1, contrast +2, sharpness −1) from a
 * shot the camera recorded as Color Profile 1, with some of its RawDevelopment2 tags replaced.
 */
function omWorkspaceExport(overrides: Field[] = []): Recipe {
  const vivid: Field[] = [
    developedMode(1),
    { tag: 0x0105, type: "s16", value: [2, -2, 2] },
    { tag: 0x0106, type: "s16", value: [-1, -2, 2] },
    { tag: 0x0107, type: "s16", value: [1, -2, 2] },
  ];
  const rawDevelopment2 = withFields(withFields(sampleRawDevelopment2, vivid), overrides);
  const result = parseJpeg(buildOmJpeg({ software: "OM Workspace 2.5W", rawDevelopment2 }));
  if (!result.ok) throw new Error(result.error.message);
  return buildRecipe(result.metadata);
}

/** Picture mode 17 with an art filter set (Grainy Film II). Without one, 17 is Color Profile 4. */
const art: Field[] = [mode(17), { tag: 0x0529, type: "u16", value: [19, 0, 0, 0] }];

/** An E-1 shot: no picture mode, its own settings, saturation CS2 and color mode CM1. */
function e1Recipe(): Recipe {
  const cameraSettings: Field[] = [
    { tag: 0x0500, type: "u16", value: [0] },
    { tag: 0x0503, type: "s16", value: [0, -2, 2] },
    { tag: 0x0504, type: "u16", value: [1] },
    { tag: 0x0505, type: "s16", value: [1, -2, 2] },
    { tag: 0x0506, type: "s16", value: [-3, -3, 3] },
  ];
  const result = parseJpeg(buildOmJpeg({ header: "OLYMP", subIfdAs: "embedded", model: "E-1", cameraSettings }));
  if (!result.ok) throw new Error(result.error.message);
  return buildRecipe(result.metadata);
}

/**
 * A shot with an "OLYMP" maker note of only main-IFD tags and no CameraSettings block, as the E-10,
 * E-20 and most older compacts write it. Quality (0x0201) and then `main`.
 */
function mainNoteRecipe(model: string, ...main: Field[]): Recipe {
  const makerNote = buildMakerNote("OLYMP", [{ tag: 0x0201, type: "u16", value: [2] }, ...main], false);
  const result = parseJpeg(buildOmJpeg({ header: "OLYMP", le: false, model, makerNote }));
  if (!result.ok) throw new Error(result.error.message);
  return buildRecipe(result.metadata);
}

/** An E-10 shot that records nothing else: no picture mode, settings or white balance. */
const e10Recipe = () => mainNoteRecipe("E-10");

/** Main maker-note settings: Contrast (0 High, 1 Normal, 2 Low) and Sharpness (0 Normal, 1 Hard, 2 Soft). */
const mainContrast = (id: number): Field => ({ tag: 0x1029, type: "u16", value: [id] });
const mainSharpness = (id: number): Field => ({ tag: 0x100f, type: "u16", value: [id] });
/** WBMode: the kind (1 Auto, 2 preset, 3 One-touch) and which one ("2 7" is 6500K). */
const wbMode = (kind: number, which: number): Field => ({ tag: 0x1015, type: "u16", value: [kind, which] });

/**
 * A shot from a camera that keeps its settings in DataDump, with no CameraSettings: a DataDump of
 * `length` bytes with `bytes` from `offset` on, and EXIF's levels as exifLevelsRecipe has them.
 */
function dataDumpRecipe(model: string, [length, offset, ...bytes]: number[], levels: number[]): Recipe {
  const dump = new Uint8Array(length);
  dump.set(bytes, offset);
  return exifLevelsRecipe(model, levels, [{ tag: 0x0f00, type: "undefined", value: dump }]);
}

/**
 * A shot from an older compact with no CameraSettings: EXIF's Contrast, Saturation and Sharpness
 * (0 Normal, 1 Low or Soft, 2 High or Hard), and these main maker-note fields.
 */
function exifLevelsRecipe(
  model: string,
  [contrast, saturation, sharpness]: number[],
  mainFields: Field[] = [],
): Recipe {
  const result = parseJpeg(
    buildOmJpeg({
      header: "OLYMP",
      subIfdAs: "embedded",
      model,
      cameraSettings: null,
      equipment: null,
      mainFields,
      exifFields: [
        { tag: 0xa408, type: "u16", value: [contrast] },
        { tag: 0xa409, type: "u16", value: [saturation] },
        { tag: 0xa40a, type: "u16", value: [sharpness] },
      ],
    }),
  );
  if (!result.ok) throw new Error(result.error.message);
  return buildRecipe(result.metadata);
}

/** A Color Profile 1 shot with ImageProcessing's AspectRatio set to `values`: "2 2" is 3:2. */
function aspectRecipe(values: number[]): Recipe {
  const result = parseJpeg(buildOmJpeg({ imageProcessing: [{ tag: 0x1112, type: "u8", value: values }] }));
  if (!result.ok) throw new Error(result.error.message);
  return buildRecipe(result.metadata);
}

/** The settings for a picture mode ID, or "art" for an art-filter photo. */
const modeSettings = (id: number | "art"): Field[] => (id === "art" ? art : [mode(id)]);

describe("SimpleView", () => {
  it("shows a Color Profile as a hue wheel beside its sliders", () => {
    const recipe = syntheticRecipe([mode(9)]);
    const html = renderToStaticMarkup(<SimpleView recipe={recipe} />);
    const t = text(<SimpleView recipe={recipe} />);
    expect(t).toContain("Picture mode Color Profile 1");
    // Every hue's value around the wheel, clockwise in the camera's order from Yellow.
    expect(t).toContain("+4 +4 +4 +4 0 −1 +1 +4 +4 +4 +4 +1"); // signed, as the camera prints them
    // Screen-reader list of every hue with its range.
    expect(t).toMatch(/Yellow \+4 \(−5 to \+5\)/);
    expect(t).toMatch(/Violet −1 \(−5 to \+5\)/);
    // The settings screen: each setting's name and its value as the camera prints it, with its
    // range for screen readers.
    expect(t).toMatch(
      /Settings Shading Effect −3 \(−5 to \+5\) Sharpness −1 \(−2 to \+2\) Contrast −2 \(−2 to \+2\) Exposure Comp −0\.7 \(−5 to \+5\)/,
    );
    expect(t).not.toContain("unverified");
    expect(text(<FullView recipe={recipe} />)).not.toContain("Unverified");
    // Tone curve: "Sh −4  Mid ±0  Hi +4" across the top of the screen, as on the camera; two curves.
    expect(t).toMatch(/Highlight & Shadow Sh −4 .*Mid ±0 .*Hi \+4 .*Shadows −4 \(−7 to \+7\) Midtones 0 \(−7 to \+7\) Highlights \+4 \(−7 to \+7\)/);
    expect(html.match(/<path d="M36 260Q/g)).toHaveLength(2);
    expect(t).not.toMatch(/Highlights: \+4 \(/); // not a slider row
    // White balance before the settings: mode, then the fine-tune (A+2 G+2 in the fixture).
    expect(t).toMatch(
      /White balance Auto \(Keep Warm Color On\) A2\.G2 fine-tune amber 2, green 2 \(−7 to \+7 each\) Keep Warm Color On G M B A Settings Shading Effect/,
    );
    expect(html).toContain('<circle cx="158" cy="92" r="3"'); // 2 steps of 9 right and up from 140, 110
    // A colored side of the outline and a dot per hue, with the hue's name on hover.
    // Each side of the outline blends from its hue to the next; the wheel inside is one conic
    // gradient through all 12 hues, Yellow at the top, clipped to the outline.
    expect(html.match(/<polygon points="[^"]*" fill="url\(#[^"]*-side-\d+\)"/g)).toHaveLength(12);
    expect(html).toContain('<stop offset="0" stop-color="#fbe405"></stop><stop offset="1" stop-color="#ffa839"></stop>');
    expect(html).toContain("conic-gradient(#fbe405 0deg, #ffa839 30deg, #fa5f29 60deg");
    expect(html).toContain("#fbe405 360deg)");
    expect(html).toContain("clip-path:polygon(50% 0%,"); // the top corner
    expect(html.match(/<circle cx="[^"]*" cy="[^"]*" r="5.5"/g)).toHaveLength(12);
    expect(html).toContain("<title>Violet: −1</title>");
  });

  it("ends the Settings screen with the image aspect, in Full details and as text too", () => {
    const recipe = aspectRecipe([2, 2]);
    expect(text(<SimpleView recipe={recipe} />)).toMatch(/Exposure Comp −0\.7 \(−5 to \+5\) Image Aspect 3:2 Copy as text/);
    expect(text(<FullView recipe={recipe} />)).toContain("Aspect ratio 3:2");
    expect(recipeText(recipe)).toMatch(/\nExposure Compensation: -0\.7\nImage Aspect: 3:2$/);
    // On every picture mode's Settings screen, Art and modes it doesn't know included.
    for (const id of [12, 7, 5, 256, "art", 99] as const) {
      const imageProcessing: Field[] = [{ tag: 0x1112, type: "u8", value: [2, 2] }];
      const result = parseJpeg(buildOmJpeg({ cameraSettings: withFields(sampleCameraSettings, modeSettings(id)), imageProcessing }));
      if (!result.ok) throw new Error(result.error.message);
      const simple = text(<SimpleView recipe={buildRecipe(result.metadata)} />);
      expect(simple, `mode ${id}`).toContain("Exposure Comp −0.7 (−5 to +5) Image Aspect 3:2 ");
    }
    // ExifTool's "6:6", which the PEN's and OM-3's manuals call 1:1.
    const square = aspectRecipe([4, 4]);
    expect(text(<SimpleView recipe={square} />)).toContain("Image Aspect 1:1");
    expect(text(<FullView recipe={square} />)).toContain("Aspect ratio 1:1");
    expect(recipeText(square)).toMatch(/\nImage Aspect: 1:1$/);
    // Left out where it isn't recorded: OM Workspace's exports write 0 0, and older bodies have none.
    for (const unrecorded of [aspectRecipe([0, 0]), syntheticRecipe([]), e1Recipe()]) {
      expect(text(<SimpleView recipe={unrecorded} />)).not.toContain("Image Aspect");
      expect(text(<FullView recipe={unrecorded} />)).not.toContain("Aspect ratio");
      expect(recipeText(unrecorded)).not.toContain("Image Aspect");
    }
  });

  it("ends with the Copy as text button, which Full details doesn't have", () => {
    const recipe = syntheticRecipe([mode(9)]);
    for (const id of [9, 12, 7, 5, 256, "art", 99] as const) {
      const simple = renderToStaticMarkup(<SimpleView recipe={syntheticRecipe(modeSettings(id))} />);
      expect(simple, `mode ${id}`).toMatch(/>Copy as text<\/button><p role="status" class="sr-only"><\/p><\/div><\/div>$/);
    }
    expect(text(<FullView recipe={recipe} />)).not.toContain("Copy as text");
  });

  it("marks each setting's value on its scale, lit out from 0", () => {
    const recipe = syntheticRecipe([mode(9)]);
    const html = renderToStaticMarkup(<SimpleView recipe={recipe} />);
    const marker = (left: string) => `ring-[length:calc(var(--spacing)/2)] ring-screen" style="left:${left}"`;
    // Contrast −2 on −2..+2: the marker at the left end, lit from there to 0 in the middle.
    expect(html).toContain(marker("0%"));
    expect(html).toContain('style="left:0%;width:50%"');
    // Sharpness −1: a quarter along. Shading −3 on −5..+5: a fifth along, lit to the middle.
    expect(html).toContain(marker("25%"));
    expect(html).toContain('style="left:20%;width:30%"');
    // Exposure −0.7 on −5..+5: 43% along, lit from there to the middle.
    expect(html).toContain(marker("43%"));
    expect(html).toContain('style="left:43%;width:7%"');
    // A tick per step, the one at 0 taller: 11 on −5..+5, 5 on −2..+2.
    expect(html.match(/h-2\.5 bg-white\/60/g)).toHaveLength(4);
    expect(html.match(/w-px -translate-x-1\/2 -translate-y-1\/2 h-1\.5/g)).toHaveLength(10 + 4 + 4 + 10);
  });

  it("shows a Monochrome Profile as a filter wheel beside its sliders", () => {
    // The fixture: no filter (level 2 stored anyway), grain High, shading −3, toning Normal.
    const recipe = syntheticRecipe([mode(12)]);
    const html = renderToStaticMarkup(<SimpleView recipe={recipe} />);
    const t = text(<SimpleView recipe={recipe} />);
    expect(t).toContain("Picture mode Monochrome Profile 1");
    // No filter: said so in the corner, no level, every side dimmed and no pointer or glow.
    expect(t).toContain("Color filter No Filter No Filter Yellow");
    expect(t).not.toContain("Level");
    expect(html.match(/fill-opacity="0.35"/g)).toHaveLength(8);
    expect(html).not.toMatch(/<line x1="0" y1="0" [^>]*stroke-width="2"/);
    expect(html).not.toContain("-glow");
    // On a camera-style screen, every filter's name around the wheel.
    expect(html).toContain('class="block w-full tabular-nums rounded-xl bg-screen');
    expect(t).toContain("No Filter Yellow Orange Red Magenta Blue Cyan Green Yellow-green Highlight");
    // Tone curve and white balance as in Color Profile.
    expect(t).toMatch(/Highlight & Shadow Sh −4/);
    expect(t).toContain("White balance Auto (Keep Warm Color On) A2.G2");
    // Settings and toning, each with its choices for screen readers.
    expect(t).toMatch(
      /Settings Shading Effect −3 \(−5 to \+5\) Film Grain High \(Off, Low, Medium, High\) Toning Normal \(Normal, Sepia, Blue, Purple, Green\) Sharpness −1 \(−2 to \+2\) Contrast −2 \(−2 to \+2\) Exposure Comp −0\.7/,
    );
    // Grain High: the right end, lit all the way from Off (a range from 0 is lit from its start).
    expect(html).toContain('ring-[length:calc(var(--spacing)/2)] ring-screen" style="left:100%"');
    expect(html).toContain('style="left:0%;width:100%"');
    expect(html).toContain('title="Normal" class="size-3 rounded-full ring-[length:calc(var(--spacing)/2)] ring-white');
    // The Full view still lists the stored strength.
    expect(text(<FullView recipe={recipe} />)).toContain("Filter strength");
  });

  it("points the filter wheel at the filter in use, out to its level", () => {
    const red = syntheticRecipe([
      mode(12),
      { tag: 0x0537, type: "s16", value: [3, 0, 8, 3, 0, 3] },
      { tag: 0x053b, type: "s16", value: [2] },
    ]);
    const html = renderToStaticMarkup(<SimpleView recipe={red} />);
    const t = text(<SimpleView recipe={red} />);
    expect(t).toContain("Color filter Red, level 3 (0 to 3) Level 3");
    // Red is third clockwise from the top (90°); level 3 of 3 reaches the outer ring (66).
    expect(html).toContain('<line x1="0" y1="0" x2="66" y2="0" stroke="white" stroke-width="2"');
    expect(html).toContain('<circle cx="66" cy="0" r="5.5" fill="#eb3062"');
    expect(html).toContain('fill="#eb3062" fill-opacity="1"');
    expect(html.match(/fill-opacity="0.35"/g)).toHaveLength(7);
    expect(html).toContain("<title>Red filter, level 3</title>");
    // Red's wedge of the face glows red, brightest at the edge.
    expect(html).toContain('<stop offset="1" stop-color="#eb3062" stop-opacity="0.4">');
    expect(html).toMatch(/<polygon points="0,0 [^"]*" fill="url\(#[^"]*-glow\)"/);
    // A ring per level (1–3), each an octagon like the outline.
    expect(html.match(/<polygon points="(?:[^ "]+ ){7}[^ "]+" stroke-opacity="0.28"/g)).toHaveLength(3);
    expect(t).toContain("Toning Sepia");
    expect(html).toContain('title="Sepia" class="size-3 rounded-full ring-[length:calc(var(--spacing)/2)] ring-white');
    expect(html).toContain('title="Normal" class="size-3 rounded-full opacity-55');
  });

  it("shows the tone curve for other modes, but not for Art", () => {
    const mono = renderToStaticMarkup(<SimpleView recipe={syntheticRecipe([mode(12)])} />);
    expect(mono).toContain("Highlight &amp; Shadow");
    expect(mono.match(/<path d="M36 260Q/g)).toHaveLength(2);
    expect(mono).not.toContain("<table");
    const artFilter = renderToStaticMarkup(<SimpleView recipe={syntheticRecipe(art)} />);
    expect(artFilter).not.toContain("Highlight &amp; Shadow");
  });

  it("shows white balance in every mode, Art included", () => {
    for (const id of [5, 12, 13, "art", 99] as const) {
      expect(text(<SimpleView recipe={syntheticRecipe(modeSettings(id))} />), `mode ${id}`).toContain(
        "White balance Auto (Keep Warm Color On) A2.G2",
      );
    }
    const custom = syntheticRecipe([
      mode(12),
      { tag: 0x0500, type: "u16", value: [512] },
      { tag: 0x0501, type: "u16", value: [5800] },
      { tag: 0x0502, type: "s16", value: [-3, -1] },
    ]);
    expect(text(<SimpleView recipe={custom} />)).toContain("White balance Custom WB 1 (5800K) B3.M1");
    // The tabs toward the shift are white, B and M here; the others are greyed out.
    const html = renderToStaticMarkup(<SimpleView recipe={custom} />);
    const tab = (letter: string) => html.match(new RegExp(`<g><rect [^>]*></rect><text [^>]*>${letter}</text></g>`))![0];
    expect(tab("B")).toContain('fill="none" stroke="white" stroke-opacity="1"');
    expect(tab("M")).toContain('fill="none" stroke="white" stroke-opacity="1"');
    expect(tab("A")).toContain('fill="none" stroke="white" stroke-opacity="0.3"');
    expect(tab("G")).toContain('fill="none" stroke="white" stroke-opacity="0.3"');
    // Each edge of the box is one solid color, not a gradient.
    expect(html).not.toContain("linearGradient");
    for (const color of ["#3a66ed", "#d227b0"]) expect(html).toMatch(new RegExp(`<polygon points="[^"]*" fill="${color}"`));
  });

  it("shows the shallow underwater white balance by its whole name", () => {
    const shallow = syntheticRecipe([mode(12), { tag: 0x0500, type: "u16", value: [68] }]);
    expect(text(<SimpleView recipe={shallow} />)).toContain("White balance Underwater: Shallow A2.G2");
  });

  it("puts white balance first in Settings when the shot has no two-value fine-tune to draw", () => {
    const recipe = syntheticRecipe([mode(12), { tag: 0x0500, type: "u16", value: [1] }, { tag: 0x0502, type: "s16", value: [3] }]);
    const html = renderToStaticMarkup(<SimpleView recipe={recipe} />);
    expect(text(<SimpleView recipe={recipe} />)).toContain("Settings White Balance Auto (Keep Warm Color Off) Shading Effect");
    expect(headings(<SimpleView recipe={recipe} />)).not.toContain("3 White balance");
    expect(html).not.toContain("fine-tune");
    expect(html).not.toMatch(/>G</);
  });

  it("explains an unrecognized picture mode", () => {
    const t = text(<SimpleView recipe={syntheticRecipe([mode(99)])} />);
    expect(t).toContain("Unknown (99)");
    expect(t).toContain("isn't recognized");
  });

  it("says a camera without picture modes doesn't record one, and lists its main maker note in Full details", () => {
    const recipe = e10Recipe();
    const t = text(<SimpleView recipe={recipe} />);
    expect(t).toMatch(
      /^ Picture mode Not recorded This camera doesn't record a picture mode\. Switch to Full details to see every value the camera recorded\. Settings Exposure Comp/,
    );
    expect(t).not.toContain("isn't recognized");
    const full = text(<FullView recipe={recipe} />);
    expect(full).toContain("Picture mode Mode Not recorded");
    expect(full).not.toContain("White balance"); // not even "Color temperature Auto"
    expect(full).toContain("All maker-note values (1) Every entry in the camera's main maker-note block, as stored.");
    expect(full).toContain("0x0201 Quality int16u 2");
  });

  it("shows the E-10's contrast, sharpness and white balance by name, in Full details and as text too", () => {
    const recipe = mainNoteRecipe("E-10", mainContrast(0), mainSharpness(2), wbMode(2, 7));
    const t = text(<SimpleView recipe={recipe} />);
    expect(t).toContain("Picture settings This camera has no picture modes.");
    expect(t).toContain("Settings White Balance 6500K Sharpness Soft Contrast High Exposure Comp");
    const full = text(<FullView recipe={recipe} />);
    expect(full).toContain("Picture settings Contrast High Sharpness Soft");
    expect(full).toContain("White balance Mode 6500K Color temperature 6500 K Exposure");
    expect(recipeText(recipe).split("\n").slice(1)).toEqual([
      "Contrast: High",
      "Sharpness: Soft",
      "White Balance: 6500K",
      "Exposure Compensation: -0.7",
    ]);
  });

  it("gives an older camera's white balance a color temperature only when a preset sets one", () => {
    // Without CameraSettings there's no temperature tag, so One-touch and Auto have none to show.
    for (const [kind, which, mode] of [[3, 0, "One-touch"], [1, 0, "Auto"]] as const) {
      const full = text(<FullView recipe={mainNoteRecipe("E-10", mainContrast(1), wbMode(kind, which))} />);
      expect(full).toContain(`White balance Mode ${mode} Exposure`);
    }
  });

  it("shows black and white mode when it's on, in Full details and as text too", () => {
    const recipe = mainNoteRecipe("E-10", { tag: 0x0203, type: "u16", value: [1] }, mainContrast(1));
    expect(text(<SimpleView recipe={recipe} />)).toContain("Settings Black & White On Contrast Normal");
    expect(text(<FullView recipe={recipe} />)).toContain("Picture settings Black & white On Contrast Normal");
    expect(recipeText(recipe)).toContain("\nBlack & White: On\nContrast: Normal\n");
  });

  it("shows the C-5050Z's contrast step and the steps EXIF's levels cover for the rest, everywhere", () => {
    // Contrast −3 in DataDump (91 − 4 × 3); EXIF says Low, High and Soft.
    const recipe = dataDumpRecipe("C5050Z", [254, 0x0b1, 79], [1, 2, 1]);
    const t = text(<SimpleView recipe={recipe} />);
    expect(t).toContain("Picture settings This camera has no picture modes.");
    expect(t).toMatch(/Settings Saturation \+1 to \+5 Sharpness −5 to −1 Contrast −3 \(−5 to \+5\) Exposure Comp/);
    expect(t).not.toContain("unverified");
    expect(text(<FullView recipe={recipe} />)).toContain(
      "Picture settings Saturation +1 to +5 Contrast −3 (−5 to +5) Sharpness −5 to −1 Exposure",
    );
    expect(recipeText(recipe).split("\n").slice(1)).toEqual([
      "Saturation: +1 to +5",
      "Contrast: -3",
      "Sharpness: -5 to -1",
      "Exposure Compensation: -0.7",
    ]);
  });

  it("marks the C-8080WZ's sharpness step unverified, in Full details too", () => {
    // Sharpness −5 in DataDump (10 − 5, a big-endian u16); EXIF says Normal, Low and Soft.
    const recipe = dataDumpRecipe("C8080WZ", [494, 0x0a4, 0, 5], [0, 1, 1]);
    const t = text(<SimpleView recipe={recipe} />);
    expect(t).toMatch(/Saturation −5 to −1 Sharpness \* \(unverified\) −5 \(−5 to \+5\) Contrast ±0 Exposure Comp/);
    expect(t).toContain("* Read from the photo, but not confirmed yet");
    expect(text(<FullView recipe={recipe} />)).toContain(
      "Picture settings Saturation −5 to −1 Contrast ±0 Sharpness −5 (−5 to +5) Read from the photo, but not confirmed yet",
    );
    expect(recipeText(recipe).split("\n").slice(1, 4)).toEqual([
      "Saturation: -5 to -1",
      "Contrast: 0",
      "Sharpness: -5",
    ]);
  });

  it("shows +4 to +5 where the C-770UZ's contrast is clipped past +3, everywhere", () => {
    // Contrast +5 reads 106 in DataDump, just past +3's 105; EXIF says High, Normal and Normal.
    const recipe = dataDumpRecipe("C770UZ", [494, 0x09d, 106], [2, 0, 0]);
    expect(text(<SimpleView recipe={recipe} />)).toMatch(/Saturation ±0 Sharpness ±0 Contrast \+4 to \+5 Exposure Comp/);
    expect(text(<FullView recipe={recipe} />)).toContain(
      "Picture settings Saturation ±0 Contrast +4 to +5 Sharpness ±0 Exposure",
    );
    expect(recipeText(recipe).split("\n").slice(1, 4)).toEqual([
      "Saturation: 0",
      "Contrast: +4 to +5",
      "Sharpness: 0",
    ]);
    // Up to +3, its step.
    const plus3 = dataDumpRecipe("C770UZ", [494, 0x09d, 105], [2, 0, 0]);
    expect(text(<SimpleView recipe={plus3} />)).toContain("Contrast +3 (−5 to +5)");
  });

  it("shows the steps EXIF's levels cover on a compact that can change these settings, everywhere", () => {
    // The C-760UZ's sharpness set below 0; EXIF says Normal, Normal and Soft.
    const recipe = exifLevelsRecipe("C760UZ", [0, 0, 1]);
    const t = text(<SimpleView recipe={recipe} />);
    expect(t).toContain("Picture settings This camera has no picture modes.");
    expect(t).toMatch(/Settings Saturation ±0 Sharpness −5 to −1 Contrast ±0 Exposure Comp/);
    expect(text(<FullView recipe={recipe} />)).toContain(
      "Picture settings Saturation ±0 Contrast ±0 Sharpness −5 to −1 Exposure",
    );
    expect(recipeText(recipe).split("\n").slice(1, 4)).toEqual([
      "Saturation: 0",
      "Contrast: 0",
      "Sharpness: -5 to -1",
    ]);
    // One that can't change them writes the same EXIF tags, as Normal on every shot.
    const fe190 = exifLevelsRecipe("FE190/X750", [0, 0, 0]);
    expect(text(<SimpleView recipe={fe190} />)).toContain("Picture mode Not recorded");
    expect(text(<FullView recipe={fe190} />)).not.toContain("Sharpness");
    expect(recipeText(fe190)).not.toContain("Sharpness");
  });

  it("keeps an older compact's scene mode and one-touch white balance to Full details", () => {
    const portrait: Field = { tag: 0x0403, type: "u16", value: [4] };
    const oneTouchOn: Field = { tag: 0x0302, type: "u16", value: [1] };
    const recipe = mainNoteRecipe("FE-120", portrait, oneTouchOn);
    const t = text(<SimpleView recipe={recipe} />);
    expect(t).toContain("Picture mode Not recorded");
    expect(t).not.toMatch(/Portrait|One-touch/);
    const full = text(<FullView recipe={recipe} />);
    expect(full).toContain("White balance One-touch WB On Exposure Scene mode Portrait Shutter speed");
    expect(recipeText(recipe)).not.toMatch(/Portrait|One-touch/);
  });

  it("keeps a newer body's scene mode to Full details, and leaves out Standard", () => {
    const scene = (id: number): Field => ({ tag: 0x0509, type: "u16", value: [id] });
    const recipe = syntheticRecipe([mode(2), scene(49)]);
    expect(text(<SimpleView recipe={recipe} />)).not.toContain("Snapshot");
    expect(text(<FullView recipe={recipe} />)).toContain("Exposure Scene mode Underwater Snapshot Shutter speed");
    expect(recipeText(recipe)).not.toContain("Snapshot");
    expect(text(<FullView recipe={syntheticRecipe([mode(2), scene(0)])} />)).not.toContain("Scene mode");
  });

  it("shows Color Creator as a hue ring, pointing at the hue out to its saturation", () => {
    const recipe = syntheticRecipe([mode(7), { tag: 0x0532, type: "s16", value: [12, 0, 29, 2, -4, 3] }]);
    const html = renderToStaticMarkup(<SimpleView recipe={recipe} />);
    const t = text(<SimpleView recipe={recipe} />);
    expect(t).toContain("Picture mode Color Creator");
    // For screen readers, then across the top of the screen as on the tone screen.
    expect(t).toContain("Color Creator Hue * (unverified) 12 (0 to 29) Saturation +2 (−4 to +3) Hue * 12 Saturation +2");
    // A screen reader hears "unverified", not the asterisk.
    expect(spoken(<SimpleView recipe={recipe} />)).toContain("Color Creator Hue (unverified) 12 (0 to 29) Saturation +2 (−4 to +3) Highlight");
    // 30 colored steps (and the white balance box's 4 edges); step 12 is 144° clockwise, saturation +2 of −4..+3 is 6/7 of the way
    // from the inner ring (18.4) to just inside the outline (80): 71.2.
    expect(html.match(/<polygon points="[^"]*" fill="#[0-9a-f]{6}"/g)).toHaveLength(34);
    expect(html).toContain('<line x1="0" y1="0" x2="41.85" y2="57.6"');
    expect(html).toContain('<circle cx="41.85" cy="57.6" r="5.5" fill="#9c39dd"'); // between Magenta and Violet
    expect(html).toContain("<title>Hue 12, saturation +2</title>");
    // The face is the hue wheel's color wheel, clipped to the 30-sided ring, dimmed outside the
    // wedge toward step 12.
    expect(html).toContain("conic-gradient(#fbe405 0deg, #ffa839 30deg");
    expect(html).toMatch(/clip-path:polygon\((?:[^,)]+, ){29}[^,)]+\)/);
    expect(html).toMatch(/<path d="M[^"]*Z M0,0 [^"]*Z" fill="black" fill-opacity="0.5" fill-rule="evenodd"/);
    expect(t).toMatch(/Highlight & Shadow Sh −4/);
    expect(t).toMatch(/A2\.G2 .* Settings Sharpness −1 \(−2 to \+2\) Contrast −2 \(−2 to \+2\) Exposure Comp −0\.7/);
    expect(t).toContain("* Read from the photo, but not confirmed yet");
    expect(t).not.toContain("which color");
  });

  it("shows i-Enhance's effect and the standard modes' sliders", () => {
    const enhance = syntheticRecipe([mode(5), { tag: 0x052d, type: "s16", value: [1, -1, 1] }]);
    const t = text(<SimpleView recipe={enhance} />);
    expect(t).toContain("Picture mode i-Enhance");
    expect(t).toMatch(/Highlight & Shadow Sh −4/);
    expect(t).toMatch(
      /A2\.G2 .* Settings Effect High \(Low, Standard, High\) Saturation ±0 \(−2 to \+2\) Sharpness −1 \(−2 to \+2\) Contrast −2 \(−2 to \+2\) Gradation Normal \(Low Key, Normal, High Key\) Exposure Comp −0\.7/,
    );
    const html = renderToStaticMarkup(<SimpleView recipe={enhance} />);
    expect(html).toContain('ring-[length:calc(var(--spacing)/2)] ring-screen" style="left:100%"'); // effect High: the right end
    expect(html).not.toContain("<table");

    const vivid = text(<SimpleView recipe={syntheticRecipe([mode(1)])} />);
    expect(vivid).toContain("Picture mode Vivid");
    expect(vivid).not.toContain("Effect");
    expect(vivid).toContain("Settings Saturation ±0");
  });

  it("marks a gradation the camera flagged as auto-overridden", () => {
    const flagged = <SimpleView recipe={syntheticRecipe([mode(2), { tag: 0x050f, type: "s16", value: [1, -1, 1, 1] }])} />;
    const t = text(flagged);
    expect(t).toContain("Gradation * (unverified) High Key");
    // One generic note under the panels: why it's unverified is in the code, not on the page.
    expect(t).toContain("* Read from the photo, but not confirmed yet");
    expect(t).not.toContain("Auto-Override");
    // A screen reader hears "unverified", not the asterisk, in the row and in the note under it.
    const heard = spoken(flagged);
    expect(heard).toContain("Gradation (unverified) High Key (Low Key, Normal, High Key)");
    expect(heard).toContain("Read from the photo, but not confirmed yet");
    expect(heard).not.toContain("*");
    const plain = text(<SimpleView recipe={syntheticRecipe([mode(2)])} />);
    expect(plain).not.toContain("unverified");
    expect(plain).not.toContain("Read from the photo, but not confirmed yet");
  });

  it("shows the Monochrome mode's color filter and toning as swatches", () => {
    const recipe = syntheticRecipe([
      mode(256),
      { tag: 0x0525, type: "s16", value: [4] },
      { tag: 0x0526, type: "s16", value: [2] },
    ]);
    const html = renderToStaticMarkup(<SimpleView recipe={recipe} />);
    const t = text(<SimpleView recipe={recipe} />);
    // The manual's name, in both views; ExifTool calls this mode "Monotone".
    expect(recipe.profile.mode.label).toBe("Monotone");
    expect(t).toContain("Picture mode Monochrome Highlight");
    expect(text(<FullView recipe={recipe} />)).toContain("Picture mode Mode Monochrome");
    expect(t).toMatch(
      /Settings Color Filter Red \(None, Yellow, Orange, Red, Green\) Toning Sepia \(Normal, Sepia, Blue, Purple, Green\) Sharpness −1 .* Contrast −2 .* Gradation Normal .* Exposure Comp/,
    );
    expect(html).toContain(
      'title="Red" class="size-3 rounded-full ring-[length:calc(var(--spacing)/2)] ring-white ring-offset-[length:calc(var(--spacing)/2)] ring-offset-screen" style="background-color:#eb3062"',
    );
    expect(html).toContain('title="Sepia" class="size-3 rounded-full ring-[length:');
    // Not recorded (ExifTool's "n/a"): no rows.
    const none = text(<SimpleView recipe={syntheticRecipe([mode(256)])} />);
    expect(none).not.toContain("Color Filter");
    expect(none).not.toContain("Toning");
  });

  it("shows a camera without picture modes as its picture settings, with the E-1's step names", () => {
    const recipe = e1Recipe();
    const t = text(<SimpleView recipe={recipe} />);
    // A heading of its own, with no "Picture mode" over it, as the camera has none.
    expect(t).toMatch(/^ Picture settings This camera has no picture modes\. Settings/);
    expect(t).not.toContain("Picture mode");
    // No fine-tune to draw, so white balance is a row in Settings rather than a screen of its own.
    expect(headings(<SimpleView recipe={recipe} />)).toEqual(["2 Picture settings", "3 Settings"]);
    // Its settings in the standard modes' order, and plain Auto: these cameras predate Keep Warm Color.
    expect(t).toMatch(
      /Settings White Balance Auto Saturation CS2 \(CS0, CS1, CS2, CS3, CS4\) Modified Saturation CM1 \(Red Enhance\) Sharpness −3 \(−3 to \+3\) Contrast \+1 \(−2 to \+2\) Exposure Comp/,
    );
    expect(t).not.toContain("Keep Warm Color");

    const full = text(<FullView recipe={recipe} />);
    expect(full).toMatch(
      /^ Picture settings Saturation CS2 \(CS0 to CS4\) Modified saturation CM1 \(Red Enhance\) Contrast \+1 \(−2 to \+2\) Sharpness −3 \(−3 to \+3\) White balance/,
    );
    // The same settings aren't repeated as Processing's "−5 to +5 copy" rows, which they aren't.
    expect(full).not.toContain("copy");
  });

  it("shows an art filter and its effect", () => {
    const effect = new Array(20).fill(0);
    effect[4] = 0x8030;
    const recipe = syntheticRecipe([
      mode(17),
      { tag: 0x0529, type: "u16", value: [19, 0, 0, 0] },
      { tag: 0x052f, type: "u16", value: effect },
    ]);
    const t = text(<SimpleView recipe={recipe} />);
    expect(t).toMatch(/A2\.G2 .* Settings Art Filter Grainy Film II Effect Frame Exposure Comp −0\.7/);
    expect(t).not.toContain("Sharpness");
    const noEffect = syntheticRecipe([mode(17), { tag: 0x0529, type: "u16", value: [19, 0, 0, 0] }, { tag: 0x052f, type: "u16", value: new Array(20).fill(0) }]);
    expect(text(<SimpleView recipe={noEffect} />)).toContain("Effect Off");
  });

  it("shows an art filter stored with Natural as Art Mode, not Natural", () => {
    // The E-M10 Mark IV stores Natural with its art filters.
    const recipe = syntheticRecipe([mode(2), { tag: 0x0529, type: "u16", value: [6, 1280, 0, 0] }]);
    const simple = <SimpleView recipe={recipe} />;
    expect(headings(simple)[0]).toBe("2 Art Mode");
    expect(text(simple)).toContain("Art Filter Grainy Film");
    expect(renderToStaticMarkup(simple)).not.toContain("Highlight &amp; Shadow");
    expect(text(<FullView recipe={recipe} />)).toMatch(/Mode Art Mode .*Filter Grainy Film/);
  });

  it("puts screens two to a row on phones (one below 360px), each scaled to its own column, with larger text on narrow ones", () => {
    for (const id of [9, 7, 12, "art", 99] as const) {
      const html = renderToStaticMarkup(<SimpleView recipe={syntheticRecipe(modeSettings(id))} />);
      expect(html, `mode ${id}`).toContain(
        'class="grid grid-cols-1 items-start gap-6 min-[22.5rem]:grid-cols-2 min-[22.5rem]:gap-3 ' +
          'sm:flex sm:flex-wrap sm:gap-6 min-[22.5rem]:max-[30rem]:[--screen-text-boost:1.25]"',
      );
      const columns = html.match(/class="@container flex w-full max-w-70/g) ?? [];
      const screens = html.match(/rounded-xl bg-screen screen-scale/g) ?? [];
      expect(screens.length, `mode ${id}`).toBeGreaterThan(0);
      expect(screens.length, `mode ${id}`).toBe(columns.length);
    }
  });

  it("draws every picture mode as panels, with no plain tables left", () => {
    for (const id of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 17, "art", 18, 256, 512, 99] as const) {
      const html = renderToStaticMarkup(<SimpleView recipe={syntheticRecipe(modeSettings(id))} />);
      expect(html, `mode ${id}`).not.toContain("<table");
      expect(html, `mode ${id}`).toContain("White balance");
      expect(html, `mode ${id}`).toContain("Exposure Comp");
    }
  });

  it("gives every screen a heading of its own, under the picture mode's", () => {
    expect(headings(<SimpleView recipe={syntheticRecipe([mode(9)])} />)).toEqual([
      "2 Color Profile 1",
      "3 Color Profile Control",
      "3 Highlight & Shadow",
      "3 White balance",
      "3 Settings",
    ]);
    // Picture mode 17 with no art filter is COLOR4, on the same screens as the other Color Profiles.
    expect(headings(<SimpleView recipe={syntheticRecipe([mode(17)])} />)).toEqual([
      "2 Color Profile 4",
      "3 Color Profile Control",
      "3 Highlight & Shadow",
      "3 White balance",
      "3 Settings",
    ]);
    const creator = syntheticRecipe([mode(7), { tag: 0x0532, type: "s16", value: [12, 0, 29, 2, -4, 3] }]);
    const modes = ([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 17, "art", 18, 256, 512, 99] as const).map((id) =>
      syntheticRecipe(modeSettings(id)),
    );
    for (const recipe of [...modes, creator]) {
      const view = <SimpleView recipe={recipe} />;
      const name = recipe.profile.mode.label;
      const screens = renderToStaticMarkup(view).match(/rounded-xl bg-screen screen-scale/g) ?? [];
      const [title, ...rest] = headings(view);
      expect(title, name).toMatch(/^2 /);
      expect(rest.length, name).toBe(screens.length);
      for (const h of rest) expect(h, name).toMatch(/^3 /);
    }
  });
});

describe("text on the camera screens", () => {
  /** Each camera screen's markup: every element with the screen's background, through its closing tag. */
  function screens(html: string): string[] {
    const found: string[] = [];
    for (const start of html.matchAll(/<[a-z]+\b[^>]*\bbg-screen\b[^>]*>/g)) {
      const tags = /<(\/?)[a-zA-Z][^>]*?(\/?)>/g;
      tags.lastIndex = start.index;
      let depth = 0;
      for (const tag of html.matchAll(tags)) {
        if (!tag[2]) depth += tag[1] ? -1 : 1;
        if (depth === 0) {
          found.push(html.slice(start.index, tag.index + tag[0].length));
          break;
        }
      }
    }
    return found;
  }

  /**
   * Every color text is drawn in on a screen, by how it's set: SVG text (white unless its fill says
   * otherwise, faded by fill-opacity), or a text or fill class like "text-white/60" or "fill-amber-400".
   */
  function textColors(screen: string): Map<string, Rgb> {
    const colors = new Map<string, Rgb>();
    const named = (name: string): Rgb => (name === "white" ? WHITE : name === "black" ? [0, 0, 0] : themeColor(name));
    for (const [, attrs] of screen.matchAll(/<text\b([^>]*)>/g)) {
      const fill = /\sfill="([^"]+)"/.exec(attrs)?.[1] ?? "white"; // inherited from a <g fill="white">
      const alpha = Number(/\sfill-opacity="([\d.]+)"/.exec(attrs)?.[1] ?? 1);
      colors.set(`<text fill="${fill}" fill-opacity="${alpha}">`, over(fill.startsWith("#") ? hex(fill) : named(fill), alpha, SCREEN_BACKGROUND));
    }
    for (const [, classes] of screen.matchAll(/\sclass="([^"]*)"/g)) {
      for (const token of classes.split(/\s+/)) {
        const m = /^(?:text|fill)-(white|black|[a-z]+-\d{2,3})(?:\/(\d+))?$/.exec(token);
        if (m) colors.set(token, over(named(m[1]), m[2] ? Number(m[2]) / 100 : 1, SCREEN_BACKGROUND));
      }
    }
    return colors;
  }

  it("measures contrast as WCAG does", () => {
    expect(contrast(WHITE, [0, 0, 0])).toBeCloseTo(21);
    expect(contrast(hex("#767676"), WHITE)).toBeCloseTo(4.54, 2); // the lightest gray that passes on white
    expect(contrast(themeColor("zinc-500"), WHITE)).toBeGreaterThan(4.5);
    expect(contrast(themeColor("zinc-400"), WHITE)).toBeLessThan(3);
  });

  it("keeps every color of text on a screen at 4.5:1 or more against it (WCAG AA)", () => {
    const recipes = [
      ...([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 17, "art", 18, 256, 512, 99] as const).map((id) =>
        syntheticRecipe(modeSettings(id)),
      ),
      // Color Creator's ring, the filter wheel with a filter in use, an unverified gradation, and a
      // fine-tune toward blue and magenta.
      syntheticRecipe([mode(7), { tag: 0x0532, type: "s16", value: [12, 0, 29, 2, -4, 3] }]),
      syntheticRecipe([mode(12), { tag: 0x0537, type: "s16", value: [3, 0, 8, 3, 0, 3] }, { tag: 0x053b, type: "s16", value: [2] }]),
      syntheticRecipe([mode(2), { tag: 0x050f, type: "s16", value: [1, -1, 1, 1] }]),
      syntheticRecipe([mode(12), { tag: 0x0502, type: "s16", value: [-3, -1] }]),
    ];
    const ratios = new Map<string, number>();
    for (const recipe of recipes) {
      for (const screen of screens(renderToStaticMarkup(<SimpleView recipe={recipe} />))) {
        for (const [how, color] of textColors(screen)) ratios.set(how, contrast(color, SCREEN_BACKGROUND));
      }
    }
    // The dimmed names and letters, the white balance details and the asterisk are all among them.
    expect([...ratios.keys()]).toEqual(
      expect.arrayContaining([`<text fill="white" fill-opacity="${DIMMED_TEXT}">`, "text-white/60", "text-amber-400", "fill-amber-400"]),
    );
    for (const [how, ratio] of ratios) expect(ratio, how).toBeGreaterThanOrEqual(4.5);
  });
});

describe("FullView", () => {
  it("heads each section at the level the Simple view heads its picture mode", () => {
    const found = headings(<FullView recipe={syntheticRecipe([mode(9)])} />);
    expect(found).toContain("2 Maker notes");
    expect(found.length).toBeGreaterThan(1);
    for (const h of found) expect(h).toMatch(/^2 /);
  });

  it("gives every picture mode at least one section", () => {
    for (const id of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 17, "art", 18, 256, 512] as const) {
      const recipe = syntheticRecipe(modeSettings(id));
      expect(profileSections(recipe.profile).length, `mode ${id}`).toBeGreaterThan(0);
    }
  });

  it("shows white balance, processing, exposure, gear and the raw table", () => {
    const t = text(<FullView recipe={syntheticRecipe([{ tag: 0x0500, type: "u16", value: [512] }])} />);
    for (const s of ["Picture mode", "White balance", "Custom WB 1", "Processing", "Exposure", "Camera & lens"]) {
      expect(t).toContain(s);
    }
    expect(t).not.toContain("Keep Warm Color"); // only Auto has it
    expect(text(<FullView recipe={syntheticRecipe([])} />)).toContain("Mode Auto Keep Warm Color On");
    expect(t).toMatch(/Fine-tune, amber \(\+\) \/ blue \(−\) \+2 \(−7 to \+7\)/);
    expect(t).toMatch(/Fine-tune, green \(\+\) \/ magenta \(−\) \+2 \(−7 to \+7\)/);
    expect(t).toContain("1/250 s");
    expect(t).toContain("f/4");
    expect(t).toContain("OM 14-42mm F3.5-5.6 III");
    expect(t).toMatch(/All maker-note values \(\d+\)/);
    expect(t).toContain("0x0539 ColorProfileSettings int16s[14] -5 5 4 4 4 4 0 -1 1 4 4 4 4 1");
  });

  it("shows an Auto color temperature only with a mode of Auto", () => {
    const full = (mode: number) =>
      text(
        <FullView
          recipe={syntheticRecipe([
            { tag: 0x0500, type: "u16", value: [mode] },
            { tag: 0x0501, type: "u16", value: [0] },
          ])}
        />,
      );
    expect(full(0)).toContain("White balance Mode Auto Keep Warm Color On Color temperature Auto Fine-tune");
    expect(full(1)).toContain("Color temperature Auto");
    // One Touch WB and Underwater record a temperature of 0 too, but the camera didn't pick it (#59).
    for (const [mode, label] of [[256, "One Touch WB 1"], [67, "Underwater"], [68, "Underwater: Shallow"]] as const) {
      expect(full(mode), label).toContain(`White balance Mode ${label} Fine-tune`);
    }
  });

  it("labels EXIF Software as firmware, or as software when other software saved the photo", () => {
    // Committed "Try a sample" photos: _10 straight from an OM-3, _16 exported from OM Workspace.
    const full = (name: string) => text(<FullView recipe={publicSampleRecipe(name)} />);
    const camera = full("OM_recipe_sample_10.jpg");
    expect(camera).toContain("Firmware Version 1.0");
    expect(camera).not.toContain("Software");
    const exported = full("OM_recipe_sample_16.jpg");
    expect(exported).toContain("Software OM Workspace 2.4M");
    expect(exported).not.toContain("Firmware");
  });

  it("lists the serial numbers under Camera & lens, by what they belong to", () => {
    const serial = (tag: number, value: string): Field => ({ tag, type: "ascii", value });
    const equipment = withFields(sampleEquipment, [
      serial(0x0101, "BJXA03231"),
      serial(0x0102, "4250607002099000"),
      serial(0x0202, "A0GA0429700"),
      serial(0x0302, "ABE215800"),
      serial(0x1003, "01018921"),
    ]);
    const result = parseJpeg(buildOmJpeg({ equipment }));
    if (!result.ok) throw new Error(result.error.message);
    const recipe = buildRecipe(result.metadata);

    expect(text(<FullView recipe={recipe} />)).toContain(
      "Camera & lens Make OM Digital Solutions Model PEN Serial number BJXA03231 " +
        "Internal serial number 4250607002099000 Firmware Version 1.0 Camera type code S0131 " +
        "Lens OM 14-42mm F3.5-5.6 III Lens serial number A0GA0429700 Extender serial number ABE215800 " +
        "Flash serial number 01018921",
    );
    // Only Full details shows them: not the Simple view, and not Copy as text.
    const simple = renderToStaticMarkup(<SimpleView recipe={recipe} />);
    for (const value of ["BJXA03231", "4250607002099000", "A0GA0429700", "ABE215800", "01018921"]) {
      expect(simple).not.toContain(value);
      expect(recipeText(recipe)).not.toContain(value);
    }
    // A photo that records none has no rows for them.
    expect(text(<FullView recipe={syntheticRecipe([])} />)).not.toMatch(/serial number/i);
  });

  it("lets a keyboard reach the raw table's sideways scroll", () => {
    const html = renderToStaticMarkup(<FullView recipe={syntheticRecipe([])} />);
    expect(html).toMatch(/<div role="region" aria-label="Maker-note values" tabindex="0" class="overflow-x-auto focus-visible:outline-2 [^"]*"><table/);
  });
});

describe("editedNote", () => {
  it("names the software and says the recipe is the camera's settings", () => {
    expect(editedNote({ ...syntheticRecipe([]), editedIn: "OM Workspace 2.5W" })).toBe(
      "Edited in OM Workspace 2.5W. The recipe shows the camera's settings, not these edits.",
    );
    expect(editedNote(syntheticRecipe([]))).toBeUndefined();
  });

  it("only names the software for an export OM Workspace recorded its settings in, which the switch shows", () => {
    expect(editedNote(omWorkspaceExport())).toBe("Edited in OM Workspace 2.5W.");
  });

  it("is left out on every Try a sample photo, OM Workspace exports (_15 to _17) included", () => {
    for (const name of readdirSync(PUBLIC_SAMPLES_DIR)) {
      const recipe = publicSampleRecipe(name);
      expect(editedNote(recipe), name).toBeUndefined();
      // OM Workspace didn't record developed settings in _15 to _17 either.
      expect(recipe.developed, name).toBeUndefined();
    }
    expect(publicSampleRecipe("OM_recipe_sample_16.jpg").camera.software).toBe("OM Workspace 2.4M");
  });
});

describe("an OM Workspace export's developed settings", () => {
  const camera = () => recipeToShow(omWorkspaceExport(), "camera");
  const developed = (overrides: Field[] = []) => recipeToShow(omWorkspaceExport(overrides), "developed");

  it("show in place of the camera's, which the switch brings back", () => {
    const recipe = omWorkspaceExport();
    expect(recipeToShow(recipe, "developed").profile.mode.label).toBe("Vivid");
    expect(recipeToShow(recipe, "camera")).toBe(recipe);
    expect(recipe.profile.mode.label).toBe("Color Profile 1");
    // Only the settings change: the shot and the camera are the photo's.
    const shown = recipeToShow(recipe, "developed");
    expect([shown.exposure, shown.camera, shown.lens, shown.editedIn]).toEqual([
      recipe.exposure,
      recipe.camera,
      recipe.lens,
      recipe.editedIn,
    ]);
  });

  it("aren't there to switch to for a camera JPEG", () => {
    const recipe = syntheticRecipe([]);
    expect(recipe.developed).toBeUndefined();
    expect(recipeToShow(recipe, "developed")).toBe(recipe);
  });

  it("have a switch of two buttons, Edited and As shot, the one showing pressed", () => {
    const html = renderToStaticMarkup(<SettingsSwitch current="developed" onSelect={() => {}} />);
    expect(plain(html).trim()).toBe("Edited As shot");
    expect(html).toMatch(/aria-pressed="true"[^>]*>Edited</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>As shot</);
    // No visible label: the group is named for screen readers.
    expect(html).toMatch(/^<div role="group" aria-label="Settings"/);
    expect(renderToStaticMarkup(<SettingsSwitch current="camera" onSelect={() => {}} />)).toMatch(
      /aria-pressed="true"[^>]*>As shot</,
    );
  });

  it("show in the Simple view, with OM Workspace's fine-tune marked unverified", () => {
    const t = text(<SimpleView recipe={developed()} />);
    expect(t).toContain("Picture mode Vivid");
    expect(t).toMatch(/fine-tune amber 1, green 1 \(−7 to \+7 each\) \* \(unverified\)/);
    expect(t).toContain("* Read from the photo, but not confirmed yet");
    expect(text(<SimpleView recipe={camera()} />)).not.toContain("Read from the photo, but not confirmed yet");
  });

  it("list RawDevelopment2's entries in Full details, where the camera's list CameraSettings'", () => {
    expect(text(<FullView recipe={developed()} developed />)).toContain(
      "Every entry in OM Workspace's RawDevelopment2 maker-note block, as stored.",
    );
    expect(text(<FullView recipe={camera()} />)).toContain("Every entry in the camera's CameraSettings maker-note block, as stored.");
  });

  it("show an Auto color temperature in Full details only for an Auto preset", () => {
    const full = (preset: number) =>
      text(<FullView recipe={developed([{ tag: 0x0123, type: "u16", value: [preset] }])} developed />);
    expect(full(0)).toContain("White balance Mode Auto Keep Warm Color On Color temperature Auto Fine-tune");
    // OM Workspace records no temperature for its Underwater preset, and the camera didn't pick one (#59).
    expect(full(67)).toContain("White balance Mode Underwater Fine-tune");
  });

  it("mark Color Profile 2's hues as inferred, in both views", () => {
    const hues: Field = { tag: 0x012c, type: "s16", value: [-7, 7, 3, ...Array<number>(11).fill(0)] };
    const recipe = developed([developedMode(10), hues]);
    expect(recipe.profile.mode.label).toBe("Color Profile 2");
    expect(text(<SimpleView recipe={recipe} />)).toContain("Color Profile Control * (unverified)");
    expect(text(<SimpleView recipe={recipe} />)).toContain("* Read from the photo, but not confirmed yet");
    expect(text(<FullView recipe={recipe} developed />)).toContain("Yellow +3 (−7 to +7) Read from the photo, but not confirmed yet");
  });
});

describe("RecipeViewer", () => {
  it("starts with a JPEG file picker", () => {
    const html = renderToStaticMarkup(<RecipeViewer />);
    expect(html).toContain('type="file"');
    expect(html).toContain('accept="image/jpeg,.jpg,.jpeg"');
    expect(text(<RecipeViewer />)).toContain("Drop an OM System JPEG here");
  });

  it("starts with an empty status line, there from the start so screen readers read out what's put in it", () => {
    expect(renderToStaticMarkup(<RecipeViewer />)).toMatch(/^<p role="status" class="sr-only"><\/p>/);
  });
});

describe("LoadError", () => {
  it("has both wordings when phones get their own, one hidden on phones and the other only on phones", () => {
    const html = renderToStaticMarkup(<LoadError fileName="a.jpg" message="Drop it here." phoneMessage="Open it here." />);
    expect(html).toContain('<span class="phone:hidden">Drop it here.</span>');
    expect(html).toContain('<span class="hidden phone:inline">Open it here.</span>');
  });

  it("shows a message phones share as plain text after the file name", () => {
    const error = <LoadError fileName="notes.txt" message="This file isn't a JPEG." />;
    expect(renderToStaticMarkup(error)).not.toContain("phone:");
    expect(text(error).trim()).toBe("notes.txt: This file isn't a JPEG.");
  });
});

describe.skipIf(sampleFiles.length === 0)("views render every sample", () => {
  it.each(sampleFiles)("%s", async (file) => {
    const result = await readPhotoMetadata(new Blob([readFileSync(path.join(SAMPLES_DIR, file))]));
    if (!result.ok) throw new Error(result.error.message);
    const recipe = buildRecipe(result.metadata);
    const simple = text(<SimpleView recipe={recipe} />);
    const full = text(<FullView recipe={recipe} />);
    expect(simple).toContain(profileName(recipe.profile));
    expect(full).toContain(profileName(recipe.profile));
    expect(full).toContain("All maker-note values");
    // A color temperature of Auto only with a mode of Auto from CameraSettings or OM Workspace, not
    // with One Touch WB or Underwater, which record 0 too (#59), or the E-10's WBMode, which records none.
    for (const shown of recipe.developed ? [recipe, recipeToShow(recipe, "developed")] : [recipe]) {
      const auto = shown.rawBlock === "cameraSettings" && /^Auto( \(Keep Warm Color Off\))?$/.test(shown.whiteBalance.mode?.label ?? "");
      expect(text(<FullView recipe={shown} />).includes("Color temperature Auto"), shown.whiteBalance.mode?.label).toBe(auto);
    }
  });
});

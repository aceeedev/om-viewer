/**
 * A photo's recipe as plain text, to paste into a forum post, a caption or a chat: a title line,
 * then one "Setting: value" line per setting, in the order they're set on the camera. Pure
 * functions, no React.
 *
 * It holds the settings the Simple view shows, zeros included, and leaves out the ones it hides.
 * Values are the page's in plain ASCII ("0" for "±0", "-" for "−"), so they're easy to type back.
 * There's no Markdown, since captions and most chat apps would show it as is. Nothing that could
 * identify the photo or whose it is goes in: no file name, serial numbers, date, lens or camera code.
 */
import type { Choice, LabeledRange, Level, Profile, Ranged, Recipe, ToneLevels, WhiteBalance } from "@/lib/recipe";
import * as fmt from "./format";
import { aspectRatioName, pictureModeRecorded, profileName, whiteBalanceMode } from "./sections";
import { FILTERS } from "./simple/filter-wheel";
import { MONOTONE_FILTERS, TONING, type Swatch } from "./simple/swatch-row";

type Line = [label: string, value: string] | undefined;

const KEEP_WARM_COLOR_OFF = "Keep Warm Color Off";

/** The page's value in plain ASCII: "±0" as "0", "±0.0" as "0.0", and "−2" with a hyphen. */
function ascii(value: string): string {
  return value.replaceAll("±", "").replaceAll("−", "-");
}

/**
 * A setting the Simple view shows as a slider, with the value as the slider prints it. Left out
 * when it wasn't recorded or has no range (stored as "0 0 0"), as the slider is.
 */
function slider(label: string, setting: Ranged | undefined): Line {
  if (!setting || setting.max <= setting.min) return undefined;
  return [label, ascii(fmt.rangedValue(setting.value, setting.min))];
}

/** A slider that prints its step's name, e.g. Gradation "Low Key". */
function namedStep(label: string, setting: LabeledRange | undefined): Line {
  if (!setting || setting.max <= setting.min) return undefined;
  return [label, setting.label];
}

/** A choice the Simple view shows with swatches, by the swatch's name ("None" for "Neutral"). */
function swatch(label: string, choice: Choice, swatches: readonly Swatch[]): Line {
  return [label, swatches.find((s) => s.id === choice.id)?.name ?? choice.label];
}

/**
 * "OM SYSTEM PEN · Color Profile 2", "OLYMPUS OM-D E-M10 Mark IV · Art Mode", or just the camera
 * when it records no picture mode or settings ("OLYMPUS E-10").
 */
function title(recipe: Recipe): string {
  const { make, model } = recipe.camera;
  const camera = [fmt.cameraBrand(make), model && fmt.cameraModel(model)].filter(Boolean).join(" ");
  const { profile } = recipe;
  const mode = profile.kind === "unknown" && !pictureModeRecorded(profile) ? undefined : profileName(profile);
  return [camera, mode].filter(Boolean).join(" · ");
}

/**
 * The settings on the picture mode's own screen, which come first, and its other settings, which
 * come after Highlight & Shadow.
 */
function profileLines(profile: Profile): { screen: Line[]; settings: Line[] } {
  const picture = (p: { contrast?: Ranged; sharpness?: Ranged }): Line[] => [
    slider("Contrast", p.contrast),
    slider("Sharpness", p.sharpness),
  ];

  switch (profile.kind) {
    case "colorProfile":
      return {
        screen: [
          profile.hues.length > 0
            ? ["Color", profile.hues.map((h) => `${h.hue} ${ascii(fmt.rangedValue(h.value, h.min))}`).join(", ")]
            : undefined,
          slider("Shading", profile.shading),
        ],
        settings: picture(profile),
      };
    case "monochromeProfile": {
      const { filter, filterStrength: level, filmGrain, toning } = profile;
      // As the filter wheel names it: the filter's color and its level, or "No Filter".
      const selected = filter && FILTERS[filter.id - 1];
      const filterName = selected ? (level ? `${selected.name}, Level ${level.value}` : selected.name) : filter?.label;
      return {
        screen: [
          filterName === undefined ? undefined : ["Color Filter", filterName],
          slider("Shading", profile.shading),
          filmGrain && ["Film Grain", filmGrain.label],
          toning && swatch("Toning", toning, TONING),
        ],
        settings: picture(profile),
      };
    }
    case "colorCreator": {
      // The wheel, which holds both, is only drawn when the hue's range can be a ring.
      const { color: hue, strength } = profile;
      const wheel = hue && hue.max - hue.min >= 2;
      return {
        screen: wheel
          ? [["Hue", String(hue.value)], strength && ["Saturation", ascii(fmt.level(strength.value))]]
          : [],
        settings: picture(profile),
      };
    }
    case "standard":
      return {
        screen: [],
        settings: [
          namedStep("Effect", profile.effect),
          slider("Saturation", profile.saturation),
          ...picture(profile),
          namedStep("Gradation", profile.gradation),
        ],
      };
    case "monotone": {
      // ID 0 is ExifTool's "n/a": the shot didn't record that setting.
      const { bwFilter, pictureTone } = profile;
      return {
        screen: [],
        settings: [
          bwFilter && bwFilter.id !== 0 ? swatch("Color Filter", bwFilter, MONOTONE_FILTERS) : undefined,
          pictureTone && pictureTone.id !== 0 ? swatch("Toning", pictureTone, TONING) : undefined,
          ...picture(profile),
          namedStep("Gradation", profile.gradation),
        ],
      };
    }
    case "art":
      return {
        screen: [],
        settings: [
          profile.filter && ["Art Filter", profile.filter.label],
          // The camera shows no effect as "Off".
          profile.effect && ["Effect", profile.effect.id === 0 ? "Off" : profile.effect.label],
        ],
      };
    case "pictureSettings": {
      const { saturation, modifiedSaturation, saturationLevel, contrastLevel, sharpnessLevel } = profile;
      // A setting recorded by name, with no range, where its step isn't: contrast and sharpness on
      // the E-10, E-20 and some older compacts, and the steps EXIF's Low, Normal or High covers on
      // the C-5050Z, SP-310 and other compacts ("-5 to -1"). Each in its slider's place, as a
      // camera can have a step for one and a name for another.
      const byName = (label: string, level: Level | undefined): Line => level && [label, ascii(fmt.levelText(level))];
      return {
        screen: [],
        settings: [
          profile.blackAndWhite ? ["Black & White", "On"] : undefined,
          saturation && "label" in saturation
            ? namedStep("Saturation", saturation)
            : (slider("Saturation", saturation) ?? byName("Saturation", saturationLevel)),
          modifiedSaturation && ["Modified Saturation", modifiedSaturation.label],
          slider("Contrast", profile.contrast) ?? byName("Contrast", contrastLevel),
          slider("Sharpness", profile.sharpness) ?? byName("Sharpness", sharpnessLevel),
          namedStep("Gradation", profile.gradation),
        ],
      };
    }
    case "unknown":
      return { screen: [], settings: [] };
  }
}

/** Highlight & Shadow, dark tones first as on the tone curve. */
function toneLines(tone: ToneLevels): Line[] {
  const levels: [string, Ranged | undefined][] = [
    ["Shadows", tone.shadows],
    ["Midtones", tone.midtones],
    ["Highlights", tone.highlights],
  ];
  return levels.map(([label, level]) => level && [label, ascii(fmt.level(level.value))]);
}

/**
 * "Auto, A2 G0": the mode's name, then the fine-tune with a space for the camera's dot. Of the
 * mode's details, only the ones that change the look are kept: Keep Warm Color Off, and a
 * temperature the name doesn't give ("Custom WB 1 (5800K)"). Plain "Auto" means Keep Warm Color is
 * on, and a preset's description ("Fine Weather") adds nothing to its "5300K".
 */
function whiteBalanceLine(wb: WhiteBalance): Line {
  const mode = whiteBalanceMode(wb);
  const ft = wb.fineTune;
  if (!mode && !ft) return undefined;
  const details = mode?.details.filter((d) => d === KEEP_WARM_COLOR_OFF || /^\d+K$/.test(d)) ?? [];
  const name = mode && (details.length > 0 ? `${mode.name} (${details.join(", ")})` : mode.name);
  const fineTune = ft && fmt.fineTune(ft.amber.value, ft.green.value).replace(".", " ");
  return ["White Balance", [name, fineTune].filter(Boolean).join(", ")];
}

/** The recipe as plain text, one line per setting (see the top of this file). */
export function recipeText(recipe: Recipe): string {
  const { profile } = recipe;
  const { screen, settings } = profileLines(profile);
  const ev = recipe.exposure.exposureCompensation;
  const aspect = recipe.processing.aspectRatio;
  const lines: Line[] = [
    ...screen,
    // Highlight & Shadow doesn't apply to Art filters.
    ...(profile.kind === "art" ? [] : toneLines(recipe.tone)),
    ...settings,
    whiteBalanceLine(recipe.whiteBalance),
    ev === undefined ? undefined : ["Exposure Compensation", ascii(fmt.evLevel(ev))],
    // Last, as on the Settings screen.
    aspect && ["Image Aspect", aspectRatioName(aspect)],
  ];
  return [
    title(recipe),
    ...lines.filter((l): l is [string, string] => l !== undefined).map(([label, value]) => `${label}: ${value}`),
  ].join("\n");
}

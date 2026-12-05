/**
 * Panels for the picture modes without a wheel of their own: the standard modes (i-Enhance,
 * Vivid, Natural, Muted, Portrait, e-Portrait, Underwater), Monochrome, Art, cameras without
 * picture modes, and modes this app doesn't recognize. Each is the tone curve (except Art), the
 * white balance screen, then the mode's settings as slider rows.
 */
import {
  E1_SATURATIONS,
  GRADATIONS,
  PICTURE_MODE_EFFECTS,
  type ArtProfile,
  type Gradation,
  type LabeledRange,
  type MonotoneProfile,
  type PictureSettingsProfile,
  type Recipe,
  type StandardProfile,
} from "@/lib/recipe";
import * as fmt from "../format";
import { pictureModeRecorded } from "../sections";
import { PanelRow } from "./panel-row";
import { ExposureCompSlider, SettingSlider } from "./slider";
import { MONOTONE_FILTERS, SwatchRow, TextRow, TONING } from "./swatch-row";
import { ToneCurvePanel } from "./tone-curve-panel";
import { WhiteBalanceAndSliders, fineTuneUnverified } from "./white-balance-panel";

/**
 * Gradation, marked unverified when the camera flagged it "Auto-Override" (as ExifTool names it):
 * what that changes hasn't been confirmed.
 */
function gradationSetting(gradation: Gradation | undefined): LabeledRange | undefined {
  if (gradation?.selection !== "Auto-Override") return gradation;
  return { ...gradation, unverified: true };
}

function gradationUnverified(gradation: Gradation | undefined): boolean {
  return Boolean(gradationSetting(gradation)?.unverified);
}

/**
 * A setting with a name for each step, e.g. Gradation Low Key / Normal / High Key, as a slider
 * that prints the step's name. The names come from the label table, which is keyed by
 * "value min max".
 */
function NamedStepSlider({
  label,
  setting,
  names,
}: {
  label: string;
  setting: LabeledRange | undefined;
  names: Record<string, string>;
}) {
  if (!setting) return null;
  const steps: string[] = [];
  for (let v = setting.min; v <= setting.max; v++) steps.push(names[`${v} ${setting.min} ${setting.max}`] ?? String(v));
  return <SettingSlider label={label} setting={setting} display={setting.label} range={steps.join(", ")} />;
}

/** i-Enhance, Vivid, Natural, Muted, Portrait, e-Portrait and Underwater. */
export function StandardPanel({ profile, recipe }: { profile: StandardProfile; recipe: Recipe }) {
  return (
    <PanelRow unverified={gradationUnverified(profile.gradation) || fineTuneUnverified(recipe.whiteBalance)}>
      <ToneCurvePanel tone={recipe.tone} />
      <WhiteBalanceAndSliders wb={recipe.whiteBalance}>
        <NamedStepSlider label="Effect" setting={profile.effect} names={PICTURE_MODE_EFFECTS} />
        <SettingSlider label="Saturation" setting={profile.saturation} />
        <SettingSlider label="Sharpness" setting={profile.sharpness} />
        <SettingSlider label="Contrast" setting={profile.contrast} />
        <NamedStepSlider label="Gradation" setting={gradationSetting(profile.gradation)} names={GRADATIONS} />
        <ExposureCompSlider ev={recipe.exposure.exposureCompensation} />
      </WhiteBalanceAndSliders>
    </PanelRow>
  );
}

/** The Monochrome picture mode (ExifTool's "Monotone") and the older Sepia mode. */
export function MonotonePanel({ profile, recipe }: { profile: MonotoneProfile; recipe: Recipe }) {
  // ID 0 is ExifTool's "n/a": the shot didn't record that setting.
  const { bwFilter, pictureTone } = profile;
  return (
    <PanelRow unverified={gradationUnverified(profile.gradation) || fineTuneUnverified(recipe.whiteBalance)}>
      <ToneCurvePanel tone={recipe.tone} />
      <WhiteBalanceAndSliders wb={recipe.whiteBalance}>
        {bwFilter && bwFilter.id !== 0 && <SwatchRow label="Color Filter" choice={bwFilter} swatches={MONOTONE_FILTERS} />}
        {pictureTone && pictureTone.id !== 0 && <SwatchRow label="Toning" choice={pictureTone} swatches={TONING} />}
        <SettingSlider label="Sharpness" setting={profile.sharpness} />
        <SettingSlider label="Contrast" setting={profile.contrast} />
        <NamedStepSlider label="Gradation" setting={gradationSetting(profile.gradation)} names={GRADATIONS} />
        <ExposureCompSlider ev={recipe.exposure.exposureCompensation} />
      </WhiteBalanceAndSliders>
    </PanelRow>
  );
}

/**
 * Cameras without picture modes (the E-1, E-300 and some compacts): their own saturation, contrast
 * and sharpness, with saturation by its step names on the E-1 (CS0 to CS4). A setting recorded
 * only by name, with no range for a slider, is a row of text: contrast and sharpness on the E-10,
 * E-20 and some older compacts, and on the C-5050Z, C-770UZ and other DATA_DUMP_CAMERAS any setting
 * whose step isn't known, as the steps EXIF's Low, Normal or High covers ("−5 to −1"). The SP-310,
 * SP-550UZ and other compacts in EXIF_LEVEL_CAMERAS have those for all three.
 */
export function PictureSettingsPanel({ profile, recipe }: { profile: PictureSettingsProfile; recipe: Recipe }) {
  const { saturation, modifiedSaturation, saturationLevel, sharpnessLevel, contrastLevel } = profile;
  // The C-8080WZ's sharpness is unverified (see DATA_DUMP_CAMERAS).
  const unverified =
    gradationUnverified(profile.gradation) ||
    fineTuneUnverified(recipe.whiteBalance) ||
    [saturation, profile.contrast, profile.sharpness].some((setting) => setting?.unverified);
  return (
    <PanelRow unverified={unverified}>
      <ToneCurvePanel tone={recipe.tone} />
      <WhiteBalanceAndSliders wb={recipe.whiteBalance}>
        {profile.blackAndWhite && <TextRow label="Black & White" value="On" />}
        {saturation && "label" in saturation ? (
          <NamedStepSlider label="Saturation" setting={saturation} names={E1_SATURATIONS} />
        ) : (
          <SettingSlider label="Saturation" setting={saturation} />
        )}
        {saturationLevel && <TextRow label="Saturation" value={fmt.levelText(saturationLevel)} />}
        {modifiedSaturation && <TextRow label="Modified Saturation" value={modifiedSaturation.label} />}
        <SettingSlider label="Sharpness" setting={profile.sharpness} />
        {sharpnessLevel && <TextRow label="Sharpness" value={fmt.levelText(sharpnessLevel)} />}
        <SettingSlider label="Contrast" setting={profile.contrast} />
        {contrastLevel && <TextRow label="Contrast" value={fmt.levelText(contrastLevel)} />}
        <NamedStepSlider label="Gradation" setting={gradationSetting(profile.gradation)} names={GRADATIONS} />
        <ExposureCompSlider ev={recipe.exposure.exposureCompensation} />
      </WhiteBalanceAndSliders>
    </PanelRow>
  );
}

/** Art filters: Highlight & Shadow doesn't apply, so there's no tone curve. */
export function ArtPanel({ profile, recipe }: { profile: ArtProfile; recipe: Recipe }) {
  const { filter, effect } = profile;
  return (
    <PanelRow unverified={fineTuneUnverified(recipe.whiteBalance)}>
      <WhiteBalanceAndSliders wb={recipe.whiteBalance}>
        {filter && <TextRow label="Art Filter" value={filter.label} />}
        {/* The camera shows no effect as "Off". */}
        {effect && <TextRow label="Effect" value={effect.id === 0 ? "Off" : effect.label} />}
        <ExposureCompSlider ev={recipe.exposure.exposureCompensation} />
      </WhiteBalanceAndSliders>
    </PanelRow>
  );
}

/**
 * A picture mode this app doesn't know, or none recorded (the E-10, E-20 and older compacts): what
 * applies to every mode, and where to look for more when there's more to see.
 */
export function UnknownModePanel({ recipe }: { recipe: Recipe }) {
  const { mode } = recipe.profile;
  const more = recipe.raw.length > 0 ? " Switch to Full details to see every value the camera recorded." : "";
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-zinc-600">
        {pictureModeRecorded(recipe.profile)
          ? `This picture mode isn't recognized yet (ID ${mode.id}).${more}`
          : `This camera doesn't record a picture mode.${more}`}
      </p>
      <PanelRow unverified={fineTuneUnverified(recipe.whiteBalance)}>
        <WhiteBalanceAndSliders wb={recipe.whiteBalance}>
          <ExposureCompSlider ev={recipe.exposure.exposureCompensation} />
        </WhiteBalanceAndSliders>
      </PanelRow>
    </div>
  );
}

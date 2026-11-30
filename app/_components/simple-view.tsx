import type { Recipe } from "@/lib/recipe";
import { CopyRecipeButton } from "./copy-recipe-button";
import { profileName } from "./sections";
import { ColorCreatorPanel } from "./simple/color-creator-panel";
import { ColorProfilePanel } from "./simple/color-profile-panel";
import { MonochromeProfilePanel } from "./simple/monochrome-profile-panel";
import {
  ArtPanel,
  MonotonePanel,
  PictureSettingsPanel,
  StandardPanel,
  UnknownModePanel,
} from "./simple/picture-mode-panels";

/**
 * Only the controls the shot's picture mode lets you edit on the camera, then a button to copy
 * them as text.
 */
export function SimpleView({ recipe }: { recipe: Recipe }) {
  const { profile } = recipe;

  return (
    <div className="flex flex-col gap-6">
      {profile.kind === "pictureSettings" ? (
        <div>
          <h2 className="text-2xl font-extrabold font-stretch-expanded">{profileName(profile)}</h2>
          <p className="text-sm text-zinc-600">This camera has no picture modes.</p>
        </div>
      ) : (
        <div>
          <p className="text-xs font-semibold font-stretch-expanded uppercase tracking-widest text-zinc-500">Picture mode</p>
          <h2 className="text-2xl font-extrabold font-stretch-expanded">{profileName(profile)}</h2>
        </div>
      )}
      <ModePanels recipe={recipe} />
      <CopyRecipeButton recipe={recipe} />
    </div>
  );
}

function ModePanels({ recipe }: { recipe: Recipe }) {
  const { profile } = recipe;
  switch (profile.kind) {
    case "colorProfile":
      return <ColorProfilePanel profile={profile} recipe={recipe} />;
    case "monochromeProfile":
      return <MonochromeProfilePanel profile={profile} recipe={recipe} />;
    case "colorCreator":
      return <ColorCreatorPanel profile={profile} recipe={recipe} />;
    case "standard":
      return <StandardPanel profile={profile} recipe={recipe} />;
    case "monotone":
      return <MonotonePanel profile={profile} recipe={recipe} />;
    case "art":
      return <ArtPanel profile={profile} recipe={recipe} />;
    case "pictureSettings":
      return <PictureSettingsPanel profile={profile} recipe={recipe} />;
    case "unknown":
      return <UnknownModePanel recipe={recipe} />;
  }
}

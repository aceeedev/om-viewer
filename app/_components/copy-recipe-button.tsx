"use client";

import { useEffect, useRef, useState } from "react";
import type { Recipe } from "@/lib/recipe";
import { RECIPE_COPY_EVENT, track } from "./analytics-events";
import { recipeText } from "./recipe-text";
import { FOCUS_RING } from "./text-link";

export type CopyStatus = "idle" | "copied" | "failed";

/** How long "Copied" or "Couldn't copy" shows before the button goes back to "Copy as text". */
const RESET_AFTER_MS = 2000;

/** "Copy as text" leaves out "recipe": the button sits under the recipe it copies. */
const LABEL: Record<CopyStatus, string> = { idle: "Copy as text", copied: "Copied", failed: "Couldn't copy" };

/**
 * What's read out once the button is pressed. Nothing at first, so nothing is read out on load.
 * It names the recipe, for anyone who can't see what the button sits under.
 */
const ANNOUNCEMENT: Record<CopyStatus, string> = {
  idle: "",
  copied: "Recipe copied as text",
  failed: "Couldn't copy the recipe",
};

/**
 * Puts the text on the clipboard. False if the page can't use the clipboard (it can't on plain
 * http, where browsers leave `navigator.clipboard` out) or the browser refuses.
 */
export async function copyText(clipboard: Pick<Clipboard, "writeText"> | undefined, text: string): Promise<boolean> {
  if (!clipboard) return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * "Copy as text": copies the recipe as plain text (see `recipeText`), to paste into a post, a
 * caption or a chat. The label says whether it worked for a moment, and a status line reads it out.
 * Outlined like "Try a sample", so it doesn't compete with the camera screens above it.
 */
export function CopyRecipeButton({ recipe }: { recipe: Recipe }) {
  const [status, setStatus] = useState<CopyStatus>("idle");
  const reset = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(reset.current), []);

  const copy = async () => {
    // navigator.clipboard is typed as always there, but plain http pages don't have it.
    const clipboard: Clipboard | undefined = navigator.clipboard;
    const copied = await copyText(clipboard, recipeText(recipe));
    if (copied) track(RECIPE_COPY_EVENT); // only that it was copied, never what
    setStatus(copied ? "copied" : "failed");
    clearTimeout(reset.current);
    reset.current = setTimeout(() => setStatus("idle"), RESET_AFTER_MS);
  };

  return (
    <div>
      <button
        type="button"
        onClick={copy}
        className={
          "rounded-md border-[1.5px] border-black px-5 py-2.5 text-sm font-bold transition-colors " +
          "hover:bg-black hover:text-white " +
          FOCUS_RING
        }
      >
        {LABEL[status]}
      </button>
      <p role="status" className="sr-only">
        {ANNOUNCEMENT[status]}
      </p>
    </div>
  );
}

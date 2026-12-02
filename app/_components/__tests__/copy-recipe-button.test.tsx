import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { COLOR_PROFILE_HUES, type Recipe } from "@/lib/recipe";
import { CopyRecipeButton, copyText } from "../copy-recipe-button";

const recipe: Recipe = {
  profile: {
    kind: "colorProfile",
    mode: { id: 9, label: "Color Profile 1", slot: 1 },
    hues: COLOR_PROFILE_HUES.map((hue) => ({ hue, value: 0, min: -5, max: 5 })),
  },
  tone: {},
  whiteBalance: {},
  processing: {},
  exposure: {},
  camera: { make: "OM Digital Solutions", model: "PEN" },
  lens: {},
  raw: [],
  rawBlock: "cameraSettings",
};

describe("copyText", () => {
  it("writes the text to the clipboard", async () => {
    const writeText = vi.fn(async () => {});
    expect(await copyText({ writeText }, "Shading: -1")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("Shading: -1");
  });

  it("says so when the browser refuses", async () => {
    const writeText = vi.fn(async () => {
      throw new DOMException("Write permission denied.", "NotAllowedError");
    });
    expect(await copyText({ writeText }, "Shading: -1")).toBe(false);
  });

  it("says so when the page has no clipboard, as on plain http", async () => {
    expect(await copyText(undefined, "Shading: -1")).toBe(false);
  });
});

describe("CopyRecipeButton", () => {
  it("starts as a Copy as text button, with nothing to read out yet", () => {
    const html = renderToStaticMarkup(<CopyRecipeButton recipe={recipe} />);
    expect(html).toMatch(/<button type="button"[^>]*>Copy as text<\/button>/);
    expect(html).toContain('<p role="status" class="sr-only"></p>');
  });
});

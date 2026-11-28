import { afterEach, describe, expect, it, vi } from "vitest";
import { buildOmJpeg } from "@/lib/exif/__tests__/helpers/build-jpeg";
import { photoOpenEvent, RECIPE_COPY_EVENT, track, trackEvent, type AnalyticsEvent } from "../analytics-events";
import { CONSENT_STORAGE_KEY, type ConsentStatus } from "../consent";
import { startAnalytics, type GtagWindow } from "../gtag";
import { loadPhotoFile, type LoadResult } from "../load-photo";

afterEach(() => {
  vi.unstubAllGlobals();
});

const ID = "G-TEST123";
const OPENED: AnalyticsEvent = { name: "photo_open", params: { method: "file" } };

/** A window where Google Analytics has started, with its setup commands already cleared. */
function startedWindow(): GtagWindow {
  const win: GtagWindow = {};
  startAnalytics(win, ID);
  win.dataLayer!.length = 0;
  return win;
}

/** The queued commands as plain arrays. */
const commands = (win: GtagWindow) => (win.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>));

describe("photoOpenEvent", () => {
  it("counts an opened photo by how it was opened, and nothing about the photo", async () => {
    const result = await loadPhotoFile(new File([buildOmJpeg()], "P1010042.JPG"));
    expect(result.ok).toBe(true);
    expect(photoOpenEvent("drop", result)).toEqual({ name: "photo_open", params: { method: "drop" } });
  });

  it("counts a failure by its code, never its link or message", () => {
    const result: LoadResult = {
      ok: false,
      fileName: "https://example.com/private/P1010042.JPG",
      reason: "unsupported-makernote",
      message: "This photo doesn't have OM System or Olympus maker notes (camera make: Canon).",
    };
    const event = photoOpenEvent("link", result);
    expect(event).toEqual({ name: "photo_open_failed", params: { method: "link", reason: "unsupported-makernote" } });
    expect(JSON.stringify(event)).not.toMatch(/example|P1010042|Canon/);
  });
});

describe("trackEvent", () => {
  it("sends the event to gtag once the visitor accepts", () => {
    const win = startedWindow();
    trackEvent(win, "granted", { name: "view_switch", params: { view: "full" } });
    expect(commands(win)).toEqual([["event", "view_switch", { view: "full" }]]);
    // gtag.js only runs commands pushed as an `arguments` object.
    expect(Array.isArray(win.dataLayer![0])).toBe(false);
  });

  it("counts a recipe copied as text, with no parameters to carry the recipe", () => {
    const win = startedWindow();
    trackEvent(win, "granted", RECIPE_COPY_EVENT);
    expect(commands(win)).toEqual([["event", "recipe_copy", {}]]);
  });

  it.each<ConsentStatus>(["unknown", "undecided", "denied", "gpc"])("sends nothing when consent is %s", (status) => {
    const win = startedWindow();
    trackEvent(win, status, OPENED);
    expect(commands(win)).toEqual([]);
  });

  it("sends nothing, and sets nothing up, while Google Analytics hasn't started", () => {
    // No measurement ID, a dev build, or a yes this page hasn't acted on yet.
    const win: GtagWindow = {};
    trackEvent(win, "granted", OPENED);
    expect(win).toEqual({});
  });
});

describe("track", () => {
  /** A browser where the visitor's saved answer is `stored`, and Google Analytics has started. */
  function browser(stored: string | null, gpc = false): GtagWindow {
    const win = Object.assign(startedWindow(), {
      localStorage: { getItem: (key: string) => (key === CONSENT_STORAGE_KEY ? stored : null), setItem() {} },
    });
    vi.stubGlobal("window", win);
    vi.stubGlobal("navigator", gpc ? { globalPrivacyControl: true } : {});
    return win;
  }

  it("sends the event when the visitor accepted", () => {
    const win = browser("granted");
    track(OPENED);
    expect(commands(win)).toEqual([["event", "photo_open", { method: "file" }]]);
  });

  it("sends nothing when the visitor declined", () => {
    const win = browser("denied");
    track(OPENED);
    expect(commands(win)).toEqual([]);
  });

  it("sends nothing under Global Privacy Control, even after a yes", () => {
    const win = browser("granted", true);
    track(OPENED);
    expect(commands(win)).toEqual([]);
  });
});

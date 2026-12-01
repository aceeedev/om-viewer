import { consentStore, type ConsentStatus } from "./consent";
import type { GtagWindow } from "./gtag";
import type { LoadFailureReason, LoadResult } from "./load-photo";

/** How a photo was opened: the file picker, a drop on the page, a pasted link, or a sample. */
export type OpenMethod = "file" | "drop" | "link" | "sample";

/**
 * The events the viewer counts in Google Analytics, besides page views. Every parameter is one of a
 * few fixed words, so none can carry anything from a photo (its metadata has serial numbers), its file
 * name or a pasted link, which the Privacy Policy promises. Keep it that way: never add a parameter
 * that takes free text.
 */
export type AnalyticsEvent =
  | { name: "photo_open"; params: { method: OpenMethod } }
  | { name: "photo_open_failed"; params: { method: OpenMethod; reason: LoadFailureReason } }
  | { name: "view_switch"; params: { view: "simple" | "full" } }
  | { name: "settings_switch"; params: { settings: "developed" | "camera" } }
  | { name: "recipe_copy"; params: Record<string, never> };

/** A recipe copied with "Copy as text". No parameters: neither the recipe nor the text goes with it. */
export const RECIPE_COPY_EVENT: AnalyticsEvent = { name: "recipe_copy", params: {} };

/** The event for a photo that opened or failed to. Only the method and the failure's code are kept. */
export function photoOpenEvent(method: OpenMethod, result: LoadResult): AnalyticsEvent {
  return result.ok
    ? { name: "photo_open", params: { method } }
    : { name: "photo_open_failed", params: { method, reason: result.reason } };
}

/**
 * Sends an event to Google Analytics if the visitor accepted cookies, and otherwise drops it. Nothing
 * is kept to send later, so what happens before a visitor accepts is never counted.
 *
 * `gtag` only exists once Google Analytics has started, which needs a measurement ID, a production
 * build and a yes, and gtag.js sends nothing once the visitor turns cookies off. Consent is checked
 * here too, so after a decline an event isn't even queued.
 */
export function trackEvent(win: GtagWindow, status: ConsentStatus, { name, params }: AnalyticsEvent): void {
  if (status !== "granted" || !win.gtag) return;
  win.gtag("event", name, params);
}

/** `trackEvent` for this page: its window and the visitor's answer right now. Only call it in the browser. */
export function track(event: AnalyticsEvent): void {
  trackEvent(window, consentStore.getSnapshot().status, event);
}

"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Recipe } from "@/lib/recipe";
import { randomSample, samplePath, type SamplePhoto } from "@/lib/sample-photos";
import { photoOpenEvent, track, type OpenMethod } from "./analytics-events";
import { DROP_WORDING, DropZone, PHONE_WORDING } from "./drop-zone";
import * as fmt from "./format";
import { FullView } from "./full-view";
import { loadPhotoFile, loadPhotoUrl, type LoadResult } from "./load-photo";
import { SampleCredit, SampleSourceNote, TrySampleButton } from "./samples";
import { editedNote, exposureSummary } from "./sections";
import { SimpleView } from "./simple-view";
import { FOCUS_RING } from "./text-link";

/** Where a photo came from, besides a file: a pasted link (shown again in the link field) or a sample. */
interface Origin {
  url?: string;
  sample?: SamplePhoto;
}

type ViewerState =
  | { status: "idle" }
  | ({ status: "reading"; fileName: string } & Origin)
  | ({ status: "error"; fileName: string; message: string; phoneMessage?: string } & Origin)
  | ({ status: "ready"; fileName: string; recipe: Recipe; previewUrl: string } & Origin);

type View = "simple" | "full";

/**
 * For a photo OM Workspace developed: the settings it developed the raw file with, which are what
 * the photo looks like, or the camera's.
 */
export type Settings = "developed" | "camera";

/** The recipe with the developed settings in place of the camera's, if those are the ones to show. */
export function recipeToShow(recipe: Recipe, settings: Settings): Recipe {
  return settings === "developed" && recipe.developed ? { ...recipe, ...recipe.developed } : recipe;
}

/**
 * Open a photo and show its recipe. Everything happens in the browser: a file is read with the
 * File API, a pasted link is downloaded by the browser itself, and the photo is never sent anywhere.
 */
export function RecipeViewer() {
  const [state, setState] = useState<ViewerState>({ status: "idle" });
  const [view, setView] = useState<View>("simple");
  /** Back to the developed settings with each photo opened, as they're what it looks like. */
  const [settings, setSettings] = useState<Settings>("developed");
  const [dragging, setDragging] = useState(false);
  /** The photo being opened. Aborted when another one replaces it, so stale results are dropped. */
  const inFlight = useRef<AbortController | null>(null);
  /** What had focus when the photo was opened: the control used, to go back to if it fails. */
  const openedFrom = useRef<Element | null>(null);
  const fileNameRef = useRef<HTMLParagraphElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

  // Free the preview's object URL when it's replaced or the viewer unmounts.
  const previewUrl = state.status === "ready" ? state.previewUrl : null;
  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const open = useCallback(
    async (
      method: OpenMethod,
      label: string,
      load: (signal: AbortSignal) => Promise<LoadResult>,
      origin: Origin = {},
    ) => {
      inFlight.current?.abort(); // stops a link that's still downloading
      const controller = new AbortController();
      inFlight.current = controller;
      openedFrom.current = document.activeElement;
      setState({ status: "reading", fileName: label, ...origin });
      const result = await load(controller.signal);
      // A newer photo was opened meanwhile, or the viewer unmounted. Dropped, and not counted.
      if (controller.signal.aborted) return;
      track(photoOpenEvent(method, result)); // only how it was opened, and why it failed
      if (result.ok) setSettings("developed");
      setState(
        result.ok
          ? {
              status: "ready",
              fileName: result.fileName,
              recipe: result.recipe,
              previewUrl: URL.createObjectURL(result.file),
              ...origin,
            }
          : {
              status: "error",
              fileName: result.fileName,
              message: result.message,
              phoneMessage: result.phoneMessage,
              ...origin,
            },
      );
    },
    [],
  );

  /** A file from the picker, or one dropped on the page. */
  const openFile = useCallback(
    (file: File, method: "file" | "drop" = "file") => open(method, file.name, () => loadPhotoFile(file)),
    [open],
  );
  const openUrl = useCallback(
    (url: string) => open("link", url.trim(), (signal) => loadPhotoUrl(url, signal), { url: url.trim() }),
    [open],
  );

  // A sample is fetched like a pasted link, from this site's own /samples/ folder.
  const currentSample = state.status === "idle" ? undefined : state.sample?.name;
  const openSample = useCallback(() => {
    const sample = randomSample(currentSample);
    const url = new URL(samplePath(sample), window.location.href).href;
    return open(
      "sample",
      sample.name,
      async (signal) => {
        const result = await loadPhotoUrl(url, signal);
        return result.ok ? result : { ...result, fileName: sample.name };
      },
      { sample },
    );
  }, [open, currentSample]);

  useEffect(() => () => inFlight.current?.abort(), []);

  // Opening a photo loses keyboard focus: the control used is disabled while the photo is read, and
  // "Open another photo" goes away with the photo it was under. Put focus where it's useful once the
  // photo is read: on its name, at the top of what opened (without scrolling, so the photo stays
  // put), or back on the control if it failed. Not if the visitor has moved focus meanwhile.
  useEffect(() => {
    if (state.status !== "ready" && state.status !== "error") return;
    if (document.activeElement && document.activeElement !== document.body) return;
    if (state.status === "ready") {
      fileNameRef.current?.focus({ preventScroll: true });
      return;
    }
    const from = openedFrom.current;
    const control =
      from instanceof HTMLElement && from.isConnected
        ? from
        : pickerRef.current?.querySelector<HTMLElement>(state.url ? 'input[type="url"]' : 'input[type="file"]');
    control?.focus();
  }, [state]);

  // Accept files dropped anywhere on the page (and stop the browser from opening them).
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files") ?? false;
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth += 1;
      setDragging(true);
    };
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const file = e.dataTransfer?.files[0];
      if (file) void openFile(file, "drop");
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [openFile]);

  // Read out while the photo is read and once it's open. Errors are read out by LoadError. The same
  // element in both layouts below, so it stays in the page and screen readers notice it change.
  const status = (
    <p role="status" className="sr-only">
      {state.status === "reading" ? "Reading…" : state.status === "ready" ? `Opened ${state.fileName}` : ""}
    </p>
  );

  if (state.status !== "ready") {
    return (
      <>
        {status}
        <div ref={pickerRef} className="flex flex-col gap-4">
          <DropZone
            onFile={openFile}
            onUrl={openUrl}
            dragging={dragging}
            busy={state.status === "reading"}
            initialUrl={state.status === "idle" ? undefined : state.url}
          />
          {state.status === "error" && (
            <LoadError fileName={state.fileName} message={state.message} phoneMessage={state.phoneMessage} />
          )}
          <div className="flex flex-col items-center gap-3 pt-4 text-center">
            <div className="flex flex-col items-center gap-x-4 gap-y-2 sm:flex-row">
              <span className="text-sm text-zinc-600">No OM System photo at hand?</span>
              <TrySampleButton onTry={openSample} busy={state.status === "reading"} />
            </div>
            <SampleSourceNote />
          </div>
        </div>
      </>
    );
  }

  const { recipe, fileName, sample } = state;
  const cameraLine = [recipe.camera.model && fmt.cameraModel(recipe.camera.model), recipe.lens.model]
    .filter(Boolean)
    .join(" · ");
  const summary = exposureSummary(recipe);
  const shown = recipeToShow(recipe, settings);
  const showingDeveloped = shown !== recipe;
  const edited = editedNote(recipe);

  const selectView = (next: View) => {
    if (next === view) return; // the view that's already showing: not a switch
    setView(next);
    track({ name: "view_switch", params: { view: next } });
  };
  const selectSettings = (next: Settings) => {
    if (next === settings) return;
    setSettings(next);
    track({ name: "settings_switch", params: { settings: next } });
  };

  return (
    <>
      {status}
      {/* Wide screens: the photo and its details on the left, staying in view while the recipe on
          the right scrolls. Narrow screens: the photo on top, the recipe below. */}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex flex-col gap-4 lg:sticky lg:top-8 lg:self-start">
          {/* A local blob: URL, so next/image's optimizer has nothing to do here. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={state.previewUrl}
            alt={sample ? `Sample photo “${sample.title}” by ${sample.artist}` : `Preview of ${fileName}`}
            className="max-h-[70vh] w-full rounded-md bg-zinc-100 object-contain"
          />
          <header className="flex flex-col gap-1">
            {/* Focus lands here once the photo opens (see above). It's not a control, so no outline. */}
            <p ref={fileNameRef} tabIndex={-1} className="break-all font-mono text-sm text-zinc-500 outline-none">
              {fileName}
            </p>
            {cameraLine && <p className="font-medium">{cameraLine}</p>}
            {summary && <p className="text-sm text-zinc-600">{summary}</p>}
            {edited && <p className="text-sm text-zinc-600">{edited}</p>}
            {sample && (
              <div className="pt-1">
                <SampleCredit photo={sample} />
              </div>
            )}
          </header>
          <DropZone onFile={openFile} onUrl={openUrl} dragging={dragging} compact />
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          {/* The view tabs, with the settings switch at the row's right end. Where both don't fit
              (a narrow phone), wrap-reverse moves the switch to its own line above the tabs. It
              also makes items-start the bottom edge, so the tabs sit on the row's line. */}
          <div className="flex flex-wrap-reverse items-start justify-between gap-x-6 gap-y-2 border-b border-zinc-200">
            <div role="group" aria-label="View" className="flex gap-8">
              <ViewButton current={view} value="simple" onSelect={selectView}>
                Simple
              </ViewButton>
              <ViewButton current={view} value="full" onSelect={selectView}>
                Full details
              </ViewButton>
            </div>
            {recipe.developed && <SettingsSwitch current={settings} onSelect={selectSettings} />}
          </div>

          {view === "simple" ? <SimpleView recipe={shown} /> : <FullView recipe={shown} developed={showingDeveloped} />}
        </div>
      </div>
    </>
  );
}

/**
 * Why a photo didn't open, after its file name or link. Both wordings are in the page when phones
 * get their own (see `DROP_WORDING`), and only the one showing is read out.
 */
export function LoadError({ fileName, message, phoneMessage }: { fileName: string; message: string; phoneMessage?: string }) {
  return (
    <p role="alert" className="rounded-md border-[1.5px] border-red-700 bg-red-50 px-4 py-3 text-sm text-red-800">
      {/* wrap-anywhere: a pasted link has no spaces to break at. */}
      <span className="font-medium wrap-anywhere">{fileName}:</span>{" "}
      {phoneMessage ? (
        <>
          <span className={DROP_WORDING}>{message}</span>
          <span className={PHONE_WORDING}>{phoneMessage}</span>
        </>
      ) : (
        message
      )}
    </p>
  );
}

/**
 * Switches an OM Workspace export's recipe between the settings it was developed with ("Edited")
 * and the camera's ("As shot"). It sits on the view tabs' row, in a light gray track so the tabs
 * stay the row's strongest controls. Both options are bold, so switching doesn't change its width.
 * The bottom margin lines its text up with the tabs'.
 */
export function SettingsSwitch({ current, onSelect }: { current: Settings; onSelect: (settings: Settings) => void }) {
  const option = (value: Settings, label: string) => {
    const active = current === value;
    return (
      <button
        type="button"
        aria-pressed={active}
        onClick={() => onSelect(value)}
        className={
          `rounded-md px-3.5 py-1 font-bold whitespace-nowrap transition-colors ${FOCUS_RING} ` +
          (active
            ? "bg-white text-black shadow-[0_1px_2px_rgb(0_0_0/0.12),0_0_0_1px_rgb(0_0_0/0.06)]"
            : "text-zinc-600 hover:text-black")
        }
      >
        {label}
      </button>
    );
  };
  return (
    <div role="group" aria-label="Settings" className="mb-2 flex gap-0.5 rounded-lg bg-zinc-100 p-[3px] text-sm">
      {option("developed", "Edited")}
      {option("camera", "As shot")}
    </div>
  );
}

function ViewButton({
  current,
  value,
  onSelect,
  children,
}: {
  current: View;
  value: View;
  onSelect: (view: View) => void;
  children: ReactNode;
}) {
  const active = current === value;
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => onSelect(value)}
      className={
        // Tabs, as on OM System's pages: bold names, a bar under the one that's showing.
        "-mb-px border-b-[3px] pt-1 pb-2.5 font-bold transition-colors " +
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black " +
        (active ? "border-black text-black" : "border-transparent text-zinc-500 hover:text-black")
      }
    >
      {children}
    </button>
  );
}

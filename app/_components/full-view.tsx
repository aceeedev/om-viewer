import type { RawSetting, Recipe } from "@/lib/recipe";
import { fullSections } from "./sections";
import { CARD, SECTION_TITLE, SettingsTable } from "./settings-table";

/**
 * Every decoded setting, plus the raw maker-note values. `developed` when the recipe is the one
 * OM Workspace developed the raw file with, whose values come from another maker-note block.
 */
export function FullView({ recipe, developed = false }: { recipe: Recipe; developed?: boolean }) {
  return (
    <div className="flex flex-col gap-8">
      {fullSections(recipe).map((section, i) => (
        <SettingsTable key={`${i}-${section.title}`} section={section} />
      ))}
      <RawTable raw={recipe.raw} block={developed ? "OM Workspace's RawDevelopment2" : CAMERA_BLOCKS[recipe.rawBlock]} />
    </div>
  );
}

/** The camera's maker-note block the raw table lists, for "Every entry in … maker-note block". */
const CAMERA_BLOCKS: Record<Recipe["rawBlock"], string> = {
  cameraSettings: "the camera's CameraSettings",
  main: "the camera's main",
};

/** The raw maker-note values, in a card that opens and closes; closed to start with. */
function RawTable({ raw, block }: { raw: RawSetting[]; block: string }) {
  const cell = "py-1.5 pr-3 first:pl-4 last:pr-4";
  return (
    <section className="flex flex-col gap-3">
      <h2 className={SECTION_TITLE}>Maker notes</h2>
      <details className={`group text-sm ${CARD}`}>
        <summary
          className={
            "flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3 font-semibold " +
            "transition-colors hover:bg-zinc-50 [&::-webkit-details-marker]:hidden " +
            "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-black"
          }
        >
          <span>
            All maker-note values <span className="font-normal text-zinc-500">({raw.length})</span>
          </span>
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="size-4 shrink-0 text-zinc-500 transition-transform group-open:rotate-180"
          >
            <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </summary>
        <div className="border-t border-zinc-200">
          {/* The names are ExifTool's (lib/recipe/tags.ts), so the values can be checked against it. */}
          <p className="px-4 py-3 text-xs text-zinc-500">Every entry in {block} maker-note block, as stored.</p>
          {/* Long names can make the table scroll sideways on a phone. Focusable so a keyboard can
              scroll it too: some browsers (Safari) don't make scrolling boxes focusable on their own. */}
          <div
            role="region"
            aria-label="Maker-note values"
            tabIndex={0}
            className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-black"
          >
            <table className="w-full border-collapse font-mono text-xs">
              <thead>
                <tr className="border-y border-zinc-200 bg-zinc-50 text-left text-zinc-500">
                  <th scope="col" className={`${cell} font-medium`}>ID</th>
                  <th scope="col" className={`${cell} font-medium`}>Name</th>
                  <th scope="col" className={`${cell} font-medium`}>Type</th>
                  <th scope="col" className={`${cell} font-medium`}>Value</th>
                </tr>
              </thead>
              <tbody>
                {raw.map((entry) => (
                  <tr key={entry.tag} className="align-top not-first:border-t not-first:border-zinc-100">
                    <td className={cell}>{entry.id}</td>
                    <td className={cell}>{entry.name ?? <span className="text-zinc-500">unknown</span>}</td>
                    <td className={`${cell} whitespace-nowrap`}>
                      {entry.type}
                      {entry.count > 1 ? `[${entry.count}]` : ""}
                    </td>
                    <td className={`${cell} break-all`}>{entry.display}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </details>
    </section>
  );
}

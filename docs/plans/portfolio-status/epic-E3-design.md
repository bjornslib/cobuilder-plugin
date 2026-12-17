# Epic Technical Solution Design: E3 — The portfolio status page

Feature: portfolio-status
Epic ID: E3

## Scope and Intent

E3 adds two read-only pages to the viewer: `#/portfolio` and `#/portfolio/<name>`. They read the entity `portfolio` of the index through `src/data/`, and they compute no state. A row of an epic opens the epic page that exists today, at `#/<program>/build/epics/<epic>`.

The epic has three observable ends. The list opens from the top bar. One portfolio shows its members and epic rows. The page shows drift, warnings, and the evidence repair steps. The order is 14, 15, 16. Slice 14 is the tracer bullet, because it wires the route, the top bar, and the data reader that slices 15 and 16 use.

Inside the boundary: the viewer files in the table, and the built `index.html`. Outside the boundary: the scoped board (E4), the fold (E2), the Work drawer, and the epic page itself. The one exception is the viewer link step that slice 15 adds to `shared/portfolio-report.md` of E2. The page links to the scoped board in slice 19 of E4, because that address does not exist before E4.

## Files Touched

A path that starts with `src/` sits under `plugins/artifact/viewer/`.

| Path | Slice | New |
|---|---|---|
| `src/data/types/portfolio.ts` | 14 | yes |
| `src/data/types/joins.ts`, `Entities.portfolio` (optional) | 14 | no |
| `src/data/bundle/entities.ts`, `emptyEntities` | 14 | no |
| `src/data/portfolio.ts` | 14 | yes |
| `src/shell/portfolio/address.ts` | 14, 15 | yes |
| `src/shell/hooks/route.ts`, `HashRead` and `RouteControl` | 14 | no |
| `src/shell/app/state/core.ts`, `src/shell/app/useShellState.ts`, `src/shell/app/state/portfolioModel.ts` | 14 | mixed |
| `src/shell/app/PaneContent.tsx`, `src/shell/app/PopulatedShell.tsx` | 14 | no |
| `src/shell/app/travel.ts`, `src/shell/app/travelMotion.tsx` | 14 | no |
| `src/shell/app/topBarProps.ts`, `src/shell/topBar/props.ts`, `src/shell/TopBar.tsx`, `src/shell/topBar/buttons.tsx`, `src/shell/testSupport/TopBar/renderBar.tsx` | 14 | no |
| `src/shell/portfolio/portfolioModel.ts` | 14, 15, 16 | yes |
| `src/shell/portfolio/PortfolioListPage.tsx` | 14 | yes |
| `src/shell/portfolio/PortfolioPage.tsx`, `memberTable.tsx`, `epicRows.tsx` | 15 | yes |
| `shared/portfolio-report.md`, the step that gives the viewer link `#/portfolio/<name>` | 15 | no |
| `src/shell/portfolio/driftList.tsx`, `evidenceHeader.tsx` | 16 | yes |
| `src/data/portfolio.test.ts`, `src/shell/portfolio/address.test.ts`, `PortfolioList.test.tsx`, `src/shell/TopBar.portfolio.test.tsx` | 14 | yes |
| `src/shell/portfolio/PortfolioPage.test.tsx`, `PortfolioRoute.test.tsx` | 15 | yes |
| `src/shell/portfolio/PortfolioDrift.test.tsx` | 16 | yes |
| `plugins/artifact/viewer/index.html` | 14, 15, 16 | no |

The file `src/shell/app/state/boardModel.ts` is the pattern for `portfolioModel.ts`: a hook that builds the model from the loaded rows. The kanban wiring in `PopulatedShell.tsx` hides the rail, and the portfolio pages do the same, because they name no work item.

## Types & Signatures

The entity types are in `03-program-design.md`. This section fixes the contracts that RED pins.

```ts
// shell/portfolio/address.ts
export type PortfolioAddress = { kind: "list" } | { kind: "one"; name: string };
export function readPortfolioAddress(hash: string): PortfolioAddress | null;   // #/portfolio, #/portfolio/<name>
export function portfolioHash(name?: string): string;

// shell/portfolio/portfolioModel.ts
export interface PortfolioListModel { rows: PortfolioListRow[]; emptyReason: string | null }
export interface PortfolioListRow { name: string; title: string; outcome: string; status: "ok" | "invalid"; href: string; counts: Record<SliceState, number> | null }
export interface PortfolioPageModel {
  name: string; title: string; outcome: string; status: "ok" | "invalid"; reason: string | null;
  evidenceLine: string; repairSteps: string[]; headline: string;
  members: MemberRowModel[]; left: MemberRowModel[];
  drift: DriftRowModel[]; warnings: string[]; unmatchedPullRequests: number[]; programsInNoPortfolio: string[];
}
export interface MemberRowModel { program: string; stage: string | null; counts: Record<SliceState, number>; epics: EpicRowModel[] }
export interface EpicRowModel { id: string; label: string; state: string; marks: PortfolioMark[]; evidence: string; href: string | null }
export function portfolioListModelOf(rows: PortfolioRows): PortfolioListModel;
export function portfolioPageModelOf(rows: PortfolioRows, designIds: ReadonlySet<string>, name: string): PortfolioPageModel | null;
```

Rules of the address:

- `#/portfolio` and `#/portfolio/` read as the list. `#/portfolio/<name>` reads as one portfolio, with the name decoded. A longer path, such as `#/portfolio/a/b`, reads null and falls to the work route.
- A design named `portfolio` loses its address to the page, as a design named `board` loses it to the board (ADR-0050). The risk is accepted in `intent.json`.
- An unknown name shows the list with a notice that names the value, as an unknown `program` does on the board.

Rules of the model:

- The page model copies the state words of the entity. It never derives one. The state of an epic row is `entity.epics[].state`, and the test shows that it equals `joins.epic_status` for the epic id.
- `href` of an epic row is `routeHref(owner, "build", "epics/<epicId>")` when the index holds a design with the owner id. The owner is the prefix of the epic id, not the member that counts the epic. It is null for an owner that is a plan folder with no design, and the row shows no link.
- The headline reads "20 of 45 slices merged, 8 integrated, 3 validated, 2 in progress, 12 planned, and 4 cut outside the total". The model builds it from `totals`, and it drops a state with a zero count. It states no percentage.
- An invalid portfolio gives `status: "invalid"`, the reason, and no member counts.
- The top bar link renders when the index holds at least one portfolio. The address still works with none, and the page shows the empty state: "No portfolio file exists in docs/architecture/portfolios."

## Slice Decomposition

1. **The page lists the portfolios and the top bar opens it.** No dependency. It adds the type, the data reader, the address, the route wiring, the list page, and the link. The end is a browser: click the link, see the list.
2. **The page shows one portfolio with its members and epic rows.** Depends on 1 and on E2 slice 13. It adds the page, the member table, and the epic rows. It also adds the step of `portfolio-report.md` that gives the viewer link, because that address exists only now. The end is a click on an epic row that opens the epic page, with one state on both pages.
3. **The page shows drift, warnings, and the evidence repair steps.** Depends on 2. It adds the drift list, the warnings, the Left list, the programs in no portfolio, the invalid reason, and the evidence header. The end is a browser on a degraded index.

## Test Plan

Run with `cd plugins/artifact/viewer && npm run test`. The tests read a small hand-written index in `src/data/testSupport/portfolio/`, shaped as the entity of `contracts.md`. Slice 20 replaces it with the golden entity.

- Slice 14, `src/data/portfolio.test.ts`. `portfolioRowsOf` reads the rows. An index with no `entities.portfolio`, and an index with schema 1.6, give no rows and throw nothing.
- Slice 14, `src/shell/portfolio/address.test.ts`. Round trip of both addresses. A hash that is not a portfolio address reads null. `#/portfolio/a%20b` decodes.
- Slice 14, `src/shell/portfolio/PortfolioList.test.tsx`. Each portfolio shows its title, its outcome, and a link. The empty state shows its reason. An invalid portfolio shows its status.
- Slice 14, `src/shell/TopBar.portfolio.test.tsx`. The link renders for an index with a portfolio, and it is absent for an index with none. It carries `aria-current="page"` on the portfolio addresses.
- Slice 15, `src/shell/portfolio/PortfolioPage.test.tsx`. The page shows the outcome, the evidence line, the headline, and one row for each member with its counts. A left member sits under Left. A member with no design shows its epic rows with no link.
- Slice 15, `src/shell/portfolio/PortfolioRoute.test.tsx`. It mounts the app with a hand-set hash. A click on an epic row writes `#/<program>/build/epics/<epic>`. The state of the row equals the state that `resolvedJoinsOf(index).epicState` gives for the same epic.
- Slice 16, `src/shell/portfolio/PortfolioDrift.test.tsx`. Each drift line shows `table_says`, `derived`, and its repair command. Warnings, the Left list, and the programs in no portfolio show. An invalid portfolio shows its reason and no counts. A portfolio with `evidence.tracker` `unreadable` shows the header and the repair steps.
- Browser check for each slice, with the ChromeDevTools MCP tools on the built viewer and real pointer input. Slice 14 clicks the top bar link. Slice 15 clicks an epic row, reloads the epic address, and opens the link that `portfolio-report.md` names. Slice 16 opens a page built from the degraded fixture.
- Guards: `tests/test_viewer_build.py` after `npm run build`, and the three viewer fixture tests named in `03-program-design.md`.

## Risks & Open Questions

- **The route reader.** `readRoute()` reads `#/portfolio/awams-pov` as work id `portfolio`. The wiring must catch the portfolio address before the work lookup, as `v.kanban` does. A test mounts the app on each address and expects no unknown-id page.
- **Rail and bounds.** The kanban page hides the rail and uses the bounded layout in `travelMotion.tsx`. The portfolio page scrolls as a long page. RED chooses the stacked layout, and the browser check shows that the pane scrolls and the top bar stays.
- **The link gate.** The link renders only for an index with a portfolio. Bjorn may want it always. The change is one condition in `topBarProps.ts`.
- **An index with no portfolio entity.** The reader treats it as an empty list. An index from before 1.7 also reads empty.
- **Member names that are not designs.** A plan folder with no design has no epic page. The row shows the epic with no link and a title tooltip that says why.
- **No mockup.** This epic derives the layout from `contracts.md` and the existing panel, table, and chip components. Gate 2b records it. Bjorn may supply a mockup before approval.

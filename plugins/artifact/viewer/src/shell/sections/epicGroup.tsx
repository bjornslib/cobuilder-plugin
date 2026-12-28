import { useMemo } from "react";

import { ListTree, ShieldQuestion } from "lucide-react";

import BasicAccordion, { type AccordionItem } from "@/components/smoothui/basic-accordion";
import type { EpicEntity } from "@/data/types";

import { Chip, Panel } from "../atoms";
import type { WorkItem } from "../model";
import { isEpicState } from "../board/status";
import { excerpt } from "../records";
import type { OpenSheet } from "./common";
import { EpicDisclosure, epicOutcome } from "./epicDisclosure";

function EpicRowTitle({ work, epic }: { work: WorkItem; epic: EpicEntity }) {
  return (
    <span className="flex min-w-0 flex-1 items-baseline gap-2.5">
      <span className="shrink-0 font-mono text-[14px] font-bold text-accent-deep">{epic.epic_id}</span>
      <span className="min-w-0 font-serif text-[16px] leading-[1.45]">
        {excerpt(epicOutcome(work, epic) ?? "No outcome recorded.", 120)}
      </span>
    </span>
  );
}

/*
  The row shows the epic state only when the word is one of the eight epic states of the
  portfolio report. The refined state of an epic outside a portfolio is `no-pull-request`,
  which is the join talking about the absence of a pull request rather than about the epic,
  so the row shows no word for it. The count is the epic's own content, so it stays.
*/
function EpicRowMeta({ count, state }: { count: number; state: string }) {
  return (
    <>
      {isEpicState(state) && <Chip title="The epic state, as the portfolio report folds it from the slice states.">{state}</Chip>}
      <Chip title="How many slices this epic owns.">
        {count} {count === 1 ? "slice" : "slices"}
      </Chip>
    </>
  );
}

interface RowContext {
  work: WorkItem;
  openSheet: OpenSheet;
  held: string | null;
  focusSlice: string | null;
}

function epicRow({ work, openSheet, held, focusSlice }: RowContext, epic: EpicEntity): AccordionItem {
  const count = work.slicesByEpic.get(epic.id)?.length ?? 0;
  const markedN = epic.epic_id === held ? focusSlice : null;
  return {
    id: epic.id,
    title: <EpicRowTitle work={work} epic={epic} />,
    meta: <EpicRowMeta count={count} state={work.epicState(epic)} />,
    content: <EpicDisclosure work={work} epicId={epic.epic_id} index={work.epics.indexOf(epic)} openSheet={openSheet} markedN={markedN} />,
  };
}

function epicRows(rows: RowContext, epics: EpicEntity[]): AccordionItem[] {
  return epics.map((epic) => epicRow(rows, epic));
}

function heldEpic(group: EpicEntity[], focusEpic: string | null): string | null {
  return focusEpic !== null && group.some((epic) => epic.epic_id === focusEpic) ? focusEpic : null;
}

interface EpicAccordionProps {
  workId: string;
  items: AccordionItem[];
  held: string | null;
}

/* The key remounts the accordion when the route's epic changes, because
   `defaultExpandedIds` is read once at mount. */
function EpicAccordion({ workId, items, held }: EpicAccordionProps) {
  return (
    <BasicAccordion
      key={`${workId}:${held ?? ""}`}
      items={items}
      allowMultiple
      idPrefix="epic"
      defaultExpandedIds={held !== null ? [`${workId}/${held}`] : []}
    />
  );
}

interface EpicGroupSectionProps {
  work: WorkItem;
  group: EpicEntity[];
  focusEpic: string | null;
  focusSlice: string | null;
  openSheet: OpenSheet;
}

/**
 * One section of the paged Build level: a run of epics in delivery order.
 *
 * The title names the range the section holds, so the strip says which epics are in the
 * box. The route's epic opens here when it falls in this run.
 */
export function EpicGroupSection({ work, group, focusEpic, focusSlice, openSheet }: EpicGroupSectionProps) {
  const held = heldEpic(group, focusEpic);
  const items = useMemo(() => epicRows({ work, openSheet, held, focusSlice }, group), [work, group, openSheet, held, focusSlice]);
  const first = group[0]?.epic_id ?? "";
  const last = group[group.length - 1]?.epic_id ?? "";
  return (
    <Panel title={`Epics ${first}–${last}`} icon={ListTree} absent={group.length === 0}
      lead={`${group.length} epics in delivery order.`} count={group.length}>
      <EpicAccordion workId={work.id} items={items} held={held} />
    </Panel>
  );
}

export function UnresolvedSlicesSection({ count }: { count: number }) {
  return (
    <Panel title="Unresolved slices" icon={ShieldQuestion} lead="Slices that belong to no epic.">
      <p className="m-0 min-w-0 font-serif text-[16px]">{count} slices belong to no epic.</p>
    </Panel>
  );
}

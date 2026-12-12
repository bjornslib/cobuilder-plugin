import { ArrowLeft, ClipboardCheck, Clock, FileText, Gauge, ShieldCheck } from "lucide-react";

import type { EpicEntity, RubricEntity, SliceEntity } from "@/data/types";
import { cn } from "@/lib/utils";

import { Bento, Box, Chip, EmptyNote, KeyValue, Panel, Tile } from "../atoms";
import { MarkdownBlock } from "../markdown";
import type { WorkItem } from "../model";
import { routeHref, sliceHref, sliceTrailHref } from "../model/routes";
import { GateSteps, NoGateRecord } from "./gates";
import { HIDDEN_RUBRIC, ScoreChip, SliceStateBadge, isClosed } from "./common";
import { SliceHoursItem } from "./sliceTrailHours";

const LINK_CLASS = cn(
  "inline-flex min-h-11 items-center gap-2 self-start rounded-sm font-mono text-[13px] font-bold text-accent-deep",
  "underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
);

export function OpenTrailLink({ workId, n }: { workId: string; n: number }) {
  return (
    <a href={sliceTrailHref(workId, n)} className={LINK_CLASS}>
      Open the build trail
    </a>
  );
}

function BackLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} className={LINK_CLASS}>
      <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
      {children}
    </a>
  );
}

function epicOf(work: WorkItem, slice: SliceEntity): EpicEntity | undefined {
  return work.epics.find((epic) => work.slicesByEpic.get(epic.id)?.includes(slice));
}

interface TrailProps {
  work: WorkItem;
  slice: SliceEntity;
}

function DesignFacts({ work, slice }: TrailProps) {
  const epic = epicOf(work, slice);
  const epicText = epic ? [epic.epic_id, epic.title].filter(Boolean).join(" — ") : "no epic";
  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-5 gap-y-2">
      <KeyValue label="design" value={work.id} />
      <KeyValue label="epic" value={epicText} />
    </div>
  );
}

function DesignItem({ work, slice }: TrailProps) {
  return (
    <div data-trail-item="design" className="flex min-w-0 flex-col gap-3">
      <p className="m-0 font-serif text-[17px] leading-[1.45] text-foreground">{slice.title}</p>
      <DesignFacts work={work} slice={slice} />
      <Box label="Ends with">{slice.ends_with || "The slice records no ends-with condition."}</Box>
    </div>
  );
}

function GatesItem({ work }: { work: WorkItem }) {
  const steps = work.gateSteps ?? [];
  return (
    <div data-trail-item="gates" className="min-w-0">
      {steps.length > 0 ? <GateSteps steps={steps} /> : <NoGateRecord />}
    </div>
  );
}

const STARTS_WITH_H1 = /^\s*#\s/;

/** The body names itself with an H1, so a second title line above it would repeat the name. */
function RubricDocument({ rubric }: { rubric: RubricEntity }) {
  const named = STARTS_WITH_H1.test(rubric.body_md);
  return (
    <>
      {named ? null : <p className="m-0 font-serif text-[17px] text-foreground">{rubric.title}</p>}
      <div className="min-w-0 overflow-x-auto">
        <MarkdownBlock markdown={rubric.body_md} />
      </div>
    </>
  );
}

function RubricBody({ work, slice }: TrailProps) {
  if (!isClosed(slice)) return <p className="m-0 font-serif text-[16px] text-ink-dim">{HIDDEN_RUBRIC}</p>;
  const rubric = work.rubricBySlice.get(slice.id);
  if (!rubric) return <EmptyNote>No rubric document exists for slice {slice.n}.</EmptyNote>;
  return <RubricDocument rubric={rubric} />;
}

function RubricItem(props: TrailProps) {
  return (
    <div data-trail-item="rubric" className="flex min-w-0 flex-col gap-3">
      <RubricBody {...props} />
    </div>
  );
}

function ValidatorItem({ slice }: { slice: SliceEntity }) {
  const scored = slice.score !== null && /\d/.test(slice.score);
  return (
    <div data-trail-item="validator" className="flex min-w-0 flex-wrap items-center gap-2">
      {scored ? <ScoreChip score={slice.score} /> : <Chip dashed className="text-ink-faint">unrecorded</Chip>}
      <Chip title="How many attempts the slice loop took.">
        {slice.attempts} {slice.attempts === 1 ? "attempt" : "attempts"}
      </Chip>
      <SliceStateBadge slice={slice} />
    </div>
  );
}

function ValidatorPanel({ slice }: { slice: SliceEntity }) {
  return (
    <Tile span="narrow" className="self-start">
      <Panel title="Validator score" icon={Gauge}><ValidatorItem slice={slice} /></Panel>
    </Tile>
  );
}

function TrailPanels({ work, slice }: TrailProps) {
  return (
    <Bento>
      <Panel span="half" title="Design record" icon={FileText}><DesignItem work={work} slice={slice} /></Panel>
      <Panel span="half" title="Gate approvals" icon={ShieldCheck}><GatesItem work={work} /></Panel>
      <Panel span="band" title="Rubric" icon={ClipboardCheck}><RubricItem work={work} slice={slice} /></Panel>
      <ValidatorPanel slice={slice} />
      <Panel span="wide" title="Hours" icon={Clock}><SliceHoursItem hours={work.hoursBySlice.get(slice.id)} /></Panel>
    </Bento>
  );
}

function NoSlice({ work, n }: { work: WorkItem; n: string | null }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <BackLink href={routeHref(work.id, "build", "epics")}>Back to the epics page</BackLink>
      <EmptyNote>No slice {n} exists in this work.</EmptyNote>
    </div>
  );
}

const STALE_INDEX =
  "The index is older than schema 1.6. It holds no hours, and it can hold the text of an open rubric. Run shared/build_index.py to rebuild it.";

function TrailPage({ work, slice }: TrailProps) {
  const epic = epicOf(work, slice);
  const back = epic ? sliceHref(work.id, epic.epic_id, slice.n) : routeHref(work.id, "build", "epics");
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <BackLink href={back}>{`Back to slice ${slice.n} on the epics page`}</BackLink>
      {work.hoursIndexed ? null : <EmptyNote>{STALE_INDEX}</EmptyNote>}
      <TrailPanels work={work} slice={slice} />
    </div>
  );
}

export function SliceTrailSection({ work, n }: { work: WorkItem; n: string | null }) {
  const slice = work.slices.find((one) => String(one.n) === n);
  return slice ? <TrailPage work={work} slice={slice} /> : <NoSlice work={work} n={n} />;
}

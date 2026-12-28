import type { DesignRecords } from "@/data/bundle";
import golden from "@/data/testSupport/portfolio/awamsEntity.json";
import type { DesignEntity, EpicEntity, RecordIndex } from "@/data/types";
import type { PortfolioEntity } from "@/data/types/portfolio";

import { EMPTY_ENTITIES, EMPTY_JOINS } from "../emptyIndex";

/** The index entity of the AWAMS-shaped fixture, as the Python chain test writes it. */
export const AWAMS = golden as unknown as PortfolioEntity;
export const AWAMS_NAME = "awams-pov";
export const PAGE_HASH = `#/portfolio/${AWAMS_NAME}`;
export const BOARD_HASH = `#/board?portfolio=${AWAMS_NAME}`;
export const SLICES_HASH = `${BOARD_HASH}&cards=slices`;

/** The column of the scoped board for each epic word. This list is the map of the epic design, not the code. */
export const COLUMN_OF_WORD: Record<string, string> = {
  planned: "Planned",
  "in progress": "In progress",
  validated: "In progress",
  integrated: "In progress",
  merged: "Done",
  "merged by pull request": "Done",
  unknown: "Unknown",
  cut: "Cut",
};
export const LABELS = ["Planned", "In progress", "Done", "Unknown", "Cut"];

/** The outcome that the design file of the fixture writes for one epic. It tells the epic pages apart. */
export const outcomeOf = (epic: string): string => `The outcome of ${epic.split("/")[0]} ${epic.split("/")[1]}.`;

const designIds = AWAMS.members.map((one) => one.program);
const stageOf = (program: string): string => AWAMS.members.find((one) => one.program === program)?.stage ?? "approved";
const design = (program: string): DesignEntity => ({ id: program, name: program, outcome: `The outcome of ${program}.`, stage: stageOf(program) });

/** Each counted epic, and `sn-pov/E4`, which `sn-board` delivers and the portfolio counts under `sn-board/E1`. */
const EPIC_IDS = [...AWAMS.epics.map((one) => one.id), "sn-pov/E4"];
const epicEntity = (id: string): EpicEntity => {
  const [owner, epicId] = id.split("/");
  return { id, design: owner, epic_id: epicId, branch: `design/${owner}/${owner}-${epicId}`, pr: null, state: "open", note: null };
};

/** The words of `joins.epic_status` as the index build writes them. `sn-pov/E4` is not counted, so it reads unstarted. */
const EPIC_STATUS: Record<string, string> = {
  ...Object.fromEntries(AWAMS.epics.map((one) => [one.id, one.state])),
  "sn-pov/E4": "unstarted",
};

export const AWAMS_INDEX: RecordIndex = {
  schema_version: "1.7",
  sources: { git_head: "0123456789abcdef", trees: {} },
  entities: {
    ...EMPTY_ENTITIES,
    design: designIds.map(design),
    epic: EPIC_IDS.map(epicEntity),
    portfolio: [AWAMS],
  } as unknown as RecordIndex["entities"],
  joins: { ...EMPTY_JOINS, epic_status: EPIC_STATUS },
};

const goalEpic = (id: string) => ({ id: id.split("/")[1], outcome: outcomeOf(id), branch: `design/${id}`, pr: null, state: "planned" });
export const AWAMS_DESIGNS = Object.fromEntries(
  designIds.map((program) => [
    program,
    {
      goal: {
        name: program,
        outcome: `The outcome of ${program}.`,
        stage: stageOf(program),
        epics: EPIC_IDS.filter((id) => id.startsWith(`${program}/`)).map(goalEpic),
      },
    },
  ]),
) as unknown as DesignRecords;

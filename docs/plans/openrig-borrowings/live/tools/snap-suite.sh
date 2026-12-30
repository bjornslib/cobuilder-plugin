#!/usr/bin/env bash
# snap-suite.sh [filters]: the suite of the committed design branch on the studio, from a clean export.
R=/Users/theb/Documents/Windsurf/cobuilder-plugin/.claude/worktrees/openrig-borrowings; S=/tmp/e2e/snap
rm -rf $S; mkdir -p $S; git -C $R archive HEAD priority-dev docs/architecture DDD-VOCABULARY.md | tar -x -C $S
cp $R/priority-dev/hosts/durable/team_lead_machine/known_hosts $S/priority-dev/hosts/durable/team_lead_machine/
git -C $R log --oneline -1 | cat; exec /tmp/e2e/suite-studio.sh $S "$@"

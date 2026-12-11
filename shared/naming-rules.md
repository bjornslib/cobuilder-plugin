---
title: "Naming rules: how to name a package, a file, and a test"
type: reference
status: active
last_verified: 2026-12-09
owner: bjoerns
---

# Naming rules

Use these rules when you name a new package, file, test, or probe folder. A
package is a folder of code. A glossary term is a term in `DDD-VOCABULARY.md`.
The architect design mode and the implement build skill both load this file.

1. A package name is a noun phrase of one to three words in snake case: a
   domain noun and a role noun, such as `steer_gate/`, `stop_delivery/`, or
   `waiting_work_report/`.
2. A package name holds no verb and forms no sentence. Write
   `team_lead_sandbox_runner/`, not `team_leads_run_in_sandboxes/`.
3. A package name says what the package gives, not which technical layer it
   is. Do not use `tools/`, `hooks/`, `gateway/`, `models/`, `handlers/`,
   `services/`, or `tests/`.
4. A file name is the glossary term that the file holds, such as
   `steer_gate.ts` or `child_reading.ts`. Do not use `utils`, `helpers`,
   `types`, `common`, `manager`, `config`, or a bare `index`. The one exception
   is the entry file that a host requires.
5. A test sits beside its file as `<file>.test.ts`. Fakes and fixtures that
   many tests share go in `test_support/`.
6. A package holds seven code files or fewer. Split a larger package into
   sub-packages by what each part gives, never by layer.
7. A sub-package narrows its parent, such as
   `policy_execution/unpressed_steer_decisions/`. Code that serves the whole
   parent stays one level up.
8. A package reaches another package only through a port file that names the
   port, such as `team_lead_route.ts`.
9. A probe folder names the unknown that it measures, such as
   `probes/host_survival/`, and it holds its record.

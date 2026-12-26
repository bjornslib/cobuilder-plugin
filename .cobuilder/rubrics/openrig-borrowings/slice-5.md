# Rubric: Slice 5: Job files survive a machine restart

Feature: openrig-borrowings
Epic: openrig-borrowings/E1
Slice goal: The files of each team lead sit in the jobs folder on disk, and a team lead sees only its own.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

## Criteria

### C1: The temporary folder sits in the job folder [CRITICAL]
**Must be true:** A team lead in the sandbox gets `<jobsRoot>/<childId>/tmp` as its `/tmp`, and no memory folder. The inspector and the repo git sandboxes still get a memory `/tmp`. With no sandbox, `TMPDIR` names the job `tmp` folder.
**Evidence to check:**
- Read and run the launch script tests. Check the argument list for each mode.
- On Linux with `bwrap`, write a file in `/tmp` from one launch and read it from the next.
**Scoring:**
- 1.0: every mode is checked, and a real `bwrap` run is quoted in the attempt
- 0.5: only the argument list is checked
- 0.0: `/tmp` of a team lead is still a memory folder

### C2: A team lead sees no other job [CRITICAL]
**Must be true:** A team lead cannot read the `tmp`, work, or session folder of another team lead, and cannot read the `/tmp` of the machine.
**Evidence to check:**
- Read and run the test that launches two team leads and reads across them. It needs Linux and `bwrap`.
**Scoring:**
- 1.0: both reads fail in a test
- 0.5: the bind list is checked, and no read is tried
- 0.0: one team lead can read the other

### C3: The host refuses a start with no jobs folder
**Must be true:** With `--team-leads` or `--team-lead-task` and no `--jobs-root`, the web host exits with a message that names the flag, and starts nothing. A `--store` or `--jobs-root` under `/tmp` gives one warning. A host with no team leads starts as before.
**Evidence to check:**
- Read and run the web host tests.
**Scoring:**
- 1.0: the refusal, the warning, and the host with no team leads are each tested
- 0.5: the refusal only
- 0.0: team leads start with no jobs folder

## Regression check

- All tests that passed before this slice still pass. A test that started team leads with no jobs root now passes one.

## Out of scope: do not penalise

- Removing old job folders.
- Moving code out of the probes.

# Contracts: review-findings-feedback

Every entry below is a prediction from ADR-0051. No code exists yet. Gate 3
of the build may change an entry, and each name of a file or a command is a
proposal.

The design touches two public surfaces: the commands of one new script, and
the HTML marks of the finding type block. It adds two durable data shapes: the
joined findings record and the marks file.

## Endpoints

### The commands of `shared/review_findings.py`

The script runs with `uv run` and imports the standard library only. It is a
thin CLI. The modules of the key, the join, the render, and the gate sit in
the package `shared/review_findings_lib/`, as `tracker.py` and `tracker_port/`
do. The CLI and the package have different names, so an import of the package
never finds the script. Each command reads records and writes a record or
HTML. No command writes a judgment or a mark of its own.

| Command | Reads | Writes |
|---|---|---|
| `join` | `habit-smells.json`, `structure-findings.json`, and the judgment files of the sub agents | The joined findings record, with `mark` null on each finding |
| `render` | The joined findings record | One HTML fragment for the technical report. It holds a finding type block for each type and the inline page script |
| `gate` | The joined findings record and one marks file | The checked marks into the record, and a result on stdout |

### The judgment files of the sub agents

The join reads each judgment file as input. A judgment file can have the
shape of `docs/architecture/review/review-findings-2026-11-30.json`. In that
shape, each finding holds `id`, `type`, `raw`, and `judgment.judgment`.

- The join does not use `id` as a key, because `id` is a position in one scan.
- The join computes the review key from `type` and `raw`. A structure finding
  holds its key in `raw.key`.
- The join copies `judgment.judgment` into `judgment.value` of the new record.
  The other judgment fields stay the same.

The old file stays as it is. No migration rewrites it.

### The result of `gate`

The gate reads the marks file with `json.loads` and an `object_pairs_hook`.
The hook fails on a key that occurs twice in one JSON object. The default
parser keeps the last duplicate in silence, so the hook is necessary.

| Case | Result |
|---|---|
| A key occurs twice in the marks file | Fail. The record does not change |
| A mark value is not `fix`, `drop`, or `undecided` | Fail. The record does not change |
| A key that the record does not hold | The key goes in `stale`. The other marks still apply |
| The `file_sha` of a mark differs from the `file_sha` of its finding in the record | The key goes in `stale`, and its mark does not apply. The other marks still apply |
| `record_commit` differs from the commit of the record | A warning in `warnings`. The marks still apply |
| A finding with the effective mark `undecided` | It stays `undecided`. The gate never changes it to `fix` |

The result on stdout is one JSON object, for a pass and for a fail. A fail
holds `ok` false and `error`.

```json
{"ok": true, "applied": 12, "stale": ["<key>"], "warnings": ["record_commit differs"]}
```

The exit code is 0 for a pass, with or without a warning, and 1 for a fail.
The exact codes are open until Gate 3.

### The HTML of the finding type block

The render test parses these marks with `html.parser`. The page script reads
the same marks.

| Mark | Where | Meaning |
|---|---|---|
| `<section data-type="<type>">` | One for each finding type | The block of one type |
| `data-family` | On the section | `habit` or `structure` |
| `data-count` | On the section | The count of findings of the type in the record |
| `<details>` with no `open` attribute | One in each section | The closed list of all findings of the type |
| `data-key="<review key>"` | On each finding row | The key of the row in the record |
| `data-judgment` | On each finding row | The judgment value of the row |
| `data-recommended` | On each finding row | The recommended mark of the row |
| `data-file-sha` | On each finding row | The `file_sha` of the row in the record |
| A radio group with the values `fix`, `drop`, and `undecided` | On each finding row | The mark of the row. The group starts at the recommended mark of the row |

Three example rows sit outside the `<details>` element. The `<details>`
element holds one row for each finding of the type, so the examples also
appear there. Each of the two rows of an example has its own radio group. The
page script keeps the two groups at the same mark.

### The page script

The script is inline, and the page loads no other file. Each radio group
starts at the recommended mark of its row, and the row shows that mark next to
its judgment. A Copy button builds the marks file from each row whose checked
mark is `fix` or `drop`. A preselected row is included, so the file can hold
about 1,000 entries. Each entry holds the `file_sha` of its row. The
script writes the file to the clipboard. When the clipboard refuses the write,
the page shows the file text in a text box, so the person can copy it by hand.

## Data models

### The joined findings record, `docs/architecture/review/review-findings.json`

```json
{"schema": 1, "commit": "<sha>", "date": "2026-12-20",
 "sources": {"habit": "habit-smells.json", "structure": "structure-findings.json"},
 "marks": null,
 "findings": [{
   "key": "explicit-any|plugins/cobuilder-memory/tests/hindsight.test.ts|3f9a1c2b7d04",
   "type": "explicit-any", "family": "habit",
   "raw": {"file": "...", "line": 44, "message": "...", "source": "eslint:..."},
   "file_sha": "<git blob sha of the file at the scan commit>",
   "judgment": {"value": "false", "confidence": "high", "reason": "...",
                "evidence": "...", "fix": null, "effort": null, "group": null},
   "mark": null}]}
```

| Field | Meaning |
|---|---|
| `commit` | The commit of the scan |
| `sources` | The file names of the two input records |
| `marks` | Null until a gate passes. Then `file` is the path of the marks file that the gate read, `record_commit` is the commit that the marks file names, and `checked_on` is the date of the check, as `YYYY-MM-DD` |
| `findings[].key` | The review key. It is unique in the record |
| `findings[].type` | The type of the finding. A structure type keeps the prefix `structure:`, as in the scan of 2026-11-30 |
| `findings[].family` | `habit` or `structure` |
| `findings[].raw` | The finding as the scan gave it. A structure finding holds its `facts` here |
| `findings[].file_sha` | The blob hash of the file. A later run keeps a saved judgment when the key and this hash stay the same |
| `findings[].judgment.value` | `debt`, `accepted`, `false`, or `unjudged`. A finding that no sub agent judged holds `unjudged` |
| `findings[].mark` | Null until a gate passes. Then it holds the effective mark: `fix`, `drop`, or `undecided` |

### The review key

| Family | Key |
|---|---|
| `habit` | `<type>\|<path>\|<hash>`. The hash is the first 12 hex characters of the SHA-256 of the source line, with its white space at the two ends removed |
| `habit`, an equal finding | The key above with the suffix `#2`, `#3`, and so on, in line order |
| `structure` | The `key` of the finding in `structure-findings.json`, with no change |

A finding with no source line uses the line number in place of the hash.
This case is open until Gate 3. An edit of the source line makes the old key
unknown, so the gate reports a mark on it as stale.

### The marks file

The person pastes the file into the chat. The agent saves it as
`docs/architecture/review/review-marks-<date>.json`.

```json
{"schema": 1, "record": "review-findings.json", "record_commit": "<sha>",
 "marks": {"<review key>": {"mark": "drop", "file_sha": "<sha>", "note": "a test stub"}}}
```

| Field | Meaning |
|---|---|
| `record` | The file name of the joined findings record |
| `record_commit` | The `commit` of the record that the page shows |
| `marks` | One entry for each finding that a person marked `fix` or `drop` |
| `marks[].mark` | `fix`, `drop`, or `undecided`. An `undecided` entry has the same effect as no entry |
| `marks[].file_sha` | The `file_sha` of the finding on the page. The gate compares it with the record |
| `marks[].note` | Optional. One sentence of 25 words or fewer |

### The first value of a mark

The page preselects a recommended mark for each row, from the judgment of the
row.

| Judgment | Recommended mark |
|---|---|
| `debt` | `fix` |
| `false` | `drop` |
| `accepted` | `drop` |
| `unjudged` | `undecided` |

The recommended mark is a start for the person. It is not a mark. The gate
never reads a judgment and never derives a mark. Only the marks file that the
person copies and pastes sets a mark.

The effective mark of a finding is its checked entry in the marks file. A
finding with no entry, or with a stale entry, keeps `undecided`. The backlog
step reads only findings whose effective mark is `fix`, from a record that a
gate passed.

## Tests

| Test | done_when |
|---|---|
| Join a scan, then join a second scan of the same commit. Each review key of the first record is in the second record, with the same `file_sha` | 1 |
| A marks file with a duplicate key fails the gate, and the record does not change | 3 |
| A mark whose `file_sha` differs from the record goes in `stale`, and its finding stays `undecided` | 3 |
| A join of a finding judged `debt` gives the mark `undecided`, and only a marks file sets `fix` | 3 |
| A row judged `debt` renders with `fix` checked and `data-recommended` set to `fix`, and a row judged `unjudged` renders with `undecided` checked | 2 |

### What the score reads

No score input reads `judgment`, `mark`, or `marks`. A test compares the score
input with and without a marks file.

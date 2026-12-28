// Asks the ESLint of the project how it resolves a config for each file.
// Input, on stdin: {"files": [...], "config": path or null}. The working folder
// is the git root, which is also the folder habit-hooks runs ESLint from.
// Output: {"unconfigured": [...], "unmatched": [...]}.
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

const UNMATCHED = "no matching configuration";
const TYPESCRIPT = /\.tsx?$/;

async function probe(eslint, file, found) {
  if (!(await eslint.findConfigFile(file))) {
    found.unconfigured.push(file);
    return;
  }
  if (!TYPESCRIPT.test(file)) return;
  const [result] = await eslint.lintText("", { filePath: file, warnIgnored: true });
  const messages = result?.messages ?? [];
  if (messages.some((m) => m.message.includes(UNMATCHED))) found.unmatched.push(file);
}

async function main() {
  const { files, config } = JSON.parse(fs.readFileSync(0, "utf8"));
  const { ESLint } = createRequire(path.join(process.cwd(), "probe.js"))("eslint");
  const eslint = new ESLint(config ? { overrideConfigFile: config } : {});
  const found = { unconfigured: [], unmatched: [] };
  for (const file of files) await probe(eslint, file, found);
  process.stdout.write(JSON.stringify(found));
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 2;
});

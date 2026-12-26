import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { onTestFinished, test } from "vitest";

import { buildPdf, renderResumeDocument } from "@lib/index.mjs";
import { fixture } from "@test/fixture.mjs";

// Real child process + temporary filesystem, with only the TeX executable replaced.
function harness(mode = "success") {
  const directory = mkdtempSync(join(tmpdir(), "resume-build-test-"));
  const bin = join(directory, "bin");
  mkdirSync(bin);
  const out = join(directory, "document with spaces");
  const previousPath = process.env.PATH;
  process.env.PATH = `${bin}:${previousPath}`;
  onTestFinished(() => {
    process.env.PATH = previousPath;
    rmSync(directory, { recursive: true, force: true });
  });
  writeFileSync(
    join(bin, "pdflatex"),
    `#!${process.execPath}
import { writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
const args = process.argv.slice(2);
const output = args.find((a) => a.startsWith('-output-directory='))?.slice('-output-directory='.length) ?? process.cwd();
const stem = basename(args.at(-1), '.tex');
writeFileSync(${JSON.stringify(join(directory, "invocation.json"))}, JSON.stringify({ args, cwd: process.cwd() }));
writeFileSync(join(output, stem + '.log'), 'synthetic compiler log');
${mode !== "no-pdf" ? `writeFileSync(join(output, stem + '.pdf'), ${JSON.stringify(mode === "fail" ? "broken partial PDF" : "synthetic complete PDF")});` : ""}
${mode === "fail" ? "console.log('synthetic compiler failure'); process.exit(1);" : ""}
`,
    { mode: 0o755 },
  );

  return { directory, out };
}

test("a compiler exit without a PDF preserves previous outputs and keeps diagnostics", () => {
  const { directory, out } = harness("no-pdf");
  writeFileSync(`${out}.tex`, "known-good TeX");
  writeFileSync(`${out}.pdf`, "known-good PDF");
  assert.throws(() => buildPdf(fixture(), out), /pdflatex produced no PDF/);
  assert.equal(readFileSync(`${out}.tex`, "utf8"), "known-good TeX");
  assert.equal(readFileSync(`${out}.pdf`, "utf8"), "known-good PDF");
  assert.equal(readFileSync(`${out}.log`, "utf8"), "synthetic compiler log");
  assert.ok(!readdirSync(directory).some((name) => name.startsWith(".resume-template-")));
});

test("successful PDF builds publish both files without shell escape or changing the destination cwd", () => {
  const { directory, out } = harness();
  buildPdf(fixture(), out);
  assert.match(readFileSync(`${out}.tex`, "utf8"), /Sep 2026 -- Present/);
  assert.equal(readFileSync(`${out}.pdf`, "utf8"), "synthetic complete PDF");
  const invocation = JSON.parse(readFileSync(join(directory, "invocation.json"), "utf8"));
  assert.ok(invocation.args.includes("-no-shell-escape"));
  assert.equal(realpathSync(invocation.cwd), realpathSync(directory));
  assert.ok(!readdirSync(directory).some((name) => name.startsWith(".resume-template-")));
});

test("PDF builds retain relative input access through a symlinked destination", () => {
  const { directory } = harness();
  const destination = join(directory, "destination");
  const alias = join(directory, "destination alias");
  mkdirSync(destination);
  symlinkSync(destination, alias, "dir");
  writeFileSync(join(destination, "relative-input.tex"), "destination-relative input");
  buildPdf(fixture(), join(alias, "document"));

  const invocation = JSON.parse(readFileSync(join(directory, "invocation.json"), "utf8"));
  assert.equal(realpathSync(invocation.cwd), realpathSync(destination));
  assert.equal(
    readFileSync(join(invocation.cwd, "relative-input.tex"), "utf8"),
    "destination-relative input",
  );
  assert.equal(readFileSync(join(destination, "document.pdf"), "utf8"), "synthetic complete PDF");
  assert.ok(!readdirSync(destination).some((name) => name.startsWith(".resume-template-")));
});

test("buildPdf validates before filesystem writes or TeX execution", () => {
  const { directory, out } = harness();
  const data = fixture();
  data.work[0].startDate = "2026-09-32";
  assert.throws(() => buildPdf(data, out), /\/work\/0\/startDate/);
  assert.equal(existsSync(`${out}.tex`), false);
  assert.equal(existsSync(join(directory, "invocation.json")), false);
  assert.ok(!readdirSync(directory).some((name) => name.startsWith(".resume-template-")));
});

test.each([["missing"], ["blank", " "]])(
  "CLI refuses a %s name before writing output",
  (_, name) => {
    const { directory, out } = harness();
    const data = fixture();
    data.basics.name = name;
    const input = join(directory, "input.json");
    writeFileSync(input, JSON.stringify(data));

    const result = spawnSync(
      process.execPath,
      [resolve("bin/resume-template.mjs"), input, out, "--template", "cv"],
      { encoding: "utf8", timeout: 10_000 },
    );

    assert.equal(result.status, 1);
    assert.match(result.stderr, /\/basics\/name must not be empty/);
    assert.deepEqual(readdirSync(directory).toSorted(), ["bin", "input.json"]);
  },
);

test("CLI usage errors retain stderr and a failing exit status", () => {
  const result = spawnSync(process.execPath, [resolve("bin/resume-template.mjs")], {
    encoding: "utf8",
    timeout: 10_000,
  });

  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /^Usage: resume-template/);
});

test.each([
  ["an unknown flag", ["--bogus"], "Unknown option '--bogus'"],
  ["a flag without its value", ["--template"], "'--template <value>' argument missing"],
  ["an extra positional argument", ["Doe"], "Doe"],
  ["a missing directory", ["--search-path", "missing"], "--search-path"],
  ["a file as a directory", ["--search-path", "input.json"], "--search-path"],
  ["an empty directory argument", ["--search-path="], "--search-path"],
])("CLI reports %s with the usage line and writes nothing", (_, args, problem) => {
  const { directory, out } = harness();
  const input = join(directory, "input.json");
  writeFileSync(input, JSON.stringify(fixture()));

  const result = spawnSync(
    process.execPath,
    [resolve("bin/resume-template.mjs"), input, out, ...args],
    { cwd: directory, encoding: "utf8", timeout: 10_000 },
  );

  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.ok(result.stderr.split("\n")[0].includes(problem), result.stderr);
  assert.match(result.stderr, /^Usage: resume-template/m);
  assert.doesNotMatch(result.stderr, /^\s+at |node:internal/m);
  assert.deepEqual(readdirSync(directory).toSorted(), ["bin", "input.json"]);
});

test("CLI --search-path matches the API renderer and keeps TeX escaping", () => {
  const { directory, out } = harness();
  const searchPath = join(directory, "custom templates");
  const sections = join(searchPath, "resume", "sections");
  mkdirSync(sections, { recursive: true });
  writeFileSync(
    join(sections, "summary.tex"),
    "<% if basics.summary %>\\section{Profile}\n<< basics.summary | tex >>\n<% endif %>",
  );
  const data = fixture();
  data.basics.summary = "Research & development 10% {x}";
  const input = join(directory, "input.json");
  writeFileSync(input, JSON.stringify(data));

  const result = spawnSync(
    process.execPath,
    [resolve("bin/resume-template.mjs"), input, out, "--search-path", searchPath],
    { encoding: "utf8", timeout: 10_000 },
  );

  assert.equal(result.status, 0, result.stderr);
  const tex = readFileSync(`${out}.tex`, "utf8");
  assert.equal(tex, renderResumeDocument(data, { searchPaths: [searchPath] }));
  assert.ok(
    tex.includes(String.raw`\section{Profile}` + "\nResearch \\& development 10\\% \\{x\\}"),
  );
  assert.doesNotMatch(tex, /\\section\{Summary\}/);
});

test("CLI follows symlinks before resolving .. in --search-path", () => {
  const { directory, out } = harness();
  const sections = join(directory, "real", "overrides", "resume", "sections");
  mkdirSync(sections, { recursive: true });
  mkdirSync(join(directory, "real", "nested"));
  symlinkSync("real/nested", join(directory, "bridge"), "dir");
  writeFileSync(join(sections, "summary.tex"), "\\section{Profile}\n");
  writeFileSync(join(directory, "input.json"), JSON.stringify(fixture()));

  const result = spawnSync(
    process.execPath,
    [resolve("bin/resume-template.mjs"), "input.json", out, "--search-path", "bridge/../overrides"],
    { cwd: directory, encoding: "utf8", timeout: 10_000 },
  );

  assert.equal(result.status, 0, result.stderr);
  const tex = readFileSync(out + ".tex", "utf8");
  assert.match(tex, /\\section\{Profile\}/);
  assert.match(tex, /\\section\{Experience\}/);
  assert.doesNotMatch(tex, /\\section\{Summary\}/);
});

test("CLI without --search-path uses the bundled templates", () => {
  const { directory, out } = harness();
  const data = fixture();
  const input = join(directory, "input.json");
  writeFileSync(input, JSON.stringify(data));

  const result = spawnSync(process.execPath, [resolve("bin/resume-template.mjs"), input, out], {
    encoding: "utf8",
    timeout: 10_000,
  });

  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(`${out}.tex`, "utf8"), renderResumeDocument(data));
});

test("CLI --search-path fails visibly when a custom partial is missing", () => {
  const { directory, out } = harness();
  const searchPath = join(directory, "templates");
  mkdirSync(join(searchPath, "resume"), { recursive: true });
  writeFileSync(join(searchPath, "resume.tex"), '<% include "resume/sections/missing.tex" %>\n');
  const input = join(directory, "input.json");
  writeFileSync(input, JSON.stringify(fixture()));
  writeFileSync(`${out}.tex`, "known-good TeX");
  writeFileSync(`${out}.pdf`, "known-good PDF");

  const result = spawnSync(
    process.execPath,
    [resolve("bin/resume-template.mjs"), input, out, "--search-path", searchPath],
    { encoding: "utf8", timeout: 10_000 },
  );

  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /missing\.tex/);
  assert.equal(readFileSync(`${out}.tex`, "utf8"), "known-good TeX");
  assert.equal(readFileSync(`${out}.pdf`, "utf8"), "known-good PDF");
  assert.equal(existsSync(join(directory, "invocation.json")), false);
});

test("CLI compiler failures preserve diagnostics and previous output files", () => {
  const { directory, out } = harness("fail");
  const input = join(directory, "input.json");
  writeFileSync(input, JSON.stringify(fixture()));
  writeFileSync(`${out}.tex`, "known-good TeX");
  writeFileSync(`${out}.pdf`, "known-good PDF");

  const result = spawnSync(process.execPath, [resolve("bin/resume-template.mjs"), input, out], {
    encoding: "utf8",
    timeout: 10_000,
  });

  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /pdflatex failed.*see [\s\S]*synthetic compiler failure/);
  assert.equal(readFileSync(`${out}.tex`, "utf8"), "known-good TeX");
  assert.equal(readFileSync(`${out}.pdf`, "utf8"), "known-good PDF");
  assert.equal(readFileSync(`${out}.log`, "utf8"), "synthetic compiler log");
});

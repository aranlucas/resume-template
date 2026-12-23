import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished, test } from "vitest";
import { parse } from "yaml";

import { assertPdfToolchain } from "./pdf-preflight.mjs";

const workflow = parse(
  readFileSync(new URL("../.github/workflows/build-resume.yml", import.meta.url), "utf8"),
);

const step = (name) => workflow.jobs.build.steps.find((item) => item.name === name);

function fakeTools(missingFile = "fontawesome.sty") {
  const bin = mkdtempSync(join(tmpdir(), "resume-tools-"));
  onTestFinished(() => rmSync(bin, { recursive: true, force: true }));

  for (const tool of ["pdflatex", "pdfinfo", "pdftotext"]) {
    symlinkSync(process.execPath, join(bin, tool));
  }

  writeFileSync(
    join(bin, "kpsewhich"),
    `#!/bin/sh\n[ "$1" = "${missingFile}" ] && exit 1\necho "/fake/$1"\n`,
    { mode: 0o755 },
  );

  return bin;
}

test("PDF preflight names a missing CV TeX file", () => {
  const bin = fakeTools();
  assert.throws(
    () => assertPdfToolchain({ ...process.env, PATH: bin }),
    (error) =>
      /Missing TeX file: fontawesome\.sty/.test(error.message) &&
      !/Missing tool:/.test(error.message),
  );
});

test("PDF preflight names missing Poppler tools", () => {
  const bin = fakeTools("none");
  rmSync(join(bin, "pdfinfo"));
  assert.throws(
    () => assertPdfToolchain({ ...process.env, PATH: bin }),
    (error) =>
      /Missing tool: pdfinfo/.test(error.message) && !/Missing TeX file:/.test(error.message),
  );
});

test("the reusable workflow verifies PDFs through the documented command", () => {
  assert.equal(step("Verify PDF behavior").run, "pnpm check:pdf");
  const legacy = step("Verify PDF behavior for older template refs");
  assert.match(legacy.run, /pnpm test:pdf\s+pnpm test:e2e/);
  assert.equal(legacy.if, step("Check TeX and Poppler for older template refs").if);
});

test("an unreadable PDF fails the build before artifact upload", () => {
  const build = step("Build PDF");

  const result = spawnSync(
    "/bin/bash",
    [
      "-eo",
      "pipefail",
      "-c",
      `
    node() { return 0; }
    pdfinfo() { echo "invalid PDF" >&2; return 1; }
    ${build.run}
  `,
    ],
    { encoding: "utf8" },
  );

  assert.match(result.stderr, /invalid PDF/);
  assert.notEqual(result.status, 0);
});

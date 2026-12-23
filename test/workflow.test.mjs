import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished, test } from "vitest";
import { parse } from "yaml";

const workflow = parse(
  readFileSync(new URL("../.github/workflows/build-resume.yml", import.meta.url), "utf8"),
);

const step = (name) => workflow.jobs.build.steps.find((item) => item.name === name);

test("verification reports missing CV fonts and Poppler tools", () => {
  const bin = mkdtempSync(join(tmpdir(), "resume-tools-"));
  onTestFinished(() => rmSync(bin, { recursive: true, force: true }));

  for (const tool of ["pdflatex", "pdfinfo", "pdftotext"]) {
    symlinkSync(process.execPath, join(bin, tool));
  }

  writeFileSync(join(bin, "kpsewhich"), '#!/bin/sh\n[ "$1" != fontawesome.sty ]\n', {
    mode: 0o755,
  });

  const check = () =>
    spawnSync("/bin/bash", ["-e", "-c", step("Check TeX and Poppler").run], {
      env: { PATH: bin },
      encoding: "utf8",
    });

  const font = check();
  assert.equal(font.status, 1);
  assert.match(font.stdout, /Missing TeX file: fontawesome.sty/);

  rmSync(join(bin, "pdfinfo"));
  const missing = check();
  assert.equal(missing.status, 1);
  assert.match(missing.stdout, /Missing tool: pdfinfo/);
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

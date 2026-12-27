// Vitest global setup for the real-PDF suite. The required TeX files are
// repository-specific and otherwise live only in workflow YAML, so native
// tooling cannot check them; this module names every missing tool or file
// before the PDF tests run.
import { spawnSync } from "node:child_process";

const REQUIRED_TOOLS = ["pdflatex", "kpsewhich", "pdfinfo", "pdftotext"];

const REQUIRED_TEX_FILES = [
  "article.cls",
  "fontenc.sty",
  "geometry.sty",
  "titlesec.sty",
  "enumitem.sty",
  "hyperref.sty",
  "bookmark.sty",
  "xcolor.sty",
  "glyphtounicode.tex",
  "charter.sty",
  "bchr8a.pfb",
  "lmodern.sty",
  "lmr10.pfb",
  "fontawesome.sty",
  "FontAwesome.pfb",
];

export function assertPdfToolchain(env = process.env) {
  const missingTools = REQUIRED_TOOLS.filter(
    (tool) => spawnSync(tool, ["-v"], { env, timeout: 10_000 }).error,
  );

  const missing = missingTools.map((tool) => `Missing tool: ${tool}`);

  if (!missingTools.includes("kpsewhich")) {
    for (const file of REQUIRED_TEX_FILES) {
      const result = spawnSync("kpsewhich", [file], { env, encoding: "utf8", timeout: 10_000 });

      if (result.error || result.status !== 0 || !result.stdout.trim()) {
        missing.push(`Missing TeX file: ${file}`);
      }
    }
  }

  if (missing.length > 0) {
    throw new Error(`PDF checks need TeX Live and Poppler:\n${missing.join("\n")}`);
  }
}

export default function setup() {
  assertPdfToolchain();
}

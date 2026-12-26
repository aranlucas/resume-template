#!/usr/bin/env node
// Usage: resume-template <resume.json> [output name] [--template resume|cv]
//   [--search-path <dir>]
//   resume.json → <output>.tex → <output>.pdf; output defaults to the JSON's name.
//   --search-path adds a custom template directory before the bundled templates.

import { statSync } from "node:fs";
import { parseArgs } from "node:util";
import { resolve } from "node:path";

import { buildPdf, loadResume } from "../lib/index.mjs";

const usage =
  "Usage: resume-template <resume.json> [output name] [--template resume|cv] [--search-path <dir>]";

function readArguments() {
  try {
    const args = parseArgs({
      allowPositionals: true,
      options: {
        template: { type: "string", default: "resume" },
        "search-path": { type: "string" },
      },
    });

    if (args.positionals.length > 2) {
      throw new Error(
        `Unexpected argument "${args.positionals[2]}". Quote output names containing spaces.`,
      );
    }

    const searchPath = args.values["search-path"];

    if (
      searchPath !== undefined &&
      !statSync(searchPath, { throwIfNoEntry: false })?.isDirectory()
    ) {
      throw new Error(`--search-path must be an existing directory, received "${searchPath}"`);
    }

    return args;
  } catch (error) {
    // oxlint-disable-next-line no-console -- The CLI must report usage errors on stderr.
    console.error(`${error.message}\n${usage}`);
    process.exit(1);
  }
}

const { values, positionals } = readArguments();

const [input, output = input?.replace(/\.json$/, "")] = positionals;

if (!input) {
  // oxlint-disable-next-line no-console -- The CLI must report usage errors on stderr.
  console.error(usage);
  process.exit(1);
}

try {
  const searchPaths = values["search-path"] ? [resolve(values["search-path"])] : [];

  buildPdf(loadResume(resolve(input)), resolve(output), {
    template: values.template,
    searchPaths,
  });
  // oxlint-disable-next-line no-console -- Successful CLI output names the generated files.
  console.log(`Wrote ${output}.tex and ${output}.pdf`);
} catch (error) {
  // oxlint-disable-next-line no-console -- Preserve compiler and validation diagnostics on stderr.
  console.error(error.message);
  process.exit(1);
}

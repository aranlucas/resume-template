// Nunjucks setup for the templates. Delimiters are changed so they don't clash
// with LaTeX braces: <% block %>, << variable >>, <# comment #>.

import { resolve } from "node:path";

import nunjucks from "nunjucks";

import { condense, isCompletedInternship, isInternship } from "./internships.mjs";
import { assertJsonResume, assertMonthDates, assertName } from "./resume.mjs";

const TEX_ESCAPES = new Map([
  ["\\", String.raw`\textbackslash{}`],
  ["&", String.raw`\&`],
  ["%", String.raw`\%`],
  ["$", String.raw`\$`],
  ["#", String.raw`\#`],
  ["_", String.raw`\_`],
  ["{", String.raw`\{`],
  ["}", String.raw`\}`],
  // Group literal brackets so LaTeX won't read a leading [tag] as an optional \item label.
  ["[", "{[}"],
  ["]", "{]}"],
  ["~", String.raw`\textasciitilde{}`],
  ["^", String.raw`\textasciicircum{}`],
  ["<", String.raw`\textless{}`],
  [">", String.raw`\textgreater{}`],
  ["—", "---"],
  ["–", "--"],
]);

function escapeTex(value, { wrap = false } = {}) {
  let escaped = "";
  let run = 0;

  // pdfLaTeX accepts precomposed accents but can reject separate combining marks.
  for (const character of String(value ?? "").normalize("NFC")) {
    // Give long contact labels a break point between glyphs, never inside a TeX command.
    if (wrap && run === 32) {
      escaped += String.raw`\penalty500{}`;
      run = 0;
    }

    const token = TEX_ESCAPES.get(character) ?? character;

    if (token.startsWith("-") && escaped.endsWith("-")) {
      escaped += "{}";
    }

    escaped += token;
    run += 1;
  }

  return escaped;
}

const escapeUrl = (url = "") =>
  url
    .replaceAll(/[{}\\^\s]/g, (character) => encodeURIComponent(character))
    .replaceAll(/([%#])/g, String.raw`\$1`);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2023-10" → "Oct 2023", "2021" → "2021" (ignore any day component). */
function formatDate(date = "") {
  const [year, month] = date.split("-");

  return month ? `${MONTHS[Number(month) - 1]} ${year}` : year;
}

/**
 * { startDate, endDate } → "Oct 2023 – Aug 2026" (no endDate → "Present";
 * the same month twice → "Aug 2014").
 */
function formatRange({ startDate, endDate }) {
  if (!startDate) {
    return formatDate(endDate);
  }

  if (formatDate(startDate) === formatDate(endDate)) {
    return formatDate(startDate);
  }

  return `${formatDate(startDate)} – ${endDate ? formatDate(endDate) : "Present"}`;
}

/** "https://www.example.com/" → "example.com"; "https://doi.org/10.1/x" → "doi:10.1/x". */
const displayUrl = (url = "") =>
  url
    .replace(/^https?:\/\/(dx\.)?doi\.org\//, "doi:")
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/\/$/, "");

/**
 * Entries whose custom `section` field is `name`; with no name, entries
 * without one. Lets one JSON Resume array (e.g. work) feed several sections.
 */
const inSection = (items = [], name) => items.filter((item) => item.section === name);

/**
 * Bolds `name` inside already-escaped text, e.g. the resume owner in an author list.
 * Whole names only, so "Li J" leaves coauthors "Li JA" and "Li J-K" alone.
 */
function bold(text, name) {
  if (!name) {
    return text;
  }

  const escaped = RegExp.escape(escapeTex(name));
  const whole = new RegExp(String.raw`(?<![\p{L}\p{N}]-?)${escaped}(?!-?[\p{L}\p{N}])`, "gu");

  return text.replaceAll(whole, String.raw`\textbf{$&}`);
}

const templates = resolve(import.meta.dirname, "../templates");

/**
 * A renderer over this package's templates/ plus `searchPaths`, which are
 * checked first, so a consumer can add its own templates (or override ours)
 * with the same filters and delimiters.
 */
export function createRenderer(searchPaths = []) {
  const env = new nunjucks.Environment(new nunjucks.FileSystemLoader([...searchPaths, templates]), {
    autoescape: false,
    throwOnUndefined: true,
    trimBlocks: true,
    lstripBlocks: true,
    tags: {
      blockStart: "<%",
      blockEnd: "%>",
      variableStart: "<<",
      variableEnd: ">>",
      commentStart: "<#",
      commentEnd: "#>",
    },
  });

  env.addFilter("tex", escapeTex);
  env.addFilter("url", escapeUrl);
  env.addFilter("date", formatDate);
  env.addFilter("dates", formatRange);
  env.addFilter("displayUrl", displayUrl);
  env.addFilter("condense", condense);
  env.addFilter("inSection", inSection);
  env.addFilter("bold", bold);
  env.addTest("internship", isInternship);
  env.addTest("completedInternship", isCompletedInternship);

  return (template, data) => env.render(template, data).trimStart();
}

let bundledRenderer;

/**
 * Reuses one renderer for the bundled templates, since compiling them costs far more than
 * rendering. Custom search paths get a fresh one so edits to their templates are picked up.
 */
function rendererFor(searchPaths) {
  if (searchPaths.length) {
    return createRenderer(searchPaths);
  }

  bundledRenderer ??= createRenderer();

  return bundledRenderer;
}

/**
 * Validates JSON Resume data and supported month/year dates before rendering TeX.
 * Generic custom/Markdown callers can continue using createRenderer directly.
 */
export function renderResumeDocument(resume, { template = "resume", searchPaths = [] } = {}) {
  assertJsonResume("Resume", resume);
  assertMonthDates("Resume", resume);
  assertName("Resume", resume);

  return rendererFor(searchPaths)(`${template}.tex`, resume);
}

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished, test } from "vitest";

import { buildPdf, loadResume } from "@lib/index.mjs";
import { fixture } from "@test/fixture.mjs";

function directory() {
  const path = mkdtempSync(join(tmpdir(), "resume-real-pdf-"));
  onTestFinished(() => rmSync(path, { recursive: true, force: true }));

  return path;
}

function linkTargets(out) {
  return execFileSync("pdfinfo", ["-url", `${out}.pdf`], {
    encoding: "utf8",
    timeout: 10_000,
  }).split(/\s+/);
}

function inspect(out) {
  const info = execFileSync("pdfinfo", [`${out}.pdf`], { encoding: "utf8", timeout: 10_000 });

  const text = execFileSync("pdftotext", [`${out}.pdf`, "-"], {
    encoding: "utf8",
    timeout: 10_000,
    stdio: ["ignore", "pipe", "pipe"],
  });

  assert.doesNotMatch(readFileSync(`${out}.log`, "utf8"), /Overfull|Underfull|Warning|Error/);

  return { pages: Number(info.match(/^Pages:\s+(\d+)/m)[1]), text };
}

test("the sample stays one page with unchanged ATS text and TeX", () => {
  const out = join(directory(), "sample");
  buildPdf(loadResume(new URL("../resume.json", import.meta.url)), out);
  const result = inspect(out);
  assert.equal(result.pages, 1);
  assert.equal(
    readFileSync(`${out}.tex`, "utf8"),
    readFileSync(new URL("../resume.tex", import.meta.url), "utf8"),
  );

  const baseline = execFileSync(
    "pdftotext",
    [new URL("../resume.pdf", import.meta.url).pathname, "-"],
    { encoding: "utf8", timeout: 10_000 },
  );

  assert.equal(result.text, baseline);
});

for (const template of ["resume", "cv"]) {
  test(`${template}: long contact URLs wrap without clipping or changing link targets`, () => {
    const data = fixture();
    const website = `https://example.org/${"1234567890".repeat(24)}?q=one%20two#end`;
    const profile = `https://example.com/${"9876543210".repeat(24)}`;
    data.basics.url = website;
    data.basics.profiles = [{ network: "Example", url: profile }];

    const out = join(directory(), template);
    buildPdf(data, out, { template });
    const { pages, text } = inspect(out);
    assert.equal(pages, 1);
    const targets = linkTargets(out);

    for (const url of [website, profile]) {
      assert.ok(
        text.replaceAll(/\s/g, "").includes(url.slice("https://".length)),
        `Clipped ${url}`,
      );
      assert.ok(targets.includes(url), `Missing PDF link ${url}`);
    }

    assert.ok(text.includes(data.basics.summary));
  });

  test(`${template}: long entry headers wrap without clipping text or dates`, () => {
    const data = fixture();

    const schools = "Example University College of Engineering and Applied Sciences "
      .repeat(3)
      .trim();

    const places = "Example City, WA / Sample Town, TX / ".repeat(5).trim();
    data.work = ["One", "Two", "Three", "Four", "Five"].map((name, index) => ({
      name: `Example Company ${name}`,
      position: "Software Engineering Intern",
      location: `Example City ${name}, WA`,
      startDate: `${2018 + index}-06`,
      endDate: `${2018 + index}-09`,
    }));
    data.education = [
      {
        institution: schools,
        location: places,
        area: "Electrical Engineering and Computer Science with a minor in Applied Mathematics",
        score: "GPA 3.9/4.0, magna cum laude, with departmental honors",
        endDate: "2017",
      },
    ];

    const out = join(directory(), template);
    buildPdf(data, out, { template });
    const words = inspect(out).text.replaceAll(/\s+/g, " ");

    for (const expected of [
      data.work.at(-1).name,
      template === "cv" ? "Jun 2022 – Sep 2022" : "2018 – 2022",
      data.work.at(-1).location,
      schools,
      places,
      data.education[0].score,
      "2017",
    ]) {
      assert.ok(words.includes(expected), `Missing "${expected}" in\n${words}`);
    }
  });

  test(`${template}: optional highlights and escaped text survive actual PDF extraction`, () => {
    const data = fixture();
    data.work[0].highlights = ["[R&D] Built tools."];
    data.basics.summary = String.raw`path\name {value} & 10% $ # _ ~ ^ — – “quoted”`;
    const out = join(directory(), template);
    buildPdf(data, out, { template });
    const result = inspect(out);
    assert.equal(result.pages, 1);
    assert.ok(result.text.includes(data.basics.summary));
    assert.ok(result.text.includes(data.work[0].highlights[0]));
    assert.match(result.text, /Sep 2026 – Present/);
    assert.match(result.text, /example@example\.com/);
    assert.doesNotMatch(result.text, /undefined|textbackslash|B\.S\., Engineering,/);
  });
}

test.each([
  ["a tilde in the folder", "com~apple~CloudDocs", "Jane Doe"],
  ["TeX characters in the output name", "plain", '100% "C#" A&B_$1'],
])("PDF builds work with %s", (_, folder, name) => {
  const root = join(directory(), folder);
  mkdirSync(root);
  const out = join(root, name);
  buildPdf(fixture(), out);
  assert.equal(inspect(out).pages, 1);
  assert.deepEqual(
    readdirSync(root).toSorted(),
    [".log", ".pdf", ".tex"].map((extension) => name + extension),
  );
});

test("the CV wraps long publication URLs without changing the link target", () => {
  const data = fixture();
  const url = `https://example.org/publication/${"Long_Title_With_Underscores_".repeat(8)}`;
  data.publications = [{ name: "Example Paper", releaseDate: "2024", url }];
  const out = join(directory(), "publication");
  buildPdf(data, out, { template: "cv" });
  assert.ok(inspect(out).text.replaceAll(/\s/g, "").includes(url.slice("https://".length)));
  assert.ok(linkTargets(out).includes(url));
});

test("each CV publication starts on its own line", () => {
  const data = fixture();
  data.publications = [
    { name: "First Paper", url: "https://example.org/first" },
    { name: "Second Paper", publisher: "Example Journal" },
    { name: "Third Paper" },
  ];
  const out = join(directory(), "publications");
  buildPdf(data, out, { template: "cv" });
  assert.match(
    inspect(out).text,
    /^First Paper\. example\.org\/first\s*\nSecond Paper\. Example Journal\.\s*\nThird Paper\./m,
  );
});

test("a long decomposed Unicode name and contact links survive a one-page resume build", () => {
  const data = fixture();
  const name = "Jänë Éléonore Dœ Exemplár Fernández-Exemple";
  data.basics.name = name.normalize("NFD");
  data.basics.url =
    "https://example.org/portfolio/engineering/technical_documentation?lang=fr&item=one%20two#details";
  data.projects[0].url = "https://example.org/r%C3%A9sum%C3%A9#overview";

  const out = join(directory(), "unicode");
  buildPdf(data, out);
  const { pages, text } = inspect(out);
  assert.equal(pages, 1);
  assert.ok(text.includes(name));
  assert.ok(text.includes(data.basics.url.replace("https://", "")));

  const targets = linkTargets(out);

  for (const url of [`mailto:${data.basics.email}`, data.basics.url, data.projects[0].url]) {
    assert.ok(targets.includes(url), `Missing PDF link ${url} in\n${targets.join("\n")}`);
  }
});

test("the CV continues across pages with synthetic history", () => {
  const data = fixture();
  data.work = Array.from({ length: 20 }, (_, index) => ({
    name: `Example Company ${index + 1}`,
    position: "Example Engineer",
    startDate: "2020",
    endDate: "2021-03",
    highlights: ["Built synthetic examples for testing.", "Reviewed sample changes for clarity."],
  }));
  const out = join(directory(), "long-cv");
  buildPdf(data, out, { template: "cv" });
  const result = inspect(out);
  assert.ok(result.pages > 1);
  assert.match(result.text, /Example Company 1\b/);
  assert.match(result.text, /Example Company 20\b/);
});

test("the CV never leaves an entry heading on a page without its first highlight", () => {
  const data = fixture();
  // Mixed entry heights put the page breaks at many different offsets within an entry.
  data.work = Array.from({ length: 90 }, (_, index) => ({
    name: `Employer${index}End`,
    position: "Example Engineer",
    startDate: "2020",
    endDate: "2021-03",
    highlights: Array.from(
      { length: 1 + (index % 4) },
      (_unused, line) => `Task${index}x${line}End ${"wraps onto a second line ".repeat(6)}`,
    ),
  }));
  const out = join(directory(), "headings");
  buildPdf(data, out, { template: "cv" });
  const { pages, text } = inspect(out);
  assert.ok(pages > 8);
  const pageOf = (word) => text.split("\f").findIndex((page) => page.includes(word));

  const stranded = data.work
    .filter(
      ({ name, highlights }) =>
        pageOf(name) === -1 || pageOf(name) !== pageOf(highlights[0].split(" ")[0]),
    )
    .map(({ name }) => name);

  assert.deepEqual(stranded, []);
});

test("an actual TeX failure preserves the last successful output pair", () => {
  const root = directory();
  const out = join(root, "document");
  buildPdf(fixture(), out);
  const tex = readFileSync(`${out}.tex`);
  const pdf = readFileSync(`${out}.pdf`);
  writeFileSync(
    join(root, "invalid.tex"),
    String.raw`\documentclass{article}\begin{document}\unknowncommand\end{document}`,
  );
  assert.throws(
    () => buildPdf(fixture(), out, { template: "invalid", searchPaths: [root] }),
    /pdflatex failed/,
  );
  assert.deepEqual(readFileSync(`${out}.tex`), tex);
  assert.deepEqual(readFileSync(`${out}.pdf`), pdf);
  assert.match(readFileSync(`${out}.log`, "utf8"), /Undefined control sequence/);
  assert.deepEqual(readdirSync(root).toSorted(), [
    "document.log",
    "document.pdf",
    "document.tex",
    "invalid.tex",
  ]);
});

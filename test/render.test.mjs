import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished, test } from "vitest";

import { createRenderer, renderResumeDocument } from "@lib/index.mjs";
import { fixture } from "@test/fixture.mjs";

for (const template of ["resume", "cv"]) {
  test(`${template}: a section override inherits data while other sections use package defaults`, () => {
    const directory = mkdtempSync(join(tmpdir(), "resume-partial-test-"));
    onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
    const sections = join(directory, template, "sections");
    mkdirSync(sections, { recursive: true });
    writeFileSync(
      join(sections, "summary.tex"),
      "<% if basics.summary %>\\section{Profile}\n<< basics.summary | tex >>\n<% endif %>",
    );
    const data = fixture();
    data.basics.summary = "Research & development";
    const tex = renderResumeDocument(data, { template, searchPaths: [directory] });
    assert.match(tex, /\\section\{Profile\}\nResearch \\& development/);
    assert.doesNotMatch(tex, /\\section\{Summary\}/);
    assert.match(tex, /\\resumeEntry\{Current Company\}/);
    assert.match(tex, /\\section\{Education\}/);
  });

  test(`${template}: ongoing internships remain visible with Present and optional highlights`, () => {
    const data = fixture();
    const original = structuredClone(data);
    const tex = renderResumeDocument(data, { template });
    assert.match(
      tex,
      /\\resumeEntry\{Current Company\}\{\}\{Engineering Intern\}\{Sep 2026 -- Present\}/,
    );
    assert.doesNotMatch(tex, /\\begin\{itemize\}/);
    assert.doesNotMatch(tex, /undefined|NaN/);
    assert.deepEqual(data, original);
  });

  test(`${template}: absent, empty and year/month dates render consistently`, () => {
    const data = fixture();
    data.work = [
      { name: "No Dates", position: "Engineer", highlights: [] },
      { name: "Years", position: "Engineer", startDate: "2020", endDate: "2022" },
      { name: "One Month", position: "Engineer", startDate: "2023-10", endDate: "2023-10" },
      { name: "End Only", position: "Engineer", endDate: "2024-01" },
    ];
    const tex = renderResumeDocument(data, { template });
    assert.match(tex, /\\resumeEntry\{No Dates\}\{\}\{Engineer\}\{\}/);
    assert.match(tex, /\{2020 -- 2022\}/);
    assert.match(tex, /\{Oct 2023\}/);
    assert.match(tex, /\{Jan 2024\}/);
    assert.doesNotMatch(tex, /\\begin\{itemize\}/);
  });

  test(`${template}: optional sections do not emit empty list environments`, () => {
    const data = { basics: { name: "Example Person", email: "example@example.com" } };
    const tex = renderResumeDocument(data, { template });
    assert.doesNotMatch(tex, /\\begin\{(?:description|itemize)\}/);
    assert.doesNotMatch(tex, /undefined/);
  });

  test(`${template}: day-precision dates render as their month`, () => {
    const data = fixture();
    data.work = [
      { name: "Day Range", position: "Engineer", startDate: "2023-10-15", endDate: "2024-02-29" },
      { name: "Same Month", position: "Engineer", startDate: "2014-08-01", endDate: "2014-08-31" },
    ];
    const tex = renderResumeDocument(data, { template });
    assert.match(tex, /\\resumeEntry\{Day Range\}\{\}\{Engineer\}\{Oct 2023 -- Feb 2024\}/);
    assert.match(tex, /\\resumeEntry\{Same Month\}\{\}\{Engineer\}\{Aug 2014\}/);
  });

  test(`${template}: a skill without keywords still renders`, () => {
    const data = fixture();
    data.skills = [{ name: "Leadership" }, { name: "Tools", keywords: ["JavaScript"] }];
    const tex = renderResumeDocument(data, { template });
    assert.match(tex, /\\item \\textbf\{Leadership:\} *\n/);
    assert.match(tex, /\\item \\textbf\{Tools:\} JavaScript\n/);
  });

  test(`${template}: leading brackets stay in the highlight instead of replacing the bullet`, () => {
    const data = fixture();
    data.work[0].highlights = ["[R&D] Built tools.", "[Unclosed"];
    const tex = renderResumeDocument(data, { template });
    assert.ok(tex.includes(String.raw`\item {[}R\&D{]} Built tools.`));
    assert.ok(tex.includes(String.raw`\item {[}Unclosed`));
  });

  test(`${template}: typed dashes and angle brackets stay literal instead of forming ligatures`, () => {
    const data = fixture();
    data.basics.summary = "Added --dry-run, --- rules and <<stream>> >> output.";
    const tex = renderResumeDocument(data, { template });
    assert.ok(
      tex.includes(
        String.raw`Added -{}-dry-run, -{}-{}- rules and \textless{}\textless{}stream\textgreater{}\textgreater{} \textgreater{}\textgreater{} output.`,
      ),
    );
    // Converted Unicode dashes keep their ligatures without merging with a neighbour.
    data.basics.summary = "1–2 -– ––";
    assert.ok(renderResumeDocument(data, { template }).includes("1--2 -{}-- --{}--"));
  });
}

const separators = { resume: "$|$", cv: String.raw`\textbar{}` };

for (const template of ["resume", "cv"]) {
  test(`${template}: missing contact fields leave no empty links or stray separators`, () => {
    for (const present of [[], ["url"], ["phone", "url"], ["phone", "email"], ["email"]]) {
      const data = fixture();
      data.basics.profiles = [{ network: "Example", username: "example" }];

      for (const field of ["phone", "email", "url"]) {
        if (!present.includes(field)) {
          delete data.basics[field];
        }
      }

      const tex = renderResumeDocument(data, { template });

      const heading = tex.slice(
        tex.indexOf(String.raw`\begin{center}`),
        tex.indexOf(String.raw`\end{center}`),
      );

      const message = `${present.join(", ") || "no contacts"}:\n${heading}`;
      assert.equal(
        heading.split(separators[template]).length,
        Math.max(present.length, 1),
        message,
      );
      assert.doesNotMatch(heading, /\\href\{(?:mailto:)?\}/, message);

      for (const field of present) {
        assert.ok(heading.includes(fixture().basics[field].replace("https://", "")), message);
      }
    }
  });
}

test("CV partial overrides can reuse the entry and section macros from the parent layout", () => {
  const directory = mkdtempSync(join(tmpdir(), "cv-partial-test-"));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  const sections = join(directory, "cv", "sections");
  mkdirSync(sections, { recursive: true });
  writeFileSync(
    join(sections, "education.tex"),
    '<< section("education", "Education") >>\n\\begin{description}\n<% for school in education %><< entry(school.institution, school.location, school.area, school.endDate | date, school.highlights) >><% endfor %>\n\\end{description}\n',
  );
  const data = fixture();
  data.meta = { titles: { education: "Training & Education" } };
  data.education[0].highlights = ["Research & teaching"];
  const tex = renderResumeDocument(data, { template: "cv", searchPaths: [directory] });
  assert.match(tex, /\\section\{Training \\& Education\}/);
  assert.match(tex, /\\resumeEntry\{Example University\}/);
  assert.match(tex, /\\item Research \\& teaching/);
});

test("completed internships merge without assuming nonempty highlights", () => {
  const data = fixture();
  data.work.push({
    name: "Older Company",
    position: "Engineering Intern",
    startDate: "2021",
    endDate: "2022",
    highlights: [
      "",
      " ",
      "Built tools.",
      "",
      "Reviewed changes.",
      "AWS migration.",
      "Jane Doe mentoring.",
    ],
  });
  const tex = renderResumeDocument(data);
  assert.match(tex, /\\resumeEntry\{Earlier Experience\}/);
  assert.match(tex, /\{2021 -- 2025\}/);
  assert.match(tex, /\\item Built tools; Reviewed changes; AWS migration; Jane Doe mentoring\./);
  assert.equal((tex.match(/Current Company/g) ?? []).length, 1);
});

test("invalid schema and unsupported dates fail with field paths before rendering", () => {
  const data = fixture();
  data.work[0].highlights = [42];
  assert.throws(() => renderResumeDocument(data), /\/work\/0\/highlights\/0.*must be string/);
  delete data.work[0].highlights;
  data.work[0].startDate = "2026-09-32";
  assert.throws(
    () => renderResumeDocument(data),
    /\/work\/0\/startDate must be "YYYY-MM-DD", "YYYY-MM" or "YYYY"/,
  );
  data.work[0].startDate = "2026-13";
  assert.throws(() => renderResumeDocument(data), /\/work\/0\/startDate/);
});

test("custom Markdown filters and TeX search path overrides remain available", () => {
  const directory = mkdtempSync(join(tmpdir(), "resume-render-test-"));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(
    join(directory, "custom.md"),
    '<< title >>\n<% for job in work | select("internship") %><< job | dates >><% endfor %>\n<% set earlier = work | condense %><< earlier.dates >>',
  );
  writeFileSync(join(directory, "resume.tex"), "<< basics.name | tex >>");
  const data = fixture();
  assert.match(
    createRenderer([directory])("custom.md", { title: "Custom Markdown", work: [data.work[0]] }),
    /Custom Markdown\nSep 2026 – Present2026 – Present/,
  );
  assert.equal(renderResumeDocument(data, { searchPaths: [directory] }), "Example Person");
});

test("document validation checks supported dates in nested extension fields", () => {
  const data = fixture();
  data.meta = { entries: [{ date: "2026-10" }] };
  assert.doesNotThrow(() => renderResumeDocument(data));
  data.meta.entries[0].date = "2026-13";
  assert.throws(() => renderResumeDocument(data), /Resume \/meta\/entries\/0\/date/);
});

for (const template of ["resume", "cv"]) {
  test(`${template}: valid email braces stay inside the mailto target`, () => {
    const data = fixture();
    data.basics.email = "jane}doe@example.com";
    const tex = renderResumeDocument(data, { template });
    assert.ok(tex.includes(String.raw`\href{mailto:jane\%7Ddoe@example.com}{`));
    assert.ok(tex.includes(String.raw`jane\}doe@example.com`));
  });
}

test("CV skips a map marker when a location has no printable fields", () => {
  const data = fixture();
  data.basics.location = { countryCode: "US" };
  const tex = renderResumeDocument(data, { template: "cv" });

  assert.doesNotMatch(tex, /\\faMapMarker/);
  data.basics.location.city = "Example City";
  assert.match(renderResumeDocument(data, { template: "cv" }), /\\faMapMarker\\space Example City/);
});

test("resume dates an ongoing degree without changing the graduation date of a completed one", () => {
  const data = fixture();
  data.education.push({ institution: "Example College", startDate: "2024-09" });
  const tex = renderResumeDocument(data);

  assert.match(tex, /\\resumeEntry\{Example College\}.*\{Sep 2024 -- Present\}/);
  assert.match(tex, /\\resumeEntry\{Example University\}.*\{2025\}/);
});

test("unlinked projects and publications still show their names without an empty PDF link", () => {
  const data = fixture();
  data.projects.push({ name: "Tools & Docs" });
  data.publications = [{ name: "Paper & Notes" }];
  const tex = renderResumeDocument(data);

  assert.match(tex, /\\textbf\{Tools \\& Docs\}/);
  assert.match(tex, /Paper \\& Notes/);
  assert.doesNotMatch(tex, /\\href\{\}/);
  assert.match(tex, /\\href\{https:\/\/example\.com\/project\}/);
});

test("CV awards, publications and interests leave no empty punctuation for missing fields", () => {
  const data = fixture();
  data.awards = [
    { title: "Title Only" },
    { title: "Dated", date: "2020" },
    { title: "Full", awarder: "Example Society", date: "2021", endDate: "2022" },
  ];
  data.publications = [
    { name: "Name Only" },
    { name: "Full Paper", publisher: "Example Journal", releaseDate: "2023", volume: "4(2)" },
  ];
  data.interests = [
    { name: "Reading", keywords: [] },
    { name: "Music", keywords: ["Piano"] },
  ];
  const tex = renderResumeDocument(data, { template: "cv" });

  assert.match(tex, /\\item \\textbf\{Title Only\}\n/);
  assert.match(tex, /\\item \\textbf\{Dated\} \$\|\$ 2020\n/);
  assert.match(tex, /\\item \\textbf\{Full\} \$\|\$ Example Society \$\|\$ 2021--2022\n/);
  assert.match(tex, /\\hangindent=1\.5em Name Only\.\n/);
  assert.match(tex, /\(2023\)\. Full Paper\. \\textit\{Example Journal\}, 4\(2\)\.\n/);
  assert.match(tex, /\\item Reading\n/);
  assert.match(tex, /\\item Music: Piano\n/);
});

test("CV bolds only the owner in an author list, not coauthors whose names contain it", () => {
  const data = fixture();
  data.publications = [
    { name: "Paper", author: "Li J", authors: ["Li J", "Li JA", "Li J-K", "Ali J", "Li J*"] },
  ];
  const tex = renderResumeDocument(data, { template: "cv" });

  assert.ok(
    tex.includes(String.raw`\textbf{Li J}, Li JA, Li J-K, Ali J, \textbf{Li J}*`),
    tex.match(/.*hangindent.*/)[0],
  );
});

for (const template of ["resume", "cv"]) {
  test(`${template}: the PDF title is only the name when there is no label`, () => {
    const data = fixture();
    assert.ok(
      renderResumeDocument(data, { template }).includes(
        "pdftitle={Example Person - Example Engineer}",
      ),
    );
    delete data.basics.label;
    assert.ok(renderResumeDocument(data, { template }).includes("pdftitle={Example Person}"));
  });
}

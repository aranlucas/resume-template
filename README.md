# LaTeX Resume Template

[![License](https://img.shields.io/github/license/aranlucas/resume-template)](LICENSE)

`resume-template` renders [JSON Resume](https://jsonresume.org/schema) data into
ATS-readable LaTeX and PDF, locally or through a reusable GitHub Actions workflow.

[Build a sample locally](#build-locally) · [Use the GitHub workflow](#use-it-from-your-own-repo) · [Customize one section](#customize-one-section)

<p align="center">
  <img src="docs/images/readme-preview.png" alt="First page of the generic resume template fixture" width="600" />
</p>

Two templates in [`templates/`](templates):

- `resume` (default): one page. Work, projects, education, skills.
- `cv`: multi-page, with academic and other sections, each skipped when empty. The comment at the top of [`cv.tex`](templates/cv.tex) lists its custom fields.

[`resume.json`](resume.json) is placeholder data; [`resume.pdf`](resume.pdf) is the result of rendering it.

## Use it from your own repo

Commit your `resume.json` and call the reusable workflow. It uploads `<output>.tex` and `<output>.pdf` as the `resume` artifact; no local TeX is needed.

```yaml
# .github/workflows/pdf.yml
name: PDF
on:
  push:
    branches: [main]
    paths: [resume.json]
  pull_request:
    paths: [resume.json]
  workflow_dispatch:
jobs:
  pdf:
    uses: aranlucas/resume-template/.github/workflows/build-resume.yml@main
    permissions:
      contents: read
    with:
      output: Jane_Doe_Resume # default: resume
      template: cv # default: resume
```

Optional inputs: `runs-on` (an Ubuntu runner with sudo access), `bundled-fonts-only: true` (skips `texlive-fonts-extra`; bundled layouts only) and `verify: true` (tests both layouts with sample inputs).

Dates may be `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. In the `resume` layout, completed jobs whose position ends in "Intern" are merged into "Earlier Experience".

## Build locally

Use the Node.js version in [`.node-version`](.node-version), pnpm from [`package.json`](package.json), and a TeX distribution with `pdflatex` on your `PATH`:

- Debian/Ubuntu: `texlive-latex-base texlive-latex-recommended texlive-latex-extra texlive-fonts-recommended texlive-fonts-extra lmodern poppler-utils`
- macOS: full [MacTeX](https://www.tug.org/mactex/) and `brew install poppler`; with BasicTeX also run `tlmgr install lm fontawesome`

```bash
pnpm install
pnpm pdf        # resume.json → resume.tex → resume.pdf
pnpm check      # lint, format check and unit tests; no TeX needed
pnpm check:pdf  # real TeX/PDF checks and CLI e2e
```

From another repo, add this package as a dependency (for example `"resume-template": "link:../resume-template"`) and run:

```bash
pnpm exec resume-template <resume.json> [output name] [--template cv] [--search-path <dir>]
```

A failed build leaves existing `.tex`/`.pdf` outputs unchanged and writes `<output>.log` when available.

### Customize one section

Copy a partial from `templates/resume/sections/` or `templates/cv/sections/` to the same relative path in your own directory, such as `my-templates/resume/sections/summary.tex`, and pass that directory with `--search-path` or `searchPaths`. Sections you do not override use the defaults.

```tex
<% if basics.summary %>
\section{Profile}
<< basics.summary | tex >>
<% endif %>
```

```js
import { resolve } from "node:path";
import { buildPdf, loadResume } from "resume-template";

buildPdf(loadResume("resume.json"), "resume", {
  template: "resume",
  searchPaths: [resolve("my-templates")],
});
```

Escape values with `tex`, or `url` inside a link target, and use `include` for partials. To reorder or remove sections, copy `templates/resume.tex` or `templates/cv.tex` into the same directory and edit its includes.

The package also exports `assertJsonResume`, `renderResumeDocument` (validates and returns TeX without writing files) and `createRenderer` (custom templates, no JSON Resume validation).

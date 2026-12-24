# Resume Template — Agent Notes

- Keep public examples generic (Jane Doe, Company A/B/C, State University), including fixtures and rendered artifacts. Real resume content belongs in consumer repos.
- `resume.tex` and `resume.pdf` are generated; edit `resume.json` or the templates, then run `pnpm pdf`.

## Template changes

- Keep the sample resume on one page; the CV may span pages.
- Preserve `\resumeEntry{org}{location}{title}{dates}` and the `maincolor` accent.
- Keep `\input{glyphtounicode}` and `\pdfgentounicode=1` for ATS text extraction.
- Escape rendered values with `| tex`, or `| url` inside `\href{}` targets.
- Keep empty-section checks in the partials so consumers can override single sections through `searchPaths`.
- After `pnpm pdf`, inspect `pdfinfo resume.pdf`, `pdftotext resume.pdf -` and a `pdftoppm` image in `tmp/`, then remove the image. Require one page, readable contact text, no overlap, clipping, missing glyphs or cramped footer, and no `Overfull`, `Underfull`, `Warning` or `Error` lines in `resume.log`.
- Layout changes also reach `aranlucas/resume` (resume) and `aranlucas/resume-yani` (CV). When authorized to work in those checkouts, run their `pnpm pdf` and inspect the output; the resume must still fit on one page.

## Verification

Run `pnpm check` (about 3 seconds), which does not cover real PDF output or the CLI. `pnpm check:pdf` does; it needs the TeX and Poppler packages in [README.md](README.md).

## Conventions

- **Scripts:** try existing tool flags, declarative config, a maintained plugin, then a one-line package command. Put assertions in Vitest. A custom script is only for repo-specific behavior: its first comment explains why native tooling cannot provide it, it has Vitest coverage, and its PR quotes that comment.
- **Libraries:** prefer maintained ones over hand-written general-purpose code, starting with existing dependencies. A PR that adds one explains the choice; custom code replacing a library names it and why it did not fit.
- **Tests:** before adding one, name the behavior, a credible mistake it catches, and an independently justified expected result. Assert on observable contracts, and do not mirror implementation logic in assertions or mocks. Use integration/E2E tests only for interactions isolated tests cannot establish. Remove temporary scaffolding.
- Never delete or weaken a failing test just to make the suite pass.

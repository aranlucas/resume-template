---
name: verify
description: Verify resume-template by running its CLI on sample and hostile resumes and inspecting the PDFs it writes. Use before shipping a change to bin/, lib/ or templates/; skip for docs-only or test-only changes.
---

# Verify resume-template

`pnpm check:pdf` covers the suites. This runs the CLI the way a consumer repo does and looks at the page. Write into `$OUT`: `pnpm pdf` overwrites the tracked `resume.tex` and `resume.pdf`, so run it only when a template change should update them. Run everything from the repository root in one shell.

## Launch

```sh
OUT=$(mktemp -d)
pnpm install --frozen-lockfile
which pdflatex kpsewhich pdfinfo pdftotext pdftoppm
cli() { node bin/resume-template.mjs "$@"; echo "exit $?"; }
```

All five tools must be found. If one is missing, the README lists the packages; without TeX only step 3 can run, so say so in the report.

## Drive

1. Both layouts from the sample. Expect `exit 0` twice, `Pages: 1` for the resume, readable contact text, and no output from the `grep`.

   ```sh
   cli resume.json "$OUT/Jane Doe"; cli resume.json $OUT/cv --template cv
   pdfinfo "$OUT/Jane Doe.pdf" | grep Pages; pdftotext "$OUT/Jane Doe.pdf" - | head -5
   grep -E 'Overfull|Underfull|Warning|Error' $OUT/*.log
   pdftoppm -png -r 90 "$OUT/Jane Doe.pdf" $OUT/resume; pdftoppm -png -r 90 $OUT/cv.pdf $OUT/cv
   ```

   Poppler prints harmless ligature warnings for the CV icons. Open the PNGs. Look for overlap, clipping, missing glyphs and a cramped footer.

2. Hostile text. Every TeX special character must come out as typed, no command may run, and an empty section must vanish with its heading. Expect the literal company name, `exit 0`, and `0` headings.

   ```sh
   jq '.work[0].name = "A&B 100% $5 #1 {x} ~^ \\input{/etc/passwd}" | .projects = []' resume.json > $OUT/hostile.json
   cli $OUT/hostile.json; pdftotext $OUT/hostile.pdf - | grep 'A&B'
   pdftotext $OUT/hostile.pdf - | grep -c '^Projects$'
   ```

3. Failures keep the last good output. Expect `exit 1` each time with a message that names the problem, then `unchanged`.

   ```sh
   before=$(cat "$OUT/Jane Doe.pdf" "$OUT/Jane Doe.tex" | shasum)
   jq '.work[0].startDate = "2026-09-32"' resume.json > $OUT/bad-date.json; cli $OUT/bad-date.json "$OUT/Jane Doe"
   echo '{bad' > $OUT/broken.json; cli $OUT/broken.json "$OUT/Jane Doe"
   cli resume.json "$OUT/Jane Doe" --template nope
   cli
   [ "$before" = "$(cat "$OUT/Jane Doe.pdf" "$OUT/Jane Doe.tex" | shasum)" ] && echo unchanged
   ```

4. A consumer's section override. Expect `Profile` in place of the built-in summary, with the other sections intact.

   ```sh
   mkdir -p $OUT/mine/resume/sections
   printf '%s\n' '<% if basics.summary %>' '\section{Profile}' '<< basics.summary | tex >>' '<% endif %>' > $OUT/mine/resume/sections/summary.tex
   cli resume.json $OUT/custom --search-path $OUT/mine
   pdftotext $OUT/custom.pdf - | grep -E '^(Profile|Experience|Education)$'
   git status --short
   ```

`git status` must show only your own change. For a layout change, repeat step 1 with the longest resume the change should still fit on one page. Rendering the real resumes in the consumer repos needs the user's go-ahead.

## Report

Give each command, its exit code, the page counts and the PNG paths in `$OUT`. If a build failed, quote the error lines from `<output>.log`.

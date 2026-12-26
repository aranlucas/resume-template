# PDF build

The CLI validates a JSON Resume file, renders it through a LaTeX template and writes `<output>.tex` and `<output>.pdf`.

## Sub-features

- `resume` layout on one page, and `cv` layout on one or more
- Text that a parser can read back
- Special characters printed as typed, never run as TeX
- Empty sections left out with their heading
- Clear failures that keep the last good files

## How to get to it (user POV)

Run `resume-template <resume.json> [output name] [--template resume|cv]`.

## Driving it with a shell

Preconditions: the shell and baseline from [README.md](README.md).

1. Build both layouts. Expect `exit 0` twice, `Pages: 1` for the resume, readable contact text, and `log clean`.

   ```sh
   cli resume.json "$EVIDENCE/Jane Doe"; cli resume.json "$EVIDENCE/cv" --template cv
   pdfinfo "$EVIDENCE/Jane Doe.pdf" | grep Pages; pdftotext "$EVIDENCE/Jane Doe.pdf" - | head -3
   cat "$EVIDENCE/Jane Doe.log" "$EVIDENCE/cv.log" | grep -E 'Overfull|Underfull|Warning|Error' || echo 'log clean'
   ```

2. Look at the pages. Open every PNG. Expect no overlap, clipping, missing glyphs or cramped footer.

   ```sh
   pdftoppm -png -r 90 "$EVIDENCE/Jane Doe.pdf" "$EVIDENCE/resume"; pdftoppm -png -r 90 "$EVIDENCE/cv.pdf" "$EVIDENCE/cv" 2> /dev/null; ls "$EVIDENCE"/*.png
   ```

3. Put TeX in a company name and empty the projects. Expect `exit 0`, the name exactly as typed, and `0` Projects headings where the sample has `1`.

   ```sh
   jq '.work[0].name = "A&B 100% $5 #1 {x} ~^ \\input{/etc/passwd}" | .projects = []' resume.json > "$RUN/hostile.json"
   cli "$RUN/hostile.json" "$EVIDENCE/hostile"; pdftotext "$EVIDENCE/hostile.pdf" - | grep 'A&B'
   for f in 'Jane Doe' hostile; do pdftotext "$EVIDENCE/$f.pdf" - | grep -cE 'Projects$'; done
   ```

4. Fail six ways over the good files. Expect `exit 1` six times, each with a message that names the problem, then `good files kept` and no `.resume-template-` folder.

   ```sh
   good() { cat "$EVIDENCE/Jane Doe.pdf" "$EVIDENCE/Jane Doe.tex" | shasum; }; GOOD=$(good)
   jq '.work[0].startDate = "2026-09-32"' resume.json > "$RUN/bad-date.json"; cli "$RUN/bad-date.json" "$EVIDENCE/Jane Doe"
   jq '.basics.name = " "' resume.json > "$RUN/no-name.json"; cli "$RUN/no-name.json" "$EVIDENCE/Jane Doe"
   echo '{bad' > "$RUN/broken.json"; cli "$RUN/broken.json" "$EVIDENCE/Jane Doe"
   cli resume.json "$EVIDENCE/Jane Doe" --template nope
   cli resume.json "$EVIDENCE/Jane Doe" --bogus
   cli
   [ "$GOOD" = "$(good)" ] && echo 'good files kept'; ls -A "$EVIDENCE" | grep resume-template- || echo 'no leftovers'
   ```

5. Try a missing template directory and a split output name. Expect `exit 1` twice, with the missing path and the extra word `Doe` in the respective diagnostics. The final listing must be empty, including hidden files. Step 1 shows the quoted name working.

   ```sh
   mkdir "${RUN:?}/rejected" && {
     cli resume.json "$RUN/rejected/custom" --search-path "$RUN/missing"
     cli resume.json "$RUN/rejected/Jane" Doe
     ls -A "$RUN/rejected"
   }
   ```

## Gotchas

- Quote an output name that has a space.
- Poppler prints harmless ligature warnings for the CV icons.
- The built-in projects heading is `Selected Projects`, so match the end of the line.

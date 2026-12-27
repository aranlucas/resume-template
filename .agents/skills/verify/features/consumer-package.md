# Consumer package

Another project installs this package, runs its binary or imports its API, and can replace a single section with its own template.

## Sub-features

- The packed files are enough to build a PDF
- `pnpm exec resume-template` in the other project
- `--search-path` replaces one section and keeps the rest
- `buildPdf` and `loadResume` from JavaScript

## How to get to it (user POV)

Add the package as a dependency, put section templates under `my-templates/resume/sections/`, and pass that folder with `--search-path` or `searchPaths`.

## Driving it with a shell

Preconditions: the shell and baseline from [README.md](README.md). Repeat step 1 to install in a fresh directory. The install downloads public packages that are not cached.

1. Pack this checkout and install it in an empty project. Expect only `bin`, `lib`, `templates`, the manifest, README and license in the list, then `installed`.

   ```sh
   CONSUMER=
   [ -f "${RUN:?}/.verify-run" ] && pnpm pack --out "$RUN/pkg.tgz" > /dev/null &&
     CONSUMER=$(mktemp -d "$RUN/app.XXXXXX") && (
       set -e
       tar -tzf "$RUN/pkg.tgz" | cut -d/ -f2 | sort -u
       cp "$REPO/resume.json" "$CONSUMER/"
       cd "$CONSUMER"
       echo '{"private":true,"type":"module"}' > package.json
       pnpm add "file:$RUN/pkg.tgz" < /dev/null
       diff -r "$REPO/lib" node_modules/resume-template/lib
       diff -r "$REPO/templates" node_modules/resume-template/templates
       touch .installed
       echo installed
     )
   ```

2. Build with the installed binary and a replaced summary. Expect `exit 0`, then `Profile`, `Experience` and `Education`, and no `Summary`.

   ```sh
   (
     cd "${CONSUMER:?finish step 1 first}" && [ -f .installed ] || exit 1
     mkdir -p mine/resume/sections
     printf '%s\n' '<% if basics.summary %>' '\section{Profile}' '<< basics.summary | tex >>' '<% endif %>' > mine/resume/sections/summary.tex
     { pnpm exec resume-template resume.json "$EVIDENCE/custom" --search-path mine; echo "exit $?"; } 2>&1 | tee -a "$EVIDENCE/cli.txt"
     pdftotext "$EVIDENCE/custom.pdf" - | grep -E '^(Summary|Profile|Experience|Education)$'
   )
   ```

3. Build the same page from JavaScript. Expect `same TeX`.

   ```sh
   (
     cd "${CONSUMER:?finish step 1 first}" && [ -f .installed ] || exit 1
     node --input-type=module -e 'import { resolve } from "node:path"; import { buildPdf, loadResume } from "resume-template"; buildPdf(loadResume("resume.json"), process.argv[1], { template: "resume", searchPaths: [resolve("mine")] });' "$EVIDENCE/api"
     cmp "$EVIDENCE/api.tex" "$EVIDENCE/custom.tex" && echo 'same TeX'
   )
   ```

4. Include a section file that does not exist. Expect `exit 1`, a message that names `missing.tex`, and `nothing written`.

   ```sh
   (
     cd "${CONSUMER:?finish step 1 first}" && [ -f .installed ] || exit 1
     mkdir -p bad/resume && echo '<% include "resume/sections/missing.tex" %>' > bad/resume.tex
     { pnpm exec resume-template resume.json "$EVIDENCE/never" --search-path bad; echo "exit $?"; } 2>&1 | tee -a "$EVIDENCE/cli.txt"
     [ ! -e "$EVIDENCE/never.pdf" ] && echo 'nothing written'
   )
   ```

## Gotchas

- Look for your own heading in the PDF. `exit 0` alone does not show that the override was used.
- Consumers often pin a commit, so they get a fix only when they move the pin.

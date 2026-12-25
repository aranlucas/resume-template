---
name: verify
description: Verify resume-template by running its CLI on sample and hostile resumes, installing it as a package the way a consumer repo does, and inspecting the PDFs it writes. Use before shipping a change to bin/, lib/, templates/ or the package manifest; skip for docs-only or test-only changes.
---

# Verify resume-template

`pnpm check` and `pnpm check:pdf` cover the suites. This runs the CLI and the installed package, and looks at the page. Use sample data only. Rendering a real resume needs the user's go-ahead.

`pnpm pdf` overwrites the tracked `resume.tex` and `resume.pdf`. Run it only when a template change should update them. Nothing below runs it.

## Launch

Run everything from the repository root in one shell. There is no server and no port, and two runs can go side by side.

```sh
RUN=$(mktemp -d) && : > "$RUN/.verify-run" && EVIDENCE=${VERIFY_EVIDENCE:-$(mktemp -d)} && REPO=$PWD && echo "evidence: $EVIDENCE"
export TEXMFHOME="$RUN/texmf" TEXMFVAR="$RUN/texmf-var" TEXMFCONFIG="$RUN/texmf-config"
snap() { { git -C "$REPO" status --porcelain; git -C "$REPO" diff --binary; } | shasum; }
cli() { { echo "\$ resume-template $*"; node "$REPO/bin/resume-template.mjs" "$@"; echo "exit $?"; } 2>&1 | tee -a "$EVIDENCE/cli.txt"; }
pnpm install --frozen-lockfile < /dev/null && BEFORE=$(snap) && echo ready
```

Ready when it prints `ready`. The three `TEXMF` folders keep TeX from reading or writing personal files in the home folder.

## Doctor

Read-only. Expect the commit you mean to test, a Node major equal to `.node-version`, and `doctor ok`. A missing tool prints `STOP`; the README lists the packages.

```sh
git log -1 --format='%h %s'; git status --short; echo "node $(node -v), wants $(cat .node-version)"
(for t in pdflatex kpsewhich pdfinfo pdftotext pdftoppm jq; do command -v $t > /dev/null || { echo "STOP: $t is missing"; exit 1; }; done
 for f in article.cls lmodern.sty fontawesome.sty; do kpsewhich $f > /dev/null || { echo "STOP: TeX file $f is missing"; exit 1; }; done
 echo 'doctor ok')
```

## Drive

Run both, in this order. [features/README.md](features/README.md) holds the baseline and proof rules.

- [features/pdf-build.md](features/pdf-build.md): both layouts, hostile text, and failures that keep the last good files.
- [features/consumer-package.md](features/consumer-package.md): the packed package in another project, with a section override.

For a layout change, also build the longest resume that should still fit on one page.

## Evidence

`$EVIDENCE/cli.txt` holds every command, message and exit code. The PDFs, TeX, logs and page images are beside it. Open every page image.

## Clean up

```sh
[ "$BEFORE" = "$(snap)" ] && echo 'checkout unchanged'
[ -f "${RUN:?}/.verify-run" ] && rm -rf "$RUN"; unset TEXMFHOME TEXMFVAR TEXMFCONFIG
ls "$EVIDENCE"; echo "evidence kept: $EVIDENCE"
```

## Report

Give each command, its exit code, the page counts and the image paths. If a build failed, quote the error lines from `<output>.log`. Say that the reusable GitHub workflow and the real resumes were not run.

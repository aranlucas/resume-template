# Feature map

| File | What it covers |
| --- | --- |
| [pdf-build.md](pdf-build.md) | `resume.json` to TeX and PDF with the `resume` and `cv` layouts, and what a failed build leaves behind |
| [consumer-package.md](consumer-package.md) | The package as another project gets it: files shipped, binary, JavaScript API, custom sections |

## Baseline

The shell from [SKILL.md](../SKILL.md) is open, launch printed `ready` and the doctor printed `doctor ok`. Inputs come from the tracked `resume.json`, which is made-up data. Changed copies go in `$RUN`, results in `$EVIDENCE`.

## Proof rules

- `exit 0` is not proof. Read the PDF's text and look at the page image.
- A failure must exit 1, name the problem, and leave the last good files as they were.
- Not verified here: the reusable workflow `.github/workflows/build-resume.yml`, which needs a GitHub runner.

<p align="center"><img src="docs/logo.svg" width="84" alt=""></p>
<h1 align="center">Relicensed</h1>
<p align="center">Your dependency changed its license. Did you notice?</p>
<p align="center"><a href="https://github.com/naimatullah32/relicensed/actions/workflows/test.yml"><img src="https://github.com/naimatullah32/relicensed/actions/workflows/test.yml/badge.svg" alt="tests"></a></p>

A package is MIT when you choose it. Two years later a new version is AGPL, or may not be used in production without paying. Nothing warns you. The new terms come in with a normal update, sometimes even with a patch.

Relicensed compares each package in your lockfile with its newest version. It shows which ones changed their license, since when, and **whether the version range in your `package.json` already lets the new license in**.

![Relicensed shows that a patch release of @sentry/cli is no longer open source](docs/screen.png)

## Use it

You need Node 20.12 or newer.

```sh
git clone https://github.com/naimatullah32/relicensed && cd relicensed && npm install
node src/cli.js path/to/your/project
```

It works for npm (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `bun.lock`) and Python (`uv.lock`, `poetry.lock`, `Pipfile.lock`, `requirements.txt`). It asks the npm and PyPI registries, and nothing else.

`--direct` looks only at the packages in your own `package.json`. `--all` also shows changes that ask no more of you. The exit code is 1 if a newer version is stricter or unclear, so it can stand in CI.

## How it sorts

| | For example |
| --- | --- |
| **Stricter** | MIT to AGPL, BSD to FSL |
| **Read these yourself** | MIT to "SEE LICENSE IN LICENSE.txt", where the file is not a known license either |
| **Freer** | LGPL to MIT |
| Not shown | ISC to MIT, or "Apache 2.0" to "Apache-2.0" |

The order it uses, from easy to strict: permissive, weak copyleft (LGPL, MPL), copyleft (GPL), network copyleft (AGPL), not open source (BUSL, SSPL, Elastic, FSL, "UNLICENSED"). With "MIT OR GPL" the easier one counts.

## Tried on real projects

| Project | Packages | Stricter | Unclear |
| --- | ---: | --- | --- |
| Hoppscotch | 2,704 | `ua-parser-js`, MIT to AGPL in version 2 | |
| Strapi | 2,637 | | |
| Outline | 1,875 | | |
| Open WebUI | 1,545 | `nvidia-nvtx`, Apache to a proprietary NVIDIA license | 1 |
| Excalidraw | 1,289 | | |
| Uptime Kuma | 1,168 | | |

A few seconds each, and every package could be checked. So this does not happen often. But when it does, it is one line in a lockfile of thousands.

It also finds changes that are well known: `@sentry/cli` (BSD to FSL, in patch 2.58.3), `mapbox-gl` (version 2) and `chardet` (LGPL to MIT, version 7).

## What it can not do

- It believes what the package says about itself. If `package.json` still says MIT while the license file has changed, it does not notice
- It compares your version with the newest one. If a license changed and changed back in between, you do not see it
- It knows nothing about private registries
- It can not say whether a change was lawful. For `chardet`, [people disagree](https://github.com/chardet/chardet/issues/327)

**This is not legal advice.** Read the license before you decide.

## Others

[license-checker](https://github.com/davglass/license-checker) lists the licenses that you have today. [LicenseWatch](https://www.licensewatch.online/) is a website that sends an email when one changes.

MIT licence.

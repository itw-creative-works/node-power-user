<p align="center">
  <a href="https://itwcreativeworks.com">
    <img src="https://cdn.itwcreativeworks.com/assets/itw-creative-works/images/logo/itw-creative-works-brandmark-black-x.svg" width="100px">
  </a>
</p>

<p align="center">
  <img src="https://img.shields.io/github/package-json/v/itw-creative-works/node-power-user.svg">
  <br>
  <img src="https://img.shields.io/librariesio/release/npm/node-power-user.svg">
  <img src="https://img.shields.io/bundlephobia/min/node-power-user.svg">
  <img src="https://img.shields.io/codeclimate/maintainability-percentage/itw-creative-works/node-power-user.svg">
  <img src="https://img.shields.io/npm/dm/node-power-user.svg">
  <img src="https://img.shields.io/node/v/node-power-user.svg">
  <img src="https://img.shields.io/website/https/itwcreativeworks.com.svg">
  <img src="https://img.shields.io/github/license/itw-creative-works/node-power-user.svg">
  <img src="https://img.shields.io/github/contributors/itw-creative-works/node-power-user.svg">
  <img src="https://img.shields.io/github/last-commit/itw-creative-works/node-power-user.svg">
  <br>
  <br>
  <a href="https://itwcreativeworks.com">Site</a> | <a href="https://www.npmjs.com/package/node-power-user">NPM Module</a> | <a href="https://github.com/itw-creative-works/node-power-user">GitHub Repo</a>
  <br>
  <br>
  <strong>Node Power User</strong> is the CLI that NPM should have had!
</p>

## 📦 Install Node Power User
<!-- First, install the global command line utility with npm: -->
First, install the package via npm:
```shell
npm i -g node-power-user
```

## 🦄 Features
* Clean your node project
* Install only npm releases at least 7 days old, checked by Socket, on your machine and in CI
* Easily bump your NPM project's version without opening an editor

## 📘 Example Setup
After installing via NPM, you can use the CLI with the `npu` command.

<!-- ## 💻 Example CLI Usage
Note: you may have to run cli commands with `npx npu <command>` if you install this package locally.
  * `npu -v`: Check version of node-power-user.
  * `npu clean`: Clean your node project (runs `rm -rf node_modules && rm -rf package-lock.json && npm cache clean --force`).
  * `npu bump`: Bump your project's version.
    * `npu bump patch`: Bump the last number
    * `npu bump minor`: Bump the middle number
    * `npu bump major`: Bump the first number
  * `npu outdated`: Compare the versions of installed modules to those in your package.json
  * `npu global`: List all global packages for all versions of Node.js on your machine (must use NVM).
  * `npu sync`: Pull the latest changes from the remote repository and push your changes.
  * `npu packages`: List all packages in your project. -->
## 💻 Example CLI Usage

### Bump Version
Bump your project's version by the specified level.
```shell
npu bump <level>
```
* `npu bump patch`: Bump the last number
* `npu bump minor`: Bump the middle number
* `npu bump major`: Bump the first number

### Clean Project
Clean your node project (runs `rm -rf node_modules && rm -rf package-lock.json && npm cache clean --force`). It installs nothing: run `npu install` after it.
```shell
npu clean
```

### Global Packages
List all global packages for all versions of Node.js on your machine (you **must have NVM** installed).
```shell
npu global
```

### Install Packages
Install packages with supply chain protection via [Socket Firewall](https://socket.dev/) (`sfw`). Every install is wrapped with sfw, which blocks malicious or compromised packages — including transitive dependencies — before they're downloaded.

```shell
npu install
npu i <package>
npu i <package> --save-dev --legacy-peer-deps
```

**Every npm flag passes through verbatim** (`--save-dev`, `--save-exact`, `--legacy-peer-deps`, `--dry-run`, ...) — npu doesn't maintain a whitelist.

**If Socket Firewall is not installed, `npu install` will refuse to run.** Install it globally to enable protection:
```shell
npm install -g sfw
```

Use `--force` (before the command) to bypass Socket protection (not recommended). The 7 day wait stays:
```shell
npu --force i <package>
```

* `npu i <package>@<version>` moves the installed copy aside, and puts it back when npm or Socket refuses the new one.
* npu's own lines go to stderr, so `npu npm install --json` prints npm's JSON alone on stdout.

### The 7 day wait
* A bad release is mostly found within days. So `npu install`, `npu npm`, `npu npx` and `npu out` take only releases at least 7 days old, for the packages you ask for and for all they bring along.
* **The lock file decides, and that is intended.** An install takes the versions that `package-lock.json` names, however young, as plain npm does. `npm ci` always does so. The wait holds where a version is picked: a package that is added or updated, or a lock that is made. Socket still checks every package.
* **Skip it once.** Type an age on the one command:
```shell
npu i <package> --min-release-age=0
```
* **Skip it always.** npu holds no list of its own: it follows npm's. Name your own packages in `~/.npmrc`, and they go in at once in every project. What they bring along still waits. `*` stands for any part of a name:
```ini
min-release-age-exclude[]=<package>
min-release-age-exclude[]=@<scope>/*
```
* The same lines in a project's `.npmrc` count for everyone who installs there. There they replace the list in `~/.npmrc`, since npm reads one list and never adds the two up.
* **An older npm.** The list needs npm 11.17 or newer. On an older one every package waits, and npu says so. The way out is `npm install -g npm@11`.
* **In GitHub Actions.** Add npu's action once, after Node is set up. It brings Socket Firewall and installs no npm package.
* Then start any command with `node "$NPU_AGE"`. It runs with the wait set, through Socket, and nothing it sets outlives it:
```yaml
- uses: itw-creative-works/node-power-user@v2.4.1
- run: node "$NPU_AGE" npm ci
  shell: bash
```

### Run Packages (npx)
Run a package binary with supply chain protection. When the binary would be **downloaded from npm**, the run is wrapped with Socket Firewall. When it's **already installed locally** (`node_modules/.bin/`), it runs directly — nothing is downloaded, so there's nothing to protect and no firewall overhead.
```shell
npu npx <command> [args...]
```

* Output streams **live** in both modes.
* The child command's exit code is **propagated** (CI-safe).
* **Everything after the command passes through to the child** — e.g. `npu npx rimraf dist --force` sends `--force` to rimraf.
* npu's own flags go **before** the `npx` token:
```shell
npu --force npx <command>   # bypass Socket protection (not recommended)
```

A run is only reported as **blocked** when Socket Firewall actually blocked a download — an ordinary failure (like a failing test suite) is reported as a plain command failure with its exit code.

Two edge behaviors: `--package`/`-p` runs always stay behind the firewall (they download regardless of local binaries), and bare flag queries (`npx --version`, `npx --help`) pass through silently with no wrapper output at all.

### Wrapped npm (exec / create / init)
Run any npm command wrapped with Socket Firewall, args untouched. This is what the shell shims use to protect `npm exec|create|init` without rewriting their semantics — `npm create X` maps to package `create-X`, so it must never be turned into `npx X`.
```shell
npu npm <args...>
npu npm create vite my-app
npu --force npm <args...>   # bypass Socket protection (not recommended)
```

### Audit
Run a Socket supply chain audit on your current dependency tree.
```shell
npu audit
```

### Outdated Packages
Compare the versions of installed modules to those in your package.json. When you choose to update, the install step and a full post-install audit are both wrapped with Socket for supply chain protection.
```shell
npu outdated
npu out --heal        # skip the menu: reinstall copies that don't match package-lock.json
npu out --sync        # skip the menu: install packages to match package.json
npu out -r            # skip the menu: reconcile package.json to installed versions
npu out -P | -m | -M  # skip the menu: apply patch / minor / major updates
npu out --min-age 14  # only update packages published ≥ 14 days ago (default: 7)
npu out --min-age 0   # disable age filtering — update everything
npu out --force       # bypass Socket protection
```

The table includes a **Released** column showing when each package's latest version was published and how many days ago. Packages published less than `--min-age` days ago (default: 7) are flagged with ⚠ and **automatically skipped** during updates. This protects against supply chain attacks that target brand-new releases.

* A package that npm's list lets through [the 7 day wait](#the-7-day-wait) is never skipped here. On an npm older than 11.17 there is no list.
* An update reads the age of the version it would install, which may not be the newest one.
* An age typed with `--min-age` reaches npm too, so it also holds for what the updates bring along. `--min-release-age` is the same flag.

Every run starts with an integrity check: npu compares what `node_modules/.package-lock.json` claims is installed against the packages physically on disk — including transitive deps the table can't show. Desynced copies (stale or partially-extracted installs, typically left behind by an interrupted or Socket-blocked install) make npm silently no-op (`npm install` trusts the lockfile over the disk), so npu warns about them and offers to heal.

When problems are found, the menu offers context-aware actions:
- **Heal** — when disk copies don't match `package-lock.json`, removes them and reinstalls so reality matches the lockfile again.
- **Sync** — when `node_modules` is *behind* `package.json`, installs packages to match what `package.json` declares.
- **Reconcile** — when `node_modules` is *ahead* of `package.json`, updates `package.json` to match installed versions. Strictly ahead-only — it never downgrades `package.json` to match a stale install.

* Installs move the targeted `node_modules` copies aside first, so npm actually re-fetches them (instead of trusting a stale lockfile and reporting "up to date"). Then npu verifies the new versions physically landed in `node_modules`.
* If an install fails, or npm or Socket refuses it, the copies, `package.json` and `package-lock.json` all come back. npu never leaves the lockfile advanced past the files on disk.
* A failed install ends `npu out` with npm's exit code. It ends with 1 when npm says it worked and a new version did not land.

### List Packages
List all packages in your project.
```shell
npu packages
```

### Sync Changes
Pull the latest changes from the remote repository and push your changes. You can optionally supply a `--message="Your commit message here"` flag.
```shell
npu sync
```

### Open Repository
Open the current repository's remote URL in your default browser.
```shell
npu open
```

### Check Version
Check the version of node-power-user.
```shell
npu -v
```

### Wait
Wait for a specified number of ms.
```shell
npu wait <ms>
```

### Global flags
  * `-C <dir>`, `--cwd <dir>`: Run as if invoked from `<dir>` (e.g. `npu -C /path/to/project out`). With `install`, `npm` and `npx` it goes before that word: a `-C` after it is npm's own
  * `--debug`: Log the commands and flags before they are executed

## 🛠️ Development
To test commands locally while developing:
```shell
npm start -- <command> [options]
```

For example:
```shell
npm start -- outdated
npm start -- bump patch
npm start -- -v
```

## 🗨️ Final Words
If you are still having difficulty, we would love for you to post a question to [the Node Power User issues page](https://github.com/itw-creative-works/node-power-user/issues). It is much easier to answer questions that include your code and relevant files! So if you can provide them, we'd be extremely grateful (and more likely to help you find the answer!)

## 📚 Projects Using this Library
[Somiibo](https://somiibo.com/): A Social Media Bot with an open-source module library. <br>
[JekyllUp](https://jekyllup.com/): A website devoted to sharing the best Jekyll themes. <br>
[Slapform](https://slapform.com/): A backend processor for your HTML forms on static sites. <br>
[Proxifly](https://proxifly.com/): A backend processor for your HTML forms on static sites. <br>
[Optiic](https://optiic.com/): A backend processor for your HTML forms on static sites. <br>
[SoundGrail Music App](https://app.soundgrail.com/): A resource for producers, musicians, and DJs. <br>
[Hammock Report](https://hammockreport.com/): An API for exploring and listing backyard products. <br>

Ask us to have your project listed! :)

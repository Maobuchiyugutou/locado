# Locado

**English | [简体中文](README.zh-CN.md)**

A local-first task manager for planning, habits, and focused work. Capture tasks in natural language, organize them your way, and work offline with an installable PWA—no account, tracking, or backend required.

[Open demo](https://maobuchiyugutou.github.io/locado/) · [Quick start](#quick-start) · [Source releases](https://github.com/Maobuchiyugutou/locado/releases/latest) · [Contributing](CONTRIBUTING.md)

[![CI](https://github.com/Maobuchiyugutou/locado/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Maobuchiyugutou/locado/actions/workflows/ci.yml)
[![Online demo](https://img.shields.io/badge/online_demo-open_now-c15f3c?logo=githubpages)](https://maobuchiyugutou.github.io/locado/)
[![Release](https://img.shields.io/github/v/release/Maobuchiyugutou/locado?sort=semver&label=release)](https://github.com/Maobuchiyugutou/locado/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Node.js 24+](https://img.shields.io/badge/node.js-24%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)

![Locado Today view in the Web/PWA interface](docs/assets/locado-desktop.png)

## Choose how to use Locado

| Option | Best for | Current status |
|---|---|---|
| [Online Web/PWA](https://maobuchiyugutou.github.io/locado/) | Trying Locado instantly or installing it from the browser | Available now; no installation required |
| Local Web/PWA | Running the production app on your own machine | Windows, macOS, and Linux launchers provided |
| Tauri desktop shell | Native development and platform evaluation | Source included; native installers are not currently published |

The online demo, local server, installed PWA, and desktop shell use separate data stores. Task and usage data stays on the current device and is never uploaded to Locado's server. See [native app and distribution status](docs/distribution-plan.md) before expecting platform-specific native support.

## Features

- **Natural-language Quick Add**: turn one sentence into a task with dates, times, projects, tags, priority, reminders, and recurrence. Review and correct every parsed field before saving.
- **Flexible organization**: manage projects, tags, subtasks, notes, pins, and recurring tasks with daily, weekly, monthly, yearly, or after-completion rules.
- **Purposeful views**: plan with Today, Next 7 Days, calendar, custom filters, a drag-and-drop Eisenhower matrix, and global search across titles, notes, and subtasks.
- **Habits and focus**: track daily habits and run task-linked Pomodoro sessions that survive reloads.
- **Installable local-first PWA**: work offline with guided setup, Today/Plan/Habits/Focus/My mobile navigation, light/dark themes, and keyboard-accessible controls.
- **On-device usage statistics**: review active days, task completion, Quick Add parsing quality, and 30-day activity using daily counts only—never task content.
- **Portable, protected data**: import TickTick CSV, export JSON, preview and restore five rotating local backups, and optionally write verified snapshots to a chosen local folder.

## Quick start

Prerequisites: **Git** and an internet connection for the first setup. The launcher checks for Node.js 24+, installs it when possible, installs project dependencies, builds the production app, and opens `http://localhost:1420`.

Clone the repository:

```bash
git clone https://github.com/Maobuchiyugutou/locado.git
cd locado
```

Run the launcher for your operating system:

**Windows**

```bat
scripts\run-windows.cmd
```

**macOS**

```bash
bash scripts/run-macos.sh
```

**Linux**

```bash
bash scripts/run-linux.sh
```

Windows uses winget for automatic Node.js installation; macOS and Linux use a user-local nvm. If automatic installation is unavailable, install [Node.js 24+](https://nodejs.org/) and run the launcher again.

Keep the terminal open and press `Ctrl+C` to stop. These launchers run the Web/PWA version and do not require Rust or native build dependencies.

## Data, privacy, and reminders

Locado stores data in the browser or Tauri WebView's `localStorage`. There is no built-in account, telemetry, or cross-device cloud sync.

- **Independent backups matter**: export JSON regularly via **My → Data & backups**. The five on-device automatic backups share the same local storage and cannot replace an independent copy. You can also choose a local folder for timestamped, read-back-verified JSON snapshots with five-file rotation.
- **Folder backup compatibility**: browser folder backups require the File System Access API; use JSON export when it is unavailable. Backups are unencrypted JSON and may leave the device if you choose a cloud-synchronized folder.
- **Keep the same origin**: when running locally, keep using `http://localhost:1420`. Browser data is isolated by origin, so changing the hostname or port selects a different data store. Export before clearing site data or switching browsers.
- **Migrate explicitly**: browser/PWA and desktop data are separate. Use JSON export and import to move data between them.
- **Reminders require a running app**: reminders are checked only while Locado is running. Closing the app stops reminder checks; there is no background notification service.

## Updates and data compatibility

- The online demo and installed PWA check for updates on launch, when returning to the foreground, and every 30 minutes. Choose **Update now** to save pending edits before reloading. Older versions without the update prompt need one manual refresh first.
- When running from source, restart the launcher. It runs `git pull --ff-only` before installing dependencies and building. If a fast-forward update is not possible, it stops instead of overwriting local changes.
- Snapshots include a `schemaVersion`. Locado creates a protected backup before migration and stops writing when data comes from a newer version, preventing an older app from overwriting newer history.

## Tech stack

| Area | Technology |
|---|---|
| Application | TypeScript, native DOM, Vite |
| Offline and storage | Service Worker/PWA, browser or WebView `localStorage` |
| Desktop shell | Tauri 2, Rust |
| Quality | Node.js regression tests, Playwright, GitHub Actions |

## Development

With Node.js 24 or newer installed:

```bash
npm ci
npm run dev
```

Open [http://localhost:1420](http://localhost:1420). To run regression tests and verify a production build:

```bash
npm test
npm run build
npm run preview -- --host 127.0.0.1 --port 1420 --strictPort
```

Chromium end-to-end tests manage the preview server automatically:

```bash
npx playwright install --with-deps chromium
npm run test:e2e
```

Pull requests run unit tests, the production build, Chromium browser regressions, and a Tauri Linux build. The online demo is deployed only after the complete CI suite succeeds on `main`.

## Project structure

```text
src/                 Application, UI, storage, and natural-language parsing
src-tauri/           Tauri 2 desktop shell
public/              PWA manifest, service worker, and icons
tests/               Node.js regression tests
e2e/                 Chromium browser and PWA regression tests
scripts/             Cross-platform launchers and WSL development scripts
docs/                Guides, distribution plan, and screenshots
.github/             CI, issue forms, and pull request template
```

## Documentation and community

- [Windows + WSL guide (中文)](docs/zh-CN.md)
- [Native app and distribution status (中文)](docs/distribution-plan.md)
- [Contributing guide](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Security policy](SECURITY.md)
- [Source releases](https://github.com/Maobuchiyugutou/locado/releases) · [Planned work](https://github.com/Maobuchiyugutou/locado/issues)
- [Report a bug](https://github.com/Maobuchiyugutou/locado/issues/new?template=bug_report.yml) · [Request a feature](https://github.com/Maobuchiyugutou/locado/issues/new?template=feature_request.yml)

## License

[MIT](LICENSE) © 2026 Maobuchiyugutou

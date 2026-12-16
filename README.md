# Locado

**English | [简体中文](README.zh-CN.md)**

A local-first task manager for planning, habits, and focused work. Capture tasks in natural language, organize them your way, and work offline with an installable PWA—no account, tracking, or backend required.

[![CI](https://github.com/Maobuchiyugutou/locado/actions/workflows/ci.yml/badge.svg)](https://github.com/Maobuchiyugutou/locado/actions/workflows/ci.yml)
[![Online demo](https://img.shields.io/badge/online_demo-open_now-c15f3c?logo=githubpages)](https://maobuchiyugutou.github.io/locado/)
[![Version](https://img.shields.io/github/v/tag/Maobuchiyugutou/locado?sort=semver&label=version)](https://github.com/Maobuchiyugutou/locado/tags)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Node.js 24+](https://img.shields.io/badge/node.js-24%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)

![Locado desktop application](docs/assets/locado-desktop.png)

## Online demo

[Open the online demo](https://maobuchiyugutou.github.io/locado/) to use the Web/PWA version without installing anything. Task and usage data stays in the current browser and is never uploaded; the online demo, local server, and desktop app use separate data stores.

## Features

- **Natural-language Quick Add**: turn one sentence into a task with dates, times, projects, tags, priority, reminders, and recurrence. Review every parsed field before saving.
- **Flexible organization**: manage projects, subtasks, notes, pins, and recurring tasks with daily, weekly, monthly, yearly, or after-completion rules.
- **Purposeful views**: plan with Today, Next 7 Days, calendar, custom filters, a drag-and-drop Eisenhower matrix, and global search across titles, notes, and subtasks.
- **Habits and focus**: track daily habits and run task-linked Pomodoro sessions that survive reloads.
- **Local-first PWA**: work offline with in-app install guidance, Today/Plan/Habits/Focus/My mobile navigation, light/dark themes, keyboard navigation, and no account or telemetry.
- **On-device usage statistics**: review active days, task completion, Quick Add parsing quality, and 30-day activity using daily counts only—never task content.
- **Portable data**: import TickTick CSV, export JSON, restore from five rotating local backups with previews, and optionally write the latest snapshot to a chosen local folder.

## Quick start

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

The launcher checks for Node.js 24+, installing it through winget on Windows or a user-local nvm on macOS/Linux. It then builds the production app and opens [http://localhost:1420](http://localhost:1420).

Keep the terminal open and press `Ctrl+C` to stop. These launchers run the Web/PWA version; Rust and native build dependencies are not required.

## Data and reminders

Locado stores data in the browser or Tauri WebView's `localStorage`. Task data is never uploaded to a server.

- Export an independent JSON backup regularly via **My → Data & backups**. The five on-device automatic backups use the same local storage and do not replace an independent copy. Alternatively, choose a local folder for timestamped, read-back-verified JSON snapshots with five-file rotation. Browser folder backups require the File System Access API; use JSON export when it is unavailable. Backups are unencrypted JSON and may leave the device if you choose a cloud-synchronized folder.
- When running locally, keep using `http://localhost:1420`. Browser data is isolated by origin, so changing the hostname or port will use a different data store. Export before clearing site data or switching browsers.
- Browser/PWA and desktop data are stored separately; migrate between them with JSON export and import.
- Reminders are checked only while Locado is running. Closing the app stops reminder checks; there is no background notification service.

## Updates and data compatibility

- The online demo and installed PWA check for updates on launch, when returning to the foreground, and every 30 minutes. Choose **Update now** to save pending edits before reloading. Older versions without the update prompt need one manual refresh first.
- When running from source, restart the launcher. It runs `git pull --ff-only` before installing dependencies and building. If a fast-forward update is not possible—for example, because local changes conflict—it stops instead of overwriting your work. Keep using `http://localhost:1420`.
- Snapshots include a `schemaVersion`. Locado creates a protected backup before migration and stops writing when data comes from a newer version, preventing an older app from overwriting newer history.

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
- [Planned work](https://github.com/Maobuchiyugutou/locado/issues)
- [Contributing guide](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)
- [Security policy](SECURITY.md)
- [Report a bug](https://github.com/Maobuchiyugutou/locado/issues/new?template=bug_report.yml) · [Request a feature](https://github.com/Maobuchiyugutou/locado/issues/new?template=feature_request.yml)

## License

[MIT](LICENSE) © 2026 Maobuchiyugutou

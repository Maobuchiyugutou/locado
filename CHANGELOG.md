# Changelog

Notable changes to Locado are documented here. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Global task search, platform-specific PWA install guidance, first-run backup guidance, and optional automatic backups to a user-selected local folder.
- Mobile single-column navigation, labeled core-module controls, and one-click sample-data cleanup with restore protection.
- First-run blank/import/example choices, a unified My area for workspace and platform status, and local counters for search, installs, backup setup, and post-save Quick Add corrections.
- Timestamped external backups with five-file rotation and read-back verification; Tauri uses atomic replacement and persisted directory scopes.

### Changed

- Unify priority and Eisenhower quadrants on one canonical field with schema v3 migration and protection backups.
- Consolidate mobile navigation into Today, Plan, Habits, Focus, and My; Today now aggregates habit and focus state.

### Fixed

- Quick Add now understands standalone Chinese importance/urgency terms and recurrence suffixes without leaving parsed words in titles.
- Seed habits and onboarding subtasks no longer contain fabricated completion progress; reminder limits and habit weekdays are visible in the UI.

## [0.3.0] - 2026-11-18

### Added

- GitHub Pages online demo deployment with subpath-aware production and PWA builds.
- Local-only usage statistics for active days, task creation and completion, Quick Add corrections, exports, and recent activity; no task content or telemetry is collected.
- Versioned snapshot migrations with pre-migration protection backups and write protection for data created by newer app versions.
- Build metadata and PWA update checks with a save-before-reload update prompt.
- Chromium end-to-end coverage for cold-offline installs, migrations, update reloads, backup restore protection, close-time save flushing, IndexedDB fallback locking, local calendar boundaries, and focus completion.

### Changed

- Launcher scripts now run `git pull --ff-only` before building and stop on update failures instead of building stale source.
- WSL mirrors now retain all launcher files required by regression tests, and setup consistently installs and activates Node.js 24.
- GitHub Pages deployment now runs as a reusable workflow gated by the complete CI suite instead of publishing independently.
- Sidebar counts and calendar rendering now pre-aggregate tasks instead of repeatedly scanning the full snapshot.

### Fixed

- The Windows WSL launcher now always updates and builds before reusing a preview, verifies the served build ID, and refuses to open a different service on port 1420.
- Static PWA shell requests now match same-origin pre-cached assets across `Vary: Origin` differences, preventing a cold install from failing its first offline load.
- Pending edits now flush when the page is hidden and warn before closing with active saves; snapshot replacement creates its protection backup inside the same write lock.
- Cross-tab writes now use Web Locks or an IndexedDB transaction fallback, fail closed when neither is available, and reject stale recurring-task plans atomically without resurrecting deleted tasks.
- Structurally damaged snapshots now preserve their original text before normalization, including incomplete legacy objects that previously blocked startup.
- TickTick CSV imports now keep all-day dates on the correct local day, map supported reminders and repeat rules, warn about unsupported formats, and deduplicate tag references.
- Today and next-seven-day filters now follow local calendar boundaries across midnight and DST changes; zero-second focus pauses complete normally and overflowing repeat intervals no longer create invalid dates.
- Imported colors are restricted to six-digit hex values, unsuccessful reminder claims no longer rewrite the full snapshot, and duplicate tags no longer inflate sidebar counts.

## [0.2.0] - 2026-11-03

### Added

- Natural-language Quick Add for dates, times, projects, tags, priorities, reminders, and repeat rules, with per-field corrections.
- Daily, weekly, monthly, yearly, and after-completion recurring tasks with linked next occurrences.
- Five rotating local backups, pre-restore protection copies, and restore previews with timestamps and task/project/tag counts.
- Tauri 2 desktop shell configuration and Linux native build checks; no native installers have been published.
- Windows, macOS, and Linux one-command Web/PWA setup scripts with Node.js checks and automatic browser launch.
- Public-repository documentation, application screenshot, issue forms, and pull request checklist.
- Full Chinese README and source-distribution/native-status documentation.
- GitHub Actions for automated tests and production builds.
- MIT license, repository metadata, and structured development scripts.

### Changed

- Reorganize bilingual documentation around quick start, source distribution, native status, and focused contribution workflows.
- Coordinate snapshot mutations with queued writes, Web Locks when available, and fresh reads to reduce stale cross-tab overwrites.
- Surface persistence failures and reload saved state instead of leaving unsaved edits presented as successfully stored.
- Validate backup structure and record IDs before restore, and flush pending edits and create protection copies before JSON restore or CSV import.
- Claim reminders through persistent storage and preserve reminder state during unrelated task edits to avoid duplicate delivery.
- Persist running and paused focus sessions across reloads, including task links and stable completion record IDs.
- Check reminders immediately at startup, summarize expired missed reminders in the app, and explain notification permission failures.
- Standardize all-day tasks at 09:00 local time and keep later conflicting date text when Quick Add uses the first valid date.

### Fixed

- Use Node.js 24 explicitly in WSL launchers and stop on setup failures instead of falling back to Windows npm.
- Prevent stale pending edits from recreating tasks deleted in another tab.
- Keep backup timestamps strictly increasing so rapid backups retain a deterministic newest-first order.

## [0.1.0] - 2026-10-29

### Added

- Projects, tags, subtasks, reminders, priorities, and independent important/urgent classification.
- Smart task views, calendar, custom filters, and an Eisenhower matrix.
- Habit tracking and task-linked focus sessions.
- Light and dark liquid-glass desktop interface with keyboard-accessible controls.
- Installable offline PWA with precached application assets.
- JSON backup and restore, plus TickTick CSV import.
- Snapshot validation, corrupted-data backup, storage error reporting, and multi-tab synchronization.
- Node.js regression tests for parsing, imports, and local storage.

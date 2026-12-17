# Work log

Newest first.

## 2026-12-17 — Daily overview and productivity graphs, version 1.2.0

- Codex (GPT-6). Recorded in the commit containing this entry.
- Added 36 productivity graphs, four quick picks, themed previews, keyboard selection, synced settings, import validation and an interactive legend. Kept Subway tracks as the default.
- Reviewed the dashboard and popup. The daily view shows remaining time, progress, estimated finish when applicable and the chart. Secondary panels open separately. Theme controls and custom CSS now live in the Theme tab. Graph changes, progress and panels respect reduced motion.
- Moved startup to DOM readiness, combined initial resize events and deferred history and detail work. Five simulated Chromium loads per build with a delayed image gave a median first visible chart of 482 ms on 1cce837 and 46 ms on this build. The first load requested one calendar instead of three. This measures the extension on a fixture, not DeskTime server performance.
- Six Node tests passed. Chromium exercised all graphs, keyboard controls, settings backups, native hit targets, gaps, inferred time, responsive panels, day, week and month pages, three themes, custom colors, motion and reduced motion. The native chart remained aligned during interrupted panel animations.
- Live authenticated DeskTime, real time-entry workflows and screen reader announcements remain unverified.

## 2026-12-16: Exclude DeskTime absences and leave from target hours

- Agent: Codex (GPT-6). Recorded in the commit containing this entry.
- Week and month balance and pace use daily targets that exclude DeskTime absence and leave dates. Low-hours attendance keeps its scheduled target.
- Verified with a calendar fixture. Live DeskTime remains unverified.

## 2026-12-16: Subway tracks for productivity, version 1.1.1

- Agent: Codex (GPT-6). Released in the commit containing this entry.
- Replaced productivity curves with themed activity lanes aligned to native time buckets. Offline intervals have a dashed lane. Inferred online time has its own legend label.
- Live DeskTime rendering and interactions remain unverified.

## 2026-12-16: Productivity curve and dashboard help button

- Agent: Codex gpt-6.3-astra low. No commit.
- The earlier fix mapped native gradient stops to theme colours and corrected red column heights using the stack baseline. The curve now uses the same colour classification and replaces the columns. Native bars remain transparent hit targets.
- Added a board-only rule for the question icon button and its sole-control wrapper in the date navigation.
- JavaScript syntax checks passed. Chromium mocks covered three themes and custom token overrides, stacked and inferred shares, gaps, redraws, week and month resizing, native hover and click targets, the offline interval and Add button. Inspected stacked and inferred screenshots. The mock help wrapper disappeared and Export stayed visible.
- Unverified on logged-in DeskTime, including the actual help markup, custom theme settings, alerts and complete missing and idle time workflows.

## 2026-12-16: Productivity bar in place of the month chart, version 1.5.0

- Agent: Claude (Opus 5.5). Not committed.
- The month chart's place now shows DeskTime's own productivity bar, in the theme colours. In the day view, red columns mark online time that was not productive. Neutral time counts as not productive there, because the bar has no separate figure for it.
- The shift bar beside "Left today" is replaced by "Left this week" and "Left this month". The month arrows moved there.
- Pages without the bar still show the month chart.
- Tested in Chromium on mock pages: three themes from 420 to 1440 px, tooltip, clicks on bars, the offline strip and a button in the card, chart redraws, an inner scroll area, day, week and month views, and the fallback.
- Unverified: the live, logged-in DeskTime page. No saved copy of it was available.

## 2026-12-16: Version 1.4.0 undone, back to 1.3.0

- Agent: Claude (Opus 5.5). Not committed.
- The user said 1.4.0 broke the page and asked to undo it. The cause is unknown: 1.4.0 was tested on mock pages only.
- The code is restored exactly to 1.3.0. The month chart is back and the productivity bar is below the dashboard again.

## 2026-12-16: Productivity bar in the dashboard, version 1.4.0

- Agent: Claude (Opus 5.5). Not committed.
- Removed the month chart in all three themes. The month arrows moved to the calendar.
- DeskTime's own productivity bar now sits between the day panel and the week. A key under it shows productive, unproductive, neutral and idle time.
- Idle or away is "Time at work" minus "Desktime time". Unproductive and neutral have separate figures when DeskTime shows totals in the app list headings; otherwise they share one figure.
- Tested in Chromium on mock pages: three themes from 420 to 1440 px, a click on a bar, day, week, month and past pages, and the fallback.
- Unverified on the live page: the bar's tooltips and controls, its position, and the idle and unproductive figures.

## 2026-12-16: Combined dashboard and custom theme, version 1.3.0

- Agent: Claude (Opus 5.5). Not committed.
- Day, week and month are one dashboard. The three themes now have their own layout, charts, type and shapes. Plan: `docs/plans/2026-12-16-combined-dashboard.md`.
- Added a custom theme: paste CSS in the popup and pick the layout it starts from. `custom.js` checks the CSS, `dark.js` applies it. Export and import include it.
- Tested in Chromium with the real extension on mock DeskTime pages: all themes from 420 to 1440 px, the fallback, salary masking, the day menu, and the custom theme (save, live update, reload, switch, remove, blocked remote links, backup round trip).
- Unverified: the live, logged-in DeskTime page, and a real screen reader.

## 2026-12-16: Full redesign, version 1.2.0

- Agent: Claude (Opus 5.5). Not committed.
- Added `board.js`, `board.css`, `themes.css` and `fonts/`. Rewrote the rendering in `content.js`, the page skin in `dark.js`, and the popup.
- Calculation rules for targets, leave and pay are unchanged. Old theme settings migrate to the new themes.
- Tested in Chromium with the real extension on mock DeskTime pages: three views, theme switching, day menu by keyboard, salary masking, text contrast in the month view, widths from 420 to 1920 px, and the fallback.
- Follow-up: the day menu button is always visible, DeskTime's productivity chart uses theme colours, screen reader labels state the status and target of each day, and the unused `month.css` is removed (a copy is in the backup zip).
- Importing a hand-written settings file in the version 1.1 format was tested.
- Unverified: the live, logged-in DeskTime page, and a real screen reader.
- The earlier version is in `desktime-1.1-backup.zip`, which git ignores.

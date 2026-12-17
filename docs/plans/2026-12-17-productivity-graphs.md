# Selectable productivity graphs

Keep Subway tracks as the default. Give the extension popup a Graphs tab with themed previews, short reading guides and a saved choice independent of the dashboard theme.

1. Extract a shared graph renderer. Use the same drawing code for sample previews and the dashboard. Keep each time bucket aligned with DeskTime and distinguish explicit unproductive time from inferred online time.
2. Add a range of timelines, comparisons, filled graphs and compact views. Preserve gaps, native controls, tooltips and the month fallback. Leave the native chart visible if a graph cannot be drawn.
3. Save the choice in synced settings, validate backups and update open pages on change.
4. Check dense and sparse data, all themes, the popup, keyboard controls and changes on a simulated DeskTime page. Record any checks that need a signed-in session. Commit the feature and verify the push to master.

## Scope added during review

The primary task is a daily desktop check of remaining time, estimated finish and activity. A user checking only today should not have to scan payroll, a calendar or future targets. Review the popup and the board together. Keep motion interruptible, support reduced motion and measure how quickly the extension displays a usable board.

## UX review

- Medium — Hick, Miller, Occam and Von Restorff — Four forecasts and repeated period figures competed with the current day. Keep daily progress and the graph visible. Let the user open one detail section at a time.
- Medium — Proximity and common region — Theme controls competed with scheduling and graph settings on every tab. Give them a dedicated tab and disclose the CSS editor and daily overrides on request.
- Medium — Accessibility and data meaning — Similar colors were hard to distinguish in overlapping charts. Make the legend keyboard operable, highlight the selected series and show percentage labels only on measured scales.
- Medium — Doherty and expert efficiency — Startup waited for unrelated work. Start at DOM readiness, combine resize requests and fetch historical leave data on demand.
- Low — Goal gradient and feedback — The remaining total lacked a visual comparison with the target. Place daily progress next to it and qualify the finish time with the no-breaks assumption.

Chromium checks on the fixture covered Fitts, Jakob, simplicity of shapes, similarity, visual grouping, serial position, saved defaults, progressive disclosure, feedback and error recovery. Checks included keyboard navigation, visible focus, graph labels, import validation, theme changes, narrow layouts and reduced motion. The review used the rendered screens and interactions. It cannot establish which features real users use most.

Approvals, multi-step handoffs, draft reminders, pagination, bulk edits and offline field work do not apply. A logged-in browser is still needed to check the real productivity chart and its controls. User testing and screen reader announcements remain unverified.

# Decisions

Add new entries at the top. Do not rewrite old ones.

## 2026-12-17 — Daily overview and selectable productivity graphs

- The default dashboard shows the selected day and the native timeline. Week and month, calendar, and leave and pay open separately. This keeps the daily check short and avoids fetching historical leave records at startup. Showing every section by default made unrelated figures compete for attention.
- The popup offers four quick picks and six graph groups. Subway tracks remains the default. Preview and board share the same renderer and the choice syncs independently of theme. A flat list of 36 options made comparisons harder.
- DeskTime keeps the original interaction targets. Draw the graph underneath, break at offline intervals and label inferred time separately. Replacing the chart would lose native controls. Summary charts keep a timeline underneath their grouped views.

## 2026-12-16: Draw productivity curves behind transparent native bars

- Choice: draw each share in the board slot with bounded cubic segments and dots for isolated samples. Break at offline gaps. Infer the remaining online share only when the chart has no explicit unproductive series.
- Reason: the native chart retains its event targets and timeline. Updating SVG path attributes avoids triggering the page's child-list observer.
- Rejected: replacing native nodes, connecting offline periods, or using an unconstrained spline that could exceed 100%.

## 2026-12-16: Lay DeskTime's productivity bar over the month chart's place

- Choice: the month region keeps an empty slot, and CSS positions DeskTime's card over it. The card is not moved in the document.
- Reason: the user wants the bar in that place with all its functions and no other layout change. Built from the chart facts in the git history, because no saved copy of the real page was available.
- Rejected: redrawing the bar, moving its element into the board, and splitting the board around it as in 1.4.0.

## 2026-12-16: Undo the productivity bar layout of 1.4.0

- Choice: return to 1.3.0. This replaces the entry below.
- Reason: the user said 1.4.0 broke the page and asked for the old version.
- Next attempt: build it against a saved copy of the real DeskTime page, not the mock.

## 2026-12-16: Keep DeskTime's productivity bar, remove the month chart

- Choice: the native bar stays where DeskTime puts it, and the dashboard is drawn in two parts around it.
- Reason: the user does not want the month chart and wants the productivity bar with all its functions. Leaving the bar in place keeps its tooltips, clicks and redraws.
- Rejected: redrawing the bar, which would lose its functions, and moving it into the board, which could break DeskTime's own page code.

## 2026-12-16: Custom theme from pasted CSS, without remote links

- Choice: the user pastes CSS and picks a built-in layout to start from. Imports, remote addresses and backslash escapes are refused. The theme is stored on this computer only, and the popup always keeps a built-in theme.
- Reason: the page shows salary figures, and shared CSS with a remote address could send page content to another site. Synced storage allows only 8 KB per item. A broken theme must stay repairable from the popup.
- Rejected: injecting the CSS unchecked, and a form with colour pickers only.

## 2026-12-16: One dashboard for day, week and month

- Choice: every DeskTime view shows the same dashboard, ordered by importance: today, month, week, leave and pay, calendar. Each theme has its own layout and charts.
- Reason: the user said the themes were only colour changes, asked for the three views in one dashboard, and said the calendar is not that important.
- Rejected: separate boards per view, and one layout with three palettes.

## 2026-12-16: Replace DeskTime cards with a custom board

- Choice: the extension draws its own board and hides the DeskTime cards it covers. If the page cannot be read, the original cards stay visible.
- Reason: the user asked for a full redesign that does not feel like DeskTime.
- Rejected: restyling the native cards, because the layout would still read as DeskTime.

## 2026-12-16: Three themes with their own colours and fonts

- Choice: Daylight, Timecard and Night shift, defined as tokens in `themes.css`. Fonts ship inside the extension.
- Reason: the user asked for custom colours and typography, which overrides the workspace `token` library rule for this project.
- Rejected: Paper, Graphite and Slate, which changed only the month view.

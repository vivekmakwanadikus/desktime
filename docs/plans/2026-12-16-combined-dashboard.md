# Combined dashboard, version 1.3.0

Replaces the separate day, week and month boards. The same dashboard shows on every route.

## Importance

1. Today: time left, and the shift so far. Facts beside it: when today's target is reached, when the month is back on pace, hours needed per remaining day, late arrival allowed.
2. This month against pace. This week by day.
3. Leave and pay. Their settings sit in a closed section.
4. Calendar: a small index for opening or marking a day.

Below the board, a Day / Week / Month switch changes only DeskTime's own apps and activity lists.

## Data

- The open page supplies its own live total. Everything else comes from the month page, fetched once; the current month is fetched again after 10 minutes.
- The selected day is the day in the address, today when the open week or month holds today, or the last worked day of a past period.

## Themes

Each theme has its own layout, type, shapes and charts.

| | Daylight | Timecard | Night shift |
|---|---|---|---|
| Structure | Separate rounded cards, facts as an open list | One paper sheet with ruled columns and a cut corner | Flush console panels, facts as a strip |
| Day | Arc from arrival to end of day, marker at now | Hour ruler with an inked band | 15-minute blocks |
| Week | Columns with target ticks | Ledger: in, out, worked, balance | Half-hour blocks per day |
| Month | Running total against the pace line | Balance above or below pace, and a week ledger | Hours per day as stacked blocks |
| Type | Bricolage and Instrument | Newsreader | Hanken and Spline Mono |

## Custom theme

The user pastes CSS in the popup and picks the layout and charts it starts from. The CSS is nested under `:root[data-dtr-custom="on"]`, so it outranks the built-in rules. `:root` and `html` in the pasted CSS refer to the page. The example in the popup lists every token of the chosen layout. Remote links are refused.

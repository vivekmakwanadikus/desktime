# DeskTime month dashboard

Redesign the authenticated month route as a full-page dashboard in Paper, Graphite and Slate. Use the existing page shell, date controls, chart and calendar as functional surfaces. Restyle them together and group the page around a month summary, activity and calendar. Compact mode pairs the summary and chart on wide screens, stacks them on narrow screens, and hides duplicate summary charts.

| Question | Metric | Reference | Presentation |
| --- | --- | --- | --- |
| How much productive time do I need? | Scheduled productive target minus logged productive time | Zero remaining | Lead value |
| How much have I logged? | Productive time from DeskTime | Scheduled monthly target | Progress bar with existing pace marker |
| Am I on pace? | Productive time minus target due by today | Zero balance | Signed balance |

Lead with a progress strip. Keep the full calendar in the main column and arrange Time breakdown, Pay and Leave as visible sections in the adjacent details panel in wide compact mode. Put the activity chart below the calendar. Keep salary masked and preserve the calendar's daily records and holiday controls. Apply the selected palette at the month route level and use the existing page setting on other routes.

Verify theme switching, month route scoping, compact layout and fallback behavior. Verify in Brave with a DeskTime session when available.

## Revision, version 1.2.0

The month-only dashboard above is replaced by one board for the day, week and month views. The themes are now Daylight, Timecard and Night shift. See `DECISIONS.md`.

- Product: shows a DeskTime user how many productive hours they still owe, and what leave does to their pay.
- Character: exact, warm, direct.
- World: the time clock and the punch card.
- Moments: the pace chart (month), target bars (week) and day rail (day), beside one large remaining-time figure.
- Signature: the punched leave strip, one slot per leave day.

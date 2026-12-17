# DeskTime Remaining V2

Open `chrome://extensions`, enable Developer mode, select **Load unpacked** and choose this **v2** directory. Pin the extension, open it and enter your own DeskTime API key. Use the diagonal arrow to open both panels in a wider tab. V1 settings are separate.

The desktop tracker supplies activity. With Chrome 120 or newer, the extension requests today's personal totals about every 5 seconds while the dashboard is visible and every 30 seconds in the background. Chrome can delay alarms. Overlapping refreshes share a request, and DeskTime rate-limit responses pause requests. The header shows the time of the latest successful sample in your DeskTime timezone.

Today's time comes from the productive group in `employee/apps`. The extension checks that the breakdown covers the reported tracked time and falls back to `productiveTime` if details are missing or incomplete. It uses `employee/basic` if the app report is unavailable to your key. Hover over the status to check the source. Only totals are saved. App names and domains stay out of storage. Earlier days use DeskTime's historical summaries.

The popup estimates continuous productivity each second when DeskTime reports you online. Repeated identical readings preserve the estimate for up to one minute. If tracked time increases without productive time, the estimate pauses until productive work resumes. After a minute without a successful update the popup shows cached data and stops extrapolating. Finish time assumes uninterrupted productive work starting now. The badge shows remaining hours and minutes at the last refresh. A check means the target is met, a question mark means stale data, and an exclamation mark means refresh failed.

The key, settings, salary and personal daily totals are stored in this Chrome profile, without separate encryption. The monthly endpoint returns company records. The extension keeps only the key owner's time and attendance. Disconnect clears the local data. It does not revoke the API key.

## Attendance and pay estimates

- Enter your tracking start date and holidays for accurate totals. Without a start date the first cached working date is used to avoid counting earlier blanks as leave. Missing API rows are not automatically absences. A returned past workday with no activity counts as absent.
- A full absence removes that day's target. A worked day below four productive hours costs a day, and four through five hours costs half a day. These short worked days keep their original time target. Company half days halve the target and are exempt from the short-hours rule.
- Each worked weekend or holiday settles one outstanding day. Enter prior leave and outstanding carry-in separately. Opening balances apply to the leave year in which you save them. V2 uses November through October, matching V1's listed cutoffs through 2030. Review opening balances at rollover.
- Monthly salary and schedule apply across viewed months. Estimated net pay uses monthly salary × 12 ÷ 250 per deducted or settled day. Confirm holidays, missing history and leave before relying on pay estimates.
- The header refresh button updates today's time immediately. Today's contribution to monthly totals updates with each sample. Earlier dates in the current month are checked every 15 minutes and at day rollover. Completed months are cached. Use **Refresh history** to recheck the selected and current leave years after corrections. Reports load in the background, up to two at once. An internet connection is required for setup and loading new months.

Run `node v2/check.mjs` from the repository root for offline checks with simulated API and Chrome responses.

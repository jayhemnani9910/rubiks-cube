# Changelog

All notable changes to this project are written down here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Practice by month, once there are two of them.
- Once a month the main screen offers an export, if 100 or more solves are in none yet.
- Undo after `Z` cleared the scramble.
- Your own algorithm for a PLL or OLL case: click ours in the Cases tab.
- `S` opens the statistics.
- The Statistics panel says which cube and session its numbers are for, and the timer says when inspection ran out.
- The trainer shows what your first 12 tries of a case were like, once you have 24, and switching all cases on or off can be taken back.
- Ctrl+Z takes back a delete, or moving solves to another session.
- Click a personal best in the Stats tab to see that solve and its scramble.
- The Cases tab says how to train the last layer with yellow on top.
- 6x6 and 7x7 show their Mo3 under the timer, in place of the Ao12.
- Deleting a session first says its cubes and how many solves it has, and adding an export of this app which sessions and how many.
- On an iPhone or iPad, a reminder after ten solves to export your times and move them to a Home Screen app, as Safari can delete the data of sites.
- An app left open says when a new version is ready.
- Your last five times and the number of solves on the main screen, with the best and worst in brackets.
- The scramble before this one: press `P`, or "Same scramble" after you delete a false start.
- A phone screen stays on between solves too, until five minutes after the last touch.
- Cross training: 3x3 scrambles whose cross takes 2 to 7 moves on your colour, with a shortest solution after each try.
- Read times from a Stackmat timer through the microphone input (beta: not tried on a real timer yet).
- Move solves to another session: one, or that one and everything newer.
- Hide the time while solving (Settings).
- The best and worst your next Ao5 can be, in the Stats tab.
- Back on a phone closes an open panel or window instead of leaving the app.
- Import a Twisty Timer backup.
- Undo after deleting a solve, in place of the question before it.
- A line under the timer when you beat your best single or average.
- Keys for the last solve: `2` for +2, `X` for DNF, `Delete` to delete it.
- Notes on solves, and the date of each solve in the history.
- A Cancel button during inspection, for phones without an Escape key.
- Proper home-screen icons for iPhone and Android.
- Switch sessions right above the stats, when you have more than one.
- Random-state scrambles for 2x2 and 3x3, like the ones used in competition, from a solver that runs in a web worker.
- Import a csTimer export: its sessions are added next to yours.
- Export a file for csTimer, so you can go back.
- Mean of 3, the average used for 6x6 and 7x7.
- The shortest cross on each colour for any 3x3 solve in the history.
- Type times in instead of using the timer.
- Keyboard shortcuts window, from Settings or the `?` key.
- A CSV export button in Settings.
- Drag the cube with a finger or the mouse to look at any side.
- While timing, a touch anywhere or any letter, number, Enter, Tab, Shift or Backspace key stops the clock, and the phone screen stays on.
- Best Ao5, Ao12, Ao50, Ao100 and Ao1000 next to the current ones, and the standard deviation. Click an average to see and copy its solves.
- Ao5 and Ao12 lines on the trend chart, for the last 100, last 1,000 or all solves.
- +2, DNF and Delete buttons under the timer for the solve just made.
- Inspection calls at 8 and 12 seconds.
- Last-layer trainer: all 21 PLL and 57 OLL cases, with times per case.
- Step through a scramble by clicking a move, or with `,` and `.`.
- Practice by day: solves, mean, best and minutes.
- A reminder to export, and a note about Safari deleting old site data on iPhones.
- Type or paste your own scramble.
- A layout for phones held sideways.
- Demo GIF, changelog, and tests for scrambles and time formatting, which now run in CI.
- Delete a single solve from the history list.
- A new scramble appears after every solve.
- Clearing the solves of a session asks first and says how many solves it removes.
- Tests for averages (trimming, DNF, +2, Ao100), inspection limits, and saved-data cleanup.

### Removed

- The tutorial and the phone menu. The shortcuts window stays in Settings.
- The leaderboard. It only had made-up demo times.

### Changed

- The welcome is one page instead of three, says that you can click a move of the scramble, and closes with its button or Escape.
- With three cases or fewer switched on, the trainer can show the same case twice in a row, so you cannot guess the next one.
- PLL, OLL and easy cross sessions from csTimer go to the trainer here, not in between your 3x3 solves. Solves you imported before this stay in 3x3.
- New demo GIF and diagrams.
- Solves are kept in IndexedDB, so a session has no 10,000 limit and long csTimer histories fit. Saved solves move over on the first visit; the old copy stays as a backup.
- Importing this app's own export adds the solves you do not have yet. It used to replace everything.
- The app works offline after one visit instead of two, on slow connections too.
- Panels draw only what is on screen, and long histories load 100 at a time. Stopping the timer with 10,000 solves saved went from about 330 ms to 25 ms.
- Times show as 9.87, not 09.87, and are cut at the last decimal instead of rounded, like official results. Averages are still rounded.
- The histogram uses round time steps.
- The cube shows its top, front and right faces, with rounded pieces, brighter colours, and an orange that is easy to tell from red.
- The left and right arrow keys turn the cube the way they point.
- The clock starts when you let go of Space or the timer, after holding for a moment, like a real timer.
- The Pages deploy runs lint and tests first, on Node 24.
- three 0.188, chart.js 4.6, vite 8.4, eslint 10.17. `npm audit`: 0 vulnerabilities.
- CI runs on Node 24 with checkout and setup-node v7.
- Removed the leftover custom theme colours; a saved custom theme shows as dark.
- Rewrote the README and contributing guide. Removed features the app no longer has.
- `.gitignore` now covers every `.env*` file except `.env.example`.

### Fixed

- The new-version message no longer takes the place of an Undo.
- A note with several lines from another timer keeps its lines when you only look at it.
- A solve in one tab no longer takes back a setting you changed in another one.
- The saved app opens while the server has trouble, and the clock follows a penalty given in another tab.
- The export reminder, the new-version message, the install offer and the iPhone tip no longer cover the statistics or the buttons in Settings.
- Enter that confirms a word in Japanese, Chinese or Korean no longer closes a note.
- Notes with quotes come whole from Twisty Timer.
- A training scramble confirmed with the pencil keeps its case.
- Two tabs no longer get the same scramble.
- A first import keeps a solve that another tab saved meanwhile, and very big csTimer sessions can be imported.
- Own algorithms survive a tab that is still on an older version.
- Offline, a notice of the host no longer takes the place of the timer.
- Old csTimer solves without a date no longer come twice when you import the file again after a move.
- Dates in Hebrew and Persian read in the right order, and January's days fit a phone.
- A clock that was wrong for a while no longer silences the export reminder.
- On a touch screen a hold also counts beside the digits, and a stop on the cube menu does not open it.
- A cancelled inspection puts the last time back on the clock.
- Best, Ao5 and Ao12 of a minute or more fit a small phone.
- A second open tab no longer switches cases back on or forgets the last export.
- Delete, Insert, Home, End, Page Up, Page Down and Caps Lock stop the clock too, like any other key.
- A worn key or mouse that bounces no longer saves a solve of a few milliseconds as a new best.
- Times typed in full-width digits, as on a Japanese keyboard, are read.
- The cube stays sharp when the page is zoomed.
- In a page translated by the browser, scrambles are no longer saved with changed letters.
- Solves made while the browser had lost its database are saved as soon as it is back.
- The keyboard shortcuts can be closed on small phones.
- After a switch to another cube or session the clock no longer shows the time of the old one.
- Bigger buttons in the history on touch screens, darker small text in the light theme, and the clock also grows when it is ready.
- A 3x3 scramble no longer takes seconds now and then: 1 in 1,000 took over 2 seconds on a desktop, now about 0.15, still with at most 21 moves.
- With sounds on, a browser that cannot play sounds (like Tor Browser) lost every solve.
- Adding one device's export to another doubled the solves that both had imported from the same csTimer file.
- The browser is asked to keep your solves at most once a week, once there are 50 or more. It was asked only at solve 50, so never for those who already had more.
- The letter keys work on keyboards that type other letters, like Russian or Greek ones.
- The CSV says it is UTF-8, so spreadsheets show accents in notes right.
- With two decimals an average is the average of the times on screen, as in official results. It could be 0.01 off, and a time that looked the same could count as a record.
- Picking a session of another cube size switches to that cube. The session looked empty.
- With typed times, a digit or Backspace after a click elsewhere goes into the time field. It could change or delete the last solve.
- One clock nobody stopped no longer flattens both charts.
- The letter keys work with Caps Lock on, and dates of earlier years show the year.
- The app starts without a network right after a new version came out. The saved page could name files that were never saved.
- On wifi that never answers the saved app opens after 3 seconds, not a blank page.
- The timer no longer waits for the 3D cube: on a slow phone it is ready after 0.6 instead of 1.9 seconds, and it works without the cube too.
- Screen readers now name the cube and session menus, the penalty and the delete button of each solve.
- The app also runs on iPhones with iOS 15.4 to 16.3.
- Random-state scrambles come back by themselves after a phone put the page to sleep, not only after a reload.
- Scrambles are bigger and brighter.
- On a phone held sideways the top of a long scramble was cut off.
- The keyboard keeps its place in the history after you change, move or delete a solve.
- Green text is easier to read on the light theme.
- The timer and the stats stay on the screen on small phones, also with the 100 moves of a 7x7. The cube gets smaller instead.
- The scramble is bigger on tablets and computers.
- A forgotten inspection ends after a minute instead of running on with the screen kept awake.
- A solve starts from the whole scramble, also when you turned the cube by hand before it.
- The clock uses the moment of the key press or touch, so a busy page no longer adds time.
- An import with broken values can no longer empty the history.
- Tab stays inside an open window.
- PLL and OLL training starts without inspection, and the Cases tab shows every algorithm, also on a phone.
- On a 320 px phone the Import button is no longer cut off and long times fit.
- The history scrolls as one list, not as a box inside the panel.
- The page uses no processor time while nothing moves. A glow behind the cube kept it redrawing all the time.
- The cube comes back after a phone took the graphics memory of the page.
- The inspection calls also sound on the first solve on an iPhone, and 12 seconds is now two beeps.
- The scramble buttons do nothing during inspection and solving, so a slip cannot swap the scramble.
- Changing or deleting the last solve in the history also changes the clock.
- 3x3 and the trainer work offline when the first visit was on a bigger cube.
- The page no longer stays blank when Google Fonts is slow or blocked. The fonts are part of the app now, so they also show offline and no other site hears of your visit.
- The hint under the timer fits small phones, names no keys there, and says that inspection comes first.
- The Best, Ao5 and Ao12 bar opens the statistics, as it always looked like it would.
- Small grey text is easier to read in both themes.
- A palm on Ctrl or Alt no longer keeps the clock running, and two thumbs landing together count as one touch.
- CSV export includes comments, and text in it cannot run as a spreadsheet formula.
- The cube is no longer cut off after turning a phone or resizing the window.
- With the keyboard or a screen reader, an open panel keeps the focus and says what it is.
- Right after a stop, the other hand or thumb no longer turns the cube, clears the scramble or presses +2 or DNF.
- When the browser closes its database under an open page, the timer opens it again and saves the solve.
- Solves made in a tab that still runs the old version are picked up.
- Two solves can no longer get the same id.
- A scramble solver that hangs no longer blocks the timer for good.
- Small orange and red text is easier to read in the light theme.
- `z` also stops a scramble that is still being made.
- Chart labels no longer run out of their card.
- A second hand or a bouncing key right after a stop no longer starts the next solve.
- Icons sit in the middle of their buttons, and the digits of the timer no longer overlap.
- Screen readers no longer read out the running timer.
- The service worker removed every cache on the origin, including other GitHub Pages projects'. It now removes only its own.
- A solve is saved with the scramble, cube and session it started with, and its PB is judged there.
- Solves in one tab no longer overwrite solves from another tab.
- Storage full or blocked: solves are no longer trimmed away, and you get one warning to export.
- A bad import (precision, theme, solves without a time) can no longer break the app; a failed import keeps your data.
- Space no longer times a solve behind the onboarding or a panel, and works right after picking a cube size.
- Chart gridlines and histogram bars show.
- The app and install banner work when `localStorage` is blocked.
- Offline requests never get the HTML page back for an image.

## [0.1.0] - 2026-10-06

Tagged `v0.1.0` on 2026-11-06.

### Added

- 3D cube in Three.js with animated turns, sizes 2x2 to 7x7.
- Scrambles for each size, with 15-second inspection, +2 and DNF.
- Timer, sessions, solve history and stats (best, worst, mean, Ao5, Ao12, Ao100).
- Personal best list, and trend and histogram charts in Chart.js.
- JSON export and import.
- Tutorial and onboarding overlay.
- Service worker, manifest and install prompt.
- Dark and light themes.
- CI on pull requests, GitHub Pages deploy, Dependabot, ESLint and Prettier config.

### Changed

- Moved from one page of CSS cubes to a Vite project with ES modules.
- Redesigned the layout around slide-out panels (March 2026).
- Moved to ESLint 10 flat config and Vite 8.

### Fixed

- Turns in the 3D view ran the wrong way (R did R').
- Reset during a turn left ghost pieces.
- F and B moves scrambled the preview net.
- Held Space and Ctrl or Cmd shortcuts fired cube actions.
- Saved times came from the last animation frame.
- The cube was cut off when changing to larger sizes.

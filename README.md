# Rubik's Cube Visualizer + Timer

![Stepping through a scramble, timing a solve, training a PLL case and looking at the stats](./docs/demo.gif)

A speedcubing timer in your browser that shows each scramble on a 3D cube, from 2x2 to 7x7.

```bash
git clone https://github.com/jayhemnani9910/rubiks-cube.git && cd rubiks-cube && npm install && npm run dev
```

Needs Node 20.19+ or 22.12+. Or skip the install and use the [live version](https://jayhemnani9910.github.io/rubiks-cube/).

[![CI](https://github.com/jayhemnani9910/rubiks-cube/actions/workflows/ci.yml/badge.svg)](https://github.com/jayhemnani9910/rubiks-cube/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

The times in the GIF come from a script pressing Space, not from a person solving a cube.

## Usage

Press `g` for a scramble, `Space` to start inspection, then hold `Space` until the time turns green and let go to start. Any key stops it. A new scramble appears after each solve. On a touch screen, hold the timer and let go to start and tap anywhere to stop; the screen stays on until five minutes after your last touch. Right after a solve you can mark it +2 or DNF, or delete it, under the timer, and take a delete back or get the same scramble again. A new best single or average is announced there too. Drag the cube to look at it from any side.

| Key | Action |
| --- | --- |
| `r` `l` `u` `d` `f` `b` | Turn a face clockwise |
| `Shift` + face key | Turn it counter-clockwise |
| Arrow keys | Rotate the view |
| `g` | New scramble |
| `,` `.` | Step back and forward through the scramble |
| `p` | Previous scramble |
| `z` | Reset the cube and clear the scramble |
| `Space` | Inspection, then hold and let go to start (any key but `Escape` stops) |
| `Escape` | Reset the timer, or close an open panel |
| `2`, `X` | Mark the last solve +2 or DNF; again to take it back |
| `Delete` or `Backspace` | Delete the last solve |
| `Ctrl` + `Z` | Take back a delete, a cleared scramble or moved solves, while the message shows |
| `s` | Open the statistics |
| `?` | Show the shortcuts |

Pick the cube size at the top of the page. Pick **3x3 PLL** or **3x3 OLL** from the cube menu to train last-layer cases. You get scrambles that end in one case, see its name and an algorithm after each try, and slow cases come up more often. The case comes up on the white side; if you solve with yellow on top, scramble with yellow on top and green in front. Training has no inspection. The Cases tab in the stats panel shows your times and an algorithm per case and lets you switch cases off. Click an algorithm there to put your own in its place. **3x3 Cross** does the same for the cross: pick your colour and how many moves it takes, plan it in the inspection, stop when the cross is done and see a shortest way. These times stay out of your 3x3 stats.

Not sure you scrambled it right? Click a move in the scramble and the cube shows how it should look at that point.

The pencil next to the scramble lets you type or paste your own. Everything else is in the two panels on the right:

- **Stats:** best, worst, mean and deviation, current and best Mo3, Ao5, Ao12, Ao50, Ao100 and Ao1000 (click one to see its solves and copy them), what your next Ao5 can be, your practice per day and per month (solves, mean, best, time), your last 10 personal bests (click one to see its solve), solve history (set +2 or DNF, write a note, delete a solve, move solves to another session, or see the shortest cross on each colour for a 3x3 scramble), a trend chart with Ao5 and Ao12 lines, and a histogram. Each cube size and session has its own numbers, and Clear these solves wipes only the ones you're looking at.
- **Settings:** timer, typed times or a Stackmat, inspection, sounds, hiding the time while you solve, dark or light theme, 2 or 3 decimals, sessions (new, rename, delete; with more than one you can also switch above the stats), the tutorial, export as JSON (everything), CSV (the solves you're looking at) or a file for csTimer, and import.

**Using a Stackmat or another timer?** Set "Enter times by" to Typing and type each time: `12.34`, `1234` and `1:02.50` all work, `12.34+` is a time with the +2 already in it, and `DNF` is a DNF.

**Stackmat (beta).** Plug the timer's data jack into a microphone input and pick Stackmat under Enter times by. Allow the microphone; the sound stays on your device. Each solve is saved when the Stackmat stops. The signal reader is tested with made-up signals only, not yet with a real timer or in Safari. **Moving from csTimer?** In csTimer pick Export, then Export to file. Here, open Settings and Import that file. Each csTimer session becomes a session here, with its times, penalties, scrambles, comments and dates. Your own solves stay, and importing the same file again only adds what is new. Sessions of other puzzles, such as Pyraminx, are left out. **Moving from Twisty Timer?** Import its backup file the same way. Each category becomes a session. **Two devices?** Import this app's own JSON export to add the solves that are missing. Sessions with the same name are joined. In a browser without solves it brings the settings too.

**Going back?** "For csTimer" in Settings makes a file csTimer can import. csTimer replaces everything it has with that file, so import your csTimer solves here first.

## How it works

It's a static Vite app with no backend. Three.js draws the cube and Chart.js draws the charts.

**Scrambles** for 2x2 and 3x3 are random-state, the way competitions do it: the app picks any reachable position with equal chance, solves it (Kociemba's two-phase method for 3x3), and shows the solution backwards. The solver is plain JavaScript in `src/js/random-state/` and runs in a web worker. Bigger cubes get random moves, and two moves in a row never share an axis.

| Cube | Moves | Move set |
| --- | --- | --- |
| 2x2 | 11 | R U F |
| 3x3 | up to 21, mostly 20 or 21 | R L U D F B |
| 4x4, 5x5 | 40, 60 | adds wide moves (Rw) |
| 6x6, 7x7 | 80, 100 | adds triple-wide moves (3Rw) |

**Inspection** follows WCA timing: 15 seconds, then +2 up to 17 seconds, then DNF. After a minute without a start, inspection ends and nothing is saved. The timer calls out 8 and 12 seconds like a judge does, with one beep and two beeps if sounds are on.

**Averages** drop the top and bottom 5%, rounded up. That's one solve from each end for Ao5 and Ao12, five for Ao100, fifty for Ao1000. Mo3 is a plain mean of three, used for 6x6 and 7x7, so one DNF is enough. Too many DNFs makes the average a DNF.

**Your data** stays in your browser: solves in IndexedDB, with no limit on how many, and settings in `localStorage`. There's no account, and your times don't leave your browser unless you export them. Settings reminds you when 100 or more solves are in no export yet.

**Offline:** a service worker caches the app, fonts included, and you can install it as a PWA. The page loads nothing from other sites. Offline works once the first visit has finished loading.

Diagrams: [architecture](./docs/architecture.svg), [data flow](./docs/data-flow.svg), [modules](./docs/modules.svg). The D2 sources sit next to them.

## Contributing

See [CONTRIBUTING.md](./.github/CONTRIBUTING.md). To report a vulnerability, see [SECURITY.md](./.github/SECURITY.md).

## Credits and license

MIT, see [LICENSE](./LICENSE). The idea came from Vasu Gondaliya's [cube project](https://github.com/vasu-gondaliya/rubiks-cube).

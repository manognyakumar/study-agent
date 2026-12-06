# Study Agent: interactive prototype

Live: **https://manognyakumar.github.io/study-agent/**

A web version of the Study Agent Hi-fi v2 prototype (ISTE.260.600, Group 6). It has the same 24 screens, the same tap logic and the same sample data as the Figma file, but runs as a normal web page that works on a laptop and on a phone.

## Two modes
- **My plan** (the default): the working app. Add your own courses and tasks on real dates; everything is saved in this browser.
  - Courses and tasks: add, edit, delete (with Undo), any number of them.
  - Kanban: drag cards between columns, or use Move / Mark done / Reopen.
  - Timetable: each task's hours are spread over the days before it's due, up to your daily study hours (Settings). Over-capacity days and deadlines that won't fit are flagged.
  - Academic health: worked out the way the Figma "How it works" card says (done or fully scheduled by the deadline = 100%; overdue = 0).
  - Dictate a task (Web Speech API in Chrome/Safari; typing is the fallback), reminders while the app is open, dark mode, backup export/import, erase.
  - Can be added to the home screen, and opens offline after the first visit.
- **Demo**: the Figma prototype with the Oct 26, 2026 sample week and the 5 flows below. Gmail, myCourses, syllabus and document import only exist here.
- Switch with the panel on a laptop, or in Settings on a phone (**Open the demo** / **Back to my plan**). Links: `…/study-agent/?mode=demo`, `…/study-agent/?mode=real`. Each mode keeps its own saved data.

## Using the demo
- **Laptop:** the phone is shown in the middle. The panel on the left starts any of the 5 flows. Each flow button resets the sample data, and so does **Restart flow** (or press `R`).
- **Phone:** open the link and the app fills the screen.
- Clicking an empty area briefly highlights everything you can tap, the same way Figma's prototype view does.
- You can link straight to a screen, e.g. `…/study-agent/?mode=demo#/plan-hub` (older links without `?mode=` still open the demo).

| # | Flow | Starts on |
|---|------|-----------|
| 1 | Confirm deadlines | Dashboard |
| 2 | Capture a task | Add manual task |
| 3 | Replan the week | Course details |
| 4 | Review an email change | Settings |
| 5 | First-run setup | First-run dashboard |

Sample data: today is Monday, October 26, 2026.

## Phase 2: real inputs
Phase 1 copied the Figma prototype exactly. Phase 2 (see `PHASE2_PLAN.md`) makes the faked inputs real:
- **Enter manually** opens an empty form: title field, course picker, a date picker for the sample week, and an hours stepper in 0.5 h steps.
- **Edit task / Edit detected task / Edit milestone**: each row opens an inline editor. Figma's quick picks (e.g. *Use title: Math Quiz review*) still work.
- **Kanban**: drag cards between columns with a mouse, or swipe sideways on a phone. Each card also has a button (**Move**, **Mark done**, **Reopen**) for keyboard users.
- **Mark as done** works for every card, including from the ☐ in course details. Health %: each course starts from its Figma value and finishing a task closes the gap to 100% by that task's share of the course's hours. Project Draft keeps Figma's own numbers (40% → 70%, 66% → 74%).
- **Dictate** uses the browser's speech recognition (Chrome, Safari) and fills the fields from what you say. If it isn't available or the mic is blocked, the Figma sample transcript is used.
- **Progress is saved** in this browser (`localStorage`). **Reset sample data** is in the panel and at the bottom of Settings; the flow buttons and Restart still reset too.
- **Timetable**: every day can be picked. Blocks come from the Kanban estimates: they start at 1:00 PM (after any class event), and new tasks go on the earliest day with room before their due date.

## How it is built
The screens are not rebuilt by hand. `tools/build_data.py` turns the raw Figma export into three files:
- the layout of each screen (`js/data.js`);
- the prototype interactions, i.e. the variables, conditionals and navigation (also in `js/data.js`);
- the colour variables with Light and Dark modes (`css/tokens.css`, `css/screens.css`).

`js/app.js` is a small interpreter that runs those Figma rules. Because the logic comes straight from Figma, the web version behaves the same, including Figma quirks.

`js/phase2.js` plugs into the interpreter through a few hooks. It handles the real inputs, keeps a small task model next to the Figma variables, and shows derived values (health %, timetable labels) as an overlay, so the Figma rules still run unchanged.

No build step and no framework: plain HTML, CSS and JS served by GitHub Pages.

## Development
```sh
npm install && npx playwright install chromium
npm run serve          # http://localhost:8080
npm test               # flow scenarios, Phase 2 tests and audits, desktop and phone
BASE_URL=https://manognyakumar.github.io/study-agent/ npm test   # against the live site
npm run build:data     # rebuild js/data.js and css from figma-export/
```

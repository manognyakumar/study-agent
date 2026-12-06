# Study Agent

Live: **https://manognyakumar.github.io/study-agent/**

Study Agent plans your coursework (ISTE.260.600, Group 6). It's built from the Hi-fi v2 Figma design and runs as a web app on a laptop or a phone. The Figma file is the record of the clickable prototype. This site is the working product.

## What it does
- **Courses and tasks**: add, edit and delete them (with Undo). There's no limit on how many.
- **Kanban**: drag cards between columns, or use Move / Mark done / Reopen.
- **Timetable**: each task's hours are spread over the days before it's due, up to your daily study hours (set in Settings). It flags days with too much work and deadlines that won't fit.
- **Academic health**: worked out the way the Figma "How it works" card describes. A task that's done or fully scheduled by its deadline counts 100%, and an overdue task counts 0.
- **Import deadlines** (Add tab, Dashboard or Settings). You review what was found before anything is saved.
  - **Syllabus or document**: PDF, Word (.docx), or text. Each line with a date becomes a task. The course code (e.g. `CSEC 140`) is detected, and new courses are created. Holidays, office hours and past dates are left unticked.
  - **myCourses calendar (.ics)**: export the calendar from myCourses (Google, Outlook and Apple calendars work too).
  - **Instructor email**: paste the text. New deadlines are added. "Moved from Nov 12 to Nov 10" updates the matching task's due date instead of adding a duplicate.
- **Other features**:
  - Dictate a task (Web Speech API in Chrome and Safari; you can type instead).
  - Reminders, dark mode, backup export and import, and erase.
  - Add it to your home screen. It opens offline after the first visit.

Everything is saved in this browser only. There are no accounts, and files are read on the device and never uploaded.

## How it is built
Plain HTML, CSS and JS with no build step, served by GitHub Pages.
- `js/real.js`: the app (screens, planner, health, storage).
- `js/importer.js`: reads PDF (via the vendored pdf.js in `vendor/pdfjs/`), .docx (a small zip reader), text and .ics, and finds dated items.
- `js/assets.js`, `css/figma.css`, `css/tokens.css`: the icons, layout classes and colour tokens taken from the Figma design.
- `sw.js`, `manifest.webmanifest`: offline support and install.

## Development
```sh
npm install && npx playwright install chromium
npm run serve          # http://localhost:8080
npm test               # every feature, imports, a dead-tap crawler; desktop and phone
BASE_URL=https://manognyakumar.github.io/study-agent/ npm test   # against the live site
```
Test-only URL options: `?today=2026-12-07` pins the date. `?sw=1` turns on the service worker under automation.

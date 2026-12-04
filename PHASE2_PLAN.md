# Phase 2: making the inputs real (plan only, not built)

Phase 1 copies the Figma prototype exactly, so a few inputs are faked the same way Figma fakes them.
Each item below is a separate change. Nothing gets built until the team approves it.

| # | Today (copies Figma) | Phase 2 proposal | Notes |
|---|---|---|---|
| 1 | **Enter manually** fills in fixed sample values (Read Ch. 5 · MATH 101 · Fri Oct 30 · 1 hour) | Real form: title text field, course picker (4 courses), date picker limited to the sample week, hours stepper (0.5 h steps) | The Review task screen stays the same and shows whatever was typed |
| 2 | **Edit task / Edit detected task / Edit milestone** switch to the next preset value on each tap | Each row opens an inline editor (text field, select, date or stepper) | Keep the same rows and layout; only the tap behaviour changes |
| 3 | **Kanban** moves cards with the **Move** button | Drag cards between columns (pointer and touch), keeping Move as the keyboard/accessible option | The health %, timetable and course details update from the column a card is in |
| 4 | **Mark as done** works for Project Draft only | Every card (Reading notes, captured tasks) can be marked done and reopened | Health % needs a general rule, e.g. the share of hours done per course |
| 5 | **Dictate** shows a fixed transcript ("Read Ch. 5…") | Optional: the Web Speech API fills the transcript; it falls back to the fixed text when the browser doesn't support it or the mic is blocked | Chrome/Safari only, so the fallback is needed for the demo |
| 6 | State resets on reload | Save progress in `localStorage` and keep a "Reset sample data" button | The panel's flow buttons still reset |
| 7 | Timetable day pills show fixed blocks | Blocks are worked out from the Kanban estimates and due dates | Depends on #3 and #4 |

## How it would be built
- Phase 1's rule interpreter stays in charge of the screens. Phase 2 adds small hand-written handlers for the inputs listed above, which write into the same state variables. That way the Figma flows and their tests keep working.
- Each item gets Playwright tests before it ships, and `npm test` must still pass for Phase 1's scenarios.
- Order of work: 1 and 2 (forms), then 6, then 3 and 4, then 7, then 5.

Waiting for the team's go-ahead and a pick of which items to do.

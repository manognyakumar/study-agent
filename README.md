# Study Agent: interactive prototype

Live: **https://manognyakumar.github.io/study-agent/**

A web version of the Study Agent Hi-fi v2 prototype (ISTE.260.600, Group 6). It has the same 24 screens, the same tap logic and the same sample data as the Figma file, but runs as a normal web page that works on a laptop and on a phone.

## Using it
- **Laptop:** the phone is shown in the middle. The panel on the left starts any of the 5 flows. Each flow button resets the sample data, and so does **Restart flow** (or press `R`).
- **Phone:** open the link and the app fills the screen.
- Clicking an empty area briefly highlights everything you can tap, the same way Figma's prototype view does.
- You can link straight to a screen, e.g. `…/study-agent/#/plan-hub`.

| # | Flow | Starts on |
|---|------|-----------|
| 1 | Confirm deadlines | Dashboard |
| 2 | Capture a task | Add manual task |
| 3 | Replan the week | Course details |
| 4 | Review an email change | Settings |
| 5 | First-run setup | First-run dashboard |

Sample data: today is Monday, October 26, 2026.

## How it is built
The screens are not rebuilt by hand. `tools/build_data.py` turns the raw Figma export into three files:
- the layout of each screen (`js/data.js`);
- the prototype interactions, i.e. the variables, conditionals and navigation (also in `js/data.js`);
- the colour variables with Light and Dark modes (`css/tokens.css`, `css/screens.css`).

`js/app.js` is a small interpreter that runs those Figma rules. Because the logic comes straight from Figma, the web version behaves the same, including Figma quirks.

No build step and no framework: plain HTML, CSS and JS served by GitHub Pages.

## Development
```sh
npm install && npx playwright install chromium
npm run serve          # http://localhost:8080
npm test               # flow scenarios + audits, desktop and phone
BASE_URL=https://manognyakumar.github.io/study-agent/ npm test   # against the live site
npm run build:data     # rebuild js/data.js and css from figma-export/
```

// Import: syllabus and documents (PDF, Word, text), calendars (.ics) and pasted emails.
// Today is pinned: Monday, December 7, 2026. The files are built here, so the test shows exactly what is read.
const { test, expect } = require('@playwright/test');
const zlib = require('zlib');

const TODAY = '2026-12-07';
const KEY = 'study-agent/real/v1';
const screen = (page) => page.locator('#stage .screen').first();
const model = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__SA.model)));
const current = (page) => page.evaluate(() => window.__SA.screen);
const on = (page, name) => expect.poll(() => current(page)).toBe(name);
async function see(page, ...texts) { for (const t of texts) await expect(screen(page).getByText(t, { exact: false }).filter({ visible: true }).first()).toBeVisible(); }
const btn = (page, name) => screen(page).getByRole('button', { name, exact: true });
const SAMPLE = () => ({
  v: 1,
  courses: [{ id: 'c1', code: 'CIT 260', name: 'Prototyping', color: 0 }, { id: 'c2', code: 'MATH 101', name: '', color: 1 }, { id: 'c3', code: 'ISTE 120', name: '', color: 2 }],
  tasks: [
    { id: 't1', title: 'HW3 Prototyping', course: 'c1', due: '2026-12-09', hours: 3, col: 'todo', created: 1 },
    { id: 't2', title: 'Math Quiz', course: 'c2', due: '2026-12-10', hours: 1, col: 'todo', created: 2 },
  ],
  settings: { dark: false, remind: 1, cap: 4, start: 13 }, notified: {},
});
async function open(page, hash = 'import', data = SAMPLE()) {
  await page.goto(`./?today=${TODAY}#/${hash}`);
  await page.evaluate(([k, d]) => { localStorage.clear(); if (d) localStorage.setItem(k, JSON.stringify(d)); }, [KEY, data]);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!(window.__SA && window.__SA.screen))).toBe(true);
}
async function upload(page, label, file) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), btn(page, label).click()]);
  await chooser.setFiles(file);
}

/* ---------- tiny file builders ---------- */
function makePdf(lines) {
  const esc = (s) => s.replace(/[\\()]/g, (m) => '\\' + m);
  const content = lines.length ? 'BT /F1 12 Tf 50 740 Td 18 TL ' + lines.map((l) => `(${esc(l)}) Tj T*`).join(' ') + ' ET' : '';
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')
    + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
function crc32(b) { let crc = 0xFFFFFFFF; for (const x of b) { let c = (crc ^ x) & 0xFF; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xFFFFFFFF) >>> 0; }
function makeZip(files) {
  const parts = []; const central = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text, 'utf8'); const comp = zlib.deflateRawSync(data); const nb = Buffer.from(name); const crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26);
    parts.push(lh, nb, comp);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    central.push(ch, nb); off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(central); const end = Buffer.alloc(22); const n = Object.keys(files).length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(n, 8); end.writeUInt16LE(n, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}
function makeDocx(paras, rows) {
  const p = (t) => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
  const tbl = `<w:tbl>${rows.map((r) => `<w:tr>${r.map((c) => `<w:tc>${p(c)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
  return makeZip({
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'word/document.xml': `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras.map(p).join('')}${tbl}</w:body></w:document>`,
  });
}

/* ---------- tests ---------- */
test('a text syllabus for a new course: review, untick, change hours, add', async ({ page }) => {
  await open(page, 'add');
  const syllabus = ['CSEC 140 - Introduction to Cybersecurity', 'Office hours: Tuesday 2-4pm', 'Quiz 1 - Nov 20',
    'Lab Report 2 due Thursday, December 10 at 11:59 PM', 'Midterm Exam: Tue Dec 15', 'Dec 24 - Winter break, no class', 'Final Project due January 12, 2027'].join('\n');
  await upload(page, 'Upload a syllabus or document', { name: 'CSEC140_Syllabus.txt', mimeType: 'text/plain', buffer: Buffer.from(syllabus) });
  await on(page, 'Review import');
  await see(page, 'Found 5 items', 'CSEC140_Syllabus.txt', 'CSEC 140 isn’t in your courses yet', 'This date has passed', 'Looks like a break');
  await expect(screen(page).locator('input[name="title"]')).toHaveCount(5);
  await expect(screen(page).locator('input[name="title"]').nth(1)).toHaveValue('Lab Report 2');
  await expect(screen(page).locator('input[type="date"]').nth(1)).toHaveValue('2026-12-10');
  await expect(btn(page, 'Add 3')).toBeEnabled();
  await page.getByRole('checkbox', { name: 'Add Final Project' }).click();
  await expect(btn(page, 'Add 2')).toBeVisible();
  await screen(page).getByLabel('Hours for Midterm Exam').selectOption('5');
  await screen(page).locator('input[name="title"]').nth(1).fill('Lab Report #2');
  await btn(page, 'Add 2').click();
  await on(page, 'Plan Hub');
  await expect(page.locator('.r-toast')).toContainText('Added 2 tasks');
  const m = await model(page);
  const csec = m.courses.find((c) => c.code === 'CSEC 140');
  expect(csec).toBeTruthy();
  expect(m.tasks.filter((t) => t.course === csec.id).map((t) => [t.title, t.due, t.hours]))
    .toEqual([['Lab Report #2', '2026-12-10', 2], ['Midterm Exam', '2026-12-15', 5]]);
});

test('a PDF syllabus for a course you have', async ({ page }) => {
  await open(page, 'import');
  await upload(page, 'Upload a syllabus or document', { name: 'math.pdf', mimeType: 'application/pdf', buffer: makePdf(['MATH 101 Calculus I', 'Schedule', 'Quiz 4 - Dec 11', 'Homework 6 due 12/14']) });
  await on(page, 'Review import');
  await see(page, 'Found 2 items');
  await expect(screen(page).getByLabel('Course for Quiz 4')).toHaveValue('c2');
  await btn(page, 'Add 2').click();
  const m = await model(page);
  expect(m.tasks.filter((t) => t.course === 'c2').map((t) => [t.title, t.due, t.hours])).toEqual([['Math Quiz', '2026-12-10', 1], ['Quiz 4', '2026-12-11', 1], ['Homework 6', '2026-12-14', 2]]);
});

test('a Word syllabus with a schedule table', async ({ page }) => {
  await open(page, 'import');
  const docx = makeDocx(['ISTE 120 Web Foundations', 'Course schedule'], [['Week', 'Date', 'Due'], ['14', 'Dec 9', 'Project Draft'], ['15', 'Dec 16', 'Final Portfolio']]);
  await upload(page, 'Upload a syllabus or document', { name: 'iste.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: docx });
  await on(page, 'Review import');
  await see(page, 'Found 2 items');
  const titles = await screen(page).locator('input[name="title"]').evaluateAll((els) => els.map((e) => e.value));
  expect(titles).toEqual(['Project Draft', 'Final Portfolio']);
  await expect(screen(page).getByLabel('Course for ' + titles[0])).toHaveValue('c3');
});

test('a myCourses calendar (.ics)', async ({ page }) => {
  await open(page, 'add');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'SUMMARY:HW5 Prototyping - Due', 'DTSTART;VALUE=DATE:20261210', 'LOCATION:CIT 260', 'END:VEVENT',
    'BEGIN:VEVENT', 'SUMMARY:Discussion post', 'DESCRIPTION:MATH 101 weekly', 'DTSTART:20261212T150000', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  await upload(page, 'Import a myCourses calendar (.ics)', { name: 'mycourses.ics', mimeType: 'text/calendar', buffer: Buffer.from(ics) });
  await on(page, 'Review import');
  await see(page, 'Found 2 items');
  await expect(screen(page).locator('input[name="title"]').nth(0)).toHaveValue('HW5 Prototyping');
  await expect(screen(page).getByLabel('Course for HW5 Prototyping')).toHaveValue('c1');
  await expect(screen(page).getByLabel('Course for Discussion post')).toHaveValue('c2');
  await btn(page, 'Add 2').click();
  expect((await model(page)).tasks.map((t) => t.title)).toContain('HW5 Prototyping');
});

test('an instructor email that moves a deadline updates the task', async ({ page }) => {
  await open(page, 'import');
  await screen(page).locator('textarea[name="paste"]').fill('Hi class,\nHW3 Prototyping for CIT 260 has been moved from Dec 9 to Dec 11. Also, Quiz 2 is on Friday Dec 18.\nThanks, Prof. K');
  await btn(page, 'Find deadlines').click();
  await on(page, 'Review import');
  await see(page, 'Changes the due date of “HW3 Prototyping”: Wed Dec 9 → Fri Dec 11');
  expect(await screen(page).locator('input[name="title"]').evaluateAll((els) => els.map((e) => e.value))).toEqual(['HW3 Prototyping', 'Quiz 2']);
  await btn(page, 'Add 1, update 1').click();
  await expect(page.locator('.r-toast')).toContainText('Added 1 task, updated 1 due date');
  const m = await model(page);
  expect(m.tasks.find((t) => t.id === 't1').due).toBe('2026-12-11');
  expect(m.tasks.filter((t) => t.title === 'HW3 Prototyping')).toHaveLength(1);
  expect(m.tasks.find((t) => t.title === 'Quiz 2')).toMatchObject({ due: '2026-12-18', course: 'c1' });
});

test('an email about a deadline you already have changes nothing', async ({ page }) => {
  await open(page, 'import');
  await screen(page).locator('textarea[name="paste"]').fill('Reminder: the Math Quiz for MATH 101 is on Thursday, December 10.');
  await btn(page, 'Find deadlines').click();
  await see(page, 'Already in your plan');
  await expect(btn(page, 'Nothing selected')).toBeDisabled();
  await btn(page, 'Cancel').click();
  await on(page, 'Import');
  expect((await model(page)).tasks).toHaveLength(2);
});

test('problems are explained: empty paste, no dates, old .doc, scanned PDF', async ({ page }) => {
  await open(page, 'import');
  await btn(page, 'Find deadlines').click();
  await see(page, 'Paste the email text first.');
  await screen(page).locator('textarea[name="paste"]').fill('Thanks for a great class today!');
  await btn(page, 'Find deadlines').click();
  await see(page, 'No dates were found in that text.');
  await upload(page, 'Upload a syllabus or document', { name: 'old.doc', mimeType: 'application/msword', buffer: Buffer.from('xx') });
  await expect(page.locator('.r-toast')).toContainText('Old .doc files can’t be read');
  await upload(page, 'Upload a syllabus or document', { name: 'scan.pdf', mimeType: 'application/pdf', buffer: makePdf([]) });
  await expect(page.locator('.r-toast')).toContainText('no readable text');
  await upload(page, 'Upload a syllabus or document', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Nothing to see here') });
  await on(page, 'Review import');
  await see(page, 'Nothing with a date was found', 'Add a task manually');
});

test('import is reachable from Dashboard, Add and Settings', async ({ page }) => {
  await open(page, 'home');
  await expect(btn(page, 'Upload syllabus')).toBeVisible();
  await open(page, 'settings');
  await see(page, 'Syllabus or document', 'myCourses calendar', 'Instructor email');
  await screen(page).getByRole('button', { name: /Instructor email/ }).click();
  await on(page, 'Import');
  await open(page, 'home', null);
  await screen(page).getByRole('button', { name: 'Import a syllabus or calendar' }).click();
  await on(page, 'Import');
});

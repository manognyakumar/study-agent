/* Study Agent · import: finds dated coursework in files and pasted text, entirely in the browser.
 *   readFile(file)  → { text } for PDF (pdf.js), Word .docx (built-in unzip), text/markdown, or { events } for .ics
 *   findItems(text, today) → [{ title, due, course, hours, line }]   (syllabus, document or email text)
 *   fromEvents(events, today) → the same, from a calendar file (e.g. exported from myCourses)
 * Nothing is uploaded anywhere.
 */
(function () {
  'use strict';
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const valid = (y, m, d) => { const x = new Date(y, m, d); return x.getFullYear() === y && x.getMonth() === m && x.getDate() === d; };
  const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);

  /* ---------- reading files ---------- */
  async function readFile(file) {
    const name = (file.name || '').toLowerCase();
    if (file.size > 25e6) throw new Error('That file is too big (over 25 MB).');
    if (name.endsWith('.ics') || file.type === 'text/calendar') return { events: parseICS(await file.text()) };
    if (name.endsWith('.pdf') || file.type === 'application/pdf') return { text: await pdfText(file) };
    if (name.endsWith('.docx')) return { text: await docxText(await file.arrayBuffer()) };
    if (name.endsWith('.doc')) throw new Error('Old .doc files can’t be read. Save it as .docx or PDF and try again.');
    if (/\.(txt|md|text|csv|eml|html?)$/.test(name) || (file.type || '').startsWith('text/')) {
      let t = await file.text();
      if (/\.html?$/.test(name)) t = new DOMParser().parseFromString(t, 'text/html').body.innerText || '';
      return { text: t };
    }
    throw new Error('Use a PDF, Word (.docx), text or calendar (.ics) file.');
  }

  let pdfjs = null;
  async function pdfText(file) {
    if (!pdfjs) {
      pdfjs = await import(new URL('vendor/pdfjs/pdf.min.mjs', document.baseURI).href);
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', document.baseURI).href;
    }
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
    const lines = [];
    for (let p = 1; p <= Math.min(doc.numPages, 60); p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      // group text pieces into lines by their vertical position, then left to right
      const rows = [];
      tc.items.forEach((it) => {
        if (!it.str || !it.str.trim()) return;
        const y = it.transform[5], x = it.transform[4];
        let row = rows.find((r) => Math.abs(r.y - y) < 3);
        if (!row) { row = { y, parts: [] }; rows.push(row); }
        row.parts.push({ x, s: it.str });
      });
      rows.sort((a, b) => b.y - a.y).forEach((r) => lines.push(r.parts.sort((a, b) => a.x - b.x).map((q) => q.s).join(' ').replace(/\s+/g, ' ').trim()));
    }
    if (!lines.join('').trim()) throw new Error('This PDF has no readable text (it may be a scan).');
    return lines.join('\n');
  }

  // .docx is a zip; the text is in word/document.xml. Table rows become one line each, so a date and its title stay together.
  async function docxText(buf) {
    const xml = await unzipEntry(buf, 'word/document.xml');
    if (!xml) throw new Error('This Word file couldn’t be read.');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const text = (el) => [...el.getElementsByTagNameNS(W, 't')].map((t) => t.textContent).join('');
    const out = [];
    const body = doc.getElementsByTagNameNS(W, 'body')[0];
    if (!body) return '';
    [...body.children].forEach((el) => {
      if (el.localName === 'p') out.push(text(el));
      else if (el.localName === 'tbl') [...el.getElementsByTagNameNS(W, 'tr')].forEach((tr) => out.push([...tr.getElementsByTagNameNS(W, 'tc')].map(text).filter(Boolean).join(' — ')));
    });
    return out.join('\n');
  }
  async function unzipEntry(buf, want) {
    const v = new DataView(buf); const u8 = new Uint8Array(buf);
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('This Word file couldn’t be read.');
    let p = v.getUint32(eocd + 16, true); const n = v.getUint16(eocd + 10, true);
    for (let k = 0; k < n; k++) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true);
      const nlen = v.getUint16(p + 28, true), xlen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
      const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
      if (name === want) {
        const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
        const data = u8.subarray(start, start + csize);
        if (method === 0) return new TextDecoder().decode(data);
        if (method === 8) {
          const ds = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
          return await new Response(ds).text();
        }
        throw new Error('This Word file uses an unsupported format.');
      }
      p += 46 + nlen + xlen + clen;
    }
    return null;
  }

  /* ---------- calendar (.ics) ---------- */
  function parseICS(text) {
    const lines = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
    const events = []; let cur = null;
    const unesc = (s) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
    lines.forEach((l) => {
      if (/^BEGIN:(VEVENT|VTODO)/.test(l)) cur = {};
      else if (/^END:(VEVENT|VTODO)/.test(l)) { if (cur) events.push(cur); cur = null; }
      else if (cur) {
        const m = l.match(/^([A-Z-]+)((?:;[^:]*)?):(.*)$/); if (!m) return;
        const [, key, params, val] = m;
        if (key === 'SUMMARY' || key === 'DESCRIPTION' || key === 'LOCATION' || key === 'CATEGORIES') cur[key] = unesc(val);
        if ((key === 'DUE' || key === 'DTSTART' || key === 'DTEND') && !cur[key]) cur[key] = icsDate(val, params);
      }
    });
    return events;
  }
  function icsDate(val, params) {
    const m = val.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z)?)?/);
    if (!m) return null;
    if (!m[4] || /VALUE=DATE(?!-)/.test(params)) return `${m[1]}-${m[2]}-${m[3]}`;
    const d = m[7] ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])) : new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    // a deadline at exactly midnight belongs to the day before (e.g. "due 11:59 PM" stored as 00:00 next day)
    if (d.getHours() === 0 && d.getMinutes() === 0) d.setMinutes(-1);
    return iso(d);
  }
  function fromEvents(events, today) {
    const out = [];
    events.forEach((e) => {
      const due = e.DUE || e.DTSTART || e.DTEND;
      if (!due || !e.SUMMARY) return;
      const title = cleanTitle(e.SUMMARY.replace(/\s*[-–—:]\s*(due|availability ends|ends|deadline)\b.*$/i, '').replace(/^(due|deadline)\s*[:-]\s*/i, ''));
      if (!title) return;
      const course = codeIn(e.SUMMARY) || codeIn(e.LOCATION || '') || codeIn(e.CATEGORIES || '') || codeIn(e.DESCRIPTION || '');
      out.push(item(title, due, course, e.SUMMARY, today));
    });
    return dedupe(out);
  }

  /* ---------- finding dated items in text ---------- */
  const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
  const DOW_RE = '(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|nesday|sday|urday)?\\.?,?';
  const DATE_PATTERNS = [
    // (Thursday,) November 12(th)(, 2026)
    new RegExp(`(?:\\b${DOW_RE}\\s+)?\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`, 'gi'),
    // 12 November (2026)
    new RegExp(`(?:\\b${DOW_RE}\\s+)?\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}(?:,?\\s+(\\d{4}))?\\b`, 'gi'),
    // 2026-11-12
    /\b(\d{4})-(\d{2})-(\d{2})\b/g,
    // (Thu) 11/12(/2026)
    new RegExp(`(?:\\b${DOW_RE}\\s+)?\\b(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?\\b`, 'gi'),
  ];
  function datesIn(line, today) {
    const found = [];
    DATE_PATTERNS.forEach((re, k) => {
      re.lastIndex = 0; let m;
      while ((m = re.exec(line))) {
        let y = null, mo, d;
        if (k === 0) { mo = MON.indexOf(m[1].slice(0, 3).toLowerCase()); d = +m[2]; y = m[3] ? +m[3] : null; }
        else if (k === 1) { d = +m[1]; mo = MON.indexOf(m[2].slice(0, 3).toLowerCase()); y = m[3] ? +m[3] : null; }
        else if (k === 2) { y = +m[1]; mo = +m[2] - 1; d = +m[3]; }
        else { mo = +m[1] - 1; d = +m[2]; y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : null; if (/\d\/\d/.test(line.slice(m.index - 1, m.index))) continue; }
        if (mo < 0 || mo > 11 || d < 1 || d > 31) continue;
        if (y == null) {
          // no year: the date nearest to today, leaning forward (a term runs a few months)
          const t = new Date(today);
          y = t.getFullYear();
          if (daysBetween(today, iso(new Date(y, mo, d))) < -120) y += 1;
          else if (daysBetween(today, iso(new Date(y, mo, d))) > 240) y -= 1;
        }
        if (!valid(y, mo, d)) continue;
        if (found.some((f) => m.index < f.end && m.index + m[0].length > f.start)) continue;
        found.push({ due: iso(new Date(y, mo, d)), start: m.index, end: m.index + m[0].length });
      }
    });
    return found.sort((a, b) => a.start - b.start);
  }

  const CODE_RE = /\b([A-Z]{2,5})[\s-]?(\d{3}[A-Z]?)\b/;
  function codeIn(s) { const m = String(s).match(CODE_RE); return m ? `${m[1]} ${m[2]}` : null; }
  function mainCode(text) {
    const counts = {};
    (text.match(new RegExp(CODE_RE.source, 'g')) || []).forEach((c) => { const k = codeIn(c); if (!/^(ROOM|PAGE|FALL|SPRING|SUMMER|WINTER)\b/.test(k)) counts[k] = (counts[k] || 0) + 1; });
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || null;
  }
  function cleanTitle(s) {
    return s.replace(/^[\s•·\-–—*>#|:;,.]+|[\s•·\-–—*|:;,.(]+$/g, '')
      .replace(/(\s*[—–|]\s*){2,}/g, ' — ')                                   // empty table cells left by the removed date
      .replace(/^(week|wk|session|class|lecture)?\s*\d{1,2}\s*[—–|:]\s*/i, '')        // "Week 10 — Reading: Ch. 6", "14 — Project Draft"
      .replace(/\b(is\s+)?(now\s+)?(due|deadline)\s*(on|by|date)?\s*[:\-–—]?\s*$/i, '')
      .replace(/^(due|deadline|reminder|note)\s*(on|by|date)?\s*[:\-–—]\s*/i, '')
      .replace(/\s{2,}/g, ' ').replace(/^[\s\-–—:|,]+|[\s\-–—:|,(]+$/g, '').trim().slice(0, 80);
  }
  function hoursFor(title) {
    const t = title.toLowerCase();
    if (/\bproject\b/.test(t)) return 4;
    if (/\b(final|midterm|exam)\b/.test(t)) return 3;
    if (/\b(essay|paper|report|lab|presentation)\b/.test(t)) return 2;
    if (/\b(homework|hw\d*|assignment|problem set|pset|exercise)\b/.test(t)) return 2;
    return 1;   // quiz, reading, discussion post and anything else
  }
  const SKIP = /\b(holiday|no class(es)?|break|recess|office hours?|withdraw(al)?|add\/drop|drop date|last day of classes|classes (begin|start|end)|semester (begins|ends)|thanksgiving|spring break|reading day)\b/i;
  function item(title, due, course, line, today) {
    return { title, due, course, hours: hoursFor(title), line: String(line).slice(0, 200), skip: SKIP.test(line) || due < today };
  }

  function findItems(text, today) {
    const doc = mainCode(text);
    // one line per sentence, so a long email paragraph gives clean titles ("Ch. 6" and "Prof. K" don't split)
    const lines = String(text).replace(/\r/g, '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim())
      .flatMap((l) => l.split(/(?<=[a-z0-9)][.!?])\s+(?=[A-Z])/));
    const out = [];
    lines.forEach((line, i) => {
      if (!line || line.length > 400) return;
      const ds = datesIn(line, today);
      if (!ds.length) return;
      // a line with two dates is usually a change ("moved from Nov 12 to Nov 10"): the last one is the new date
      let pick = ds[ds.length - 1];
      const change = /\b(moved?|changed?|now|instead|new (due )?date|postponed|extended|rescheduled)\b/i.test(line);
      if (ds.length > 1 && !change) {
        // a schedule row like "Nov 10 – Nov 14  Lab Report 2 due Nov 12": the date next to "due" wins
        const near = ds.find((d) => /\bdue\b/i.test(line.slice(Math.max(0, d.start - 12), d.start)));
        if (near) pick = near;
      }
      let title = line;
      ds.slice().reverse().forEach((d) => { title = title.slice(0, d.start) + ' ' + title.slice(d.end); });
      title = title.replace(/\b(from|to|until|by|on|before|at)\s*(?=[\s,.;:–—-]|$)/gi, ' ')
        .replace(/\b(\d{1,2}(:\d\d)?\s*(am|pm)|11:59\s*pm|midnight|noon)\b/gi, ' ')
        .replace(new RegExp(`\\b${DOW_RE}(?=\\s|$)`, 'gi'), ' ');
      if (change) title = title.replace(/\b(has been|was|is|been)?\s*(moved|changed|postponed|extended|rescheduled)\b.*$/i, '').replace(/\b(the|your)\s+(new\s+)?(due\s+)?date\s+(for|of)\b/i, '');
      title = cleanTitle(title.replace(CODE_RE, ' ')
        .replace(/^(hi|hello|hey|dear)\b[^,]*,\s*/i, '').replace(/^(just a )?(reminder|heads up|fyi)\s*(that|:|,)?\s*/i, '')
        .replace(/^(please note( that)?|note that|also|and|plus|then|finally|lastly)\b[,:]?\s+/i, '').replace(/^(the|your|our|a|an)\s+(?=\S)/i, '').replace(/^(the\s+)?(due\s+)?(date|deadline)\s+(for|of)\s+/i, '')
      );
      for (let k = 0; k < 4; k++) title = cleanTitle(title.replace(/\s+(in|for|of|at|is|are|was|will|be|the|on|by|due|has|been)$/i, ''));
      // tables split into separate lines in some PDFs: borrow a short title from the line above
      if (title.length < 3 && i > 0 && lines[i - 1] && !datesIn(lines[i - 1], today).length && lines[i - 1].length < 80) title = cleanTitle(lines[i - 1].replace(CODE_RE, ' '));
      if (title.length < 3 || /^(date|due date|week|day|topic|deadline)s?$/i.test(title)) return;
      out.push(item(title, pick.due, codeIn(line) || doc, line, today));
    });
    return dedupe(out);
  }
  function dedupe(list) {
    const seen = new Set();
    return list.filter((x) => { const k = x.title.toLowerCase() + '|' + x.due; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  }

  // How alike two titles are (shared meaningful words), for matching against tasks already in the plan
  const STOP = new Set(['the', 'a', 'an', 'for', 'of', 'and', 'to', 'in', 'on', 'due', 'is', 'your', 'my', 'will', 'be', 'now', 'this', 'that', 'with']);
  const words = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter((w) => w && !STOP.has(w));
  function similar(a, b) {
    const A = new Set(words(a)), B = new Set(words(b));
    if (!A.size || !B.size) return 0;
    let n = 0; A.forEach((w) => { if (B.has(w)) n++; });
    return n / Math.min(A.size, B.size);
  }

  window.SA_IMPORT = { readFile, findItems, fromEvents, parseICS, similar, codeIn, mainCode };
})();

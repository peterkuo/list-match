'use strict';

// Pure client-side reconciliation engine for messy Taiwanese lists.
// Zero DOM dependencies so both browser UI and Node tests share exact logic.

const DEFAULT_MATCH_OPTIONS = {
  mode: 'smart', // 'smart' | 'name' | 'phone3' | 'acct5' | 'exact'
  stripSerial: true,
  stripEmojiPunct: true,
  fullwidth: true,
  normalizePhone: true,
  stripNotes: true,
  stripParens: false,
  ignoreKeywords: '',
  colA: 'auto', // 'auto' | '0' | '1' | ...
  colB: 'auto'
};

const STATUS_WORDS_RE = /^(?:已匯款?|未匯款?|已轉帳?|未轉帳?|已付款?|未付款?|付清|已填表?|已填|已完成|完成|已確認|確認|面交確認|面交|宅配|超取|店到店|自取|郵寄|現金|候補|備取|取消|保留|重複填表|已加購|加購|ok|done|yes|paid|true|false)$/i;
const NOTE_PAREN_RE = /[(\[（【]\s*(?:已匯款?|未匯款?|已轉帳?|未轉帳?|已付款?|未付款?|付清|已填表?|已填|已完成|完成|已確認|確認|面交確認|面交|宅配|超取|店到店|自取|郵寄|現金|候補|備取|取消|保留|代買|代購|幫[^)\]）】]{0,14}|加購|重複[^)\]）】]{0,12}|ok|done|paid|後五碼\s*\d{5}|末五碼\s*\d{5}|末三碼\s*\d{3})\s*[)\]）】]/gi;
const TRAILING_NOTE_RE = /(?:\s+(?:已匯款?|未匯款?|已轉帳?|未轉帳?|已付款?|未付款?|付清|已填表?|已填|已完成|完成|已確認|確認|面交確認|面交|宅配|超取|店到店|自取|郵寄|現金|候補|備取|取消|保留|重複填表|ok|done|paid))+$/gi;
const TRAILING_QTY_RE = /(?:\s*[+x*]\s*\d+\s*(?:份|盒|組|包|罐|瓶|顆|個|袋|箱|打|杯|碗|件|支|條|片|本|張|位|人|名|隻)?|\s+\d+\s*(?:份|盒|組|包|罐|瓶|顆|個|袋|箱|打|杯|碗|件|支|條|片|本|張|位|人|名))+$/gi;
const FULL_TW_MOBILE_RE = /(?:\+?886[\s\-.]?|0)9\d{2}[\s\-.]?\d{3}[\s\-.]?\d{3}/g;
const GENERAL_PHONE_RE = /(?<!\d)0\d{1,3}[\s\-.]\d{3,4}[\s\-.]\d{3,4}(?!\d)/g;
const EXPLICIT_ACCT5_RE = /(?:帳號後五碼|轉帳後五碼?|匯款後五碼?|帳號末五碼?|後五碼|末五碼|帳號)[:：\s]*(\d{5})(?!\d)/i;
const EXPLICIT_PHONE3_RE = /(?:手機末三碼?|手機後三碼?|末三碼|後三碼|尾三碼|尾碼|手機|tel|phone)[:：\s]*(\d{3})(?!\d)/i;
const TIMESTAMP_RE = /\b\d{4}[/\-.]\d{1,2}[/\-.]\d{1,2}(?:\s+(?:上午|下午|am|pm)?\s*\d{1,2}:\d{2}(?::\d{2})?)?\b/gi;
const EMAIL_RE = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g;
const URL_RE = /https?:\/\/\S+/gi;
const EMOJI_RE = /(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|[\uFE0E\uFE0F\u200D\u20E3]|[\u{1F1E6}-\u{1F1FF}]|[\u{1F3FB}-\u{1F3FF}]|[✓✔✕✖✗✘★☆♥❤♡♪♫☺☻☼♦♣♠])+/gu;
const SEPARATOR_ONLY_RE = /^[\s\-_=*~·•.。,，;；:：|/\\+]+$/;
const CIRCLED_NUM_RE = /^[\u2460-\u2473\u2474-\u2487\u2488-\u249B\u24EA\u2776-\u277F]+\s*/;

function toHalfwidth(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x3000) out += ' ';
    else if (code >= 0xFF01 && code <= 0xFF5E) out += String.fromCharCode(code - 0xFEE0);
    else out += text[i];
  }
  return out
    .replace(/[－–—−‐‑]/g, '-')
    .replace(/＋/g, '+')
    .replace(/×/g, 'x')
    .replace(/＊/g, '*');
}

function stripLeadingSerial(text) {
  let s = text.trimStart();
  s = s.replace(CIRCLED_NUM_RE, '');
  s = s.replace(/^(?:no\.?\s*\d{1,4}[\s.:：)\]-]*|#\d{1,4}[\s.:：)\]-]*|第\s*\d{1,4}\s*[位筆號名個人組][\s.:：)\]-]*)/i, '');
  s = s.replace(/^\d{1,4}\s*[.、．)）:：]\s*/, '');
  s = s.replace(/^\d{1,3}\s*-\s+(?=\S)/, '');
  s = s.replace(/^\d{1,3}\s+(?=[\p{Script=Han}A-Za-z])/u, '');
  s = s.replace(/^[•·▪▸►◦◆◇▶▷○●◎\-*+]\s+/, '');
  return s.trim();
}

function stripEmojiAndNoise(text) {
  return text.replace(EMOJI_RE, ' ');
}

function stripPunctuation(text, keepHyphen) {
  const re = keepHyphen
    ? /[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}A-Za-z0-9\s\-]/gu
    : /[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}A-Za-z0-9\s]/gu;
  return text.replace(re, ' ').replace(/\s+/g, ' ').trim();
}

function splitDelimitedLine(line, delimiter) {
  const cells = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function detectDelimiter(rawText) {
  const lines = String(rawText || '').split(/\r\n|\n|\r/).filter(l => l.trim() && !SEPARATOR_ONLY_RE.test(l));
  if (!lines.length) return { delimiter: null, columns: 0 };
  const tabCounts = lines.map(l => splitDelimitedLine(l, '\t').length);
  const maxTabs = Math.max(...tabCounts);
  if (maxTabs >= 2 && tabCounts.filter(c => c >= 2).length >= Math.min(2, lines.length)) {
    return { delimiter: '\t', columns: Math.min(maxTabs, 12) };
  }
  const commaCounts = lines.map(l => splitDelimitedLine(l, ',').length);
  const multiComma = commaCounts.filter(c => c >= 2);
  if (multiComma.length >= 2 && multiComma.length / lines.length >= 0.6) {
    const freq = new Map();
    for (const c of multiComma) freq.set(c, (freq.get(c) || 0) + 1);
    let modeCount = 0;
    for (const n of freq.values()) if (n > modeCount) modeCount = n;
    if (modeCount / multiComma.length >= 0.7) {
      return { delimiter: ',', columns: Math.min(Math.max(...multiComma), 12) };
    }
  }
  return { delimiter: null, columns: 0 };
}

function extractPhoneInfo(text, normalize) {
  let phone = '';
  let masked = text;
  const mobileMatch = text.match(FULL_TW_MOBILE_RE);
  if (mobileMatch) {
    const digits = mobileMatch[0].replace(/\D/g, '');
    phone = digits.startsWith('886') ? '0' + digits.slice(3) : digits;
    if (normalize) masked = masked.replace(mobileMatch[0], ' ' + phone + ' ');
  } else {
    const genMatch = text.match(GENERAL_PHONE_RE);
    if (genMatch) {
      phone = genMatch[0].replace(/\D/g, '');
      if (normalize) masked = masked.replace(genMatch[0], ' ' + phone + ' ');
    }
  }
  let phone3 = phone.length >= 9 ? phone.slice(-3) : '';
  if (!phone3) {
    const explicit3 = text.match(EXPLICIT_PHONE3_RE);
    if (explicit3) phone3 = explicit3[1];
  }
  return { phone, phone3, normalizedText: masked };
}

function extractAcct5(text, phone) {
  const explicit = text.match(EXPLICIT_ACCT5_RE);
  if (explicit) return explicit[1];
  let scrubbed = text.replace(TIMESTAMP_RE, ' ');
  if (phone) scrubbed = scrubbed.replace(new RegExp(phone.replace(/\D/g, ''), 'g'), ' ');
  scrubbed = scrubbed.replace(/(?:\+?886[\s\-.]?|0)9\d{2}[\s\-.]?\d{3}[\s\-.]?\d{3}/g, ' ');
  const standalone = scrubbed.match(/(?<!\d)(\d{5})(?!\d)/);
  return standalone ? standalone[1] : '';
}

function extractStandalonePhone3(text, phone, acct5) {
  if (phone.length >= 9) return phone.slice(-3);
  const explicit = text.match(EXPLICIT_PHONE3_RE);
  if (explicit) return explicit[1];
  let scrubbed = text.replace(TIMESTAMP_RE, ' ');
  if (acct5) scrubbed = scrubbed.replace(new RegExp('(?<!\\d)' + acct5 + '(?!\\d)', 'g'), ' ');
  scrubbed = scrubbed.replace(/(?:帳號後五碼|後五碼|末五碼|帳號)[:：\s]*\d{5}/gi, ' ');
  scrubbed = scrubbed.replace(/(?:nt\$?|twd|\$|￥|¥)\s*\d+/gi, ' ');
  scrubbed = scrubbed.replace(/(?<!\d)\d+\s*(?:(?:元|塊|圓|\$|份|盒|組|包|罐|瓶|顆|個|袋|箱|打|杯|碗|件|支|條|片|本|張|位|人|名|隻|號|樓|巷|弄|段|室|桌|排|車|歲|年|月|日|天|點|分|秒)|(?:ntd?|twd|kg|g|ml|l|cm|mm|pcs)\b)/gi, ' ');
  scrubbed = scrubbed.replace(/[+x*]\s*\d+/gi, ' ');
  scrubbed = scrubbed.replace(/^\s*(?:no\.?\s*\d+|#\d+|\d{1,4}\s*[.、．)）:：])/i, ' ');
  const m = scrubbed.match(/(?<!\d)(\d{3})(?!\d)/);
  return m ? m[1] : '';
}

function pickNameCell(cells, opts) {
  const candidates = [];
  for (let i = 0; i < cells.length; i++) {
    let raw = cells[i].trim();
    if (!raw) continue;
    if (opts.fullwidth) raw = toHalfwidth(raw);
    if (STATUS_WORDS_RE.test(raw)) continue;
    if (TIMESTAMP_RE.test(raw)) { TIMESTAMP_RE.lastIndex = 0; continue; }
    if (EMAIL_RE.test(raw)) { EMAIL_RE.lastIndex = 0; continue; }
    const digitsOnly = raw.replace(/[\s\-.+]/g, '');
    if (/^\d+$/.test(digitsOnly)) continue;
    let cleaned = raw;
    if (opts.stripEmojiPunct) cleaned = stripEmojiAndNoise(cleaned);
    if (opts.stripSerial) cleaned = stripLeadingSerial(cleaned);
    if (opts.stripParens) cleaned = cleaned.replace(/[(\[（【][^)\]）】]*[)\]）】]/g, ' ');
    if (opts.stripNotes) cleaned = cleaned.replace(NOTE_PAREN_RE, ' ').replace(TRAILING_NOTE_RE, '').replace(TRAILING_QTY_RE, '');
    cleaned = stripPunctuation(cleaned, false).trim();
    if (!cleaned || STATUS_WORDS_RE.test(cleaned)) continue;
    const isShortHan = /^[\p{Script=Han}]{2,5}$/u.test(cleaned);
    const hasHan = /\p{Script=Han}/u.test(cleaned);
    const score = isShortHan ? 100 - i : (hasHan ? 60 - i : 30 - i);
    candidates.push({ score, text: cleaned });
  }
  if (!candidates.length) return '';
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0].text;
}

function extractNameText(text, opts) {
  let s = text;
  s = s.replace(TIMESTAMP_RE, ' ').replace(EMAIL_RE, ' ').replace(URL_RE, ' ');
  s = s.replace(FULL_TW_MOBILE_RE, ' ').replace(GENERAL_PHONE_RE, ' ');
  s = s.replace(EXPLICIT_ACCT5_RE, ' ').replace(EXPLICIT_PHONE3_RE, ' ');
  s = s.replace(/(?:姓名|訂購人|聯絡人|購買人|匯款人|填表人|收件人)[:：\s]*/g, ' ');
  s = s.replace(/(?:後五碼|末五碼|帳號後五碼|末三碼|手機末三碼|帳號|手機|電話|備註)/g, ' ');
  s = s.replace(/(?<!\d)\d{3,12}(?!\d)/g, ' ');
  if (opts.stripParens) s = s.replace(/[(\[（【][^)\]）】]*[)\]）】]/g, ' ');
  if (opts.stripNotes) {
    s = s.replace(NOTE_PAREN_RE, ' ');
    s = s.replace(TRAILING_QTY_RE, '');
    s = s.replace(TRAILING_NOTE_RE, '');
  }
  if (opts.stripEmojiPunct) s = stripEmojiAndNoise(s);
  if (opts.stripSerial) s = stripLeadingSerial(s);
  s = stripPunctuation(s, false);
  // Drop leftover single status tokens inside whitespace-separated parts
  const tokens = s.split(/\s+/).filter(tok => tok && !STATUS_WORDS_RE.test(tok));
  return tokens.join(' ').trim();
}

function parseIgnoreKeywords(raw) {
  return String(raw || '')
    .split(/[,，\n;；]+/)
    .map(w => toHalfwidth(w).trim().toLowerCase())
    .filter(Boolean);
}

function parseList(rawText, options, sideCol) {
  const opts = { ...DEFAULT_MATCH_OPTIONS, ...options };
  const rawLines = String(rawText || '').split(/\r\n|\n|\r/);
  // The exact mode is an identity comparison, independent of column
  // detection, normalisation, keyword exclusion and separator recognition.
  if (opts.mode === 'exact') {
    const entries = [];
    rawLines.forEach((raw, i) => {
      if (!raw.trim()) return;
      entries.push({
        id: entries.length, lineNo: i + 1, raw, display: raw, cleaned: raw,
        name: '', nameKey: '', phone: '', phone3: '', acct5: '',
        exactKey: raw, primaryKey: raw
      });
    });
    return { entries, nonEmptyCount: entries.length, ignoredCount: 0,
      tableInfo: { delimiter: null, columns: 0 } };
  }
  const tableInfo = detectDelimiter(rawText);
  const colIndex = sideCol !== 'auto' && /^\d+$/.test(String(sideCol)) ? Number(sideCol) : -1;
  const ignoreWords = parseIgnoreKeywords(opts.ignoreKeywords);

  const entries = [];
  let nonEmptyCount = 0;
  let ignoredCount = 0;

  for (let idx = 0; idx < rawLines.length; idx++) {
    const raw = rawLines[idx];
    const trimmed = raw.trim();
    if (!trimmed) continue;
    nonEmptyCount++;
    if (SEPARATOR_ONLY_RE.test(trimmed)) {
      ignoredCount++;
      continue;
    }

    const foldedCheck = toHalfwidth(trimmed).toLowerCase();
    if (ignoreWords.length && ignoreWords.some(w => foldedCheck.includes(w))) {
      ignoredCount++;
      continue;
    }

    const cells = tableInfo.delimiter ? splitDelimitedLine(trimmed, tableInfo.delimiter) : null;
    const hasExplicitCol = Boolean(cells && colIndex >= 0);
    const focusedRaw = hasExplicitCol ? (cells[colIndex] ?? '') : trimmed;

    let work = focusedRaw;
    if (opts.fullwidth) work = toHalfwidth(work);
    const fullWork = opts.fullwidth ? toHalfwidth(trimmed) : trimmed;

    if (opts.stripEmojiPunct) {
      work = stripEmojiAndNoise(work);
    }
    const idSource = hasExplicitCol ? work : (focusedRaw.length ? work : fullWork);
    const phoneInfo = extractPhoneInfo(idSource, opts.normalizePhone);
    const phone = hasExplicitCol
      ? phoneInfo.phone
      : (phoneInfo.phone || extractPhoneInfo(fullWork, opts.normalizePhone).phone);
    const acct5 = hasExplicitCol
      ? extractAcct5(idSource, phone)
      : (extractAcct5(idSource, phone) || extractAcct5(fullWork, phone));
    const phone3 = hasExplicitCol
      ? (phoneInfo.phone3 || (opts.mode === 'phone3' ? extractStandalonePhone3(idSource, phone, acct5) : ''))
      : (phoneInfo.phone3 || extractPhoneInfo(fullWork, opts.normalizePhone).phone3 ||
        (opts.mode === 'phone3' ? extractStandalonePhone3(fullWork, phone, acct5) : ''));

    if (opts.normalizePhone) work = phoneInfo.normalizedText;
    if (opts.stripSerial) work = stripLeadingSerial(work);
    if (opts.stripParens) work = work.replace(/[(\[（【][^)\]）】]*[)\]）】]/g, ' ');
    if (opts.stripNotes) {
      work = work.replace(NOTE_PAREN_RE, ' ');
      work = work.replace(TRAILING_NOTE_RE, '');
      work = work.replace(TRAILING_QTY_RE, '');
    }

    const cleaned = opts.stripEmojiPunct
      ? stripPunctuation(work, !opts.normalizePhone)
      : work.replace(/\s+/g, ' ').trim();

    if (!cleaned && !phone && !acct5 && !phone3) {
      ignoredCount++;
      continue;
    }

    let nameText = '';
    if (cells && colIndex < 0) {
      nameText = pickNameCell(cells, opts);
    }
    if (!nameText) {
      nameText = extractNameText(focusedRaw, opts);
    }
    // Display label prefers concise name when tabular, else cleaned text
    const displayLabel = (cells && colIndex < 0 && nameText)
      ? nameText
      : (opts.mode === 'name' && nameText ? nameText : (cleaned || nameText || trimmed));

    const lowerClean = cleaned.toLowerCase();
    const exactKey = (opts.stripEmojiPunct ? lowerClean.replace(/\s+/g, '') : lowerClean);
    const nameKey = nameText.toLowerCase().replace(/\s+/g, '');

    let primaryKey = '';
    if (opts.mode === 'name') primaryKey = nameKey;
    else if (opts.mode === 'phone3') primaryKey = phone3;
    else if (opts.mode === 'acct5') primaryKey = acct5;
    else primaryKey = phone || nameKey || acct5 || exactKey || phone3;

    entries.push({
      id: entries.length,
      lineNo: idx + 1,
      raw: trimmed,
      display: displayLabel,
      cleaned: cleaned || trimmed,
      name: nameText,
      nameKey,
      exactKey,
      phone,
      phone3,
      acct5,
      primaryKey
    });
  }

  return { entries, nonEmptyCount, ignoredCount, tableInfo };
}

function findInternalDuplicates(entries, mode) {
  const dupes = [];
  if (mode === 'smart') {
    const byNameOrFallback = new Map();
    for (const item of entries) {
      const bucketKey = item.nameKey
        ? 'n:' + item.nameKey
        : (item.phone ? 'p:' + item.phone : item.acct5 ? 'a:' + item.acct5 : item.exactKey ? 'e:' + item.exactKey : item.phone3 ? 't:' + item.phone3 : '');
      if (!bucketKey) continue;
      if (!byNameOrFallback.has(bucketKey)) byNameOrFallback.set(bucketKey, []);
      byNameOrFallback.get(bucketKey).push(item);
    }
    for (const [key, items] of byNameOrFallback.entries()) {
      if (items.length < 2) continue;
      const distinctPhones = new Set(items.map(i => i.phone).filter(Boolean));
      const distinctAccts = new Set(items.map(i => i.acct5).filter(Boolean));
      // Only split same-name entries when distinct non-empty IDs prove they are different people.
      if (distinctPhones.size > 1 && items.every(i => i.phone)) {
        const sub = new Map();
        for (const item of items) {
          if (!sub.has(item.phone)) sub.set(item.phone, []);
          sub.get(item.phone).push(item);
        }
        for (const [phone, subItems] of sub.entries()) {
          if (subItems.length >= 2) {
            dupes.push({
              key: phone,
              label: subItems[0].name || subItems[0].display,
              count: subItems.length,
              lineNos: subItems.map(x => x.lineNo),
              items: subItems
            });
          }
        }
      } else if (distinctPhones.size === 0 && distinctAccts.size > 1 && items.every(i => i.acct5)) {
        const sub = new Map();
        for (const item of items) {
          if (!sub.has(item.acct5)) sub.set(item.acct5, []);
          sub.get(item.acct5).push(item);
        }
        for (const [acct, subItems] of sub.entries()) {
          if (subItems.length >= 2) {
            dupes.push({
              key: acct,
              label: subItems[0].name || subItems[0].display,
              count: subItems.length,
              lineNos: subItems.map(x => x.lineNo),
              items: subItems
            });
          }
        }
      } else {
        dupes.push({
          key: key.slice(2),
          label: items[0].name || items[0].display,
          count: items.length,
          lineNos: items.map(x => x.lineNo),
          items
        });
      }
    }
  } else {
    const groups = new Map();
    for (const item of entries) {
      const key = item.primaryKey;
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    for (const [key, items] of groups.entries()) {
      if (items.length >= 2) {
        dupes.push({
          key,
          label: items[0].name || items[0].display,
          count: items.length,
          lineNos: items.map(x => x.lineNo),
          items
        });
      }
    }
  }
  return dupes.sort((a, b) => b.count - a.count || a.lineNos[0] - b.lineNos[0]);
}

function hasContradiction(a, b) {
  if (a.phone && b.phone && a.phone !== b.phone) return true;
  if (a.acct5 && b.acct5 && a.acct5 !== b.acct5) return true;
  if (a.phone3 && b.phone3 && a.phone3 !== b.phone3) return true;
  return false;
}

function reconcileLists(rawA, rawB, options = {}) {
  const opts = { ...DEFAULT_MATCH_OPTIONS, ...options };
  const parsedA = parseList(rawA, opts, opts.colA);
  const parsedB = parseList(rawB, opts, opts.colB);
  const listA = parsedA.entries;
  const listB = parsedB.entries;

  const matchedA = new Set();
  const matchedB = new Set();
  const both = [];

  const pair = (a, b, matchType, matchKey) => {
    matchedA.add(a.id);
    matchedB.add(b.id);
    both.push({ a, b, matchType, matchKey });
  };

  const runRound = (predicate, matchType, keyFn) => {
    for (const a of listA) {
      if (matchedA.has(a.id)) continue;
      for (const b of listB) {
        if (matchedB.has(b.id)) continue;
        if (predicate(a, b)) {
          pair(a, b, matchType, keyFn(a, b));
          break;
        }
      }
    }
  };

  if (opts.mode === 'smart') {
    runRound((a, b) => a.phone && b.phone && a.phone === b.phone, 'phone', a => a.phone);
    runRound((a, b) => a.nameKey && b.nameKey && a.nameKey === b.nameKey &&
      ((a.acct5 && b.acct5 && a.acct5 === b.acct5) || (a.phone3 && b.phone3 && a.phone3 === b.phone3)),
      'name', a => a.name || a.nameKey);
    runRound((a, b) => a.nameKey && b.nameKey && a.nameKey === b.nameKey && !hasContradiction(a, b),
      'name', a => a.name || a.nameKey);
    runRound((a, b) => a.exactKey && b.exactKey && a.exactKey === b.exactKey && !hasContradiction(a, b),
      'exact', a => a.exactKey);
    runRound((a, b) => a.acct5 && b.acct5 && a.acct5 === b.acct5 && (!a.phone || !b.phone || a.phone === b.phone),
      'acct5', a => a.acct5);
    runRound((a, b) => a.phone3 && b.phone3 && a.phone3 === b.phone3 && (!a.phone || !b.phone || a.phone === b.phone),
      'phone3', a => a.phone3);
  } else {
    // Keep FIFO duplicates in source order without rescanning all of B
    // for every row when the user pastes a long list.
    const queues = new Map();
    for (const item of listB) {
      if (!item.primaryKey) continue;
      if (!queues.has(item.primaryKey)) queues.set(item.primaryKey, { rows: [], offset: 0 });
      queues.get(item.primaryKey).rows.push(item);
    }
    for (const item of listA) {
      const bucket = queues.get(item.primaryKey);
      if (bucket && bucket.offset < bucket.rows.length) {
        pair(item, bucket.rows[bucket.offset++], opts.mode, item.primaryKey);
      }
    }
  }

  const dupesA = findInternalDuplicates(listA, opts.mode);
  const dupesB = findInternalDuplicates(listB, opts.mode);
  const dupeIdsA = new Set(dupesA.flatMap(g => g.items.map(i => i.id)));
  const dupeIdsB = new Set(dupesB.flatMap(g => g.items.map(i => i.id)));

  const onlyA = listA.filter(a => !matchedA.has(a.id)).map(item => ({
    ...item,
    isDuplicate: dupeIdsA.has(item.id),
    noKey: opts.mode !== 'smart' && !item.primaryKey
  }));
  const onlyB = listB.filter(b => !matchedB.has(b.id)).map(item => ({
    ...item,
    isDuplicate: dupeIdsB.has(item.id),
    noKey: opts.mode !== 'smart' && !item.primaryKey
  }));

  // Stable order: preserve A's line order in matched list
  both.sort((x, y) => x.a.lineNo - y.a.lineNo);

  return {
    stats: {
      totalA: listA.length,
      totalB: listB.length,
      rawA: parsedA.nonEmptyCount,
      rawB: parsedB.nonEmptyCount,
      ignoredA: parsedA.ignoredCount,
      ignoredB: parsedB.ignoredCount,
      onlyA: onlyA.length,
      both: both.length,
      onlyB: onlyB.length,
      dupeGroupsA: dupesA.length,
      dupeGroupsB: dupesB.length,
      dupeTotal: dupesA.length + dupesB.length
    },
    tableA: parsedA.tableInfo,
    tableB: parsedB.tableInfo,
    onlyA,
    both,
    onlyB,
    dupesA,
    dupesB
  };
}

function formatLineMessage(tab, items, prefix, options = {}) {
  const countLabel = options.countLabel || ((n) => `（共 ${n} 筆）`);
  const groupALabel = options.groupALabel || '【A 名單內部重複】';
  const groupBLabel = options.groupBLabel || '【B 名單內部重複】';
  const timesLabel = options.timesLabel || ((n) => `×${n}`);
  const lines = [];
  if (prefix && prefix.trim()) lines.push(prefix.trim());

  if (tab === 'dupes') {
    const { dupesA = [], dupesB = [] } = items;
    if (dupesA.length) {
      lines.push(groupALabel);
      dupesA.forEach((g, i) => lines.push(`${i + 1}. ${g.label} ${timesLabel(g.count)}`));
    }
    if (dupesB.length) {
      if (dupesA.length) lines.push('');
      lines.push(groupBLabel);
      dupesB.forEach((g, i) => lines.push(`${i + 1}. ${g.label} ${timesLabel(g.count)}`));
    }
    const total = dupesA.length + dupesB.length;
    if (total > 0) lines.push(countLabel(total));
  } else {
    items.forEach((item, i) => {
      const label = tab === 'both' ? (item.a.name || item.a.display) : (item.name || item.display);
      lines.push(`${i + 1}. ${label}`);
    });
    if (items.length > 0) lines.push(countLabel(items.length));
  }
  return lines.join('\n');
}

function csvSafeCell(value) {
  let s = String(value ?? '');
  if (/^(?:[\t\r\n]|\s*[=+\-@])/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}

function buildResultCsv(result, headers = {}) {
  const h = {
    category: headers.category || '類別',
    label: headers.label || '顯示名稱',
    key: headers.key || '比對鍵',
    lineA: headers.lineA || 'A 行號',
    rawA: headers.rawA || 'A 原始內容',
    lineB: headers.lineB || 'B 行號',
    rawB: headers.rawB || 'B 原始內容',
    onlyA: headers.onlyA || '僅在 A',
    both: headers.both || '兩邊都有',
    onlyB: headers.onlyB || '僅在 B',
    dupeA: headers.dupeA || 'A 內部重複',
    dupeB: headers.dupeB || 'B 內部重複'
  };
  const rows = [[h.category, h.label, h.key, h.lineA, h.rawA, h.lineB, h.rawB]];
  for (const item of result.onlyA) {
    rows.push([h.onlyA, item.display, item.primaryKey || item.phone || item.acct5 || '', item.lineNo, item.raw, '', '']);
  }
  for (const pair of result.both) {
    rows.push([h.both, pair.a.name || pair.a.display, pair.matchKey, pair.a.lineNo, pair.a.raw, pair.b.lineNo, pair.b.raw]);
  }
  for (const item of result.onlyB) {
    rows.push([h.onlyB, item.display, item.primaryKey || item.phone || item.acct5 || '', '', '', item.lineNo, item.raw]);
  }
  for (const g of result.dupesA) {
    rows.push([h.dupeA, `${g.label} ×${g.count}`, g.key, g.lineNos.join('/'), g.items.map(x => x.raw).join(' | '), '', '']);
  }
  for (const g of result.dupesB) {
    rows.push([h.dupeB, `${g.label} ×${g.count}`, g.key, '', '', g.lineNos.join('/'), g.items.map(x => x.raw).join(' | ')]);
  }
  return '\uFEFF' + rows.map(r => r.map(csvSafeCell).join(',')).join('\r\n');
}

const SAMPLE_LIST_A = [
  '1. 王小明 +1 0912-345-678 😊',
  '2、陳怡君（已匯）+2 0923 456 789',
  '③ 林佳穎 0934-567-890 ✅',
  '#4 張志豪 +1 (面交)',
  '5. 黃美玲 0955-111-222',
  '6. 吳承翰 +1 末三碼 334',
  '7. Ｖｉｃｋｙ　Ｌｉｎ 0966-777-888 🎉',
  '8. 陳怡君 +1 （幫同事加購）',
  '9. 蔡宗霖 帳號後五碼 54321',
  '10. 鄭雅婷 0988-999-000'
].join('\n');

const SAMPLE_LIST_B = [
  '王小明\t0912345678\t12345\t已完成',
  '陳怡君\t0923-456-789\t67890\t已匯款',
  '張志豪\t0945-222-333\t11223\t面交確認',
  '吳承翰\t0911-222-334\t33445\t已轉帳',
  'vicky lin\t0966777888\t99887\t已確認',
  '蔡宗霖\t0977-888-999\t54321\t已匯款',
  '周志偉\t0933-444-555\t44556\t已匯款',
  '黃美玲\t0955111222\t77889\t已確認',
  '黃美玲\t0955-111-222\t77889\t重複填表'
].join('\n');

if (typeof module !== 'undefined') {
  module.exports = {
    DEFAULT_MATCH_OPTIONS,
    toHalfwidth,
    stripLeadingSerial,
    detectDelimiter,
    splitDelimitedLine,
    parseList,
    reconcileLists,
    formatLineMessage,
    buildResultCsv,
    csvSafeCell,
    SAMPLE_LIST_A,
    SAMPLE_LIST_B
  };
}

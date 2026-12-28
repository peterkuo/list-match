'use strict';

const el = id => document.getElementById(id);
const LANG_KEY = 'list-match.language';
const STATE_KEY = 'list-match.state.v1';
const PUBLIC_URL = 'https://peterkuo.github.io/list-match/';
const VERSION_SUFFIX = ' · Beta';
const VALID_MODES = new Set(['smart', 'name', 'phone3', 'acct5', 'exact']);
const VALID_TABS = new Set(['onlyA', 'both', 'onlyB', 'dupes']);

const language = el('language');
const dialog = document.querySelector('dialog');
const listA = el('listA');
const listB = el('listB');
const colAWrap = el('colAWrap');
const colBWrap = el('colBWrap');
const colA = el('colA');
const colB = el('colB');
const matchMode = el('matchMode');
const ignoreKeywords = el('ignoreKeywords');
const resultFilter = el('resultFilter');
const msgPrefix = el('msgPrefix');
const resultList = el('resultList');
const resultEmpty = el('resultEmpty');
const toastEl = el('toast');
const toastText = el('toastText');
const toastUndo = el('toastUndo');

const optEls = {
  stripNotes: el('optNotes'),
  stripParens: el('optParens')
};

const tabButtons = {
  onlyA: el('tabOnlyA'),
  both: el('tabBoth'),
  onlyB: el('tabOnlyB'),
  dupes: el('tabDupes')
};

let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
try { choice ||= matchLanguage(localStorage.getItem(LANG_KEY)); } catch {}

let state = {
  rawA: '',
  rawB: '',
  mode: 'smart',
  tab: 'onlyA',
  stripSerial: true,
  stripEmojiPunct: true,
  fullwidth: true,
  normalizePhone: true,
  stripNotes: true,
  stripParens: false,
  ignoreKeywords: '',
  colA: 'auto',
  colB: 'auto',
  customPrefixes: {}
};

let lastResult = null;
let toastTimer = null;
let undoSnapshot = null;
let computeTimer = null;

function currentLang() {
  return choice || detectLanguage(navigator.languages, navigator.language);
}

function t() {
  return messages[currentLang()] || messages.en;
}

function fmt(template, vars) {
  return String(template || '').replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}

const cloneState = value => ({ ...value, customPrefixes: { ...value.customPrefixes } });
const emptyState = cloneState(state);

function decodeState(raw) {
  const state = cloneState(emptyState);
  if (!raw) return state;
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return state; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return state;
  if (typeof parsed.rawA === 'string') state.rawA = parsed.rawA.slice(0, 200000);
  if (typeof parsed.rawB === 'string') state.rawB = parsed.rawB.slice(0, 200000);
  if (VALID_MODES.has(parsed.mode)) state.mode = parsed.mode;
  if (VALID_TABS.has(parsed.tab)) state.tab = parsed.tab;
  for (const k of Object.keys(optEls)) {
    if (typeof parsed[k] === 'boolean') state[k] = parsed[k];
  }
  if (typeof parsed.ignoreKeywords === 'string') state.ignoreKeywords = parsed.ignoreKeywords.slice(0, 400);
  if (parsed.colA === 'auto' || /^\d+$/.test(String(parsed.colA))) state.colA = String(parsed.colA);
  if (parsed.colB === 'auto' || /^\d+$/.test(String(parsed.colB))) state.colB = String(parsed.colB);
  if (parsed.customPrefixes && typeof parsed.customPrefixes === 'object' && !Array.isArray(parsed.customPrefixes)) {
    for (const tab of VALID_TABS) {
      if (typeof parsed.customPrefixes[tab] === 'string') {
        state.customPrefixes[tab] = parsed.customPrefixes[tab].slice(0, 300);
      }
    }
  }
  return state;
}

function loadState() {
  try { state = decodeState(localStorage.getItem(STATE_KEY)); } catch {}
  baseline = cloneState(state);
}

// Resolve edits against what was actually displayed in this tab. A stale
// untouched field must never replace a more recent value in another tab.
function mergeDrafts(base, local, stored, decide) {
  const merged = { ...stored };
  for (const key of Object.keys(local)) {
    if (key === 'customPrefixes') {
      merged[key] = mergeDrafts(base[key], local[key], stored[key], decide);
    } else if (local[key] !== base[key] &&
        (base[key] === stored[key] || local[key] === stored[key] || decide(key, stored[key], local[key]))) {
      merged[key] = local[key];
    }
  }
  return merged;
}

function chooseDraft(other, mine) {
  const modal = el('conflict');
  el('storedDraft').value = String(other ?? '');
  el('localDraft').value = String(mine ?? '');
  modal.returnValue = '';
  return new Promise(resolve => {
    modal.addEventListener('close', () => {
      el('storedDraft').value = el('localDraft').value = '';
      resolve(modal.returnValue === 'mine');
    }, { once: true });
    modal.showModal();
  });
}

let baseline, lastWrite, saving = false, queued = false;
const pause = () => new Promise(resolve => setTimeout(resolve, 15));
async function commitDraft() {
  // Let other renderers deliver any pending storage events after lock handoff.
  await pause();
  const raw = localStorage.getItem(STATE_KEY);
  const stored = decodeState(raw);
  const base = baseline;
  const next = cloneState(state);
  const choices = new Map();
  let accepted;
  for (;;) {
    let conflict;
    accepted = mergeDrafts(base, next, stored, (key, other, mine) => {
      if (!choices.has(key)) conflict ??= [key, other, mine];
      return choices.get(key);
    });
    if (!conflict) break;
    choices.set(conflict[0], await chooseDraft(conflict[1], conflict[2]));
  }
  if (localStorage.getItem(STATE_KEY) !== raw) { queued = true; return; }
  let parent = '';
  try { parent = JSON.parse(raw)?.revision || ''; } catch {}
  const revision = Date.now().toString(36) + Math.random().toString(36).slice(2);
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify({ ...accepted, revision, parent }));
  } catch {
    showToast(t().storageError);
    return;
  }
  lastWrite = { base, revision, parent };
  baseline = accepted;
  if (JSON.stringify(accepted) !== JSON.stringify(next)) {
    state = mergeDrafts(next, state, accepted, () => true);
    syncControlsFromState();
    recompute(false);
  }
  await pause();
}

async function saveState() {
  queued = true;
  if (saving) return;
  saving = true;
  try {
    while (queued) {
      queued = false;
      if (navigator.locks?.request) await navigator.locks.request(STATE_KEY, commitDraft);
      else await commitDraft();
    }
  } catch {
    showToast(t().storageError);
  } finally { saving = false; }
}

window.addEventListener('storage', event => {
  if (event.key === null || (event.key === STATE_KEY && !event.newValue)) {
    lastWrite = null;
    return;
  }
  if (event.key !== STATE_KEY || !lastWrite) return;
  try {
    if (event.newValue !== localStorage.getItem(STATE_KEY)) return;
    const incoming = JSON.parse(event.newValue);
    const own = lastWrite;
    lastWrite = null;
    if (incoming.revision && incoming.revision !== own.revision && incoming.parent === own.parent) {
      baseline = own.base;
      saveState();
    }
  } catch {}
});

el('conflict').addEventListener('cancel', event => event.preventDefault());

function showVersionBadge() {
  el('version').textContent = RELEASE + VERSION_SUFFIX;
  const activeVer = el('activeVersion');
  if (activeVer) activeVer.textContent = RELEASE + VERSION_SUFFIX;
}

function hideToast() {
  try {
    if (toastEl.matches?.(':popover-open')) toastEl.hidePopover();
  } catch {}
  toastEl.classList.remove('show');
  toastEl.hidden = true;
  undoSnapshot = null;
}

function showToast(message, undoData = null) {
  clearTimeout(toastTimer);
  toastText.textContent = message;
  undoSnapshot = undoData && Object.fromEntries(Object.keys(undoData)
    .filter(key => state[key] !== undoData[key])
    .map(key => [key, { before: undoData[key], after: state[key] }]));
  toastUndo.hidden = !undoData;
  toastEl.hidden = false;
  try {
    if (typeof toastEl.showPopover === 'function' && !toastEl.matches(':popover-open')) {
      toastEl.showPopover();
    }
  } catch {}
  if (typeof toastEl.showPopover !== 'function') toastEl.classList.add('show');
  toastTimer = setTimeout(hideToast, undoData ? 5000 : 1850);
}

async function copyText(text) {
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    area.style.insetInlineStart = '-9999px';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function syncColumnSelect(selectEl, wrapEl, tableInfo, currentVal) {
  const words = t();
  if (!tableInfo || tableInfo.columns < 2) {
    wrapEl.hidden = true;
    return 'auto';
  }
  wrapEl.hidden = false;
  const desiredCount = tableInfo.columns;
  const expectedKey = currentLang() + ':' + desiredCount;
  if (selectEl.dataset.key !== expectedKey) {
    selectEl.replaceChildren();
    selectEl.add(new Option(words.colAuto, 'auto'));
    for (let i = 0; i < desiredCount; i++) {
      const label = currentLang().startsWith('zh')
        ? `${words.colPrefix} ${i + 1} 欄`
        : `${words.colPrefix} ${i + 1}`;
      selectEl.add(new Option(label, String(i)));
    }
    selectEl.dataset.key = expectedKey;
  }
  const safeVal = currentVal === 'auto' || Number(currentVal) < desiredCount ? currentVal : 'auto';
  selectEl.value = safeVal;
  return safeVal;
}

function defaultPrefixFor(tab) {
  const words = t();
  if (tab === 'both') return words.prefixBoth;
  if (tab === 'onlyB') return words.prefixOnlyB;
  if (tab === 'dupes') return words.prefixDupes;
  return words.prefixOnlyA;
}

function activePrefix() {
  const custom = state.customPrefixes[state.tab];
  return typeof custom === 'string' ? custom : defaultPrefixFor(state.tab);
}

function syncControlsFromState() {
  listA.value = state.rawA;
  listB.value = state.rawB;
  ignoreKeywords.value = state.ignoreKeywords;
  matchMode.value = state.mode;
  for (const [key, box] of Object.entries(optEls)) {
    box.checked = Boolean(state[key]);
  }
  for (const [tab, btn] of Object.entries(tabButtons)) {
    const active = tab === state.tab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  }
  msgPrefix.value = activePrefix();
  const activeCount = Object.keys(optEls).filter(k => state[k]).length + (state.ignoreKeywords.trim() ? 1 : 0);
  el('cleanActiveCount').textContent = fmt(t().countClean, { active: activeCount });
}

function matchTypeLabel(type) {
  const words = t();
  if (type === 'phone') return words.matchPhone;
  if (type === 'name') return words.matchName;
  if (type === 'acct5') return words.matchAcct5;
  if (type === 'phone3') return words.matchPhone3;
  return words.matchExact;
}

function filterQuery() {
  return toHalfwidth(resultFilter.value || '').trim().toLowerCase();
}

function filteredView() {
  if (!lastResult) return null;
  const q = filterQuery();
  const matchesSingle = item => !q ||
    toHalfwidth(item.raw + ' ' + item.display + ' ' + item.name + ' ' + item.phone + ' ' + item.phone3 + ' ' + item.acct5)
      .toLowerCase().includes(q);
  const matchesPair = p => !q || matchesSingle(p.a) || matchesSingle(p.b);
  const matchesGroup = g => !q || g.items.some(matchesSingle) || toHalfwidth(g.label + ' ' + g.key).toLowerCase().includes(q);

  return {
    onlyA: lastResult.onlyA.filter(matchesSingle),
    both: lastResult.both.filter(matchesPair),
    onlyB: lastResult.onlyB.filter(matchesSingle),
    dupesA: lastResult.dupesA.filter(matchesGroup),
    dupesB: lastResult.dupesB.filter(matchesGroup)
  };
}

function makeChip(text, cls) {
  const span = document.createElement('span');
  span.className = 'chip ' + cls;
  span.textContent = text;
  return span;
}

function makeRow(indexText, titleText, subText, chips) {
  const li = document.createElement('li');
  li.className = 'result-row';
  const idx = document.createElement('span');
  idx.className = 'row-idx';
  idx.textContent = indexText;
  const main = document.createElement('div');
  main.className = 'row-main';
  const title = document.createElement('div');
  title.className = 'row-title';
  title.textContent = titleText;
  main.append(title);
  if (subText) {
    const sub = document.createElement('div');
    sub.className = 'row-sub';
    sub.textContent = subText;
    main.append(sub);
  }
  const chipBox = document.createElement('div');
  chipBox.className = 'row-chips';
  for (const c of chips) chipBox.append(c);
  li.append(idx, main, chipBox);
  return li;
}

const pageSize = 200;
let startRow = 0;
el('prevPage').onclick = () => renderResults(startRow - pageSize);
el('nextPage').onclick = () => renderResults(startRow + pageSize);

function renderResults(offset = 0) {
  if (!lastResult) return;
  const words = t();
  const s = lastResult.stats;
  el('countA').textContent = fmt(words.countPill, { n: s.totalA });
  el('countB').textContent = fmt(words.countPill, { n: s.totalB });
  el('numOnlyA').textContent = String(s.onlyA);
  el('numBoth').textContent = String(s.both);
  el('numOnlyB').textContent = String(s.onlyB);
  el('numDupes').textContent = String(s.dupeTotal);
  el('clearA').disabled = !state.rawA.length;
  el('clearB').disabled = !state.rawB.length;
  el('swapLists').disabled = !state.rawA.length && !state.rawB.length;
  el('exportCsv').disabled = s.totalA === 0 && s.totalB === 0;

  const copyKey = state.tab === 'both' ? 'copyLineBoth'
    : state.tab === 'onlyB' ? 'copyLineOnlyB'
    : state.tab === 'dupes' ? 'copyLineDupes'
    : 'copyLineOnlyA';
  el('copyLineLabel').textContent = words[copyKey];

  // Limit only the rendered rows. Copy, filtering and export use the full data.
  const view = filteredView();
  const count = state.tab === 'dupes' ? view.dupesA.length + view.dupesB.length : view[state.tab].length;
  startRow = offset >= 0 && offset < count ? offset : 0;
  const end = Math.min(count, startRow + pageSize);
  el('resultPages').hidden = count <= pageSize;
  el('prevPage').disabled = !startRow;
  el('nextPage').disabled = end === count;
  el('pageRange').textContent = count ? (startRow + 1) + '–' + end + ' / ' + count : '';
  const frag = document.createDocumentFragment();
  const q = filterQuery();
  let emptyMsg = '';

  if ((!s.totalA && !s.totalB) || (!s.totalA && state.tab === 'onlyA') || (!s.totalB && state.tab === 'onlyB')) {
    emptyMsg = words.emptyNoData;
  } else if (state.tab === 'onlyA') {
    view.onlyA.slice(startRow, end).forEach((item, i) => {
      const chips = [makeChip(fmt(words.lineTag, { n: item.lineNo }), 'chip-line')];
      if (item.isDuplicate) chips.push(makeChip(words.dupWarn, 'chip-warn'));
      if (item.noKey) chips.push(makeChip(words.noKeyWarn, 'chip-warn'));
      const sub = item.raw !== item.display ? item.raw : '';
      frag.append(makeRow(String(startRow + i + 1), item.display, sub, chips));
    });
    if (!view.onlyA.length) emptyMsg = q && s.onlyA > 0 ? words.emptyFiltered : words.emptyOnlyA;
  } else if (state.tab === 'both') {
    view.both.slice(startRow, end).forEach((pair, i) => {
      const label = pair.a.name || pair.a.display;
      const sub = `A: ${pair.a.raw}  ↔  B: ${pair.b.raw}`;
      const matchBadge = matchTypeLabel(pair.matchType) + (pair.matchKey && pair.matchType !== 'name' ? ` ${pair.matchKey}` : '');
      const chips = [
        makeChip(matchBadge, 'chip-match'),
        makeChip(`A#${pair.a.lineNo} · B#${pair.b.lineNo}`, 'chip-line')
      ];
      frag.append(makeRow(String(startRow + i + 1), label, sub, chips));
    });
    if (!view.both.length) emptyMsg = q && s.both > 0 ? words.emptyFiltered : words.emptyBoth;
  } else if (state.tab === 'onlyB') {
    view.onlyB.slice(startRow, end).forEach((item, i) => {
      const chips = [makeChip(fmt(words.lineTag, { n: item.lineNo }), 'chip-line')];
      if (item.isDuplicate) chips.push(makeChip(words.dupWarn, 'chip-warn'));
      if (item.noKey) chips.push(makeChip(words.noKeyWarn, 'chip-warn'));
      const sub = item.raw !== item.display ? item.raw : '';
      frag.append(makeRow(String(startRow + i + 1), item.display, sub, chips));
    });
    if (!view.onlyB.length) emptyMsg = q && s.onlyB > 0 ? words.emptyFiltered : words.emptyOnlyB;
  } else {
    const appendGroup = (title, groups, preceding = 0) => {
      const first = Math.max(0, startRow - preceding);
      const page = groups.slice(first, Math.max(0, end - preceding));
      if (!page.length) return;
      const head = document.createElement('li');
      head.className = 'result-group-head';
      head.textContent = title;
      frag.append(head);
      page.forEach((g, i) => {
        const sub = g.items.map(x => `${fmt(words.lineTag, { n: x.lineNo })}: ${x.raw}`).join(' / ');
        const chips = [
          makeChip(`×${g.count}`, 'chip-warn'),
          makeChip(fmt(words.linesTag, { s: g.lineNos.join(', ') }), 'chip-line')
        ];
        frag.append(makeRow(String(first + i + 1), g.label, sub, chips));
      });
    };
    appendGroup(words.dupeGroupA, view.dupesA);
    appendGroup(words.dupeGroupB, view.dupesB, view.dupesA.length);
    if (!view.dupesA.length && !view.dupesB.length) {
      emptyMsg = q && s.dupeTotal > 0 ? words.emptyFiltered : words.emptyDupes;
    }
  }

  resultList.replaceChildren(frag);
  resultList.scrollTop = 0;
  resultEmpty.textContent = emptyMsg;
  resultEmpty.hidden = !emptyMsg;
  el('invariantNote').textContent = fmt(words.invariantText, {
    a: s.totalA, b: s.totalB, m: s.both, oa: s.onlyA, ob: s.onlyB
  });
}

function recompute(persist = true) {
  const safeColA = state.colA;
  const safeColB = state.colB;
  lastResult = reconcileLists(state.rawA, state.rawB, {
    mode: state.mode,
    stripSerial: state.stripSerial,
    stripEmojiPunct: state.stripEmojiPunct,
    fullwidth: state.fullwidth,
    normalizePhone: state.normalizePhone,
    stripNotes: state.stripNotes,
    stripParens: state.stripParens,
    ignoreKeywords: state.ignoreKeywords,
    colA: safeColA,
    colB: safeColB
  });
  if (state.mode === 'exact') {
    colAWrap.hidden = colBWrap.hidden = true;
    el('cleanSettings').hidden = true;
    renderResults();
    if (persist) saveState();
    return;
  }
  el('cleanSettings').hidden = false;
  const nextColA = syncColumnSelect(colA, colAWrap, lastResult.tableA, safeColA);
  const nextColB = syncColumnSelect(colB, colBWrap, lastResult.tableB, safeColB);
  if (nextColA !== safeColA || nextColB !== safeColB) {
    state.colA = nextColA;
    state.colB = nextColB;
    lastResult = reconcileLists(state.rawA, state.rawB, { ...state });
  }
  const activeCount = Object.keys(optEls).filter(k => state[k]).length + (state.ignoreKeywords.trim() ? 1 : 0);
  el('cleanActiveCount').textContent = fmt(t().countClean, { active: activeCount });
  renderResults();
  if (persist) saveState();
}

function scheduleRecompute() {
  clearTimeout(computeTimer);
  computeTimer = setTimeout(() => recompute(true), 25);
}

function translate() {
  const code = currentLang();
  const words = messages[code];
  document.documentElement.lang = code;
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  document.title = code === 'zh-TW' ? '名單對帳器 · List Match' : `${words.appTitle} · List Match`;
  language.options[0].textContent = words.auto;
  language.value = choice || 'auto';
  for (const id of ['language', 'help', 'close']) el(id).setAttribute('aria-label', words[id]);
  for (const node of document.querySelectorAll('[data-text]')) {
    const key = node.dataset.text;
    if (words[key]) node.textContent = words[key];
  }
  for (const node of document.querySelectorAll('[data-placeholder]')) {
    const key = node.dataset.placeholder;
    if (words[key]) node.placeholder = words[key];
  }
  ignoreKeywords.placeholder = words.ignorePlaceholder;
  for (const side of ['A', 'B']) {
    el('paste' + side).setAttribute('aria-label', words.pasteShort + ' ' + side);
    el('clear' + side).setAttribute('aria-label', words.clearShort + ' ' + side);
  }
  el('feedback').setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?app=list-match&v=' + RELEASE + '&lang=' + code);
  el('moreApps').setAttribute('aria-label', words.moreAppsAria);
  msgPrefix.value = activePrefix();
  showVersionBadge();
  recompute(false);
}

// Language selector setup
language.add(new Option('', 'auto'));
for (const [code, text] of Object.entries(messages)) language.add(new Option(text.name, code));
language.onchange = () => {
  choice = matchLanguage(language.value);
  try {
    if (choice) localStorage.setItem(LANG_KEY, choice);
    else localStorage.removeItem(LANG_KEY);
  } catch {}
  if (location.protocol !== 'file:') {
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    history.replaceState(null, '', url);
  }
  translate();
};
window.addEventListener('languagechange', () => { if (!choice) translate(); });

// Help dialog & Share
el('help').onclick = () => {
  showVersionBadge();
  dialog.showModal();
};
el('shareLink').onclick = async () => {
  const ok = await copyText(PUBLIC_URL);
  showToast(ok ? t().toastShareCopied : PUBLIC_URL);
};
el('versions')?.addEventListener('toggle', showVersionBadge);

// Inputs
listA.addEventListener('input', () => {
  state.rawA = listA.value;
  scheduleRecompute();
});
listB.addEventListener('input', () => {
  state.rawB = listB.value;
  scheduleRecompute();
});
colA.onchange = () => { state.colA = colA.value; recompute(true); };
colB.onchange = () => { state.colB = colB.value; recompute(true); };
ignoreKeywords.addEventListener('input', () => {
  state.ignoreKeywords = ignoreKeywords.value;
  scheduleRecompute();
});
resultFilter.addEventListener('input', () => renderResults());

// Clean checkboxes
for (const [key, box] of Object.entries(optEls)) {
  box.onchange = () => {
    state[key] = box.checked;
    recompute(true);
  };
}

// Match mode select
matchMode.onchange = () => {
  if (!VALID_MODES.has(matchMode.value) || state.mode === matchMode.value) return;
  state.mode = matchMode.value;
  syncControlsFromState();
  recompute(true);
};

// Tabs
for (const [tab, btn] of Object.entries(tabButtons)) {
  btn.onclick = () => {
    if (state.tab === tab) return;
    state.tab = tab;
    syncControlsFromState();
    renderResults();
    saveState();
  };
}

// Message prefix customization
msgPrefix.addEventListener('input', () => {
  state.customPrefixes[state.tab] = msgPrefix.value;
  saveState();
});

// Paste helpers (with Undo protection when overwriting existing text)
async function pasteInto(side) {
  const words = t();
  const isA = side === 'A';
  const target = isA ? listA : listB;
  try {
    if (!navigator.clipboard?.readText) throw new Error('no-clipboard');
    const text = await navigator.clipboard.readText();
    if (!text || !text.trim()) {
      showToast(words.toastPasteEmpty);
      target.focus();
      return;
    }
    const prev = (state.rawA || state.rawB)
      ? { rawA: state.rawA, rawB: state.rawB, colA: state.colA, colB: state.colB }
      : null;
    if (isA) {
      state.rawA = text.slice(0, 200000);
      state.colA = 'auto';
    } else {
      state.rawB = text.slice(0, 200000);
      state.colB = 'auto';
    }
    resultFilter.value = '';
    syncControlsFromState();
    recompute(true);
    showToast(isA ? words.toastPastedA : words.toastPastedB, prev);
  } catch {
    target.focus();
    showToast(words.toastPasteFallback);
  }
}

el('pasteA').onclick = () => pasteInto('A');
el('pasteB').onclick = () => pasteInto('B');

// Sample / Swap / Clear + Undo
el('loadSample').onclick = () => {
  const prev = { rawA: state.rawA, rawB: state.rawB, colA: state.colA, colB: state.colB };
  prev.mode = state.mode;
  prev.tab = state.tab;
  state.rawA = SAMPLE_LIST_A;
  state.rawB = SAMPLE_LIST_B;
  state.mode = 'smart';
  state.colA = 'auto';
  state.colB = 'auto';
  state.tab = 'onlyA';
  resultFilter.value = '';
  syncControlsFromState();
  recompute(true);
  showToast(t().toastSampleLoaded, prev.rawA || prev.rawB ? prev : null);
};

el('swapLists').onclick = () => {
  if (!state.rawA && !state.rawB) return;
  const prev = { rawA: state.rawA, rawB: state.rawB, colA: state.colA, colB: state.colB };
  [state.rawA, state.rawB] = [state.rawB, state.rawA];
  [state.colA, state.colB] = [state.colB, state.colA];
  syncControlsFromState();
  recompute(true);
  showToast(t().toastSwapped, prev);
};

el('clearA').onclick = () => {
  if (!state.rawA) return;
  const prev = { rawA: state.rawA, rawB: state.rawB, colA: state.colA, colB: state.colB };
  state.rawA = '';
  state.colA = 'auto';
  resultFilter.value = '';
  syncControlsFromState();
  recompute(true);
  showToast(t().toastClearedA, prev);
};

el('clearB').onclick = () => {
  if (!state.rawB) return;
  const prev = { rawA: state.rawA, rawB: state.rawB, colA: state.colA, colB: state.colB };
  state.rawB = '';
  state.colB = 'auto';
  resultFilter.value = '';
  syncControlsFromState();
  recompute(true);
  showToast(t().toastClearedB, prev);
};

toastUndo.onclick = () => {
  if (!undoSnapshot) return;
  for (const [key, change] of Object.entries(undoSnapshot)) {
    if (state[key] === change.after) state[key] = change.before;
  }
  undoSnapshot = null;
  syncControlsFromState();
  recompute(true);
  showToast(t().toastRestored);
};

// Copy LINE formatted message
el('copyLineMsg').onclick = async () => {
  const view = filteredView();
  if (!view) return;
  const words = t();
  const payload = state.tab === 'dupes'
    ? { dupesA: view.dupesA, dupesB: view.dupesB }
    : view[state.tab];
  const empty = state.tab === 'dupes'
    ? (!view.dupesA.length && !view.dupesB.length)
    : !payload.length;
  if (empty) return showToast(words.toastNothingCopy);

  const text = formatLineMessage(state.tab, payload, activePrefix(), {
    countLabel: n => fmt(words.countMsg, { n }),
    groupALabel: words.dupeGroupA,
    groupBLabel: words.dupeGroupB,
    timesLabel: n => `×${n}`
  });
  const ok = await copyText(text);
  showToast(ok ? words.toastCopiedLine : words.toastNothingCopy);
};

// Copy plain names only
el('copyPlain').onclick = async () => {
  const view = filteredView();
  if (!view) return;
  const words = t();
  let lines = [];
  if (state.tab === 'dupes') {
    if (view.dupesA.length) {
      lines.push(words.dupeGroupA, ...view.dupesA.map(g => `${g.label} ×${g.count}`));
    }
    if (view.dupesB.length) {
      lines.push(words.dupeGroupB, ...view.dupesB.map(g => `${g.label} ×${g.count}`));
    }
  } else if (state.tab === 'both') {
    lines = view.both.map(p => p.a.name || p.a.display);
  } else {
    lines = view[state.tab].map(item => item.name || item.display);
  }
  if (!lines.length) return showToast(words.toastNothingCopy);
  const ok = await copyText(lines.join('\n'));
  showToast(ok ? words.toastCopiedPlain : words.toastNothingCopy);
};

// Export CSV (UTF-8 BOM for Taiwan Excel)
el('exportCsv').onclick = () => {
  if (!lastResult || (lastResult.stats.totalA === 0 && lastResult.stats.totalB === 0)) return;
  const words = t();
  const isZh = currentLang().startsWith('zh');
  const csv = buildResultCsv(lastResult, isZh ? undefined : currentLang() === 'ar' ? {
    category: 'الفئة', label: 'الاسم', key: 'مفتاح المطابقة',
    lineA: 'السطر A', rawA: 'النص A', lineB: 'السطر B', rawB: 'النص B',
    onlyA: 'في A فقط', both: 'متطابق', onlyB: 'في B فقط', dupeA: 'مكرر A', dupeB: 'مكرر B'
  } : {
    category: 'Category', label: 'Display Name', key: 'Match Key',
    lineA: 'Line A', rawA: 'Raw A', lineB: 'Line B', rawB: 'Raw B',
    onlyA: 'Only in A', both: 'Matched', onlyB: 'Only in B',
    dupeA: 'Duplicate A', dupeB: 'Duplicate B'
  });
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.setAttribute('href', url);
  a.download = 'list-match-result.csv';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(words.toastExported);
};

// Focus custom prefix input when expanded
el('msgSettings').addEventListener('toggle', () => {
  if (el('msgSettings').open) msgPrefix.focus();
});

// Boot
loadState();
syncControlsFromState();
translate();
window.addEventListener('DOMContentLoaded', showVersionBadge, { once: true });

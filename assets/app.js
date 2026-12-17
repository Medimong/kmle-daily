// 공통 모듈: 문제 데이터 불러오기, 풀이 기록(Firestore + 로컬 캐시), 오답 복습 상태.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getFirestore, doc, getDoc, getDocs, setDoc, collection } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const db = getFirestore(initializeApp({
  apiKey: 'AIzaSyB3zRk41IQha2VN13adL0dlu15zPFNUWzU',
  authDomain: 'kmle-daily-gk.firebaseapp.com',
  projectId: 'kmle-daily-gk',
  appId: '1:528897999103:web:131d5fa0eb2691bc6accca',
}));

export const LEVEL_LABEL = { basic: '기초', intermediate: '중간', hard: '괴랄' };
export const LEVELS = ['basic', 'intermediate', 'hard'];
export const CIRCLED = ['①', '②', '③', '④', '⑤'];
const LS_RESULTS = 'kmle-daily-results';
const LS_REVIEW = 'kmle-daily-review';
export const INTERVALS = [1, 3, 7, 14];

// ── 날짜 (한국 시간 기준) ──
export function kstToday() {
  return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
}
export function addDays(d, n) {
  const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
export function daysBetween(a, b) {
  return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5);
}

// ── 문제 데이터 ──
const dayCache = {};
export async function loadIndex() {
  const r = await fetch(`data/index.json?v=${Date.now()}`);
  return (await r.json()).dates;
}
export async function loadDay(date) {
  if (!dayCache[date]) dayCache[date] = fetch(`data/questions/${date}.json?v=${Date.now()}`).then(r => {
    if (!r.ok) throw new Error(`${date} 문제 없음`);
    return r.json();
  });
  return dayCache[date];
}

// ── 풀이 기록 ──
// results/{date}는 첫 풀이만 남는다(규칙상 수정·삭제 불가). 오프라인에서 푼 기록은 로컬에 두었다가 다음 접속 때 올린다.
// Firestore는 서버 응답이 올 때까지 promise가 끝나지 않는다. 오프라인에서 화면이 멈추지 않게 시간 제한을 둔다.
const withTimeout = (p, ms = 6000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const readLS = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
const writeLS = (k, v) => localStorage.setItem(k, JSON.stringify(v));
export let syncState = '';

export async function getResults() {
  const local = readLS(LS_RESULTS, {});
  let remote = {};
  try {
    const snap = await withTimeout(getDocs(collection(db, 'results')));
    if (snap.metadata.fromCache) throw new Error('서버에 닿지 못하고 캐시에서 읽음');
    snap.forEach(d => { remote[d.id] = d.data(); });
    syncState = '동기화됨';
  } catch (e) {
    syncState = '오프라인: 이 기기 기록만 표시';
    return local;
  }
  // 로컬에만 있는 기록은 올린다
  for (const [date, rec] of Object.entries(local)) {
    if (!remote[date]) {
      setDoc(doc(db, 'results', date), rec).catch(e => console.warn('업로드 실패', date, e));
      remote[date] = rec;
    }
  }
  const merged = { ...local, ...remote };
  writeLS(LS_RESULTS, merged);
  return merged;
}

export async function saveResult(date, rec) {
  const local = readLS(LS_RESULTS, {});
  if (local[date]) return false; // 이미 첫 풀이가 있음
  local[date] = rec; writeLS(LS_RESULTS, local);
  // 기다리지 않는다. 오프라인이면 SDK가 대기열에 두고, 페이지를 닫아도 다음 접속 때 getResults가 다시 올린다.
  setDoc(doc(db, 'results', date), rec).catch(e => console.warn('서버 저장 실패(이미 있거나 오프라인)', e));
  return true;
}

// ── 오답 복습 상태: { qid: { s: 복습 횟수, last: 마지막 복습일, g: 졸업 } } ──
function mergeReview(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const u = out[k];
    if (!u) { out[k] = v; continue; }
    out[k] = { s: Math.max(u.s || 0, v.s || 0), last: (u.last || '') > (v.last || '') ? u.last : v.last, g: !!(u.g || v.g) };
  }
  return out;
}
export async function getReview() {
  let w = readLS(LS_REVIEW, {});
  try {
    const snap = await withTimeout(getDoc(doc(db, 'review', 'gihun')));
    if (snap.exists()) w = mergeReview(w, snap.data().w || {});
  } catch (e) { console.warn('복습 상태 불러오기 실패', e); }
  writeLS(LS_REVIEW, w);
  return w;
}
export async function saveReview(w) {
  w = mergeReview(readLS(LS_REVIEW, {}), w);
  writeLS(LS_REVIEW, w);
  try {
    const snap = await withTimeout(getDoc(doc(db, 'review', 'gihun')));
    if (snap.exists()) w = mergeReview(w, snap.data().w || {});
    await withTimeout(setDoc(doc(db, 'review', 'gihun'), { w, at: new Date().toISOString() }));
    writeLS(LS_REVIEW, w);
  } catch (e) { console.warn('복습 상태 저장 실패', e); }
  return w;
}

// ── 오답 목록: 결과와 정답을 비교해서 계산한다 ──
export async function getWrongItems(results, review) {
  const items = [];
  for (const date of Object.keys(results).sort()) {
    let day;
    try { day = await loadDay(date); } catch { continue; }
    const ans = results[date].answers || {};
    for (const q of day.questions) {
      if (ans[q.id] !== q.answer) {
        const st = review[q.id] || { s: 0, last: null, g: false };
        items.push({ q, date, picked: ans[q.id] ?? null, st, due: isDue(date, st) });
      }
    }
  }
  return items;
}
export function isDue(wrongDate, st, today = kstToday()) {
  if (st.g) return false;
  const s = st.s || 0;
  if (s < INTERVALS.length) return daysBetween(wrongDate, today) >= INTERVALS[s] && (!st.last || st.last < today);
  return !st.last || daysBetween(st.last, today) >= 14;
}

// ── 점수 요약 ──
export function scoreDay(day, answers) {
  const by = { level: {}, subject: {}, type: {} };
  let score = 0;
  for (const q of day.questions) {
    const ok = answers[q.id] === q.answer;
    if (ok) score++;
    const sub = q.subject === '내과' && q.subsubject ? `내과·${q.subsubject}` : q.subject;
    for (const [k, v] of [['level', q.level], ['subject', sub], ['type', q.type]]) {
      by[k][v] = by[k][v] || { ok: 0, n: 0 };
      by[k][v].n++; if (ok) by[k][v].ok++;
    }
  }
  return { score, total: day.questions.length, by };
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

export function navHTML(on) {
  const L = [['index.html', '홈'], ['quiz.html', '오늘 문제'], ['stats.html', '통계'], ['wrong.html', '오답노트']];
  return `<b>KMLE Daily</b>` + L.map(([h, t]) => `<a href="${h}" class="${h === on ? 'on' : ''}">${t}</a>`).join('');
}

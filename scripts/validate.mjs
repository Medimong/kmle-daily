// 사용법: node scripts/validate.mjs YYYY-MM-DD
// 스키마, 난도 배분, 영역 배분, 중복, 정답 분포, 선지 형태를 검사한다. 하나라도 어기면 exit 1.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const date = process.argv[2];
if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) { console.error('날짜를 YYYY-MM-DD로 주세요'); process.exit(2); }

const read = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const bp = read('data/blueprint.json');
const concepts = read('data/concepts.json').concepts;
const day = read(`data/questions/${date}.json`);
const qs = day.questions;
const errors = [], warns = [];
const err = (q, m) => errors.push(`${q ? q.id + ' ' : ''}${m}`);

const LEVELS = ['basic', 'intermediate', 'hard'];
const TYPES = ['diagnosis', 'next_step', 'first_line_tx', 'mechanism', 'complication', 'contraindication', 'lab_interpretation', 'red_flag', 'prevention_law'];
const AREAS = Object.keys(bp.areas);
const CIRCLED = ['①', '②', '③', '④', '⑤'];

if (day.date !== date) err(null, `date 필드(${day.date})가 파일명과 다름`);
if (qs.length !== bp.per_day) err(null, `문항 수 ${qs.length} (기준 ${bp.per_day})`);

// 1. 문항별 스키마
qs.forEach((q, i) => {
  const want = `${date}-${String(i + 1).padStart(2, '0')}`;
  if (q.id !== want) err(q, `id가 ${want}이어야 함`);
  if (!AREAS.includes(q.area)) err(q, `area '${q.area}'`);
  for (const k of ['subject', 'concept_key', 'stem', 'source']) if (!q[k] || typeof q[k] !== 'string') err(q, `${k} 없음`);
  if (!/^[a-z0-9_]+\.[a-z0-9_]+$/.test(q.concept_key || '')) err(q, `concept_key 형식 '${q.concept_key}'`);
  if (!TYPES.includes(q.type)) err(q, `type '${q.type}'`);
  if (!LEVELS.includes(q.level)) err(q, `level '${q.level}'`);
  if (!['case', 'knowledge'].includes(q.format)) err(q, `format '${q.format}'`);
  if (q.confidence !== 'high') err(q, `confidence가 high가 아님 → 버리고 새로 만들 것`);
  if (!Array.isArray(q.options) || q.options.length !== 5) err(q, '보기는 5개');
  else if (new Set(q.options.map(o => o.trim())).size !== 5) err(q, '같은 보기가 있음');
  if (!Number.isInteger(q.answer) || q.answer < 1 || q.answer > 5) err(q, 'answer는 1~5');
  if (/모두 옳|정답 없|모두 틀/.test((q.options || []).join(' '))) err(q, "'모두 옳다/정답 없음' 보기 금지");
  // 오답 선지마다 '이 선지가 정답이 되는 다른 질환·상황'을 적어야 한다
  const df = q.distractor_for;
  if (!Array.isArray(df) || df.length !== 5) err(q, 'distractor_for는 5칸');
  else df.forEach((d, j) => {
    if (j + 1 === q.answer) { if (d !== null) err(q, `distractor_for[${j}]는 정답 칸이라 null`); }
    else if (!d || typeof d !== 'string' || d.length < 4) err(q, `distractor_for[${j}] 비어 있음`);
    else if (/(정답이 되는 (상황|경우)(는|이)? 없|해당 없음|없다\)?$)/.test(d)) err(q, `distractor_for[${j}]는 이 선지가 정답이 되는 실제 상황이어야 함: '${d}'`);
  });
  // 그림: 파일이 있고, 이름이 중립적이고, 출처·라이선스·소견이 적혀 있어야 한다
  if (q.images !== undefined) {
    if (!Array.isArray(q.images) || !q.images.length) err(q, 'images는 비어 있지 않은 배열');
    else q.images.forEach((im, j) => {
      const want = `img/${q.id}-${j + 1}.jpg`;
      if (im.file !== want) err(q, `images[${j}].file은 ${want}`);
      else if (!fs.existsSync(path.join(root, im.file))) err(q, `${im.file} 파일 없음`);
      for (const k of ['credit', 'source_url', 'finding']) if (!im[k] || typeof im[k] !== 'string') err(q, `images[${j}].${k} 없음`);
      if (!/^(CC0|Public domain|CC BY(-SA|-NC|-NC-SA)? [1-4]\.\d)$/.test(im.license || '')) err(q, `images[${j}].license '${im.license}' (허용: CC0, Public domain, CC BY[-SA|-NC|-NC-SA] x.y)`);
    });
    if (!/그림/.test(q.stem)) err(q, "그림이 있으면 본문에서 '그림'을 가리켜야 함");
  }
  const ex = q.explanation || {};
  if (!ex.background || ex.background.length < 80) err(q, 'explanation.background 너무 짧음');
  if (!Array.isArray(ex.options_analysis) || ex.options_analysis.length !== 5) err(q, 'options_analysis는 5개');
  else ex.options_analysis.forEach((t, j) => { if (!String(t).startsWith(CIRCLED[j])) err(q, `options_analysis[${j}]는 ${CIRCLED[j]}로 시작`); });
  if (!ex.case_application) err(q, 'case_application 없음');
});

// 2. 배분
const count = key => qs.reduce((m, q) => (m[q[key]] = (m[q[key]] || 0) + 1, m), {});
const lv = count('level');
for (const [k, n] of Object.entries(bp.levels)) if ((lv[k] || 0) !== n) err(null, `level ${k} ${lv[k] || 0}개 (기준 ${n})`);
// 난도 순서: 기초 → 중간 → 괴랄
const order = qs.map(q => LEVELS.indexOf(q.level));
if (order.some((v, i) => i && v < order[i - 1])) err(null, '문항 순서는 basic → intermediate → hard');
const ar = count('area');
for (const [k, n] of Object.entries(bp.areas)) if ((ar[k] || 0) !== n) err(null, `area ${k} ${ar[k] || 0}개 (기준 ${n})`);
const gak = qs.filter(q => q.area === '의학각론');
const sub = gak.reduce((m, q) => (m[q.subject] = (m[q.subject] || 0) + 1, m), {});
for (const [k, n] of Object.entries(bp['각론'])) {
  if (k === '응급_마이너') continue;
  if ((sub[k] || 0) !== n) err(null, `각론 ${k} ${sub[k] || 0}개 (기준 ${n})`);
}
const knowledge = qs.filter(q => q.format === 'knowledge').length;
if (knowledge > bp.max_knowledge_only) err(null, `단답형 지식 문항 ${knowledge}개 (최대 ${bp.max_knowledge_only})`);

// 3. 정답 분포와 선지 형태
const pos = count('answer');
for (const [k, n] of Object.entries(pos)) if (n > bp.max_same_answer_position) err(null, `정답 ${k}번이 ${n}개 (최대 ${bp.max_same_answer_position})`);
const len = s => [...String(s)].length;
let longest = 0;
qs.forEach(q => {
  if (!Array.isArray(q.options) || q.options.length !== 5) return;
  const L = q.options.map(len), a = L[q.answer - 1];
  const others = L.filter((_, j) => j !== q.answer - 1);
  if (a > Math.max(...others)) longest++;
  const avg = others.reduce((s, x) => s + x, 0) / 4;
  if (a > avg * 1.6 && a - avg > 8) err(q, `정답 선지만 유독 김(${a}자 vs 오답 평균 ${avg.toFixed(0)}자) → 선지 길이·구체성 맞출 것`);
});
if (longest > bp.max_answer_longest) err(null, `정답이 가장 긴 선지인 문항 ${longest}개 (최대 ${bp.max_answer_longest}) → 선지만 보고 찍힘`);

// 4. 중복
const seen = new Set(), diseases = new Map();
qs.forEach(q => {
  const k = q.concept_key;
  if (seen.has(k)) err(q, `같은 날 concept_key 중복 ${k}`);
  seen.add(k);
  const c = concepts[k];
  if (c && c.date !== date) err(q, `이미 쓴 concept_key ${k} (${c.date})`);
  const d = (k || '').split('.')[0];
  if (diseases.has(d)) err(q, `같은 날 같은 질환 '${d}' (${diseases.get(d)})`);
  diseases.set(d, q.id);
});
const norm = s => String(s).replace(/[\s\d.,·()\-]/g, '').slice(0, 80);
const qdir = path.join(root, 'data/questions');
const stems = new Map();
for (const f of fs.readdirSync(qdir).filter(f => f.endsWith('.json') && f !== `${date}.json`)) {
  for (const q of JSON.parse(fs.readFileSync(path.join(qdir, f), 'utf8')).questions) stems.set(norm(q.stem), q.id);
}
qs.forEach(q => { const n = norm(q.stem); if (stems.has(n)) err(q, `본문이 ${stems.get(n)}와 겹침`); stems.set(n, q.id); });

// 5. 유형이 한쪽으로 몰리지 않게
const ty = count('type');
for (const [k, n] of Object.entries(ty)) if (n > 9) warns.push(`type ${k}가 ${n}개로 몰림`);

const summary = `level ${JSON.stringify(lv)} · area ${JSON.stringify(ar)} · 정답위치 ${JSON.stringify(pos)} · 정답=최장선지 ${longest}`;
console.log(summary + ` · 그림 문항 ${qs.filter(q => q.images).length}`);
warns.forEach(w => console.log('경고:', w));
if (errors.length) { console.log(`\n실패 ${errors.length}건`); errors.forEach(e => console.log(' -', e)); process.exit(1); }
console.log(`\n${date} 통과`);

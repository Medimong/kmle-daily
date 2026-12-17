// 사용법: node scripts/build-index.mjs
// data/questions/*.json을 훑어 data/index.json(날짜 목록)과 data/concepts.json(쓴 개념 원장)을 갱신한다.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const qdir = path.join(root, 'data/questions');
const files = fs.readdirSync(qdir).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
const cpath = path.join(root, 'data/concepts.json');
const ledger = JSON.parse(fs.readFileSync(cpath, 'utf8'));
let added = 0;
for (const f of files) {
  const day = JSON.parse(fs.readFileSync(path.join(qdir, f), 'utf8'));
  for (const q of day.questions) {
    if (!ledger.concepts[q.concept_key]) added++;
    ledger.concepts[q.concept_key] = { date: day.date, id: q.id, subject: q.subject };
  }
}
const dates = files.map(f => f.slice(0, 10));
ledger.updated = dates.at(-1) || ledger.updated;
fs.writeFileSync(cpath, JSON.stringify(ledger, null, 1) + '\n');
fs.writeFileSync(path.join(root, 'data/index.json'), JSON.stringify({ dates }) + '\n');
console.log(`날짜 ${dates.length}일 · 개념 ${Object.keys(ledger.concepts).length}개 (새로 ${added}개)`);

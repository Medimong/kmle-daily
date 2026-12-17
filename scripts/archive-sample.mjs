// 사용법: node scripts/archive-sample.mjs <과목> [개수=8]
// 연말고사 족보 아카이브(로컬 전용, 저장소에 없음)에서 문항을 뽑아 난도·소재 감을 잡는 데 쓴다.
// 여러 해 반복 출제된 문항을 우선 뽑는다. 출력은 참고용이며 원문을 문제로 옮기지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ARCHIVE = process.env.KMLE_ARCHIVE || path.join(os.homedir(), 'projects/yearend-jokbo/questions');
const MAP = { 소아청소년과: '소아과', 정신건강의학과: '정신과', 응급의학: '응급의학과' };
const subject = process.argv[2];
const n = Number(process.argv[3] || 8);
const dir = path.join(ARCHIVE, MAP[subject] || subject);
if (!fs.existsSync(dir)) { console.error(`아카이브 폴더 없음: ${dir}`); process.exit(2); }
const items = fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))).filter(q => q.stem && Array.isArray(q.options));
// 출제 횟수로 가중치를 준 무작위 추출
const pool = items.map(q => ({ q, w: Math.random() ** (1 / Math.max(1, (q.appearances || []).length)) }));
pool.sort((a, b) => b.w - a.w);
for (const { q } of pool.slice(0, n)) {
  console.log(`■ [${q.subspecialty || ''}] ${q.topic || ''} (출제 ${(q.appearances || []).join(',')})`);
  console.log(`  ${q.stem.replace(/\s+/g, ' ').slice(0, 300)}`);
  (q.options || []).forEach((o, i) => console.log(`  ${i + 1}) ${o}${(q.answerKeys || []).includes(i + 1) ? '  ←정답' : ''}`));
  const pearl = q.explanation && q.explanation.pearl;
  if (pearl) console.log(`  · ${pearl.slice(0, 200)}`);
}

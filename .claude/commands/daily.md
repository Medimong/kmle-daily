---
description: 다음 날(또는 지정 일수만큼) 국시 스타일 문제 30개(기초·중간·괴랄 10-10-10)를 생성하고 검증 후 커밋
argument-hint: [일수, 기본 1]
---

$ARGUMENTS일 치(비어 있으면 1일 치) 문제를 만든다. 시작 날짜는 data/index.json의 마지막 날짜 다음 날이다.

각 날짜마다:
1. CLAUDE.md의 문제 생성 규칙을 다시 읽는다.
2. data/blueprint.json에서 그날 요일의 과목 배분과 내과 로테이션을 확인한다. 마이너 1문제는 minor_rotation[(data/index.json의 날짜 수) % 7]번째 과목이다(첫날 2026-12-18 = 신경과).
3. data/concepts.json을 읽고 이미 쓴 concept_key 목록을 확보한다.
4. 괴랄 문항을 낼 과목마다 node scripts/archive-sample.mjs <과목> 8 로 연말고사 감을 잡는다(원문 복사 금지).
5. 배분과 난도(10-10-10)에 맞춰 출제할 개념 30개를 먼저 목록으로 정한다. 중복이 없는지 확인한다.
6. 30문제를 작성해서 data/questions/YYYY-MM-DD.json에 저장한다. 오답마다 distractor_for를 채운다. 보고 판단하는 소견(심전도·영상·사진)이 핵심인 문항은 CLAUDE.md '그림' 규칙대로 실제 그림을 넣는다.
7. node scripts/validate.mjs YYYY-MM-DD 를 실행하고, 실패하면 고친다.
8. 별도 검토 서브에이전트에게 정답을 가린 30문제를 풀게 한다. 작성자 정답과 다르거나 복수 정답·근거 오류·선지로 찍히는 문제를 지적받으면 고치거나 교체하고 7부터 다시 한다.
9. node scripts/build-index.mjs 를 실행한다.

끝나면 "YYYY-MM-DD 30문제 생성: 과목별 개수, 난도별 개수, 검토에서 고친 문제"를 요약하고 커밋 후 push한다.

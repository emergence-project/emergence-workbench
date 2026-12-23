// 작업 목록의 상태들(task-list-states)을 찍으려고 예제 연구에 형식 2 작업 넷과 읽지 못하는 작업 하나를 넣는다 (명세 108 C10).
// 다른 화면의 수와 순서를 바꾸지 않게 화면 목록 맨 끝에서만 부른다 (screens.mjs)
import fs from 'node:fs'
import path from 'node:path'

const body = (goal, result) => `
## 1. 목표 · 끝낼 조건 · 계획

${goal}

## 2. 결론

${result}

## 3. 과정

## 4. 남은 문제 · 다음 일

## 5. 사용자 의견
`
const claim = (n, statement, more = '') => `  - id: C-0${n}\n    statement: ${statement}\n    evidence: [{ kind: reason }]\n${more}`

/** [파일 이름, 머리말, 본문] @returns {[string, string, string][]} */
function tasks(en) {
  const x = (ko, e) => en ? e : ko
  return [
    ['2026-10-08-degree-five-cases', `format: 2
title: ${x('차수 5 꼭짓점의 경우 나누기', 'Cases of a degree-five vertex')}
topic: coloring
agent: claude-code
created: 2026-10-08 09:10
plan-by: user
result-at: 2026-10-08 12:00
claims:
${claim(1, x('이웃 다섯이 모두 다른 색이면 사슬 하나가 끊긴다', 'One chain breaks when all five neighbours differ in colour'))}${claim(2, x('두 사슬은 만나지 않는다', 'The two chains do not meet'))}`,
      body(x('목표: 차수 5 꼭짓점에서 Kempe 사슬 논증이 어디까지 성립하는지 경우로 나눈다.', 'Goal: split the Kempe chain argument at a degree-five vertex into cases.'), x('이웃 색이 모두 다른 경우는 사슬 하나를 바꾸면 풀린다.', 'When all neighbours differ, switching one chain is enough.'))],
    ['2026-10-08-chain-notation', `format: 2
title: ${x('사슬 표기 맞추기', 'One notation for chains')}
topic: coloring
agent: codex
created: 2026-10-08 10:00
plan-by: user
result-at: 2026-10-08 11:00
claims:
${claim(1, x('두 장의 사슬 표기가 같다', 'Both chapters use the same notation'), `    verdict: send-back\n    reason: ${x('부록도 보기', 'check the appendix too')}\n    judged-at: 2026-10-08 11:30\n`)}`,
      body(x('목표: 2장과 부록의 사슬 표기를 하나로 맞춘다.', 'Goal: use one notation for chains in chapter 2 and the appendix.'), x('2장은 맞췄다.', 'Chapter 2 is done.'))],
    ['2026-10-08-torus-survey', `format: 2
title: ${x('원환면 색칠 문헌 찾기', 'Find papers on colouring the torus')}
agent: claude-code
created: 2026-10-08 13:00
plan-by: user
`, body(x('목표: 원환면 일곱 색 정리의 증명을 다룬 문헌을 셋 이상 찾는다.', 'Goal: find three or more papers that prove the seven colour theorem on the torus.'), '')],
    ['2026-10-02-old-figures', `format: 2
title: ${x('옛 그림 다시 그리기', 'Redraw the old figures')}
agent: codex
created: 2026-10-02 13:00
plan-by: user
closed: { kind: pause, at: 2026-10-03 09:00 }
`, body(x('목표: 1장의 그림 셋을 벡터로 다시 그린다.', 'Goal: redraw three figures of chapter 1 as vectors.'), '')],
    ['2026-10-09-from-newer-app', `format: 3
title: ${x('새 앱이 쓴 작업', 'A task from a newer app')}
agent: claude-code
created: 2026-10-09 09:00
`, '\n'],
  ]
}

/** 작업물 화면의 작업별 묶음 (명세 114): 예제 작업물 둘을 쓰는 진행 중 작업 하나. 뒤 화면의 작업 수가 그대로이게 찍은 뒤 뺀다 */
export function seedOutputTask(repo, lang) {
  const file = path.join(repo, 'workbench/tasks/2026-12-01-kempe-degree-five.md'), en = lang === 'en'
  fs.writeFileSync(file, `---
format: 2
title: ${en ? 'Kempe check up to degree 5' : '차수 5까지 켐페 확인'}
topic: coloring
agent: claude-code
created: 2026-12-01 15:00
plan-by: user
outputs: [2026-12-01-color-swaps, 2026-11-30-kempe-sec2]
---
${body(en ? 'Goal: count the swaps up to degree 5.' : '목표: 차수 5까지 색 바꾸기 횟수를 센다.', '')}`)
  const dropChanged = seedChangedOutput(repo, lang)
  return () => { fs.rmSync(file, { force: true }); dropChanged() }
}

/** 새 판 알림 (명세 114): 색 바꾸기 그림을 쓰는 노트 둘과, 아직 보지 않은 새 판이 그 노트를 바꿨다는 줄. 찍은 뒤 되돌린다 */
function seedChangedOutput(repo, lang) {
  const en = lang === 'en', dir = path.join(repo, 'workbench/outputs/2026-12-01-color-swaps'), yaml = path.join(dir, 'output.yaml')
  const before = fs.readFileSync(yaml, 'utf8'), file = /^name: (.+)$/m.exec(before)?.[1] ?? ''
  const notes = [{ id: 'swap-count', title: en ? 'Counting colour swaps' : '색 바꾸기 횟수 세기' }, { id: 'swap-bound', title: en ? 'A bound on swaps' : '색 바꾸기의 상한' }]
  for (const { id, title } of notes) {
    fs.mkdirSync(path.join(repo, 'workbench/notes', id), { recursive: true })
    fs.writeFileSync(path.join(repo, 'workbench/notes', id, 'note.md'), `---\ntitle: ${title}\n---\n\n![${title}](<../../outputs/2026-12-01-color-swaps/${file}>)\n`)
  }
  fs.writeFileSync(yaml, before.replace(/^state: waiting$/m, `state: waiting\nchanged-notes: [${notes.map(({ id }) => `workbench/notes/${id}/note.md`).join(', ')}]`))
  return () => {
    fs.writeFileSync(yaml, before)
    for (const { id } of notes) fs.rmSync(path.join(repo, 'workbench/notes', id), { recursive: true, force: true })
  }
}

export function seedTaskList(repo, lang) {
  const dir = path.join(repo, 'workbench/tasks')
  fs.mkdirSync(dir, { recursive: true })
  for (const [id, front, text] of tasks(lang === 'en')) fs.writeFileSync(path.join(dir, `${id}.md`), `---\n${front.trimEnd()}\n---\n${text}`)
}

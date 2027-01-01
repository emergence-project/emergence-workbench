// 시도 기록이 있는 작업 하나를 예제 연구에 넣는다 (명세 180): 연구 흐름의 전체 · 집중, 연구 그림, 노트와 작업물을 볼 때 쓴다.
// 손으로 써 볼 때: 예제 모드(pnpm dev)를 켠 채 `node scripts/shots/task-flow.mjs`. 예제 모드가 아닌 앱에는 넣지 않는다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/** [이름, 방법, 이유, 예상, 쓴 근거, 결과(outcome, 글, 배운 것)] @type {[string, string, string, string, number[], string[] | null][]} */
const TRIES = [
  ['차수 차례로 칠하기', '탐욕 칠하기', '가장 단순한 방법이 어디까지 되는지 기준을 잡는다.', '꼭짓점 10개까지는 다섯 색이면 된다.', [], ['support', '10개까지 실패가 없다.', '차수가 낮은 꼭짓점부터 지우는 차례가 중요하다.']],
  ['11개로 넓히기', '탐욕 칠하기', '기준이 그대로 이어지는지 본다.', '실패가 없다.', [1], ['against', '1,249개 가운데 3개에서 막힌다.', '이웃 다섯이 다섯 색을 모두 쓰는 자리에서 막힌다.']],
  ['차례를 무작위로 바꾸기', '탐욕 칠하기', '막힌 것이 차례 탓인지 가른다.', '3개 모두 풀린다.', [2], ['against', '3개 가운데 1개가 남는다.', '차례만 바꾸어서는 모자라다.']],
  ['사슬 한 번 바꾸기', 'Kempe 사슬', '막힌 자리의 두 색을 서로 바꾸면 한 색이 빈다.', '남은 1개도 풀린다.', [2, 3], ['support', '3개가 모두 풀린다.', '사슬 하나로 충분했다.']],
  ['12개로 넓히기', 'Kempe 사슬', '사슬 바꾸기를 더 큰 그래프에서 확인한다.', '실패가 없다.', [4], ['support', '7,595개에서 실패가 없다.']],
  ['13개로 넓히기', 'Kempe 사슬', '꼭짓점을 하나 더 늘린다.', '실패가 없다.', [5], ['unclear', '49,566개 가운데 절반만 계산했다.', '한 번에 세기에는 시간이 모자라다.']],
  ['모양이 같은 그래프 빼기', '세는 법 줄이기', '13개를 끝까지 세려면 겹치는 계산을 줄여야 한다.', '계산이 절반으로 준다.', [6], ['support', '계산이 41%로 준다.']],
  ['지름으로 나누어 세기', '세는 법 줄이기', '여러 컴퓨터가 나누어 셀 수 있게 한다.', '묶음의 크기가 비슷하다.', [7], ['against', '묶음 하나에 80%가 몰린다.', '지름은 나누는 기준으로 맞지 않는다.']],
  ['차수 분포로 나누어 세기', '세는 법 줄이기', '지름 대신 차수 분포로 나눈다.', '묶음의 크기가 비슷하다.', [7, 8], ['support', '가장 큰 묶음이 9%다.']],
  ['줄인 목록으로 13개 다시 세기', 'Kempe 사슬', '#6에서 끝내지 못한 계산을 줄인 목록으로 마친다.', '실패가 없다.', [6, 9], ['support', '49,566개에서 실패가 없다.']],
  ['사슬의 길이 재기', 'Kempe 사슬', '더 큰 그래프에서 걸릴 시간을 어림한다.', '길이가 꼭짓점 수보다 천천히 는다.', [10], ['support', '평균 길이가 3.1에서 4.2로 는다.']],
  ['14개를 표본으로 보기', 'Kempe 사슬', '모두 세기 전에 표본에서 실패가 있는지 본다.', '표본 1만 개에서 실패가 없다.', [10, 11], null],
]
/** @type {[number, number, number, string][]} */
const DOTS = [[90, 196, 8, '3.1'], [210, 180, 9, '3.3'], [330, 152, 11, '3.6'], [450, 128, 12, '3.9'], [570, 98, 13, '4.2']]
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 300" font-family="sans-serif" font-size="14"><rect width="640" height="300" fill="#fff"/><path d="M60 20V250H620" fill="none" stroke="#999"/><path d="M90 196 210 180 330 152 450 128 570 98" fill="none" stroke="#1d5fd6" stroke-width="2.5"/>${DOTS.map(([x, y, n, v]) => `<circle cx="${x}" cy="${y}" r="4.5" fill="#1d5fd6"/><text x="${x}" y="${y - 12}" text-anchor="middle">${v}</text><text x="${x}" y="272" text-anchor="middle">${n}</text>`).join('')}<text x="340" y="294" text-anchor="middle">꼭짓점 수</text></svg>`

/** @returns {Promise<string>} 만든 작업의 id */
export async function seedTaskFlow(base, rid, repo) {
  const yaml = path.join(repo, 'workbench/research.yaml')
  if (!/^task-format:/m.test(fs.readFileSync(yaml, 'utf8'))) fs.appendFileSync(yaml, '\ntask-format: 2\n')
  const call = async (url, body, agent = 'claude-code') => {
    const res = await fetch(`${base}api/researches/${rid}${url}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(agent && { 'x-rw-agent': agent }) }, body: JSON.stringify(body) })
    const got = await res.json()
    if (!res.ok) throw new Error(`POST ${url} → ${res.status} ${got.error ?? ''}`)
    return got
  }
  const key = Date.now()
  const { taskId } = await call('/task-reports', { title: '평면 그래프의 다섯 색을 어디까지 셀 수 있나', slug: 'five-color-search',
    plan: { goal: '꼭짓점 수를 늘려 가며 다섯 색으로 칠할 수 없는 평면 그래프가 있는지 확인한다.', endCondition: ['꼭짓점 13개까지 빠짐없이 센다', '막히는 모양이 있으면 하나를 적는다'], plan: '단순한 방법부터 시작하고, 막힌 까닭에 따라 방법을 바꾼다.' } })
  await call('/task-runs', { taskId, requestId: `flow-${key}-r1`, cmd: 'python scripts/count.py --max 13', result: '그래프 49,566개 · 실패 0개' })
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'task-flow-')), file = path.join(dir, 'chain-length.svg')
  fs.writeFileSync(file, SVG)
  const added = await call('/outputs', { path: file, description: '꼭짓점 수에 따른 사슬의 평균 길이' })
  fs.rmSync(dir, { recursive: true })
  const output = added.output.id
  for (const [i, [title, method, why, expect, uses, end]] of TRIES.entries()) {
    const { attemptId } = await call('/task-attempts', { kind: 'start', taskId, requestId: `flow-${key}-s${i}`, title, method, why, expect, uses: uses.map((n) => `A${n}`) })
    if (end) await call('/task-attempts', { kind: 'end', taskId, requestId: `flow-${key}-e${i}`, of: attemptId, outcome: end[0], result: end[1], ...(end[2] && { learned: end[2] }), ...(i === 9 && { runs: ['R1'] }), ...(i === 10 && { outputs: [output] }) })
  }
  const hash = (await (await fetch(`${base}api/researches/${rid}/tasks/${taskId}`)).json()).task.v2.reportHash
  await call('/task-reports', { taskId, baseHash: hash,
    summary: '꼭짓점 13개까지는 다섯 색이 모자란 평면 그래프가 없습니다. 탐욕 칠하기만으로는 11개에서 막히고, Kempe 사슬을 한 번 바꾸면 풀립니다.\n\n### 막힌 그래프의 수\n\n| 시도 | 막힌 그래프 |\n|---|---|\n| #2 11개로 넓히기 | 3개 |\n| #3 차례를 무작위로 | 1개 |\n| #4 사슬 한 번 | 0개 |\n| #5 12개로 넓히기 | 0개 |\n| #10 13개 다시 세기 | 0개 |',
    process: '### 세는 법\n\n모양이 같은 그래프는 한 번만 셌습니다.\n\n| 나눈 기준 | 묶음 | 가장 큰 묶음 |\n|---|---|---|\n| 지름 | 5 | 80% |\n| 차수 분포 | 31 | 9% |',
    issues: '- 연결되지 않은 그래프는 세지 않았습니다.', outputs: [output],
    claims: { add: [{ statement: '꼭짓점 13개 이하의 연결 평면 그래프는 모두 다섯 색으로 칠할 수 있다.', question: '13개까지의 확인을 다음 글에 쓸 수 있는가', evidence: [{ kind: 'run', ref: 'R1' }] }] },
    next: [{ task: '14개를 빠짐없이 세기', first: '차수 분포로 나눈 묶음을 컴퓨터마다 하나씩 맡긴다' }, { task: '연결되지 않은 그래프까지 넓히기' }] })
  return taskId
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = new URL('/', process.argv[2] ?? 'http://localhost:5173').href
  const registry = await (await fetch(`${base}api/researches`)).json()
  if (registry.sandbox !== true) { console.error('예제 모드의 앱이 아닙니다. 아무것도 넣지 않았습니다.'); process.exit(1) }
  const { id, path: repo } = registry.researches[0]
  console.log(`${base}#/r/${encodeURIComponent(id)}/k/${await seedTaskFlow(base, id, repo)}`)
}

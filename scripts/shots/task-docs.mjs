// 작업 문서 화면(task-doc-*)을 찍으려고 예제 연구의 형식 2 쓰기를 켜고, 명세 107의 시안이 견주는 상태마다 작업을 하나씩 만든다.
// 파일을 손으로 쓰지 않고 앱 서버에 에이전트의 보고 · 사용자의 판정을 보낸다: 지문과 상태가 진짜 길로 생긴다.
// 스위치를 켜면 옛 형식 작업이 읽기 화면이 되므로 화면 목록 맨 끝에서만 부른다 (screens.mjs)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const WHO = { GIT_AUTHOR_NAME: 'Ada E. Example', GIT_AUTHOR_EMAIL: 'sample@example.org', GIT_COMMITTER_NAME: 'Ada E. Example', GIT_COMMITTER_EMAIL: 'sample@example.org' }

/** 형식 2 쓰기를 다시 끈다: 뒤에 찍는 휴대폰의 옛 작업 화면(phone-task-report)이 읽기 화면으로 바뀌지 않게 */
export function endTaskDocs(repo) {
  const yaml = path.join(repo, 'workbench/research.yaml')
  fs.writeFileSync(yaml, fs.readFileSync(yaml, 'utf8').replace(/\n?^task-format: 2\n/m, ''))
}

/** 프로젝트의 주 대화를 처음 열어 기본 점검을 마친다. 맡은 대화가 없는 작업은 연 주 대화가 받는다 (12/26). 주 대화의 id */
export async function openMain(base, rid) {
  const call = async (url, body) => (await fetch(`${base}api/agent-chats${url}`, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json()
  await call('/main', { rid })
  const { id } = (await call('')).chats.find((c) => c.main && c.rid === rid)
  await call(`/${id}/open-main`, {})
  for (let i = 0; i < 100 && (await call(`/${id}`)).chat.state !== 'idle'; i++) await new Promise((r) => setTimeout(r, 100))
  return id
}

/** 정본 후보 카드를 실제로 연다 (명세 156 PR 3). 정본이 하나도 없으면 주제 노트 하나를 확인함으로 바꾸어 「같은 내용의 정본」으로 든다
 * @param {string} base @param {string} rid @param {{ chat?: string, note?: string }} docs */
export async function openCanonCard(base, rid, { chat, note }) {
  const call = async (method, url, body, agent) => {
    const res = await fetch(`${base}api${url}`, { method, headers: { 'content-type': 'application/json', ...(agent && { 'x-rw-agent': agent }) }, ...(body && { body: JSON.stringify(body) }) }), got = await res.json()
    if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${got.error ?? ''}`)
    return got
  }
  const rows = async () => (await call('GET', `/researches/${rid}/notes`)).notes.filter((n) => n.format === 'md' && n.topics.length)
  let same = (await rows()).find((n) => n.review === 'ok')
  if (!same) { const [n] = await rows(); await call('PATCH', `/researches/${rid}/notes/head`, { file: n.file, patch: { review: 'ok' }, baseHash: n.hash }); same = (await rows()).find((x) => x.review === 'ok') }
  await call('POST', `/agent-chats/${chat}/canon`, {
    file: note, topic: same.topics[0],
    why: { stable: '도구와 세는 차례가 정해졌고, 뒤의 확인이 이 방법을 그대로 씁니다.', complete: '꼭짓점 9개까지의 수가 알려진 표와 같습니다.', alone: '작업을 열지 않아도 쓴 도구와 확인한 방법을 알 수 있습니다.' },
    same: { file: same.file, why: '같은 그래프를 다루지만 만드는 방법은 적혀 있지 않습니다.' },
  }, 'claude-code')
}

/** 만든 작업의 id: { chat: 맡은 대화, note, judge, recheck, end, closed, plan, start, replaced, held, light } */
export async function seedTaskDocs(base, rid, repo) {
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { env: { ...process.env, ...WHO }, stdio: 'pipe' })
  const commit = (msg, author) => { git('add', '-A'); git('commit', '-q', '--allow-empty', '-m', msg, ...(author ? [`--author=${author}`] : [])) }
  const call = async (method, url, body, agent) => {
    const res = await fetch(`${base}api${url}`, { method, headers: { 'content-type': 'application/json', ...(agent && { 'x-rw-agent': agent }) }, ...(body && { body: JSON.stringify(body) }) })
    const got = await res.json()
    if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${got.error ?? ''}`)
    return got
  }
  const R = `/researches/${rid}`
  const report = (body, agent = 'claude-code') => call('POST', `${R}/task-reports`, body, agent)
  const more = async (id, body) => report({ taskId: id, baseHash: (await call('GET', `${R}/tasks/${id}`)).task.v2.reportHash, ...body })
  let n = 0
  const run = (taskId, body, agent = 'claude-code') => call('POST', `${R}/task-runs`, { taskId, requestId: `shots-${Date.now()}-${++n}`, ...body }, agent)
  const hash = async (id) => (await call('GET', `${R}/tasks/${id}`)).task.v2.reportHash
  const judge = async (id, claim, verdict, reason) => {
    const marks = await call('GET', `${R}/tasks/${id}/marks`)
    return call('POST', `${R}/tasks/${id}/claims/${claim}/verdict`, { verdict, seen: marks.claims.find((c) => c.id === claim).seen, ...(reason && { reason }) })
  }
  const plan = (goal, ...end) => ({ goal, endCondition: end, plan: '작은 그래프부터 세고, 예외가 나오면 손으로 확인한다.' })
  const confirm = async (id) => call('PUT', `${R}/tasks/${id}/plan`, { baseHash: await hash(id) })

  if (!fs.existsSync(path.join(repo, '.git'))) git('init', '-q', '-b', 'main')
  const yaml = path.join(repo, 'workbench/research.yaml')
  if (!/^task-format:/m.test(fs.readFileSync(yaml, 'utf8'))) fs.appendFileSync(yaml, '\ntask-format: 2\n')
  commit('작업 형식 2로 쓰기를 켬')
  const open = async (text) => {
    const id = (await call('POST', '/agent-chats', { rid, text, write: 'notes' })).chat.id
    for (let i = 0; i < 80 && (await call('GET', `/agent-chats/${id}`)).chat.state !== 'idle'; i++) await new Promise((r) => setTimeout(r, 100))
    return id
  }
  const chat = await open('다섯 색 정리의 확인을 맡아 줘')
  const checker = await open('다섯 색 확인을 다시 돌려 줘')

  // ① 판정 대기: 계산(다시 돌림 · 커밋 안 한 코드) · 형식 검증 · 문헌 · 추론 근거, 주제 후보
  const judgeId = (await report({ title: '꼭짓점 12개까지의 다섯 색 확인', slug: 'five-color-12', chat, plan: plan('꼭짓점 12개 이하의 평면 그래프를 모두 다섯 색으로 칠할 수 있는지 확인한다.', '그래프 수와 실패 수를 표로 낸다', '다른 방법으로 한 번 더 센다'),
    summary: '꼭짓점 12개 이하의 평면 그래프에서 다섯 색이 모자란 예를 찾지 못했습니다.', process: '### 1) 그래프 만들기\n\n`plantri`로 꼭짓점 수마다 그래프를 만들었습니다.\n\n### 2) 색칠\n\n차수가 작은 꼭짓점부터 칠하고, 막히면 [Kempe 사슬](../notes/kempe-recoloring/note.md)을 바꿨습니다.\n\n### 3) 막힌 길: 차수 차례만으로 칠하기\n\n사슬을 바꾸지 않으면 11개에서 실패가 나와 버렸습니다.',
    issues: '- 연결되지 않은 그래프는 세지 않았습니다.' })).taskId
  await run(judgeId, { chat, cmd: 'python scripts/five_color.py --max 12 --seed 1', result: '그래프 7,595개 · 실패 0개', compare: { atol: 0 } })
  await run(judgeId, { chat, cmd: 'lake env lean FiveColor/Small.lean', kind: 'formal', result: '정리문 small_case 증명됨', lean: "'small_case' depends on axioms: [propext, Classical.choice, Quot.sound]" })
  await run(judgeId, { cmd: 'python scripts/five_color.py --max 12 --seed 2', result: '그래프 7,595개 · 실패 0개', checks: { taskId: judgeId, runId: 'R1', result: 'match', criterion: '실패 수가 같음', diff: 0 }, chat: checker }, 'codex')
  fs.mkdirSync(path.join(repo, 'scripts'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'scripts/five_color.py'), '# 예제: 아직 커밋하지 않은 코드\n')
  await run(judgeId, { chat, cmd: 'python scripts/five_color.py --max 11 --no-swap', result: '그래프 1,249개 · 실패 3개' })
  commit('다섯 색 확인 코드')
  await more(judgeId, { claims: { add: [
    { statement: '꼭짓점 12개 이하의 평면 그래프는 모두 다섯 색으로 칠할 수 있다.', condition: '단순 · 연결 평면 그래프', question: '12개까지의 확인으로 다음 절의 가정을 쓸 수 있는가', evidence: [{ kind: 'run', ref: 'R1' }, { kind: 'run', ref: 'R2' }, { kind: 'lit', ref: 'Heawood 1890', level: 'abstract' }, { kind: 'reason', note: '차수 5 이하의 꼭짓점이 늘 있다' }] },
    { statement: '차수 차례만으로 칠하면 꼭짓점 11개에서 실패한다.', condition: 'Kempe 사슬을 바꾸지 않을 때', question: '이 방법을 버려도 되는가', negative: true, evidence: [{ kind: 'run', ref: 'R4' }] },
  ] }, next: [
    { task: '연결되지 않은 그래프까지 넓히기', near: '꼭짓점 수가 작은 평면 그래프의 전수 조사', gap: '연결되지 않은 경우의 표가 없다', rests: ['C-01'], first: '성분마다 따로 칠하는 코드를 만든다' },
    { task: '표를 노트에 옮기기' },
  ] })

  // 읽을 글 (명세 156): 맡은 대화가 만든 노트는 이 작업에 딸린다. 하나는 두 번 고쳐 버전 기록이 있다
  const taskNote = async (name, kind, ...texts) => {
    const { path: file } = await call('POST', `${R}/notes`, { kind: 'note', name, chat }, 'claude-code')
    // 예제 서버는 에이전트의 저장을 커밋하지 않는다: 앱이 남기는 커밋(에이전트 이름)을 그대로 흉내 낸다
    commit(`Claude: new note ${name}`, 'Claude <claude@agents.emergence-workbench>')
    for (const text of texts) { fs.writeFileSync(path.join(repo, file), text); commit(`Claude: ${name}`, 'Claude <claude@agents.emergence-workbench>') }
    if (kind) { const row = (await call('GET', `${R}/notes`)).notes.find((n) => n.file === file); await call('PATCH', `${R}/notes/head`, { file, patch: { kind }, baseHash: row.hash }); commit(name) }
    return file
  }
  const note = await taskNote('그래프를 빠짐없이 만드는 법', 'explore', '꼭짓점 수마다 평면 그래프를 모두 만든다.\n\n같은 그래프를 두 번 세지 않는지 확인하지 않았다.\n',
    '꼭짓점 수마다 평면 그래프를 모두 만든다. 도구는 `plantri`를 쓴다.\n\n같은 그래프를 두 번 세지 않는다. 꼭짓점 9개까지의 수가 알려진 표와 같다.\n')
  await taskNote('차수가 작은 꼭짓점부터 칠하면 실패하는 까닭과 Kempe 사슬을 바꾸어 이어 가는 순서', undefined, '차수가 5인 꼭짓점의 이웃이 다섯 색을 모두 쓰면 멈춘다.\n')
  // 보고 노트 (PR 6): 「읽을 글」의 맨 위. 나머지 노트는 여기서 링크한 순서로 접힌다
  await taskNote('꼭짓점 12개까지는 다섯 색으로 충분하다', 'summary', `## 왜 했나

다음 절은 「작은 그래프는 다섯 색으로 칠할 수 있다」를 가정한다. 그 가정을 직접 세어 확인했다.

## 한 일

[[그래프를 빠짐없이 만드는 법]]대로 그래프 7,595개를 만들었다. 차수가 작은 꼭짓점부터 칠하고, 막히면 Kempe 사슬을 바꿨다.

사슬을 바꾸지 않으면 꼭짓점 11개에서 세 번 실패했다. 까닭은 [[차수가 작은 꼭짓점부터 칠하면 실패하는 까닭과 Kempe 사슬을 바꾸어 이어 가는 순서]]에 있다.

## 결과

| 꼭짓점 수 | 그래프 | 실패 |
| --- | --- | --- |
| 12 이하 | 7,595 | 0 |

## 다음에 정할 것

12개까지의 확인으로 다음 절을 써도 되는지 정해야 한다.
`)
  await taskNote('연결되지 않은 그래프는 어떻게 셀까', undefined, '성분마다 따로 칠한다.\n')

  // 시안: 작업마다 보고 노트를 더 넣고 작업물을 잇는다
  const noteFor = async (task, name, kind, text) => {
    const { path: file } = await call('POST', `${R}/notes`, { kind: 'note', name })
    fs.writeFileSync(path.join(repo, file), text)
    const y = path.join(repo, path.dirname(file), 'note.yaml')
    fs.appendFileSync(y, `task: ${task}\n`)
    if (kind) { const row = (await call('GET', `${R}/notes`)).notes.find((n) => n.file === file); await call('PATCH', `${R}/notes/head`, { file, patch: { kind }, baseHash: row.hash }) }
    commit(name)
  }
  globalThis.__noteFor = noteFor
  await noteFor(judgeId, '사슬을 바꾸지 않으면 11개에서 막힌다', 'summary', '## 왜 했나\n\n차수가 작은 꼭짓점부터 칠하기만 해도 되는지 먼저 보았다.\n\n## 결과\n\n꼭짓점 11개에서 세 번 실패했다. 그래서 사슬을 바꾸는 방법을 쓴다.\n')
  await noteFor(judgeId, '그래프를 빠짐없이 만들었는지 확인', 'summary', '## 왜 했나\n\n그래프를 하나라도 빠뜨리면 뒤의 확인이 모두 틀린다.\n\n## 결과\n\n꼭짓점 9개까지의 수가 알려진 표와 같다.\n')
  await more(judgeId, { outputs: ['workbench/outputs/2026-12-01-color-swaps/', 'workbench/outputs/2026-11-28-planar-graphs/'] }).catch((e) => console.log(String(e)))
  await confirm(judgeId)

  // ② 재확인 필요: 승인한 뒤 근거로 든 실행이 정정됨. 옆 주장은 비교 못 함이 없는 승인
  const recheck = (await report({ title: 'Kempe 사슬의 평균 길이', slug: 'kempe-length', plan: plan('사슬의 평균 길이가 꼭짓점 수에 어떻게 달라지는지 본다.', '꼭짓점 수 넷에서 값을 낸다'), summary: '평균 길이는 꼭짓점 수보다 천천히 늘었습니다.' }, 'codex')).taskId
  await run(recheck, { cmd: 'python scripts/kempe_length.py --n 8', result: '평균 3.1' }, 'codex')
  await run(recheck, { cmd: 'python scripts/kempe_length.py --n 12', result: '평균 3.9' }, 'codex')
  await more(recheck, { claims: { add: [
    { statement: '꼭짓점 8개에서 사슬의 평균 길이는 3.1이다.', question: '이 값을 표에 쓸 수 있는가', evidence: [{ kind: 'run', ref: 'R1' }] },
    { statement: '꼭짓점 12개에서 사슬의 평균 길이는 3.9이다.', question: '이 값을 표에 쓸 수 있는가', evidence: [{ kind: 'run', ref: 'R2' }] }] } })
  await confirm(recheck)
  await judge(recheck, 'C-01', 'approve', '손으로 센 값과 같음')
  await judge(recheck, 'C-02', 'approve')
  await run(recheck, { cmd: 'python scripts/kempe_length.py --n 8 --all-pairs', result: '평균 3.4', supersedes: 'R1' }, 'codex')

  // ⑤ 주장이 없는 작업 · ⑥ 닫은 작업 · ⑦ 에이전트가 채운 1절
  const end = (await report({ title: '색칠 코드의 빌드 정리', slug: 'build-tidy', plan: plan('색칠 코드를 새 파이썬에서 돌린다.', '시험이 모두 통과한다'), summary: '새 파이썬에서 시험 24개가 통과했습니다.' })).taskId
  await confirm(end)
  const closed = (await report({ title: '차수 6 꼭짓점의 예외 찾기', slug: 'degree-six', plan: plan('차수 6 꼭짓점만 남는 예를 찾는다.', '예 하나를 찾거나 없음을 보인다'), summary: '아직 예를 찾지 못했습니다.', claims: { add: [{ statement: '꼭짓점 10개까지는 그런 예가 없다.', question: '여기서 멈춰도 되는가', evidence: [{ kind: 'reason', note: '오일러 공식' }] }] } })).taskId
  await confirm(closed)
  await judge(closed, 'C-01', 'approve')
  await call('POST', `${R}/tasks/${closed}/close`, { kind: 'pause', note: '방전 규칙을 정한 뒤 다시' })
  const planId = (await report({ title: '방전 규칙의 형식 증명', slug: 'discharging-lean', plan: plan('방전 규칙 하나를 Lean으로 적는다.', '`#print axioms`에 허용 공리만 나온다'), summary: '정리문을 적고 증명을 반쯤 채웠습니다.' })).taskId
  // 아직 보고가 없는 계획: 맡은 대화가 있어 「승인하고 시작」이 보인다
  const start = (await report({ title: '차수 5 꼭짓점의 이웃 세기', slug: 'degree-five', chat: await open('차수 5 꼭짓점의 이웃을 세어 줘'), plan: plan('차수 5 꼭짓점마다 이웃의 차수를 센다.', '꼭짓점 12개까지의 표를 낸다') })).taskId

  // 사용자가 고친 결론의 문단을 다음 보고가 바꾸려 함 (명세 156 C13): 파일은 그대로이고 그 절 아래와 수정 검토에 제안이 남는다
  const held = (await report({ title: '평균 차수의 표', slug: 'mean-degree', plan: plan('꼭짓점 수마다 평균 차수를 낸다.', '표 하나를 낸다'), summary: '평균 차수는 $6 - 12/n$보다 작습니다.\n\n꼭짓점 12개까지 표를 만들었습니다.', process: '그래프마다 변의 수를 셌습니다.' })).taskId
  // 누가 쓴 문단인지는 git 기록으로 가린다: 보고를 커밋한 뒤에 고친다
  commit('평균 차수의 보고', 'Claude <claude@agents.emergence-workbench>')
  await call('PUT', `${R}/tasks/${held}/section`, { n: 2, was: '평균 차수는 $6 - 12/n$보다 작습니다.\n\n꼭짓점 12개까지 표를 만들었습니다.', text: '평균 차수는 $6 - 12/n$ **이하**입니다.\n\n꼭짓점 12개까지 표를 만들었습니다.' })
  await more(held, { summary: '평균 차수는 $6 - 12/n$ **이하**이고, 삼각분할에서 같습니다.\n\n꼭짓점 14개까지 표를 만들었습니다.' })

  // ⑧ 의견에 새 주장으로 답함: C-01의 의견은 받을 대화가 없어 전달하지 못했고, C-02는 C-03으로 바뀜
  const replaced = (await report({ title: '목록 색칠의 하한', slug: 'list-lower', plan: plan('목록 크기의 하한을 찾는다.', '하한과 예를 하나씩 낸다'), summary: '목록 크기 4로는 모자란 평면 그래프가 있습니다.', claims: { add: [
    { statement: '목록 크기 3이면 칠할 수 없는 평면 그래프가 있다.', question: '예가 맞는가', evidence: [{ kind: 'lit', ref: 'Voigt 1993', level: 'full' }] },
    { statement: '목록 크기 4이면 늘 칠할 수 있다.', question: '이 문장이 맞는가', evidence: [{ kind: 'reason', note: '작은 예에서만 봄' }] }] } })).taskId
  await confirm(replaced)
  await judge(replaced, 'C-01', 'send-back', '예의 꼭짓점 수를 적어 주세요')
  await judge(replaced, 'C-02', 'send-back', '반례가 알려져 있습니다. 문장을 다시 보세요')
  await more(replaced, { claims: { add: [{ replaces: 'C-02', statement: '목록 크기 4로는 칠할 수 없는 평면 그래프가 있다.', question: '반례가 맞는가', evidence: [{ kind: 'lit', ref: 'Voigt 1993', level: 'full' }] }] } })
  // ⑧ 가벼운 시작 (명세 156 PR 6): 완료 조건을 비웠고 한 번 보고했다. 승인을 기다리지 않는다
  const light = (await call('POST', `${R}/tasks`, { title: '색칠 순서를 바꿔 보기', task: '처음 색칠의 순서를 바꾸면 사슬을 덜 바꾸는지 본다.' })).task.id
  await more(light, { summary: '이웃이 많은 꼭짓점부터 칠하면 사슬을 바꾸는 횟수가 절반으로 줄었습니다. 꼭짓점 9개까지만 보았습니다.' })
  await noteFor(light, '이웃이 많은 꼭짓점부터 칠해 보기', 'summary', '## 왜 했나\n\n사슬을 덜 바꾸는 순서가 있는지 보았다.\n\n## 결과\n\n바꾸는 횟수가 절반으로 줄었다.\n')
  await noteFor(recheck, '사슬 길이는 천천히 늘어난다', 'summary', '## 왜 했나\n\n사슬이 길면 바꾸는 데 오래 걸린다.\n\n## 결과\n\n평균 길이는 꼭짓점 수보다 천천히 늘었다.\n')
  await noteFor(recheck, '여덟 개에서 센 값을 고침', 'summary', '## 왜 했나\n\n모든 쌍을 세지 않은 것을 찾았다.\n\n## 결과\n\n3.1이 아니라 3.4다.\n')
  await noteFor(recheck, '사슬을 세는 법', undefined, '두 색을 고르고 이어진 꼭짓점을 센다.\n')
  await noteFor(planId, '정리문을 Lean으로 적기', 'summary', '## 왜 했나\n\n증명보다 문장이 먼저 맞아야 한다.\n\n## 결과\n\n정리문을 적고 증명을 반쯤 채웠다.\n')
  await noteFor(held, '삼각분할에서 평균 차수가 가장 크다', 'summary', '## 왜 했나\n\n가장 큰 값이 어디에서 나오는지 보았다.\n\n## 결과\n\n삼각분할에서 같다.\n')
  await noteFor(replaced, '목록 크기 3으로는 모자란다', 'summary', '## 왜 했나\n\n하한을 문헌에서 먼저 찾았다.\n\n## 결과\n\n크기 3인 예가 있다.\n')
  await noteFor(replaced, '목록 크기 4의 반례', 'summary', '## 왜 했나\n\n4면 충분한지 다시 보았다.\n\n## 결과\n\n4로도 모자란 예가 있다.\n')
  commit('가볍게 시작한 작업')
  return { note, chat, judge: judgeId, recheck, end, closed, plan: planId, start, replaced, held, light }
}

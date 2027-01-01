/**
 * 예제 모드(RW_SANDBOX=1)의 에이전트 대화 실행기: 실제 에이전트를 띄우지 않고 정해진 줄을 낸다 (토큰을 쓰지 않는다).
 * 앱 고치기 대화는 파일 하나를 고치고 PR을 올리는 줄을 낸다(sampleAppWork가 정해 둔 PR #234). 피드백을 맡았으면 처리 기록 줄(feedback_answer)도.
 * 화면 그림(pnpm shots)과 개발용 예제 모드에서 대화 화면을 보이려고 둔다. 지시에 "계산 · 돌려 · run"이 있으면 할 일 · 하위 에이전트(백그라운드 일 사건도) · (계획 먼저면) 계획 카드 · 명령 허락 · 노트 고침을 차례로 낸다.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { ContextBreakdown, ContextPart, ModelChoice } from '@rw/core/contract/agentChats'
import type { AgentRunner, OneShot, RunEvent } from './agentChats.js'
import { t } from './i18n.js'

const sampleRun = async function* (input: Parameters<AgentRunner>[0]): AsyncIterable<RunEvent> {
  yield { type: 'session', id: `sample-${Date.now()}` }
  if (input.appChat) { yield* sampleApp(input); return }
  // 중앙 대화 (11/16): 하위 대화를 살펴보고 나눠 맡겼다고 답한다 (하위 대화는 shots.mjs가 앱 API로 연다)
  if (input.central && input.prompt.includes('For THIS TURN ONLY, guide a first-time Workbench user')) {
    const question = input.prompt.split('User message:').pop() ?? ''
    const answer = /공부|study/i.test(question) ? '[공부](#/library/study) 화면입니다.' : '[예시 프로젝트](#/start)에서 실험 노트를 열어 보세요.'
    yield { type: 'text', text: input.prompt.includes('<!--rw-next:') ? answer + '\n<!--rw-next:["논문 제목으로 검색할 수 있나요?"]-->' : answer }
    yield { type: 'result', ok: true }
    return
  }
  if (input.central) {
    yield { type: 'tool', tool: 'mcp__workbench__chat_list', input: {} }
    yield { type: 'text', text: t('두 가지로 나눠 맡겼어요. 앱 고치기는 작업 폴더에서 고친 뒤 PR을 올리고, 노트 다듬기는 수정 검토로 보냅니다. 내 차례가 되면 위 줄에 주황으로 보입니다.', 'I split this into two. The app fix works in its own folder and opens a pull request; the note edit goes to edit review. Anything that needs you shows in orange in the rows above.') }
    yield { type: 'result', ok: true, cost: 0, seconds: 2 }
    return
  }
  yield { type: 'tool', tool: 'mcp__workbench__rules', input: {} }
  yield { type: 'tool', tool: 'mcp__workbench__project_status', input: {} }
  yield { type: 'tool', tool: 'Read', input: { file_path: `${input.cwd}/README.md` } }
  if (/계산|돌려|run|compute/i.test(input.prompt)) {
    const todos = (n: number) => ({ todos: [t('노트와 계산 코드 읽기', 'Read the note and the code'), t('옛 계산 기록 찾기', 'Find earlier runs'), t('차수 5로 계산 돌리기', 'Run up to degree 5'), t('결과를 Checks 절과 맞추기', 'Match the result with Checks')].map((content, i) => ({ content, status: i < n ? 'completed' : i === n ? 'in_progress' : 'pending' })) })
    yield { type: 'tool', tool: 'TodoWrite', input: todos(0) }
    yield { type: 'tool', tool: 'mcp__workbench__note_read', input: { file: 'workbench/notes/kempe-recoloring/note.md' } }
    yield { type: 'tool', tool: 'TodoWrite', input: todos(1) }
    yield { type: 'tool', tool: 'Task', input: { description: t('옛 계산 기록 찾기', 'Find earlier runs') } }
    // 하위 에이전트 하나 (작업 현황 「백그라운드」 줄, 11/30): 띄우고 찾고 결과 한 줄로 끝난다
    yield { type: 'job', id: 'sample-explore', patch: { kind: 'agent', title: t('옛 계산 기록 찾기', 'Find earlier runs'), agentType: 'Explore', state: 'running', bg: false } }
    yield { type: 'tool', tool: 'Grep', input: { pattern: 'max-degree', path: `${input.cwd}/workbench` }, sub: true }
    yield { type: 'job', id: 'sample-explore', patch: { state: 'done', summary: t('옛 기록 2개: 둘 다 차수 4까지만 돌림', 'Two earlier runs, both only up to degree 4') } }
    if (input.mode === 'plan') {
      const plan = await input.canUseTool('ExitPlanMode', { plan: [t('1. 노트의 Checks 절과 code/check_kempe.py 읽기', '1. Read Checks in the note and code/check_kempe.py'), t('2. 최대 차수 5로 계산 돌리기 (명령은 허락받고)', '2. Run up to degree 5 (asking before the command)'), t('3. 결과가 다르면 Checks 절 한 줄 고치기', '3. If the result differs, update one line in Checks')].join('\n') })
      if (!plan.allow || input.signal.aborted) {
        yield { type: 'text', text: t('계획을 고쳐 다시 보이겠습니다. 무엇을 바꿀까요?', 'I will revise the plan. What should change?') }
        yield { type: 'result', ok: true, cost: 0, seconds: 2 }
        return
      }
    }
    yield { type: 'tool', tool: 'TodoWrite', input: todos(2) }
    yield { type: 'think', text: t('노트의 Checks 절은 차수 4까지만 확인했다. 차수 5에서 Kempe 사슬이 꼬이는 경우가 있는지 다시 돌려 봐야 한다.', 'The Checks section only covers degree 4. Degree 5 needs a rerun to see whether Kempe chains tangle.') }
    yield { type: 'text', text: t('노트에 적힌 확인은 차수 4까지입니다. 차수 5로 다시 돌리려면 아래 명령이 필요합니다.', 'The note checks up to degree 4. Rerunning up to degree 5 needs the command below.') }
    const d = await input.canUseTool('Bash', { command: 'python3 code/check_kempe.py --max-degree 5' })
    if (input.signal.aborted) return
    if (d.allow) {
      const file = 'workbench/notes/kempe-recoloring/note.md'
      const edits = [{ old: t('확인: 최대 차수 4까지 모든 경우에서 다섯 색이 남는다.', 'Check: five colors remain in every case up to degree 4.'), new: t('확인: 최대 차수 5까지 모든 경우에서 다섯 색이 남는다 (10/21 다시 계산).', 'Check: five colors remain in every case up to degree 5 (rerun 10/21).'), reason: t('차수 5까지 다시 돌린 결과', 'Result of the rerun up to degree 5') }]
      yield { type: 'tool', tool: 'mcp__workbench__note_edit', input: { file, edits } }
      await input.canUseTool('mcp__workbench__note_edit', { file, edits })
      yield { type: 'tool', tool: 'TodoWrite', input: todos(4) }
    }
    yield { type: 'text', text: d.allow ? t('계산이 끝났습니다. 6개 경우 모두 다섯 색으로 칠해집니다. Checks 절의 한 줄을 고쳤습니다.\n\n| 차수 | 경우 | 결과 |\n|---|--:|---|\n| 4 | 2 | 다섯 색 |\n| 5 | 4 | 다섯 색 |\n\n> 확인: 최대 차수 5까지 모든 경우에서 다섯 색이 남는다.\n\n- 고친 노트: `workbench/notes/kempe-recoloring/note.md`\n- **고친 줄은 [수정 검토](#/review)에서 봅니다. 색은 `*.csv`, 차수는 $d^*$**\n- 참고한 논문: [Discharging Without Tears](https://arxiv.org/abs/0000.10001) · [Structure of Planar Graphs](https://doi.org/10.0000/example.2004.001)\n- 관련 PR: [PR #234](https://github.com/example/sample/pull/234)','Done: all 6 cases are 5-colorable. I updated one line in Checks.\n\n| Degree | Cases | Result |\n|---|--:|---|\n| 4 | 2 | 5 colors |\n| 5 | 4 | 5 colors |\n\n> Check: five colors remain in every case up to degree 5.\n\n- Note changed: `workbench/notes/kempe-recoloring/note.md`\n- **See the changed line in [Edit review](#/review). Colors in `*.csv`, degree $d^*$**\n- Papers used: [Discharging Without Tears](https://arxiv.org/abs/0000.10001) · [Structure of Planar Graphs](https://doi.org/10.0000/example.2004.001)\n- Related PR: [PR #234](https://github.com/example/sample/pull/234)') : t('계산을 돌리지 않았습니다. 노트에 적힌 결과만 확인했습니다.', 'I did not run it; I only checked the result written in the note.') }
  } else if (/골라|고를|choose|pick/i.test(input.prompt)) {
    // 질문 카드 (12/13, agentQuestions.ts): 에이전트가 AskUserQuestion으로 묻고 고른 답을 받는다
    const d = await input.canUseTool('AskUserQuestion', { questions: [
      { question: t('켐페 확인을 어디까지 돌릴까요?', 'How far should the Kempe check run?'), header: t('범위', 'Range'), multiSelect: false, options: [{ label: t('차수 5까지', 'Up to degree 5'), description: t('노트의 Checks 절과 같은 범위', 'Same range as Checks in the note') }, { label: t('차수 6까지', 'Up to degree 6'), description: t('더 오래 걸리지만 다음 절까지 덮음', 'Takes longer but covers the next section') }] },
      { question: t('결과를 어디에 남길까요?', 'Where should the result go?'), header: t('남길 곳', 'Where'), multiSelect: true, options: [{ label: t('노트 Checks 절', 'Checks in the note') }, { label: t('기록 메모', 'A record memo') }] },
    ] })
    if (input.signal.aborted) return
    const got = d.allow ? d.input?.answers : undefined
    const picked = got && typeof got === 'object' ? Object.values(got).filter((v) => typeof v === 'string').join(' · ') : ''
    yield { type: 'text', text: d.allow ? t(`고르신 대로 하겠습니다: ${picked}`, `I will do as you picked: ${picked}`) : t('질문에 답하지 않으셔서 노트에 적힌 범위대로 두겠습니다.', 'No answer, so I will keep the range written in the note.') }
  } else {
    yield { type: 'text', text: t('예제 모드라 실제 에이전트 대신 정해진 답을 보입니다. 맥의 앱에서는 Claude Code가 이 프로젝트 저장소에서 일합니다.', 'Sample mode shows a fixed reply instead of a real agent. In the app on the Mac, Claude Code works in this project\'s repository.') }
  }
  yield { type: 'mark', uuid: crypto.randomUUID() }
  yield { type: 'result', ok: true, cost: 0.42, seconds: 3, tokens: { in: 48_200, out: 1_850 }, context: { used: 31_400, window: 1_000_000, compactAt: 400_000 }, breakdown: sampleBreakdown(31_400) }
}

/**
 * 예제의 컨텍스트 항목별 몫 (12/2, 「이 대화」 › 모델 · 컨텍스트): 그 밖의 대화 40% · 모델 창 100만 → 압축 선 400k, 압축 창 433k.
 * 고정 몫(시스템 프롬프트 · 도구 · MCP · Skills · 에이전트)은 실제 대화와 비슷한 크기, 나머지가 메시지
 */
function sampleBreakdown(used: number): ContextBreakdown {
  const fixed: ContextPart[] = [
    { key: 'system-prompt', kind: 'used', tokens: 6_100 }, { key: 'system-tools', kind: 'used', tokens: 9_800 }, { key: 'mcp-tools', kind: 'used', tokens: 5_400 },
    { key: 'mcp-instructions', kind: 'used', tokens: 900 }, { key: 'skills', kind: 'used', tokens: 1_200 }, { key: 'agents', kind: 'used', tokens: 300 },
  ]
  return {
    at: new Date().toISOString(), total: used, window: 433_000, threshold: 400_000,
    parts: [
      ...fixed,
      { key: 'messages', kind: 'used', tokens: used - fixed.reduce((s, p) => s + p.tokens, 0) },
      { key: 'mcp-tools', kind: 'deferred', tokens: 12_000 },
      { key: 'buffer', kind: 'buffer', tokens: 33_000 },
      { key: 'free', kind: 'free', tokens: 433_000 - used - 33_000 },
    ],
    mcp: [{ name: 'emergence-workbench', tokens: 5_400, count: 61 }],
    skills: [{ name: 'pdf', tokens: 700 }, { name: 'docx', tokens: 500 }],
    agents: [{ name: 'Explore', tokens: 300 }],
  }
}

/** 앱 고치기 대화의 예제: 읽기 → 파일 고치기 → PR 올리기 → CI 결과 */
async function* sampleApp(input: Parameters<AgentRunner>[0]): AsyncIterable<RunEvent> {
  const file = `${input.cwd}/apps/web/src/styles/note.css`
  // 시안 둘을 먼저 만든다 (11/23 크게 본 시안 아래 지시 칸 · 11/30 시안 카드). 글에 경로가 나와야 대화에 보인다
  sampleMockup(input.cwd)
  yield { type: 'tool', tool: 'Read', input: { file_path: `${input.cwd}/CLAUDE.md` } }
  yield { type: 'tool', tool: 'Grep', input: { pattern: 'note-export-menu', path: `${input.cwd}/apps/web/src` } }
  const edit = { file_path: file, old_string: '.note-export-menu { right: auto; }', new_string: '.note-export-menu { right: 0; left: auto; }' }
  const d = await input.canUseTool('Edit', edit)
  if (input.signal.aborted) return
  if (!d.allow) {
    yield { type: 'text', text: t('파일을 고치지 않았습니다.', 'I did not change the file.') }
    yield { type: 'result', ok: true, cost: 0, seconds: 2 }
    return
  }
  yield { type: 'tool', tool: 'Edit', input: edit }
  const pr = { title: t('노트 머리줄 내보내기 메뉴가 화면 오른쪽에서 잘리지 않게', 'Keep the note export menu inside the screen'), body: '## Before\n…' }
  const s = await input.canUseTool('mcp__workbench__app_submit', pr)
  if (input.signal.aborted) return
  if (s.allow) {
    yield { type: 'tool', tool: 'mcp__workbench__app_submit', input: pr }
    yield { type: 'tool', tool: 'mcp__workbench__app_checks', input: {} }
    // 피드백을 맡은 대화: 처리 기록은 앱이 적는다 (feedback_answer, 예제 화면 그림에서는 shots.mjs가 대신 부른다)
    if (input.prompt.includes('- key: ')) yield { type: 'tool', tool: 'mcp__workbench__feedback_answer', input: { state: '반영' } }
  }
  // 실제 에이전트처럼 작업 폴더(이름 = 대화 id)째 적는다: 경로 속 id가 대화 링크로 바뀌지 않는지 화면 그림에서 본다 (12/26)
  const mock = `…/agent-worktrees/${path.basename(input.cwd)}/mockups/export-menu.svg`
  yield { type: 'text', text: s.allow ? t('메뉴를 오른쪽 끝에 맞췄습니다. PR #234를 열었고 CI가 모두 통과했습니다.\n\n## 보고\n- 변경: 메뉴를 오른쪽 끝에 맞춤\n- 위치: `apps/web/src/styles/parts/menu.css`\n- 그대로 둔 것: 내보내기를 받는 서버 코드(routes/project.ts)\n- 시안: ', 'The menu now aligns to the right edge. Opened PR #234; CI passed.\n\n## Report\n- Changed: the menu aligns to the right edge\n- Where: `apps/web/src/styles/parts/menu.css`\n- Left as is: the server code for the export (routes/project.ts)\n- Mockup: ') + mock : t('고친 것을 올리지 않았습니다.', 'I did not submit the change.') }
  yield { type: 'mark', uuid: crypto.randomUUID() }
  yield { type: 'result', ok: true, cost: 0.61, seconds: 4, tokens: { in: 72_900, out: 3_100 }, context: { used: 44_800, window: 1_000_000, compactAt: 400_000 }, breakdown: sampleBreakdown(44_800) }
}

/** 예제 시안: 내보내기 메뉴가 머리줄 오른쪽 끝에 맞춰진 모습 (svg 한 장), 그리고 시안 카드(11/30)에서 견줄 안 B: 메뉴를 한 줄로 · 안 C: 메뉴를 아래로 (12/25: 그림 셋이 카드에 다 보이는지 찍는다) */
function sampleMockup(cwd: string) {
  const b = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240" viewBox="0 0 480 240" font-family="-apple-system,sans-serif" font-size="13">
<rect width="480" height="240" fill="#fff"/><rect x="0" y="0" width="480" height="40" fill="#f4f4f3"/>
<text x="16" y="25" fill="#0d0d0d">${t('노트', 'Note')}</text><rect x="392" y="9" width="72" height="22" rx="5" fill="#fff" stroke="#ebebea"/><text x="404" y="25" fill="#474744">${t('내보내기', 'Export')}</text>
<rect x="216" y="38" width="248" height="34" rx="6" fill="#fff" stroke="#ebebea"/>
<text x="232" y="60" fill="#0d0d0d">PDF</text><text x="292" y="60" fill="#0d0d0d">Markdown</text><text x="390" y="60" fill="#0d0d0d">LaTeX</text>
<text x="16" y="220" fill="#6a6a66">${t('B: 메뉴를 한 줄로', 'B: the menu in one row')}</text></svg>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240" viewBox="0 0 480 240" font-family="-apple-system,sans-serif" font-size="13">
<rect width="480" height="240" fill="#fff"/><rect x="0" y="0" width="480" height="40" fill="#f4f4f3"/>
<text x="16" y="25" fill="#0d0d0d">${t('노트', 'Note')}</text><rect x="392" y="9" width="72" height="22" rx="5" fill="#fff" stroke="#ebebea"/><text x="404" y="25" fill="#474744">${t('내보내기', 'Export')}</text>
<rect x="320" y="38" width="144" height="96" rx="6" fill="#fff" stroke="#ebebea"/>
<text x="334" y="62" fill="#0d0d0d">PDF</text><text x="334" y="88" fill="#0d0d0d">Markdown</text><text x="334" y="114" fill="#0d0d0d">LaTeX</text>
<text x="16" y="220" fill="#6a6a66">${t('메뉴 오른쪽 끝 = 머리줄 오른쪽 끝', 'Menu right edge = header row right edge')}</text></svg>`
  fs.mkdirSync(path.join(cwd, 'mockups'), { recursive: true })
  fs.writeFileSync(path.join(cwd, 'mockups', 'export-menu.svg'), svg)
  fs.writeFileSync(path.join(cwd, 'mockups', 'export-menu-b.svg'), b)
  // 안 C: 안 B의 메뉴 줄을 머리줄 아래 왼쪽으로
  fs.writeFileSync(path.join(cwd, 'mockups', 'export-menu-c.svg'), b.replace('x="216" y="38"', 'x="16" y="48"').replace(/x="(232|292|390)" y="60"/g, (_, x: string) => `x="${Number(x) - 200}" y="70"`).replace(t('B: 메뉴를 한 줄로', 'B: the menu in one row'), t('C: 메뉴를 아래 왼쪽에', 'C: the menu below, on the left')))
}

/** 예제의 모델 목록 (맥의 Claude Code가 돌려주는 모양, 2026-10-22) */
const SAMPLE_MODELS: ModelChoice[] = [
  { value: 'default', name: 'Default (recommended)', desc: 'Opus 5.5 · Best for everyday, complex tasks', resolved: 'claude-opus-5-5', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] },
  { value: 'opus', name: 'Opus 5.5', desc: 'For complex work and everyday tasks', resolved: 'claude-opus-5-5', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] },
  { value: 'fable', name: 'Fable 5.1', desc: 'For your toughest challenges', resolved: 'claude-fable-5-1', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] },
  { value: 'sonnet', name: 'Sonnet 5.5', desc: 'Most efficient for simpler tasks', resolved: 'claude-sonnet-5-5', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] },
  { value: 'haiku', name: 'Haiku 4.5', desc: 'Fastest for quick answers', resolved: 'claude-haiku-4-5-20251001' },
  { value: 'claude-sonnet-5', name: 'Sonnet 5', desc: 'Efficient for routine tasks', resolved: 'claude-sonnet-5', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] },
  { value: 'claude-opus-5', name: 'Opus 5', desc: 'Best for everyday, complex tasks', resolved: 'claude-opus-5', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] },
]

/** 중앙 방에서 판정을 물었는가 (예제: 사용자 물음에 「판정」 · verdict가 있으면 방 사람이 판정 줄로 답한다, 2단계 11/20) */
const judging = (p: string) => p.includes('member of a group conversation') && /판정|verdict/i.test(p.split(/asks you:\n/).pop() ?? '')

/** 토론의 예제 답 (agentDebate.ts, 11/20): Codex는 맞음, 다른 이는 틀림에서 사회자의 물음에 새 근거로 맞음으로 바꾼다 */
const debating = (p: string, codex: boolean): string | undefined => {
  if (p.includes('sum up a debate')) return t('동의: (2)에서 차수 5인 꼭짓점을 지우면 (3)의 꼴이 나온다\n갈린 곳: 없음 (답 B가 물음 뒤 맞음으로 바꿈)\n고른 안: 답 A — (3)은 맞고, 평면 가정을 (3) 앞에 다시 적는다', 'Agree: removing the degree-5 vertex in (2) gives the form of (3)\nDiffer: none (answer B changed to right after the question)\nChosen: answer A — (3) holds; restate the planar assumption before (3)')
  if (p.includes('You moderate a debate')) return p.includes('reply to question 1') ? t('까닭: 두 답이 같은 판정이고 남은 물음이 없다.\n정리', 'Why: both answers now agree and nothing is left to ask.\nSum up') : t('까닭: 판정이 갈렸다. 갈린 곳은 (3)이 등식인가이다.\n답 A에게: 평면 가정을 (3)의 어디에서 쓰는지 짚어 주세요.\n답 B에게: E ≤ 3V − 6이 (3)과 같은 그래프의 것인지 확인해 주세요.', 'Why: the verdicts differ on whether (3) is an equality.\nTo answer A: name where (3) uses the planar assumption.\nTo answer B: check whether E ≤ 3V − 6 is about the same graph as (3).')
  if (p.includes('A moderator asks you one question')) return codex ? t('차수 5인 v를 고를 때 씁니다. (3) 앞에 다시 적으면 읽기 쉽습니다. (예제)', 'It is used to pick v of degree 5. Restating it before (3) would help readers. (sample)') : t('판정: 맞음 — (3)은 v를 지운 그래프의 등식이라 따라 나옴\n새 근거: 부등식은 원래 그래프의 것이라 (3)과 다른 그래프입니다 (예제)', 'Verdict: right — (3) is an equality for the graph without v, so it follows\nNew reason: the inequality is for the original graph, not the one in (3) (sample)')
  if (p.includes('answering the same question in a debate')) return codex ? t('판정: 맞음 — (2)에서 차수 5인 v를 지우면 변이 5개 줄어 (3)이 나옴 (예제)', 'Verdict: right — removing the degree-5 vertex v in (2) drops five edges, which gives (3) (sample)') : t('판정: 틀림 — 평면 그래프는 E ≤ 3V − 6이라 (3)도 ≤여야 함 (예제)', 'Verdict: wrong — a planar graph has E ≤ 3V − 6, so (3) needs ≤ (sample)')
  return undefined
}

export const sampleAgentRunner: AgentRunner = Object.assign(sampleRun, {
  models: async () => SAMPLE_MODELS,
  side: async (o: { prompt: string }) => debating(o.prompt, false) ?? (judging(o.prompt) ? t('판정: 틀림 — 평면 그래프는 E ≤ 3V − 6이라 (3)도 ≤여야 함\n나머지 단계는 따라감 (예제)', 'Verdict: wrong — a planar graph has E ≤ 3V − 6, so (3) needs ≤\nThe other steps follow (sample)') : o.prompt.includes('three short lines') ? t('켐페 확인 계산을 차수 5까지 다시 돌렸습니다\n결과는 켐페 노트의 확인 절에 있습니다\n남은 일 없음', 'Reran the Kempe check up to degree 5\nThe result is in the check section of the Kempe note\nNothing left') : t('예제 모드라 정해진 답입니다. 맥의 앱에서는 작은 모델이 이 대화의 요약만 보고 답합니다.', 'Sample mode gives a fixed answer. In the app on the Mac, a small model answers from a summary of this conversation.')),
  // 중앙 방 사람의 답 (agentRoom.ts memberPrompt, 11/20)
  review: async (o: OneShot) => { o.onModel?.(o.model ? { model: o.model } : { model: 'gpt-6.3-astra', effort: 'high' }); return debating(o.prompt, true) ?? (judging(o.prompt) ? t('판정: 맞음 — (2)에서 차수 5인 v를 지우면 변이 5개 줄어 (3)이 나옴\n덧붙임: 평면 그래프 가정을 (3) 앞에 다시 적으면 좋음 (예제)', 'Verdict: right — removing the degree-5 vertex v in (2) drops five edges, which gives (3)\nAlso: restate the planar assumption before (3) (sample)') : o.prompt.includes('member of a group conversation') ? t('파일 이름에 한글이 있을 때만 경로를 인코딩합니다. 영어 이름 그림은 그대로라 괜찮습니다. 시험에 공백이 든 이름도 하나 넣으면 좋겠습니다. (예제)', 'It encodes the path only when the file name has Korean letters; English names stay as they are, which is fine. A test with a space in the name would help. (sample)') : t('고칠 것: 예제 모드라 정해진 검토입니다. 맥의 앱에서는 Codex가 고친 곳을 읽고 씁니다. (예제)\n볼 것: 「Claude에게 넘기기」를 누르면 이 글이 입력란에 들어갑니다.', 'Fix: Sample mode gives a fixed review. In the app on the Mac, Codex reads the changes and writes it. (sample)\nCheck: Press Pass to Claude to put this text in the input.')) },
})

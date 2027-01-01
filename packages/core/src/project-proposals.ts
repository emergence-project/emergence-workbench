/**
 * 프로젝트 제안의 규칙 (명세 164): 기준 다섯, 상태 읽기, 에이전트가 읽는 글. 저장은 서버 projectProposals.ts.
 * 제안하는 에이전트와 거르는 대화가 같은 기준을 읽는다: 글의 정본은 PROJECT_PROPOSAL_CRITERIA 하나다
 */
import type { Proposal, ProposalAnswer, ProposalState, ProposalVerdict } from './contract/projectProposals.js'

export const PROJECT_PROPOSAL_CRITERIA: readonly { n: number; ko: string; short: string; en: string }[] = [
  { n: 1, ko: '이 프로젝트의 목표, 열린 물음, 하는 일 가운데 하나에 닿는다', short: 'serves the project', en: 'It serves a goal, an open question or current work of this project. If the project states no goal, do not invent one.' },
  { n: 2, ko: '근거가 있고, 그 자리를 열면 그렇게 적혀 있다', short: 'has evidence', en: 'It has evidence, and the place you name says what you claim. Mark evidence that you did not open as a guess.' },
  { n: 3, ko: '있는 작업, 남은 일, 막힌 길, 앞의 제안과 겹치지 않는다', short: 'is new', en: 'It does not repeat a task, remaining work, a dead end or an earlier proposal. If you propose an earlier one again, say what changed.' },
  { n: 4, ko: '사용자가 정한 것과 어긋나지 않는다', short: 'agrees with decisions', en: 'It agrees with what the user decided. If it asks to change a decision, it says so.' },
  { n: 5, ko: '첫 확인이 작고, 그 결과로 계속할지 그만둘지 안다', short: 'has a small first check', en: 'The first check is small, and its result tells whether to continue or stop.' },
]

/**
 * 지금 상태. 사용자의 마지막 답이 판정보다 먼저다: 거르는 대화가 뒤에 다시 판정해도 답을 뒤집지 못한다.
 * 보류는 아직 거르지 않은 것과 같다 (다음 거르기가 다시 본다). today = 이 컴퓨터의 날짜 (YYYY-MM-DD)
 */
export function proposalState(p: { verdicts: readonly ProposalVerdict[]; answers: readonly ProposalAnswer[] }, today: string): ProposalState {
  const answer = p.answers.at(-1)
  if (answer?.answer === 'task') return 'task'
  if (answer?.answer === 'no') return 'no'
  if (answer?.answer === 'later') return answer.until && answer.until > today ? 'later' : 'kept'
  if (answer?.answer === 'restore') return 'kept'
  const verdict = p.verdicts.at(-1)?.verdict
  return verdict === 'keep' ? 'kept' : verdict === 'drop' ? 'dropped' : verdict === 'merge' ? 'merged' : 'waiting'
}

const STATE_EN: Record<ProposalState, string> = {
  waiting: 'waits for screening', kept: 'waits for the user', later: 'the user put it off', task: 'became a task',
  no: 'the user does not want it', dropped: 'dropped by screening', merged: 'merged into another',
}

/** 답이나 판정의 까닭 한 줄 */
function why(p: Proposal): string {
  const a = p.answers.at(-1), v = p.verdicts.at(-1)
  if (p.state === 'no') return a?.reason ? `reason: ${a.reason}` : 'no reason given'
  if (p.state === 'later') return `until ${a?.until}`
  if (p.state === 'task') return a?.task ? `task ${a.task}` : ''
  if (p.state === 'merged') return `into ${v?.into}: ${v?.reasons.join(' ')}`
  if (p.state === 'dropped') return `${v?.criterion ? `criterion ${v.criterion}: ` : ''}${v?.reasons.join(' ')}`
  return ''
}

const rowOf = (p: Proposal): string => { const w = why(p); return `- ${p.id} · ${STATE_EN[p.state]}${w && ` (${w})`}\n  ${p.what}` }

function fullOf(p: Proposal): string {
  return [
    `# ${p.id}`, `State: ${STATE_EN[p.state]}${why(p) && ` (${why(p)})`}`, `What: ${p.what}`,
    'Evidence:', ...p.evidence.map((e) => `- [${e.kind}] ${e.ref}${e.guess ? ' (guess: the proposer did not open it)' : ''}: ${e.says}`),
    `Expected: ${p.expect}`, `First check: ${p.firstCheck}`, `Done when: ${p.done}`,
    ...(p.again ? [`Proposed again after ${p.again.id}. What changed: ${p.again.changed}`] : []),
    `From: conversation ${p.from.chat}${p.from.task ? `, task ${p.from.task}` : ''} · ${p.agent} · ${p.created}`,
    ...(p.verdicts.length ? ['Screening:', ...p.verdicts.map((v) => `- ${v.at} ${v.verdict}${v.criterion ? ` (criterion ${v.criterion})` : ''}${v.into ? ` into ${v.into}` : ''}: ${v.reasons.join(' ')}`)] : []),
    ...(p.answers.length ? ['The user:', ...p.answers.map((a) => `- ${a.at} ${a.answer}${a.until ? ` until ${a.until}` : ''}${a.task ? ` ${a.task}` : ''}${a.reason ? `: ${a.reason}` : ''}`)] : []),
  ].join('\n')
}

/** 도구 proposal_list의 답. query는 낱말 하나만 맞아도 나오고, 많이 맞은 것이 먼저다. waiting이면 거를 것만 모두 자세히 */
export function proposalsText(all: readonly Proposal[], o: { query?: string | undefined; id?: string | undefined; waiting?: boolean | undefined; max?: number | undefined } = {}): string {
  if (o.id) { const p = all.find((x) => x.id === o.id); return p ? fullOf(p) : `No proposal ${o.id} in this project.` }
  const pool = o.waiting ? all.filter((p) => p.state === 'waiting') : all
  const words = (o.query ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  const hits = (p: Proposal) => { const s = fullOf(p).toLowerCase(); return words.filter((w) => s.includes(w)).length }
  const rows = words.length ? pool.map((p) => ({ p, n: hits(p) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).map((x) => x.p) : pool
  if (!rows.length) return words.length ? `No proposal matches "${o.query}".` : o.waiting ? 'No proposal waits for screening.' : 'No proposals in this project yet.'
  const max = o.max ?? 20, shown = rows.slice(0, max)
  return [...shown.map(o.waiting ? fullOf : rowOf), ...(rows.length > max ? [`${rows.length - max} more. Narrow with query.`] : [])].join(o.waiting ? '\n\n' : '\n')
}

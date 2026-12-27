// 에이전트 제안의 검수 (12/2 사용자 결정 「불필요한 기능을 slop으로 제시하지 않도록 모아서 단체로 점검하는 검수자」).
// 보고한 대화가 아닌 검수 대화(대화 종류 「피드백 검수」, 기본 읽기만 · Opus)를 앱이 연다: 하루 한 번 22:00, 또는 검수 전 보고가 8건이면.
// 기다리는 보고가 없으면 열지 않는다. 비용 · 실패: 저절로 여는 검수는 설정에서 고른 횟수까지(처음 하루 3번, 0 = 열지 않음), 도는 검수가 있으면 겹쳐 열지 않고, 대기 수로 연 검수는 앞 검수 1시간 뒤부터,
// 검수가 오류로 끝났으면 1시간 쉰다. 다른 컴퓨터가 서버면 저절로 열지 않고, 서버를 정하지 않았으면 맡은 한 컴퓨터만 연다(round.ts, 12/27). 「지금 검수」는 도는 검수가 없고 검수할 보고가 있으면 늘 연다 (12/27)
import { localDate } from '@rw/core'
import { PROPOSAL_CRITERIA, SCREEN_AT, SCREEN_WAITING, toScreen, unscreened, levelOf } from '@rw/core/plugins/proposals'
import { SCREEN_BATCH, type Report } from '@rw/core/contract/proposals'

/** 대기 수로 다시 열기 · 오류 뒤 쉬는 때 */
export const SCREEN_GAP_MS = 60 * 60_000
/** 이만큼 보류한 보고는 저절로 여는 검수의 까닭이 되지 않는다 */
export const HOLD_MAX = 2

/** 사용자가 그 뒤로 이 대화에 글을 썼나. 중앙이나 다른 대화가 전한 말(relayed)은 사용자의 글이 아니다 */
export const userWrote = (items: readonly { kind: string; at: string; relayed?: boolean | undefined }[], since: number): boolean =>
  items.some((it) => it.kind === 'user' && !it.relayed && Date.parse(it.at) > since)

/** byUser = 「지금 검수」로 열었다. 표시를 남기기 전(12/27)의 검수에는 없어 저절로 연 것으로 센다 */
export interface ScreenRun { id: string; state: string; created: string; live: boolean; byUser?: boolean }

/** 지금 검수 대화를 열지와 그 까닭. manual = 「지금 검수」, perDay = 하루에 저절로 여는 횟수 (설정 screens, 「지금 검수」로 연 것은 세지 않는다) */
export function screenDue(o: { reports: Report[]; runs: ScreenRun[]; now: Date; perDay: number; manual?: boolean; elsewhere?: boolean }): { open: boolean; why: string } {
  const { reports, runs, now } = o
  if (runs.some((r) => r.live)) return { open: false, why: 'running' }
  // 두 번 보류한 보고는 저절로 다시 열지 않는다 (같은 보고로 매일 검수가 열리지 않게). 「지금 검수」와 다른 보고의 검수에서는 다시 본다
  const pending = toScreen(reports).filter((r) => o.manual || (r.holds ?? 0) < HOLD_MAX)
  if (!pending.length) return { open: false, why: 'empty' }
  if (o.manual) return { open: true, why: 'manual' }
  const today = localDate(now)
  const todays = runs.filter((r) => !r.byUser && localDate(new Date(r.created)) === today)
  if (todays.length >= o.perDay) return { open: false, why: 'limit' }
  if (o.elsewhere) return { open: false, why: 'elsewhere' }
  const last = runs.map((r) => Date.parse(r.created)).filter((n) => !Number.isNaN(n)).sort((a, b) => b - a)[0]
  const lastRun = runs.find((r) => Date.parse(r.created) === last)
  if (last !== undefined && lastRun?.state === 'error' && now.getTime() - last < SCREEN_GAP_MS) return { open: false, why: 'failed' }
  const [h, m] = SCREEN_AT.split(':').map(Number)
  const at = new Date(now); at.setHours(h!, m!, 0, 0)
  if (now >= at && (last === undefined || last < at.getTime())) return { open: true, why: 'daily' }
  if (unscreened(reports).length >= SCREEN_WAITING && (last === undefined || now.getTime() - last >= SCREEN_GAP_MS)) return { open: true, why: 'waiting' }
  return { open: false, why: 'not-due' }
}

/** 제안 기준(보내는 에이전트가 읽는 것과 같은 글)과, 어긋난 보고에 내릴 판정 */
const CRITERIA_LINES = [
  ...PROPOSAL_CRITERIA.map((c) => `${c.n}. ${c.ko}`),
  '판정: 1 · 4에 어긋나면 거름. 2는 직접 확인한다. 근거가 없으면 거름, 확인하지 못하면 보류. 3에 어긋나면 합침(합칠 곳을 적는다). 5에 어긋나면 중요도를 낮추거나 거름.',
  '올림: 기준에 맞으면 모두 올린다. 올리는 수에는 한도가 없고, 수 때문에 보류하지 않는다. 지난 검수가 수 때문에 보류한 보고도 기준으로 다시 판정한다.',
  '사용자가 정한 것은 결정 기록 · docs/rules/registry.json · 반려한 피드백에서 본다.',
]

/** 검수 대화의 첫 지시 (앱이 쓴다) */
export function screenPrompt(n: number): string {
  return [
    `피드백 검수: 에이전트 제안 ${n}건을 검수한다. 너는 검수자다. 보고한 대화가 아니다. 파일을 고치지 않고 PR을 열지 않는다.`,
    '',
    '차례:',
    '1. feedback_reports로 검수할 보고, 기준, 사용자가 되살린 것과 거절한 것, 지금 피드백 목록을 읽는다. ' +
      `보고는 오래된 것부터 ${SCREEN_BATCH}건까지 준다. 더 기다린다고 적혀 있으면 판정한 뒤 다시 읽는다. 남은 것이 없을 때까지 되풀이한다.`,
    '2. 보고마다 근거를 직접 확인한다: 파일 읽기(Read · Grep)로만 본다. 이 대화는 읽기만이라 명령은 막힌다. 다시 시도하지 않는다. 겹침은 feedback_reports의 보고 · 피드백 · 열린 PR 목록으로 본다.',
    '3. feedback_screen으로 판정한다. 판정마다 근거를 번호 목록(reasons, 한 줄에 한 사실, 다섯 줄까지)으로 적는다. 유형(수정 · 제안 · 질문)이 맞지 않으면 다시 매긴다(type).',
    '4. 끝나면 이 대화에 짧게 적는다: 올린 것, 거른 것과 걸린 기준, 보류한 것과 까닭.',
    '',
    '기준:',
    ...CRITERIA_LINES,
    '',
    '사용자가 되살린 보고는 사용자가 그 거름에 동의하지 않은 것이다. 비슷한 보고를 같은 까닭으로 거르지 않는다.',
    '중요도 · 긴급은 근거에 맞게 다시 매긴다(importance · urgency). 근거를 확인하지 못했으면 올리지 말고 보류한다.',
    '합침은 끝나지 않은 피드백 · 보고 · 열린 PR에만 한다. 반영이 끝난 피드백에는 합치지 않는다(앱이 거절한다): 같은 문제가 남아 있으면 올리고 까닭에 그 키를 적는다.',
    '사용자가 이 대화에서 판정이 틀렸다고 하면 그 보고를 다시 확인하고 feedback_screen으로 다시 판정한다(이 대화의 판정만, 사용자가 받기 · 거절 · 복원하기 전까지).',
    '사용자가 이 대화에서 보고를 받자고 하면 feedback_accept로 그 보고들의 받기 카드를 연다. 받는 것은 사용자가 카드에서 누를 때뿐이다. 사용자가 말하기 전에는 열지 않는다.',
  ].join('\n')
}

/**
 * feedback_reports가 돌려주는 글: 검수자가 판단에 쓰는 것만 짧게. 기다리는 보고는 오래된 것부터 SCREEN_BATCH건만 싣고 남은 수를 적는다
 * (보내는 수에 한도가 없어 글이 도구 출력 한도를 넘지 않게). 보류한 보고는 보류한 때로 차례를 세어 새 보고의 앞을 막지 않는다.
 * prs = 앱 저장소의 열린 PR (null = 읽지 못함: 검수자에게 그렇다고 알린다).
 * chat = 읽는 검수 대화: 이 대화가 보류한 것은 싣지 않는다(다음 검수가 본다). 실으면 다시 읽을 때 끝나지 않는다
 */
export function queueText(o: { reports: Report[]; feedback: { key: string; text: string; done: boolean }[]; prs?: { number: number; title: string }[] | null; chat?: string }): string {
  const waiting = toScreen(o.reports)
  const heldHere = (r: Report) => !!o.chat && r.screen?.chat === o.chat
  const turn = (r: Report) => r.screen?.at ?? r.at
  const pending = waiting.filter((r) => !heldHere(r)).sort((a, b) => turn(a).localeCompare(turn(b)) || a.at.localeCompare(b.at))
  const shown = pending.slice(0, SCREEN_BATCH), left = pending.length - shown.length, held = waiting.length - pending.length
  const one = (r: Report) => {
    const { importance, urgency, type } = levelOf(r)
    return [
      `## ${r.id} · ${r.kind} · ${type} · 중요도 ${importance} · 긴급 ${urgency}${r.held ? ' · 지난 검수에서 보류' : ''}`,
      `무엇: ${r.what}`,
      '근거:', ...r.evidence.map((e, i) => `  ${i + 1}. [${e.kind}] ${e.text}`),
      ...(r.impact ? [`영향: ${r.impact}`] : []), ...(r.proposal ? [`제안: ${r.proposal}`] : []),
      ...(r.files?.length ? [`관련 파일: ${r.files.join(' · ')}`] : []), ...(r.target ? [`부위: ${r.target}`] : []),
      ...(r.held && r.screen ? [`보류 까닭: ${r.screen.reasons.join(' · ')}`] : []),
      `보낸 때: ${r.at} · 대화 ${r.chat}`,
    ].join('\n')
  }
  const restored = o.reports.filter((r) => r.restored).slice(0, 10)
  const rejected = o.reports.filter((r) => r.answers?.some((a) => a.answer === '거절')).slice(0, 10)
  const notes = o.reports.flatMap((r) => (r.answers ?? []).filter((a) => a.answer === '의견').map((a) => ({ r, a }))).slice(0, 10)
  const others = o.reports.filter((r) => r.state !== '대기').slice(0, 30)
  const fb = o.feedback.filter((f) => !f.done).slice(0, 40)
  return [
    `# 검수할 보고 ${pending.length}건${left ? ` 가운데 오래된 것부터 ${shown.length}건` : ''}`,
    ...(left ? [`${left}건이 더 기다린다. 아래 ${shown.length}건을 feedback_screen으로 판정한 뒤 feedback_reports를 다시 읽는다.`] : []),
    ...(held ? [`이 검수에서 보류한 ${held}건은 다음 검수가 본다.`] : []),
    ...(shown.length ? shown.map(one) : ['없음']),
    '',
    '# 기준',
    ...CRITERIA_LINES,
    '',
    '# 사용자가 되살린 것 (거름에 동의하지 않음: 비슷한 것을 같은 까닭으로 거르지 않는다)',
    ...(restored.length ? restored.map((r) => `- ${r.what} · 거른 까닭: ${r.screen?.reasons.join(' · ') || '-'}`) : ['없음']),
    '',
    '# 사용자가 거절한 것 (비슷한 것은 기준 4로 거른다. 무엇이 달라졌는지 적은 것은 새로 본다)',
    ...(rejected.length ? rejected.map((r) => `- ${r.what}${r.answers?.find((a) => a.answer === '거절')?.note ? ` · ${r.answers.find((a) => a.answer === '거절')!.note}` : ''}`) : ['없음']),
    '',
    '# 사용자의 의견',
    ...(notes.length ? notes.map(({ r, a }) => `- ${r.id} (${r.what}): ${a.note}`) : ['없음']),
    '',
    '# 이미 있는 보고 (겹침 확인: 합침의 into에 id)',
    ...(others.length ? others.map((r) => `- ${r.id} · ${r.state} · ${r.what}`) : ['없음']),
    '',
    '# 끝나지 않은 피드백 (겹침 확인: 합침의 into에 키)',
    ...(fb.length ? fb.map((f) => `- ${f.key}: ${f.text}`) : ['없음']),
    '',
    '# 열린 PR (겹침 확인: 이미 고치는 중이면 합침, into에 #번호)',
    ...(o.prs === undefined ? ['확인하지 않음'] : o.prs === null ? ['읽지 못함 (겹침은 위 목록으로만 본다)'] : o.prs.length ? o.prs.slice(0, 40).map((p) => `- #${p.number} ${p.title}`) : ['없음']),
  ].join('\n')
}

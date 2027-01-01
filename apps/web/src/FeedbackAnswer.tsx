import { useEffect, useState } from 'react'
import { api, type FeedbackItem } from './api'
import { ComposeBox } from './parts/Conversation'
import { asksUser, feedbackBucket, stateOf } from './feedbackBuckets'
import { approvableLines, centralUnconfirmed, confirmedInChat, isCentralAsk, partlyDone, waitingFor } from '@rw/core'
import { josa, t } from './i18n'
import { goWith } from './FeedbackMockups'
import { useFeedbackAuto, useFeedbackChat } from './FeedbackAgentLine'
import { approvePartName, passedFirst, restName } from './feedbackRowState'
import { REPLY, REPLY_MEANING } from './feedbackTags'
import { Icon } from './icons'
import { fillDraft } from './ChatComposer'
import { str } from './store'
import { keptDrafts } from './unsent'
import { MarkChips, type MarkKit } from './MarkChips'
import { marksSuffix } from './pictureMarks'
import { MoreMenu } from './parts/MoreMenu'
import { Segmented } from './parts/Segmented'
import { Button, IconButton } from './parts/Button'

// 피드백 항목에 답하는 부품 (11/8 처리와 대화 나누기, 시안 N7ik 3절): 지금 처리 카드의 승인 · 전후 그림, 대화 아래 입력란. 피드백 화면과 폰 내 차례가 함께 쓴다

/** 「통과한 n개 승인」이 하는 일 */
const PASSED_ONLY = t('통과한 조건만 승인합니다. 남은 조건은 이 피드백에 남습니다', 'Approve only the conditions that passed. The rest stay on this feedback')

/** 결과를 알린 답이나 묻는 답에 사용자가 답할 수 있는 때 (승인 · 중단으로 끝났거나 관리자 차례면 아니다) */
export const answerable = (e: FeedbackItem) => {
  const st = stateOf(e)
  return !!e.status && st !== '대기' && st !== '승인' && (asksUser(e) || st === '반영' || st === '답변' || st === '거절' || st === '나중에')
}

/**
 * 지금 처리 카드의 「승인」: 결과를 알린 답에만. 승인이 아닌 의견은 아래 입력란에서.
 * onOpinion이 있으면 옆에 「의견 남기기」(11/9 시안 N7ik 3절 승인): 접어 둔 대화를 펼치고 입력란으로 간다
 */
export function ApproveButton({ e, onOpinion, inline }: { e: FeedbackItem; onOpinion?(): void; inline?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 확인 전인 중앙 대화의 글은 승인하지 않는다 (12/1): 진행으로 확인하거나 중단으로 닫는다
  // 일부 반영도 승인하지 않는다 (12/23): 서버(feedbackVerdict.ts)가 거절한다. 이 버튼을 쓰는 모든 자리(지금 처리 카드 · 크게 보기 창 · 폰)를 여기 한 곳이 숨긴다
  if (asksUser(e) || !answerable(e) || centralUnconfirmed(e) || partlyDone(e)) return null
  // 대화에서 함께 끝낸 처리는 승인을 다시 묻지 않는다 (12/1): 마음이 바뀌면 「의견 남기기」로 반려 · 진행 · 논의 · 질문
  const closed = confirmedInChat(e)
  if (closed && (inline || !onOpinion)) return null
  const send = () => {
    setBusy(true)
    api.reviewFeedback(e.key, '승인', undefined, e.status?.handled_at).then(() => setError(null), (err: Error) => setError(err.message)).finally(() => setBusy(false))
  }
  const passed = passedFirst(e).length
  const first = passed > 0 && <Button data-ui="통과한 조건 승인" disabled={busy} title={PASSED_ONLY} onClick={() => { setBusy(true); api.approveFeedbackPart(e.key, e.status?.handled_at).then(() => setError(null), (err: Error) => setError(err.message)).finally(() => setBusy(false)) }}>{approvePartName(passed)}</Button>
  const approve = <Button primary={!inline} data-ui="처리 승인" disabled={busy} title={t('이 처리를 그대로 끝냅니다', 'Accept this handling as is')} onClick={send}>{t('승인', 'Approve')}</Button>
  // inline: 크게 본 창 옆 입력란 상자 안 아래 줄 왼쪽에 (보내기 ↑와 같은 줄, 11/23 피드백 "승인 버튼 위치가 이상해")
  if (inline) return <>{first}{approve}{error && <span className="error-text">{error}</span>}</>
  return (
    <div className="fbp-now-act">
      {error && <span className="error-text">{error}</span>}
      {onOpinion && <Button data-ui="의견 남기기" title={closed ? t('진행 · 질문 · 논의 · 재처리를 적습니다', 'Go ahead, ask, discuss or redo') : t('승인하기 전에 진행 · 질문 · 논의 · 재처리를 적습니다', 'Go ahead, ask, discuss or redo before approving')} onClick={onOpinion}>{t('의견 남기기', 'Leave a reply')}</Button>}
      {!closed && <>{first}{approve}</>}
    </div>
  )
}

/**
 * 주 버튼 하나 (primaryOf): 이대로 진행 · 확인 · 닫기. 보고서의 행동 줄과 크게 본 창의 위 줄이 함께 쓴다.
 * 승인은 결과를 알린 답에만 (확인 전인 중앙 대화의 글 · 대화에서 함께 끝낸 처리는 빼고, 12/1).
 * 일부 반영이면 버튼이 무엇에 하는지 수로 말한다 (12/26): 「통과한 2개 승인」은 그 조건만 승인하고, 「남은 1개 진행」은 나머지를 시킨다.
 * 「내가 확인」 조건만 남았는데 고침이 앱에 없으면 확인 · 닫기 옆에 「통과한 n개 승인」을 함께 둔다 (passedFirst, 12/28).
 * stale: 보던 판보다 새 판이 있으면 그 판을 보기 전에는 누르지 못한다. 화면이 아직 새 판을 모르면 서버가 거절한다 (보던 판의 시각을 함께 보낸다, 1/2).
 * mockup: 크게 본 시안의 이름. 진행에 그 이름을 적으므로 버튼에도 보인다 (1/2)
 * hold: 맡은 대화가 일하는 중이면 그 까닭 (goHold). 진행만 막는다: 확인 · 닫기와 통과한 조건 승인은 에이전트에게 일을 시키지 않는다 (12/26)
 */
export function JudgeButton({ e, verdict, stale, hold, mockup }: { e: FeedbackItem; verdict: '진행' | '승인' | null; stale?: boolean; hold?: string; mockup?: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!verdict || (verdict === '승인' && (!answerable(e) || centralUnconfirmed(e) || confirmedInChat(e)))) return null
  const run = (send: Promise<unknown>) => {
    setBusy(true)
    send.then(() => setError(null), (err: Error) => setError(err.message)).finally(() => setBusy(false))
  }
  const go = verdict === '진행'
  const picked = go ? mockup : undefined
  const send = () => run(api.reviewFeedback(e.key, verdict, picked && goWith(picked), e.status?.handled_at))
  const part = go ? partlyDone(e) : undefined
  const passed = (part ? approvableLines(e) : go ? [] : passedFirst(e)).length
  const old = stale ? t('새 판을 먼저 보세요', 'See the new version first') : undefined
  return <>
    {error && <span className="error-text">{error}</span>}
    {passed > 0 && <Button type="button" data-ui="통과한 조건 승인" disabled={busy || stale} title={old ?? PASSED_ONLY}
      onClick={() => run(api.approveFeedbackPart(e.key, e.status?.handled_at))}>{approvePartName(passed)}</Button>}
    <Button type="button" primary data-ui={go ? '이대로 진행' : '처리 승인'} disabled={busy || stale || (go && !!hold)} onClick={send}
      title={old ?? (go ? hold ?? (picked ? goWith(picked) : t('이 보고서대로 만들게 합니다', 'Have it built as this report says')) : t('이 처리를 그대로 끝냅니다', 'Accept this handling as is'))}>{part ? restName(part.total - part.met) : picked ? <span>{t('', 'Go ahead with ')}<span className="fbp-go-name">{picked}</span>{t(`${josa(picked, '로')} 진행`, '')}</span> : go ? t('이대로 진행', 'Go ahead') : t('확인 · 닫기', 'Confirm · close')}</Button>
  </>
}

/**
 * 아래 입력란 (10/8 시안 · 11/8 시안 N7ik 3절): 승인이 아닌 의견은 여기서 종류를 고르고 글을 적어 보낸다. 의견은 주고받은 대화에 남는다.
 * 의견 종류는 상자 위, 상자는 에이전트 대화의 작은 입력란이고 보내기는 상자 안 오른쪽 아래 둥근 ↑(⌘↵) (11/30 사용자 결정 안 A).
 * - 결과를 알린 답(반영 · 답변 · 거절 · 나중에): 진행 · 질문 · 논의 · 반려. 승인은 위 지금 처리 카드에.
 * - 결정을 묻는 답(확인 필요 · 동의 · 물음이 붙은 보류 · 답변): 진행 · 질문 · 논의 · 중단.
 * 순서는 받아들이는 쪽에서 거부하는 쪽으로 (11/9 09:22 코멘트).
 * - 끝났거나 관리자 차례가 아니면 질문만.
 * 질문(자료 값 코멘트) · 반려 · 논의는 글이 있어야 보낸다. 진행 · 중단은 글 없이도 보내고, 글이 있으면 함께 적힌다.
 * 질문은 처리를 그대로 두고 묻는다(관리자가 답만 한다). 반려 · 진행 · 논의는 다시 처리하게 돌려보낸다(논의는 고치지 않고 시안 · 물음으로). 중단은 그대로 끝낸다.
 * approve: 크게 본 전후 그림 옆에서는 「승인」을 대화와 의견 종류 사이에 따로 두지 않고 상자 아래 줄 왼쪽, 보내기 ↑와 같은 줄에 둔다 (11/23).
 * prefix: 크게 본 전후 그림 옆에서 쓰면 "후 그림:"처럼 무엇을 보고 적었는지 글 앞에 붙인다 (FeedbackViewer.tsx). 적던 글은 아래 입력란과 따로 남는다
 */
type Opinion = '코멘트' | '반려' | '진행' | '중단' | '논의'
const NEEDS_TEXT: Opinion[] = ['반려', '논의', '코멘트']
/** 이 항목에 고를 수 있는 의견 종류 (까닭은 아래 Compose) */
const kinds = (e: FeedbackItem): Opinion[] => !answerable(e) ? ['코멘트'] : isCentralAsk(e.status) && !e.review ? ['진행', '논의', '중단'] : asksUser(e) || centralUnconfirmed(e) ? ['진행', '코멘트', '논의', '중단'] : ['진행', '코멘트', '논의', '반려']
/** 다른 PR을 기다리는 동안에는 「진행」을 두지 않는다 (명세 145): 진행해도 그 PR은 나아가지 않는다 */
const opinions = (e: FeedbackItem): Opinion[] => waitingFor(e) ? kinds(e).filter((k) => k !== '진행') : kinds(e)
/** 폰 카드의 「질문」 단추가 고를 종류. 질문을 받지 않는 항목(중앙 대화가 남긴 글)은 논의 (12/22) */
export const askOpinion = (e: FeedbackItem): Opinion => opinions(e).includes('코멘트') ? '코멘트' : '논의'
/** 보내지 않은 답: 항목의 열쇠, 크게 본 그림 옆에서 적은 것은 열쇠 다음 줄에 무엇을 보고 적었는지 */
export const unsentAnswers = keptDrafts('answer', str)
/**
 * 답 입력란이 맡은 대화의 입력란으로 바뀔 때 적던 답을 그 대화로 옮긴다 (12/23): 두면 보이는 입력란이 없어 글을 잃은 것처럼 된다.
 * pictures: 크게 본 그림 옆에서 적던 글을, 무엇을 보고 적었는지(prefix)를 앞에 붙여. 아니면 보고서 아래에서 적던 글
 */
export function moveUnsent(key: string, chat: string, pictures = false): void {
  for (const [k, v] of [...unsentAnswers]) {
    const prefix = k.startsWith(`${key}\n`) ? k.slice(key.length + 1) : undefined
    if (pictures ? prefix === undefined : k !== key) continue
    unsentAnswers.delete(k)
    fillDraft(chat, prefix ? `${prefix} ${v}` : v)
  }
}
/** 피드백 화면 입력란의 작은 고르기 (12/2 시안 3절): 줄마다 이름 + 한 줄 설명. 저장 값 반려는 「재처리」로 보인다 */
const PILL_NAME: Record<Opinion, string> = { 진행: t('진행', 'Proceed'), 코멘트: t('질문', 'Ask'), 논의: t('논의', 'Discuss'), 반려: t('재처리', 'Redo'), 중단: t('중단', 'Stop') }
const PILL_DESC: Record<Opinion, string> = {
  진행: t('이어서 더 하기', 'go on with more'), 코멘트: t('궁금한 것 묻기 · 처리는 그대로', 'just ask, nothing changes'),
  논의: t('고치기 전에 시안 · 물음', 'mockup or question before any change'), 반려: t('결과가 틀렸다', 'the result is wrong'), 중단: t('여기서 멈추기', 'stop here'),
}
/** 입력란 자리의 「기다리는 중 · 까닭」 (12/28). unhanded = 자동 처리를 꺼 두었고 맡은 대화도 일하지 않는다: 사용자가 맡겨야 답이 온다 */
export const waitingText = (unhanded: boolean, agent: boolean): string => unhanded
  ? t('기다리는 중 · 에이전트에게 맡기면 답합니다.', 'Waiting: the agent answers after you hand this off.')
  : agent ? t('기다리는 중 · 에이전트의 차례가 끝나면 답합니다.', 'Waiting: the agent answers when its turn ends.')
    : t('기다리는 중 · 관리자가 읽으면 답합니다.', 'Waiting: the maintainer answers after reading this.')
/** pill: 피드백 화면의 한 줄 입력란. 종류 고르기는 상자 안 왼쪽 아래 작은 알약(위로 열리는 메뉴), 아니면(크게 보기 · 폰) 상자 위 세그먼트 */
/** marks: 크게 본 그림 옆이면 그림에 모은 댓글 (칩은 글 칸 위, 보낼 때 위치와 말을 글 끝에, PictureChat.tsx) */
/** start: 처음 골라 둘 의견 종류. 폰 카드의 「질문」으로 열면 「진행」이 골라져 있어, 물은 글이 진행으로 갔다 (12/22) */
/** 자동 처리를 켰으면 종류를 고르지 않는다 (12/23): 글은 맡은 대화로 바로 가고 에이전트가 말뜻을 읽는다. 진행은 「이대로 진행」으로 */
/** base: 사용자가 보고 있는 판의 처리 시각. 새 판이 왔는데 아직 보던 판을 보이는 보고서는 e의 것과 다르다 (1/2) */
export function Compose({ e, base = e.status?.handled_at, focus, start, prefix, approve, pill, marks }: { e: FeedbackItem; base?: string; focus?: boolean; start?: Opinion; prefix?: string; approve?: boolean; pill?: boolean; marks?: MarkKit }) {
  // 적던 답은 다른 항목 · 다른 화면을 보고 와도 남는다 (보내면 지움, 앱을 다시 열면 없음)
  const draft = prefix ? `${e.key}\n${prefix}` : e.key
  const [text, setText] = useState(() => unsentAnswers.get(draft) ?? '')
  useEffect(() => { if (text) unsentAnswers.set(draft, text); else unsentAnswers.delete(draft) }, [draft, text])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<Opinion | null>(start ?? null)
  // 중앙 대화가 남긴 글의 확인 물음(11/30)에는 진행 · 논의 · 중단만: 확인 전 코멘트는 답할 관리자가 없다 (규약 6절).
  // 확인 전에는 논의 뒤에도 반려 대신 중단 (12/1): 서버가 반려 · 승인을 받지 않으므로, 어떤 답이 적혀 있든 닫을 길을 둔다
  const { on: talks, off } = useFeedbackAuto(e), { live } = useFeedbackChat(e)
  const choices: Opinion[] = talks ? ['코멘트'] : opinions(e)
  // 결정을 묻는 답은 「진행」이 골라진 채로 시작해 그대로 보내면 된다 (11/8 20:41 시안 코멘트). 나머지는 질문
  const choice = picked && choices.includes(picked) ? picked : choices.includes('진행') && asksUser(e) ? '진행' : '코멘트'
  const marked = !!marks?.marks.length
  const canSend = !NEEDS_TEXT.includes(choice) || !!text.trim() || marked
  const send = () => {
    if (busy || !canSend) return
    setBusy(true)
    // 보내는 글은 남겨 두지 않는다: 답을 받기 전에 대화가 열려도 보낸 글이 그 입력란에 다시 들어가지 않게 (moveUnsent). 실패하면 되돌린다
    unsentAnswers.delete(draft)
    const said = prefix && (text.trim() || marked) ? `${prefix} ${text.trim()}` : text
    const body = `${said}${marksSuffix(marks?.marks ?? [])}`.trim()
    ;(choice === '코멘트' ? api.commentFeedback(e.key, body) : api.reviewFeedback(e.key, choice, body, base))
      .then(() => { setText(''); setPicked(null); setError(null); marks?.clear() }, (err: Error) => { if (text) unsentAnswers.set(draft, text); setError(err.message) }).finally(() => setBusy(false))
  }
  // 관리자 차례(처리 전 · 코멘트에 답하기 전 · 다시 처리하기 전)에는 입력란을 두지 않는다 (10/10 13:02)
  const hint = talks ? t('이어서 말하기', 'Keep talking') : NEEDS_TEXT.includes(choice) ? `${REPLY_MEANING[choice]}: ${t('적어 주세요', 'write it here')}` : `${REPLY_MEANING[choice]} · ${t('덧붙일 말 (선택)', 'anything to add (optional)')}`
  const pick = choices.length > 1 && pill && (
    <MoreMenu pop up align="start" ui="의견 종류" tip={t('의견 종류', 'Kind of reply')} chip={{ label: PILL_NAME[choice], className: 'small' }}
      items={choices.map((c) => ({ label: PILL_NAME[c], desc: PILL_DESC[c], checked: c === choice, radio: { group: t('의견 종류', 'Kind of reply') }, onClick: () => setPicked(c) }))} />
  )
  return (
    <ComposeBox value={text} onChange={setText} placeholder={pill && !talks ? t(`${PILL_NAME[choice]} · ${NEEDS_TEXT.includes(choice) ? '적어 주세요' : '덧붙일 말 (선택)'}`, `${PILL_NAME[choice]} · ${NEEDS_TEXT.includes(choice) ? 'write it here' : 'anything to add (optional)'}`) : hint}
      error={error} focus={focus} chips={<MarkChips kit={marks} />}
      start={pick || (approve && <ApproveButton e={e} inline />)}
      send={{ onSend: send, disabled: busy || !canSend, tip: canSend ? undefined : t('글을 적어야 보낼 수 있습니다', 'Write a reply to send') }}
      waiting={feedbackBucket(e) === '대기' ? waitingText(off && !live, !!pill || talks || live) : undefined}
      lead={!pill && choices.length > 1 && (
        <Segmented className="fbp-opinion" role="radiogroup" data-ui="의견 종류" aria-label={t('의견 종류', 'Kind of reply')}>
          {choices.map((c) => <button key={c} type="button" role="radio" aria-checked={c === choice} className={c === choice ? 'on' : ''} title={REPLY_MEANING[c]} onClick={() => setPicked(c)}>{REPLY[c]}</button>)}
        </Segmented>
      )} />
  )
}

/**
 * 에이전트가 맡아 처리 중인 항목 (11/9 사용자 "맡은 스레드를 잃어버리면 맡음만 남을 수 있어"): 누가 언제 맡았고 언제 저절로 풀리는지,
 * 그리고 기다리지 않고 바로 푸는 ×. 풀면 다음 처리(정기 작업 · 대화 · 바로 맡기기)가 다시 맡을 수 있다
 */
export function ClaimLine({ e }: { e: FeedbackItem }) {
  const [error, setError] = useState('')
  if (!e.claim) return null
  const hm = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
  const release = () => void api.releaseFeedbackClaim(e.key).catch((err: Error) => setError(err.message))
  return (
    <div className="fbp-agent fbp-claim" data-ui="맡음">
      <span className="muted">{t(`${e.claim.machine}가 ${hm(e.claim.at)}에 맡아 처리 중 · ${hm(e.claim.until)}에 자동으로 풀림`, `${e.claim.machine} took this at ${hm(e.claim.at)} · released automatically at ${hm(e.claim.until)}`)}</span>
      <IconButton type="button" sm data-ui="맡음 풀기" data-tip={t('맡음 풀기: 다른 곳이 다시 맡을 수 있게 합니다', 'Release: let another agent take it')} aria-label={t('맡음 풀기', 'Release')} onClick={release}>{Icon.x}</IconButton>
      {error && <span className="error-text fbp-agent-error" role="alert">{error}</span>}
    </div>
  )
}

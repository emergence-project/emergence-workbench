// 토론 (11/20 사용자 결정, 12/29 명세 168로 사회자가 조율): 중앙과 따로 연 대화.
// 머리 아래 단계 띠(각자 답 · 사회자가 물음 1/2 · 정리), 답마다 「답 A」 · 판정 · 입장 바꿈, 사회자의 물음과 까닭,
// 오른쪽 칸의 토론 설정(사회자가 묻는 차례 · 참가자와 사회자의 모델 · 생각), 머리의 「토론 끝내기」, 부른 대화의 한 줄.
// 12/29 전에 끝낸 토론은 그때의 네 단계(각자 답 · 서로 비판 · 고친 답 · 정리) 모습 그대로 보인다
// 12/29 명세 168: 중앙이 아닌 대화에서도 연다. 그 대화에서 가져온 글을 첫 물음 아래에 보이고, 끝낸 결론은 「넘기기」로 입력란에 넣는다
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { roomName } from '@rw/core'
import type { DebateSeat, DebateStage } from '@rw/core/contract/agentChats'
import { agentChatsApi, type AgentKind, type Chat, type ChatEffort, type ChatItem, type ModelChoice } from './api'
import { AGENT_KINDS, effortsOf, familyOf, modelFamilies, pickFamily, useAgentKinds, useModels } from './AgentPick'
import { isClaude, isCustomAgent } from './agentKind'
import { EFFORT_NAME, effortLabel } from './ModelPick'
import { Seg, TallyChip, tallyText, V_NAME, Who, type ComposerRoom } from './CentralRoom'
import { Icon } from './icons'
import { t } from './i18n'
import { MemberError } from './MemberError'
import { MemoText } from './memo'
import { qk } from './queries'
import { go } from './router'
import { Select } from './parts/Select'
import { Button, IconButton, TextButton } from './parts/Button'
import { Tag } from './parts/Tag'

/** 띠에 보이는 단계. 계약의 rounds가 남은 토론은 12/29 전에 네 단계로 돈 것이다 (값을 가져오면 화면 번들에 zod가 들어가 여기에 적는다) */
export const debateSteps = (d: NonNullable<Chat['debate']>): DebateStage[] => (d.rounds === undefined ? ['answer', 'ask', 'sum'] : ['answer', 'critique', 'revise', 'sum'])
/** 사회자가 묻는 차례의 한도: 계약의 DEBATE_ASKS · DEBATE_ASKS_MAX */
const ASKS = 2, ASKS_PICK = [0, 1, 2, 3, 4]
/** 사회자가 묻는 중과 참가자가 그 물음에 답하는 중은 띠에서 한 단계다 */
export const debateStep = (d: NonNullable<Chat['debate']>) => (d.step === 'reply' ? 'ask' : d.step)
export const STAGE_NAME: Record<DebateStage, string> = { answer: t('각자 답', 'Answer alone'), critique: t('서로 비판', 'Critique'), revise: t('고친 답', 'Revise'), ask: t('사회자의 물음', 'Moderator asks'), reply: t('물음의 답', 'Reply'), sum: t('정리', 'Sum up') }
const STAGE_TIP: Record<DebateStage, string> = {
  answer: t('서로의 답을 보지 않고 동시에 답합니다', 'Everyone answers at once without seeing the others'),
  critique: t('이름을 가리고(답 A · 답 B) 서로의 답에서 틀린 곳을 짚습니다. 모두 같은 판정이면 건너뜁니다', 'With names hidden (answer A, B), each points out errors in the others. Skipped when all agree'),
  revise: t('비판을 읽고 답을 고칩니다. 입장을 바꾸려면 「새 근거:」를 적어야 합니다', 'Each revises after reading the critiques. Changing a position needs a "New reason:" line'),
  ask: t('사회자가 이름을 가린 답을 읽고 누구에게 무엇을 물을지 정합니다. 더 물을 것이 없으면 바로 정리합니다', 'The moderator reads the answers with names hidden and decides whom to ask what. With nothing left to ask it goes straight to the summary'),
  reply: t('사회자의 물음에 답합니다. 판정을 바꾸려면 「새 근거:」를 적어야 합니다', 'Replies to the moderator. Changing a verdict needs a "New reason:" line'),
  sum: t('사회자가 투표하지 않고, 이름을 가린 답으로 세 줄을 씁니다', 'The moderator does not vote; it writes three lines from the answers with names hidden'),
}

/** 머리 아래 단계 띠: 지금 단계 · 지난 단계 ✓, 참가자와 정리 */
export function DebateStrip({ chat }: { chat: Chat }) {
  const d = chat.debate
  if (!d) return null
  const steps = debateSteps(d), now = debateStep(d), at = now === 'done' ? steps.length : steps.indexOf(now), old = d.rounds !== undefined
  const ran = (s: DebateStage) => chat.items.some((x) => x.kind === 'member' && x.stage === s)
  return (
    <div className="room-strip debate-strip" data-ui="토론 단계">
      {steps.map((s, i) => {
        // 끝난 토론에서 돌지 않은 단계는 ✓를 그리지 않는다: 비판 · 고친 답은 건너뜀, 멈추거나 답이 없어 정리가 없으면 정리도 (11/21)
        const skipped = d.step === 'done' && !ran(s), max = Math.max(d.round, d.asks ?? ASKS)
        return <span key={s} className={`debate-step${i === at ? ' on' : ''}${i < at && !skipped ? ' done' : ''}`} data-tip={STAGE_TIP[s]}>
          {i < at && !skipped ? Icon.check : <b>{i + 1}</b>}{s === 'ask' ? t('사회자가 물음', 'Moderator asks') : STAGE_NAME[s]}{skipped && (s === 'critique' || s === 'ask') ? <span className="muted"> · {t('건너뜀', 'skipped')}</span> : s === 'ask' && i <= at && <span className="muted"> {d.round}/{max}</span>}
        </span>
      })}
      <span className="sp" />
      <span className="muted">{t('참가', 'With')}</span>{d.seats.map((s) => <Who key={s.agent} agent={s.agent} />)}
      <span className="muted">· {old ? t('정리', 'Sum') : t('사회', 'Moderator')}</span><Who agent={d.judge.agent} />
      {!old && sameCompany(d) && <SameCompany />}
    </div>
  )
}

/** 사회자와 같은 회사의 모델이 참가하는가. 회사는 고른 모델의 이름으로 보고, 알 수 없으면 에이전트로 본다 (명세 168) */
const MAKERS: [RegExp, string][] = [[/claude|opus|sonnet|haiku|fable/i, 'anthropic'], [/gpt|codex|(^|[^a-z])o\d/i, 'openai'], [/gemini|gemma/i, 'google']]
const makerOf = (s: DebateSeat): string => MAKERS.find(([re]) => s.model && re.test(s.model))?.[1] ?? MAKERS.find(([re]) => re.test(s.agent))?.[1] ?? (/antigravity/i.test(s.agent) ? 'google' : s.agent)
export const sameCompany = (d: { seats: DebateSeat[]; judge: DebateSeat }): boolean => d.seats.some((s) => makerOf(s) === makerOf(d.judge))
const SameCompany = ({ className = '' }: { className?: string }) => <span className={`debate-same ${className}`} data-ui="사회자와 같은 회사" data-tip={t('같은 회사의 모델은 비슷한 답을 더 좋게 볼 수 있습니다. 막지는 않습니다', 'A model may favor answers like its own. This is only a notice')}>{t('사회자와 같은 회사의 모델이 참가함', 'A model from the moderator\'s company takes part')}</span>

/** 토론의 답 하나: 단계 · 답 A · 판정 · 입장 바꿈(근거 없는 바꿈). 정리는 판정 모음 칩 */
export function DebateMember({ it }: { it: Extract<ChatItem, { kind: 'member' }> }) {
  const stage = it.stage!
  // 사회자가 더 묻지 않고 정리로 넘어간 까닭은 카드로 두지 않고 한 줄로 보인다
  const stop = stage === 'ask' ? stoppedWhy(it.text) : undefined
  if (stop) return <li className="ac-note debate-stop" data-ui="정리로 넘어감" title={new Date(it.at).toLocaleString()}><span className="muted">{t('사회자가 더 묻지 않고 정리함', 'The moderator asked no more')} · {stop}</span></li>
  const tally = it.votes && it.votes.length >= 2 ? tallyText(it.votes) : undefined
  const body = it.text ? <MemoText text={it.text} /> : it.error ? <MemberError agent={it.by} error={it.error} /> : <span className="muted">{stage === 'ask' ? t('물을 것을 정하는 중…', 'Deciding what to ask…') : t('답하는 중…', 'Answering…')}</span>
  return (
    <li className={`room-member debate-member ${stage}`} data-ui="토론 답" title={new Date(it.at).toLocaleString()}>
      <div className="room-member-h">
        <span className="debate-stage">{stageName(stage, it.round)}</span>
        <Who agent={it.by} />{it.label && <span className="debate-label">{t(`답 ${it.label}`, `Answer ${it.label}`)}</span>}
        {stage === 'ask' && it.bare && <span className="muted">{t('정해진 꼴이 아니어서 바로 정리함', 'Not in the set form, so it went to the summary')}</span>}
        {it.prev && it.verdict && <span className="verdict-stance" data-ui="입장 바꿈">{t(`입장 바꿈 · ${V_NAME[it.prev]} → ${V_NAME[it.verdict]}`, `Changed · ${V_NAME[it.prev]} → ${V_NAME[it.verdict]}`)}{it.bare && <span data-ui="근거 없는 바꿈" data-tip={t('「새 근거:」 없이 판정을 바꿨습니다', 'Changed the verdict without a "New reason:" line')}> · {t('근거 없음', 'no reason')}</span>}</span>}
        {it.verdict && <Tag className="verdict-tag" data-ui="판정">{t('판정', 'Verdict')} · {V_NAME[it.verdict]}</Tag>}
        {tally && <TallyChip split={tally.split} data-ui="판정 모음">{tally.text}{it.changed ? t(` · 바꿈 ${it.changed}`, ` · ${it.changed} changed`) : ''}</TallyChip>}
      </div>
      {body}
    </li>
  )
}

/** 단계 이름과 차례: 「사회자의 물음 1」 · 「물음 1의 답」 */
export const stageName = (s: DebateStage, round?: number): string => (s === 'reply' && round ? t(`물음 ${round}의 답`, `Reply to question ${round}`) : `${STAGE_NAME[s]}${round && s !== 'answer' && s !== 'sum' ? ` ${round}` : ''}`)
/** 사회자가 「정리」로 답했으면 그 까닭 한 줄. 물었거나 꼴이 틀렸으면 undefined */
export function stoppedWhy(text?: string): string | undefined {
  const lines = (text ?? '').split('\n').map((l) => l.replace(/^[\s*_>#•`-]+|[\s*_`]+$/g, ''))
  if (!lines.some((l) => /^(정리|sum up)[\s*_`]*([:：.。—-].*)?$/i.test(l)) || lines.some((l) => /^(답\s*[A-D]\s*에게|to answer [A-D])/i.test(l))) return undefined
  return lines.map((l) => /^(?:까닭|why)[\s*_`]*[:：][\s*_`]*(.+)$/i.exec(l)?.[1]).find(Boolean)
}

/** 가져온 글의 칸 이름: 서버는 에이전트가 읽을 영어로 적는다 (agentPrompts.ts workLines). 대화 이름은 접은 줄에 있어 뺀다 */
const BROUGHT: [RegExp, () => string][] = [
  [/^First request: ?/, () => t('첫 요청', 'First request')], [/^Latest request: ?/, () => t('마지막 요청', 'Latest request')],
  [/^Changes \(old → new excerpts\):/, () => t('변경사항', 'Changes')], [/^No file changes in this conversation\./, () => ''], [/^Conversation: .*/, () => ''], [/^[^\n:]{1,60}'s latest answer: ?/, () => t('마지막 답', 'Latest answer')],
]
export function broughtParts(text: string): { name: string; body: string; code: boolean }[] {
  const parts: { name: string; body: string; code: boolean }[] = []
  let next = 0 // 칸은 정해진 차례로 온다: 글 안의 같은 말을 새 칸으로 보지 않는다
  const order = [4, 0, 1, 2, 3, 5]
  for (const line of text.split('\n')) {
    const at = order.findIndex((k, i) => i >= next && BROUGHT[k]![0].test(line)), hit = at < 0 ? undefined : BROUGHT[order[at]!]
    if (hit) { next = at + 1; parts.push({ name: hit[1](), body: line.replace(hit[0], ''), code: order[at] === 2 }) }
    else if (parts.length) parts.at(-1)!.body += `\n${line}`
    else parts.push({ name: '', body: line, code: false })
  }
  return parts.map((p) => ({ ...p, body: p.body.trim() })).filter((p) => p.body)
}

/** 부른 대화에서 가져온 글: 토론의 첫 물음 아래에 접어 둔다 */
export function DebateBrought({ chat, it }: { chat: Chat; it: ChatItem }) {
  const text = chat.debate?.brought
  if (!text || it.at !== chat.created) return null // 첫 물음의 때 = 토론을 연 때. 앞줄이 잘려도 뒤 물음에 붙지 않는다
  return (
    <li className="ac-note debate-brought" data-ui="토론에 가져온 글">
      <details><summary className="muted">{t(`「${chat.debate!.from?.title ?? ''}」에서 가져온 글 · 요청 · 변경사항 · 마지막 답`, `Brought from "${chat.debate!.from?.title ?? ''}": requests, changes, latest answer`)}</summary>
        <div className="ac-well">{broughtParts(text).map((p, i) => <section key={i}>{p.name && <div className="muted ac-well-label">{p.name}</div>}{p.code ? <pre className="ac-ask-sum">{p.body}</pre> : <MemoText text={p.body} />}</section>)}</div>
      </details>
    </li>
  )
}

/** 「넘기기」로 입력란에 넣는 글 */
export const passDebate = (q: string, sum: string) => t(`토론의 결론입니다. 맞는 것은 따르고, 아니면 왜 아닌지 알려 줘.\n\n물음: ${q}\n\n${sum}`, `This is the conclusion of a debate. Follow what is right, and tell me why for anything you disagree with.\n\nQuestion: ${q}\n\n${sum}`)

/** 부른 대화의 토론 한 줄: 물음 · 결과 · 넘기기 · 열기. 중앙이 아니면 사용자가 쓴 말(said)이 앞에 보인다: 그 대화의 에이전트에게는 가지 않은 말이다 */
export function DebateLine({ it, onPass }: { it: Extract<ChatItem, { kind: 'debate' }>; onPass?(text: string): void }) {
  const tally = it.votes?.length ? tallyText(it.votes) : undefined
  // 멈추거나 답이 없어 정리가 없는 토론을 「정리됨」이라 하지 않는다 (결론 줄과 판정이 정리의 표시다)
  const state = it.state === 'running' ? t('도는 중', 'Running') : it.state === 'ended' ? t('끝냄', 'Ended') : it.line ? t('정리됨 · 끝내기 전', 'Summed up · not ended') : t('멈춤 · 정리 없음', 'Stopped · no summary')
  const { sum } = it
  return <>
    {it.said && <li className="ac-me" data-ui="토론을 연 말" title={new Date(it.at).toLocaleString()}><MemoText text={it.said} /></li>}
    <li className="ac-note debate-line" data-ui="토론 줄" title={new Date(it.at).toLocaleString()}>
      <span className="debate-tag">{t('토론', 'Debate')}</span>
      <span className="debate-q" title={it.q}>{it.q}{it.line && <span className="muted"> — {it.line}</span>}</span>
      {tally && <TallyChip split={tally.split}>{tally.text}{it.changed ? t(` · 바꿈 ${it.changed}`, ` · ${it.changed} changed`) : ''}</TallyChip>}
      <span className="muted debate-state">{state}</span>
      {it.state === 'ended' && sum && onPass && <TextButton sm data-ui="토론 결론 넘기기" data-tip={t('결론을 입력란에 넣습니다. 보내기 전에는 이 대화의 에이전트가 보지 않습니다', 'Puts the conclusion into the input. The agent here does not see it until you send it')} onClick={() => onPass(passDebate(it.q, sum))}>{t('넘기기', 'Pass on')}</TextButton>}
      <TextButton sm data-ui="토론 열기" onClick={() => go({ page: 'agent', id: it.chat })}>{t('열기 ›', 'Open ›')}</TextButton>
    </li>
  </>
}

function useDebateChange(id: string, onError: (m: string) => void) {
  const client = useQueryClient()
  return async (run: () => Promise<Chat>) => {
    try { client.setQueryData(qk.agentChat(id), await run()); void client.invalidateQueries({ queryKey: qk.agentChatLists }) } catch (e) { onError(e instanceof Error ? e.message : String(e)) }
  }
}

/** 머리의 「토론 끝내기」: 기록에 한 줄 · 부른 대화에 결론 · 보관함 */
export function DebateEnd({ chat, onError }: { chat: Chat; onError(m: string): void }) {
  const change = useDebateChange(chat.id, onError)
  if (!chat.debate || chat.debate.ended || chat.state === 'running') return null
  return <Button sm data-ui="토론 끝내기" data-tip={t('토론 기록에 한 줄 남기고, 부른 대화에 결론을 적고, 이 대화를 보관함에 넣습니다', 'Logs one line, writes the conclusion in the conversation that opened it and archives this one')}
    onClick={() => void change(() => agentChatsApi.debateEnd(chat.id))}>{t('토론 끝내기', 'End debate')}</Button>
}

/** 생각 깊이 값 (계약의 CHAT_EFFORTS와 같은 차례) */
const EFFORT_KEYS: ChatEffort[] = ['low', 'medium', 'high', 'xhigh', 'max']
const effortName = (x: string) => { const k = EFFORT_KEYS.find((y) => y === x); return k ? EFFORT_NAME[k] : effortLabel(x) }

/**
 * 모델에 노력을 붙인 값(예: x/high)으로만 고르는 에이전트인가 (12/29): Claude와 Codex는 노력을 따로 받지만,
 * 그 밖(Gemini · 더한 에이전트)은 목록에 있는 값 그대로가 아니면 모델을 적용하지 못한다
 */
const joined = (agent: AgentKind) => !isClaude(agent) && agent !== 'codex'
/** 자리에서 모델 묶음(base)을 고른 값. 노력이 붙는 에이전트는 목록의 값 그대로, 나머지는 묶음과 노력을 따로 */
export function seatModel(seat: DebateSeat, base: string, list: ModelChoice[]): DebateSeat {
  const { model: was, effort, ...rest } = seat
  const f = base ? modelFamilies(list).find((x) => x.base === base) : undefined
  if (!joined(seat.agent)) return { ...rest, ...(base && { model: base }), ...(effort && { effort }) }
  return f ? { ...rest, model: pickFamily(f, was ? familyOf(was, list).suffix : '') } : rest
}

/** 자리 한 줄: 에이전트 · 모델 · 생각 (× 빼기) */
function SeatRow({ seat, role, onPick, onRemove, disabled }: { seat: DebateSeat; role?: string; onPick(s: DebateSeat): void; onRemove?(): void; disabled?: string }) {
  const list = useModels(seat.agent)
  const fams = modelFamilies(list).filter((f) => f.base !== 'default')
  const one = joined(seat.agent), at = seat.model ? familyOf(seat.model, list) : undefined
  const fam = one ? at?.family : fams.find((f) => f.base === seat.model)
  // 전에 노력 없이 저장한 모델은 적용되지 않는다: 고른 것처럼 보이지 않고 다시 고르게 한다
  const stale = one && !!fam?.variants.length && !at?.suffix && !list.some((m) => m.value === seat.model)
  const efforts: string[] = isClaude(seat.agent) ? effortsOf(seat.model ?? 'default', list) : one ? (stale ? [] : fam?.variants.map((v) => v.suffix) ?? []) : (fam ?? fams[0])?.variants.map((v) => v.suffix) ?? []
  const pickEffort = (x: string) => {
    if (one) { const v = fam?.variants.find((y) => y.suffix === x); if (v) onPick({ ...seat, model: v.value }); return }
    const { effort: _e, ...rest } = seat
    onPick(x ? { ...rest, effort: EFFORT_KEYS.find((k) => k === x) } : rest)
  }
  return (
    <div className="debate-seat" data-ui="토론 자리" data-ui-item={roomName(seat.agent)}>
      <Who agent={seat.agent} />{role && <span className="muted">{role}</span>}
      <Select mini aria-label={t('모델', 'Model')} data-ui="토론 모델" value={stale ? '?' : one ? fam?.base ?? seat.model ?? '' : seat.model ?? ''} onChange={(e) => onPick(seatModel(seat, e.target.value, list))}>
        <option value="">{t('기본 모델', 'Default model')}</option>
        {seat.model && !fam && <option value={seat.model}>{seat.model}</option>}
        {stale && <option value="?" disabled>{t(`${fam!.name} · 다시 고르기`, `${fam!.name} · pick again`)}</option>}
        {fams.map((f) => <option key={f.base} value={f.base}>{f.name}</option>)}
      </Select>
      {efforts.length > 0 ? <Select mini aria-label={t('노력', 'Effort')} data-ui="토론 생각" value={one ? at?.suffix ?? '' : seat.effort ?? ''} onChange={(e) => pickEffort(e.target.value)}>
        {!one && <option value="">{t('노력 기본', 'Default effort')}</option>}
        {efforts.map((x) => <option key={x} value={x}>{effortName(x)}</option>)}
      </Select> : <span />}
      {onRemove ? <IconButton sm data-ui="토론 참가자 빼기" aria-label={t('참가자 제거', 'Remove participant')} data-tip={disabled ?? t('참가자 제거', 'Remove participant')} disabled={!!disabled} onClick={onRemove}>{Icon.x}</IconButton> : <span />}
    </div>
  )
}

/** 오른쪽 칸의 토론 설정. 고른 값은 다음 토론의 기본이 된다 */
/** 토론 대화 「이 대화」 칸의 참가와 토론 설정 (11/30 「구조 통일」: 예전에는 토론 대화의 한 칸 전체) */
export function DebatePanel({ chat }: { chat: Chat }) {
  const [fail, setFail] = useState<string | null>(null)
  const change = useDebateChange(chat.id, setFail)
  // 사용자가 더한 에이전트(x-이름)도 참가자로: /토론 @이름으로 열 때와 같게
  const kinds = useAgentKinds()
  const d = chat.debate
  if (!d) return null
  const running = chat.state === 'running' ? t('토론이 도는 중에는 참가자를 바꾸지 않습니다', 'Participants do not change while the debate runs') : undefined
  const seats = (s: DebateSeat[]) => void change(() => agentChatsApi.debateSettings(chat.id, { seats: s }))
  const free = [...AGENT_KINDS, ...(kinds ?? []).map((k) => k.id).filter(isCustomAgent)].filter((a) => !d.seats.some((s) => s.agent === a))
  return (
    // 「이 대화」 칸의 한 절: 다른 절과 같은 제목 모양 (11/30 「구조 통일」)
    <section data-ui="토론 설정">
      <h3>{t('참가와 토론 설정', 'Members and debate settings')} <span className="muted">{t('고른 값은 다음 토론에도', 'Kept for the next debate')}</span></h3>
      <div className="room-rule"><span>{t('사회자가 묻는 차례 (최대)', 'Moderator turns (at most)')}</span><Seg value={d.asks ?? ASKS} name={t('사회자가 묻는 차례 (최대)', 'Moderator turns (at most)')} ui="토론 차례" onPick={(n) => void change(() => agentChatsApi.debateSettings(chat.id, { asks: n }))} options={ASKS_PICK.map((n) => ({ v: n, label: String(n) }))} /></div>
      <div className="debate-seats">
        {d.seats.map((s, i) => <SeatRow key={s.agent} seat={s} onPick={(n) => seats(d.seats.map((x, j) => (j === i ? n : x)))} onRemove={d.seats.length > 2 ? () => seats(d.seats.filter((_, j) => j !== i)) : undefined} disabled={running} />)}
        {free.length > 0 && !running && <div className="debate-add">{free.map((a) => <TextButton key={a} data-ui="토론 참가자 더하기" onClick={() => seats([...d.seats, { agent: a }])}>＋ {roomName(a)}</TextButton>)}</div>}
        <SeatRow seat={d.judge} role={t('사회 · 정리 · 투표 안 함', 'Moderates, sums up · no vote')} onPick={(j) => void change(() => agentChatsApi.debateSettings(chat.id, { judge: j }))} />
      </div>
      {sameCompany(d) && <SameCompany className="ac-hint" />}
      <span className="muted ac-hint">{t('참가자는 다음 물음부터 바뀝니다. 더 물으면 각자 답부터 다시 돕니다', 'Participant changes apply from the next question. Asking more starts again from the answers')}</span>
      {fail && <span className="error-text ac-hint">{fail}</span>}
    </section>
  )
}

/** 입력란: 설정 없이 받는 이만 */
export const debateComposer = (chat: Chat): ComposerRoom | undefined => chat.debate && {
  people: [], plain: true,
  hint: () => <span className="room-to" data-ui="받는 이">{t('받는 이', 'To')} · {t('참가자 모두', 'All participants')}{chat.debate!.seats.map((s) => <Who key={s.agent} agent={s.agent} />)}· {t('사회는', 'Moderated by')} <Who agent={chat.debate!.judge.agent} /></span>,
}

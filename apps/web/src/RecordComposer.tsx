import { useVoiceArea } from './VoiceInput'
// 기록 입력란: 오른쪽 기록 칸 · 넓은 기록 화면의 아래 칸과, 고른 글 아래에 뜨는 칸(PickBox.tsx)이 같은 부품을 쓴다 (12/26 사용자 결정)
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AgentLogo } from './agentLogos'
import { isCustomAgent } from './agentKind'
import { AGENT_KINDS, agentName, useAgentPrefs } from './AgentPick'
import type { AgentKind } from './api'
import { useCmdEnter } from './cmdEnter'
import { keyOf, patch, type CommentTarget } from './commentStore'
import { t } from './i18n'
import { Icon } from './icons'
import { Banner } from './parts/Banner'
import { IconButton } from './parts/Button'
import { ListArea } from './parts/ListArea'
import { PopButton } from './parts/PopButton'
import { chooseAgent, chooseKind, hasSaid, readSaid, writeBody, type Said } from './recordAgent'
import { clearRecordComposerRequest, useRecordComposerRequest, type RecordDraft } from './RecordContext'
import { attachRecordDraft, RECORD_KINDS, recordDrafts, type ComposerDraft } from './recordDrafts'
import { RECORD_KIND_ICON } from './recordKindIcon'
import { kindLabel, recordTitleLabel } from './recordLabels'
import { PaintPicker } from './RecordMenus'
import { RecordPointer, type PointedPart } from './RecordPointer'
import { store } from './store'
import { useHighlightColor } from './ui'
import { uiShown } from './uiNames'
import { recordWrites } from './useRecordActions'

export const rememberRecordAgent = (agent: AgentKind) => store.set(LAST_AGENT, agent)
const LAST_AGENT = 'rw-record-agent'
/** 마지막에 부른 에이전트: 「질문」을 누르면 이 에이전트의 알약이 붙는다 */
const lastAgent = (fallback: AgentKind = 'claude-code'): AgentKind => store.get<AgentKind>(LAST_AGENT, fallback, (v) => typeof v === 'string' && isCustomAgent(v) ? v : AGENT_KINDS.find((a) => a === v))

/** 종류마다 무엇을 하는지 (버튼의 설명) */
const KIND_TIP: Record<(typeof RECORD_KINDS)[number], string> = {
  '할 일': t('할 일로 남깁니다. 에이전트에게 가지 않습니다', 'Saved as a to-do. It does not go to an agent'),
  메모: t('메모로 남깁니다. 에이전트에게 가지 않습니다', 'Saved as a memo. It does not go to an agent'),
  질문: t('질문으로 남기고 부른 에이전트에게 보냅니다', 'Saved as a question and sent to the agent you call'),
}

/** 글 맨 앞의 에이전트 알약: 누르면 다른 에이전트로 바꾼다. 글은 첫 줄만 그 폭만큼 들여 쓴다 (onWidth) */
function AgentPill({ agent, onPick, onWidth }: { agent: AgentKind; onPick(a: AgentKind | null): void; onWidth(w: number): void }) {
  const box = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => onWidth(el.offsetWidth)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => { watch.disconnect(); onWidth(0) }
  }, [agent]) // eslint-disable-line react-hooks/exhaustive-deps -- onWidth는 그릴 때마다 새것
  return <span ref={box} className="record-agent-pill">
    <PopButton ui="부를 에이전트" tip={t('부를 에이전트 바꾸기', 'Change the agent')} pill down start label={<><AgentLogo agent={agent} /><span className="ac-pick-name">{agentName(agent)}</span></>}>
      {(close) => <>
        {AGENT_KINDS.map((a) => <button key={a} type="button" role="menuitemradio" aria-checked={a === agent} className={`ac-pop-item${a === agent ? ' on' : ''}`} onClick={() => { close(); onPick(a) }}>
          <span className="ac-pop-check" aria-hidden>{a === agent ? Icon.check : null}</span><AgentLogo agent={a} /><span>{agentName(a)}</span></button>)}
        <button type="button" role="menuitemradio" aria-checked={false} className="ac-pop-item" onClick={() => { close(); onPick(null) }}><span className="ac-pop-check" aria-hidden /><span>{t('부르지 않기', 'Do not call an agent')}</span></button>
      </>}
    </PopButton>
  </span>
}

/**
 * pick: 고른 글 아래에 뜬 칸 (12/26). 쓰던 글은 오른쪽 입력란과 따로 두고, 가리키기와 남길 곳은 보이지 않는다. 남기면 onSaved.
 * origin: 대화에서 고른 글이면 그 대화의 링크. 기록의 끝에 붙이고, 대화의 글은 칠하지 않으므로 색을 고르지도 남기지도 않는다
 */
export function RecordComposer({ rid, target, compact = false, pick, origin, onSaved }: {
  rid: string; target: CommentTarget; /** 쓰지 않을 때는 한 줄 (넓은 기록 화면, 12/26): 누르거나 적던 글이 있으면 펼친다 */ compact?: boolean
  pick?: RecordDraft; origin?: string; onSaved?(id: string): void
}) {
  const slot = keyOf(rid, target.target), key = pick ? `${slot}#pick` : slot
  const preferred = useAgentPrefs()?.agent
  const defaultColor = useHighlightColor()
  const request = useRecordComposerRequest()
  const state = useSyncExternalStore((listener) => recordDrafts.subscribe(key, listener), () => recordDrafts.read(key, defaultColor))
  const { draft, error } = state
  const busy = state.pending !== null
  const said = readSaid(draft)
  const setDraft = (next: ComposerDraft) => recordDrafts.write(key, next)
  const area = useRef<HTMLTextAreaElement>(null)
  const caret = useRef<number | null>(null)
  const [indent, setIndent] = useState(0)
  /** 종류 · 에이전트 · 글을 바꾼다. at이 있으면 그려진 뒤 커서를 그 자리로 */
  const say = (next: Said & { at?: number }, focus = true) => {
    setDraft({ ...draft, text: next.text, kind: next.kind })
    const { agent } = readSaid(next)
    if (agent) rememberRecordAgent(agent)
    caret.current = next.at ?? null
    if (focus) requestAnimationFrame(() => area.current?.focus())
  }
  // 글자를 빼낸 자리에 커서를 바로 둔다: 다음 프레임으로 미루면 그사이 친 글자의 차례가 바뀐다
  useLayoutEffect(() => {
    if (caret.current === null) return
    area.current?.setSelectionRange(caret.current, caret.current)
    caret.current = null
  })
  // 고른 글의 칸: 적던 말은 두고 가리키는 글만 지금 고른 것으로
  useEffect(() => {
    if (!pick) return
    setDraft(attachRecordDraft(recordDrafts.read(key, defaultColor).draft, pick, defaultColor))
    area.current?.focus()
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps -- 칸을 열 때 한 번
  useEffect(() => {
    if (pick || busy || !request || request.rid !== rid || request.target.target !== target.target) return
    const next = attachRecordDraft(draft, request.draft, defaultColor)
    const fill = request.fill, text = fill?.text || next.text
    // 어느 종류의 ＋든 종류 버튼과 같은 길로: 앞서 누른 「질문 ＋」의 부르기가 메모 · 할 일에 남지 않게
    setDraft(fill ? { ...next, ...chooseKind({ text, kind: '메모' }, fill.kind, lastAgent(preferred)) } : next)
    clearRecordComposerRequest(request.nonce)
    area.current?.focus()
  }, [request, rid, target.target, busy]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    const ticket = recordDrafts.begin(key, defaultColor)
    if (!ticket) return
    const draft = ticket.draft
    let error: string | null = null, saved: string | null = null
    try {
      const a = draft.attachment
      // 부른 글은 메모로 보낸다: 서버가 글의 @에이전트를 읽어 질문으로 바꾸고 그 에이전트에게 바로 넘긴다. 부르지 않은 질문은 질문으로 남기만 한다
      const result = await recordWrites(rid).add(target.target, { kind: readSaid(draft).agent ? '메모' : draft.kind, title: target.title, source: target.source, text: origin ? `${draft.text.trimEnd()}\n\n${origin}` : draft.text,
        ...a, ...(a.quote && !origin && { color: draft.color }) })
      patch(slot, { active: result.entry.id })
      saved = result.entry.id
    } catch (e) { error = (e as Error).message }
    finally { recordDrafts.finish(key, ticket, defaultColor, error); if (!pick || error) requestAnimationFrame(() => area.current?.focus()) }
    if (saved) onSaved?.(saved)
  }
  const a = draft.attachment
  const [pointing, setPointing] = useState(false)
  const onPoint = useCallback((p: PointedPart) => {
    setPointing(false)
    const current = recordDrafts.read(key, defaultColor).draft
    recordDrafts.write(key, { ...current, attachment: { ...current.attachment, ...p } })
    requestAnimationFrame(() => area.current?.focus())
  }, [key, defaultColor])
  const cancelPointing = useCallback(() => setPointing(false), [])
  const voice = useVoiceArea(area, body => say(writeBody(draft, body), false), { keep: key, markdown: true, disabled: busy })
  const ready = hasSaid(draft) && !busy && !voice.active
  const sendKey = useCmdEnter(() => { if (ready) void save() })
  // 에이전트를 부른 글은 보내는 것이라 「보내기」, 그 밖은 「저장」 (10/28 피드백 22:18)
  const sends = !!said.agent
  const where = target.target === 'project' ? t('이 프로젝트', 'This project') : recordTitleLabel(target.title)
  const [within, setWithin] = useState(false)
  const small = compact && !within && !pointing && !busy && !error && !draft.text && !a.part && !a.quote
  const hint = said.kind === '할 일' ? '' : ` · ${t('@로 에이전트 부르기', '@ calls an agent')}`
  const placeholder = pick ? (said.kind === '질문' ? t('무엇을 물을까요?', 'What do you want to ask?') : said.kind === '할 일' ? t('무엇을 할까요?', 'What needs doing?') : `${t('메모', 'Memo')}${hint}`)
    : `${compact && target.target !== 'project' ? t(`${where}에 남길 기록`, `A record for ${where}`) : target.target === 'project' ? t('이 프로젝트에 남길 기록', 'A record for this project') : target.target.startsWith('topic-') ? t('이 주제에 남길 기록', 'A record for this topic') : target.target.startsWith('concept-') ? t('이 개념노트에 남길 기록', 'A record for this concept note') : t('이 노트·PDF에 남길 기록', 'A record for this note or PDF')}${hint}`
  return <div className={`record-composer${small ? ' is-small' : ''}${pick ? ' is-pick' : ''}`} data-ui={pick ? '고른 글 기록 칸' : '적기 칸'} onFocus={() => setWithin(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setWithin(false) }} onKeyDown={sendKey.onKeyDown} onCompositionEnd={sendKey.onCompositionEnd}>
    {pointing && <RecordPointer onPick={onPoint} onCancel={cancelPointing} />}
    {a.part && <div className="record-attached"><span title={a.part}>{t('가리킨 곳', 'Pointed at')} · {uiShown(a.part)}{a.partText && ` “${a.partText}”`}</span>{!pick && <IconButton sm aria-label={t('가리킨 곳 제거', 'Remove pointed part')} title={t('제거', 'Remove')} disabled={busy} onClick={() => setDraft({ ...draft, attachment: { ...a, part: undefined, partText: undefined } })}>×</IconButton>}</div>}
    {/* 고른 글과 그 색을 한 줄로: 맨 앞 색 동그라미를 누르면 색을 바꾼다 (10/19 피드백 10:09) */}
    {a.quote && <div className="record-attached">{!origin && <PaintPicker color={draft.color} disabled={busy} onChange={(color) => setDraft({ ...draft, color })} />}<span title={a.quote}>{pick ? a.quote : <>{t('고른 글', 'Selection')}{a.line ? t(` · ${a.line}줄`, ` · line ${a.line}`) : a.page ? t(` · ${a.page}쪽`, ` · p. ${a.page}`) : ''} “{a.quote}”</>}</span>
      {!pick && <IconButton sm aria-label={t('고른 글 제거', 'Remove selection')} title={t('제거', 'Remove')} disabled={busy} onClick={() => setDraft({ ...draft, attachment: {} })}>×</IconButton>}</div>}
    {/* 댓글 입력란(ComposeBox)과 같은 상자와 ↑ (12/26). 종류 줄과 에이전트 알약이 있어 따로 그린다 */}
    <div className="ac-composer ac-composer-sm fbp-compose">
      {voice.panel}
      <div className="ac-input" hidden={voice.active}>
        {said.agent && <AgentPill agent={said.agent} onWidth={setIndent} onPick={(agent) => say(chooseAgent(draft, agent))} />}
        <ListArea localOnly={voice.active} ref={area} grow rows={small || pick ? 1 : 2} agents={said.kind !== '할 일'} aria-label={t('기록 입력란', 'Record input')} placeholder={placeholder} value={said.body} disabled={busy}
          style={indent ? { textIndent: indent } : undefined}
          onText={(body) => { voice.clear(); const next = writeBody(draft, body); say(next, false) }}
          onKeyDown={(e) => {
            // 글 맨 앞에서 지우면 알약이 빠진다: 질문으로 남되 에이전트에게 가지 않는다
            const el = e.currentTarget
            if (e.key === 'Backspace' && said.agent && !e.nativeEvent.isComposing && el.selectionStart === 0 && el.selectionEnd === 0) { e.preventDefault(); say(chooseAgent(draft, null)) }
          }} />
      </div>
      <div className="fbp-compose-row record-composer-actions" hidden={small || voice.active}>
        {/* 아랫줄 왼쪽: 가리키기 · 종류 · 남길 곳, 오른쪽: 저장 */}
        {!pick && <IconButton on={pointing} data-ui="가리키기" data-tip={t('가리키기: 이 기록이 화면 어디에 대한 것인지 고릅니다', 'Point: choose the part of the screen this record is about')} aria-label={t('가리키기', 'Point')} aria-pressed={pointing} disabled={busy} onClick={() => setPointing((v) => !v)}>{Icon.point}</IconButton>}
        {/* 종류는 알약 하나에 지금 것만 (12/28 안 A): 좁아도 겹치지 않고 「남길 곳」이 읽힌다 */}
        <PopButton ui="기록 종류 고르기" tip={KIND_TIP[said.kind]} pill start label={<><span className="record-kind-ico" aria-hidden>{RECORD_KIND_ICON[said.kind]}</span><span>{kindLabel(said.kind)}</span><span className="record-kind-ico" aria-hidden>{Icon.caret}</span></>}>
          {(close) => RECORD_KINDS.map((k) => <button key={k} type="button" role="menuitemradio" aria-checked={said.kind === k} className={`ac-pop-item${said.kind === k ? ' on' : ''}`} title={KIND_TIP[k]} disabled={busy} onClick={() => { close(); say(chooseKind(draft, k, lastAgent(preferred))) }}>
            <span className="ac-pop-check" aria-hidden>{said.kind === k ? Icon.check : null}</span><span className="record-kind-ico" aria-hidden>{RECORD_KIND_ICON[k]}</span><span>{kindLabel(k)}</span></button>)}
        </PopButton>
        {!pick && <span className="record-where" data-ui="남길 곳" title={target.source}>{t('남길 곳', 'Saved to')} <b>{where}</b></span>}
        <span className="sp" />{voice.mic}<button type="button" className="ac-send tip-end" data-ui="기록 보내기" data-tip={busy ? (sends ? t('보내는 중…', 'Sending…') : t('저장 중…', 'Saving…')) : sends ? t('보내기 (⌘↵)', 'Send (⌘↵)') : t('저장 (⌘↵)', 'Save (⌘↵)')} aria-label={sends ? t('보내기', 'Send') : t('저장', 'Save')} disabled={!ready} onClick={() => void save()}>{Icon.up}</button></div>
      {voice.result}
    </div>
    {error && <Banner danger>{error}</Banner>}
  </div>
}

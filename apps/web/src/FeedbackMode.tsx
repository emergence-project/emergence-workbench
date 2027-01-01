import { useVoiceArea } from './VoiceInput'
import { Icon } from './icons'
import { feedbackNote } from './feedbackNote'
import { useEffect, useRef, useState } from 'react'
import { api, feedbackChanged, req, type FeedbackKind } from './api'
import { uiShown } from './uiNames'
import { capturePart, captureScreen, loadCapture } from './screenCapture'
import { elementAttach, PickHighlight, PickSendMenu, usePickElement, type Picked, type PickToFeedback } from './elementPicker'
import { sendToAgent } from './ChatChips'
import { chatTarget, openChats } from './openChats'
import { FeedbackText } from './FeedbackPage'
import { go, parseRoute } from './router'
import { ListArea } from './parts/ListArea'
import { SendBox } from './parts/SendArea'
import { shown, t } from './i18n'
import { newDraftId, readFeedbackDrafts, removeFeedbackDraft, saveFeedbackDraft, type FeedbackDraft } from './feedbackDraft'
import { Segmented } from './parts/Segmented'
import { Tag } from './parts/Tag'
import { Button, IconButton, TextButton } from './parts/Button'

/**
 * 피드백 모드: 화면 부위(data-ui가 붙은 요소)에 마우스를 올리면 이름표가 뜨고,
 * 누르면 그 부위에 코멘트를 남긴다. 코멘트는 개인 저장소의 feedback/날짜.md에 쌓인다 (personalRepo.ts).
 * 부위 고르기는 elementPicker.tsx (기록의 가리키기, 대화에 화면 요소 붙이기와 같다)
 */
interface Entry { date: string; time: string; kind: FeedbackKind; target: string; text: string; n: number; snippet?: string }

/** 「열린 대화에 붙이기」가 붙일 입력란의 rid: 이 화면의 프로젝트, 프로젝트 밖 화면이면 보이는 대화 입력란(12/2). 없으면 흐리다 */
const chatOf = (hash: string): string | undefined => { const r = parseRoute(hash); return chatTarget('rid' in r && typeof r.rid === 'string' ? r.rid : undefined, openChats()) }

/** initial: 대화 입력란의 화면 고르기에서 「피드백으로 남기기」를 고른 부위 (그 부위의 창으로 바로 연다, 11/30 시안 2절 안 A) */
export function FeedbackMode({ onClose, onSaved, initial }: { onClose(): void; onSaved(message: string): void; initial?: PickToFeedback }) {
  const [pending, setPending] = useState<{ path: string; snippet: string; x: number; y: number; route?: string } | null>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  /** 이번에 피드백 모드를 켠 뒤 남긴 코멘트. 모드를 끄면 다시 0부터 */
  const [entries, setEntries] = useState<Entry[]>([])
  const [showList, setShowList] = useState(false)
  const [publishable, setPublishable] = useState(false)
  /** 공개 저장소의 새 이슈 주소와 앱 버전: 다른 사용자가 관리자에게 보내는 곳 (.agents/reference/maintaining.md) */
  const [kind, setKind] = useState<'수정' | '질문' | '제안' | null>(null)
  const [busy, setBusy] = useState(false)
  // 적던 글 (10/21): 창에 적는 동안 이 브라우저에 두고, 아래 띠에서 이어 쓰거나 버린다. 여러 개면 "적던 글 n"의 목록에서 고른다
  const [drafts, setDrafts] = useState<FeedbackDraft[]>(readFeedbackDrafts)
  const [showDrafts, setShowDrafts] = useState(false)
  /** 지금 창의 글이 어느 적던 글인지 (새 창이면 새 id) */
  const draftId = useRef(newDraftId())
  const pendingRef = useRef(pending)
  useEffect(() => {
    if (!pending || !text.trim()) return
    const d: FeedbackDraft = { id: draftId.current, text, kind, path: pending.path, snippet: pending.snippet, route: pending.route ?? (location.hash || '#/'), at: new Date().toISOString() }
    setDrafts(saveFeedbackDraft(d))
  }, [pending, text, kind])
  pendingRef.current = pending
  // 말로 적기 (12/31 피드백 16:05): 대화 입력란과 같은 받아쓰기. 다른 부위의 창으로 바뀌면(keep) 듣던 말은 버린다
  const area = useRef<HTMLTextAreaElement>(null)
  const voice = useVoiceArea(area, setText, { keep: draftId.current, markdown: true, disabled: !pending || busy })
  const voiceRef = useRef(voice)
  voiceRef.current = voice

  // 그림 찍는 모듈은 모드를 켤 때 미리 받아 둔다 (등록할 때 기다리지 않게)
  useEffect(() => { void loadCapture().catch(() => undefined) }, [])

  useEffect(() => {
    api.feedbackState().then((b) => {
      setPublishable(b.publishable)
    }).catch(() => setPublishable(false))
  }, [])

  /** 그 부위의 코멘트 창을 연다. 이 화면의 같은 부위에 적던 글이 있으면 빈 창 대신 그 글로 연다 (같은 부위에 적던 글이 둘 생기지 않게) */
  const openAt = (p: { path: string; snippet: string; x: number; y: number; route?: string }) => {
    setPending({ path: p.path, snippet: p.snippet, x: p.x, y: p.y, ...(p.route && { route: p.route }) })
    const old = readFeedbackDrafts().find((d) => d.path === p.path && d.route === (p.route ?? (location.hash || '#/')))
    draftId.current = old?.id ?? newDraftId()
    setText(old?.text ?? ''); setKind(old?.kind ?? null); setError(null)
  }
  // 고른 부위와 보낼 곳 메뉴 (11/30 시안 2절 안 A): 첫 줄은 「피드백으로 남기기」, 「열린 대화에 붙이기」는 이 화면의 프로젝트 입력란(프로젝트 밖 화면이면 열린 대화의 입력란)으로
  const [sendAt, setSendAt] = useState<Picked | null>(null)
  const sendAtRef = useRef(sendAt)
  sendAtRef.current = sendAt
  const toChat = async (p: Picked) => {
    const rid = chatOf(location.hash)
    if (!rid) return
    const im = await capturePart(p.measure)
    sendToAgent(rid, elementAttach(p), im ? { ...im, name: t('화면 요소', 'Screen element') } : undefined)
    onClose()
  }

  // 열린 목록 칸이 있으면 Esc는 그것부터 닫는다
  const listsOpen = useRef(false)
  listsOpen.current = showList || showDrafts
  // 앱 자체의 동작(버튼 누르기, 편집기 커서 이동 등)은 막고 코멘트 창만 연다. 창을 연 동안 다른 부위를 누르면 그 부위로 다시 연다
  const { hover, clear, mark } = usePickElement({
    skip: '[data-feedback-ui]', bodyClass: 'feedback-on', ownEscape: '[data-feedback-ui] .fbp-input, [data-feedback-ui] .voice-custom input', hold: () => !!pendingRef.current || !!sendAtRef.current,
    onPick: (p) => { if (pendingRef.current) openAt(p); else setSendAt(p) },
    // 말하는 중의 Esc는 받아쓰기만 그만둔다 (창과 적던 글은 그대로)
    onEscape: () => { if (voiceRef.current.active) voiceRef.current.cancel(); else if (sendAtRef.current) setSendAt(null); else if (pendingRef.current) setPending(null); else if (listsOpen.current) { setShowList(false); setShowDrafts(false) } else onClose() },
  })

  useEffect(() => { if (initial) { openAt(initial); mark(initial) } }, [initial, mark])

  /** 부위 없이 적기: 화면 한 곳이 아니라 앱 전체 방향에 대한 의견 (10/12). 서버는 빈 부위를 "(부위 없음)"으로 적는다 */
  const openWithoutPart = (e: React.MouseEvent) => {
    clear()
    // 단추 위에 연다 (아래 끝은 pop이 화면 안으로 당긴다)
    setPending({ path: '', snippet: '', x: e.currentTarget.getBoundingClientRect().left - 12, y: innerHeight })
    draftId.current = newDraftId()
    setText(''); setKind('제안'); setError(null)
  }
  /** 적던 글 이어 쓰기: 처음 화면으로 돌아가(그림과 주소가 맞게) 같은 부위의 창을 연다 */
  const resumeDraft = (draft: FeedbackDraft, e: React.MouseEvent) => {
    const left = e.currentTarget.getBoundingClientRect().left - 12
    setShowDrafts(false)
    draftId.current = draft.id
    if ((location.hash || '#/') !== draft.route) location.hash = draft.route
    clear()
    setPending({ path: draft.path, snippet: draft.snippet, x: left, y: innerHeight, route: draft.route })
    setText(draft.text); setKind(draft.kind); setError(null)
  }
  const only = drafts.length === 1 ? drafts[0] : undefined
  const dropDraft = (id: string) => { const list = removeFeedbackDraft(id); setDrafts(list); if (list.length < 2) setShowDrafts(false) }
  /** 오늘 적은 것은 시각, 그 전은 날짜와 시각 */
  const draftTime = (iso: string) => {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
    return d.toDateString() === new Date().toDateString() ? hm : `${d.getMonth() + 1}/${d.getDate()} ${hm}`
  }
  const targetName = (path: string) => (path ? uiShown(path) : t('부위 없음 · 앱 전체에 대한 의견', 'No part · about the app as a whole'))

  const themeName = () => {
    const theme = document.documentElement.getAttribute('data-theme') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    return theme === 'dark' ? t('다크', 'Dark') : t('라이트', 'Light')
  }

  const save = async (kind: '수정' | '질문' | '제안') => {
    if (!pending || !text.trim() || busy) return
    setBusy(true)
    try {
      // "등록 중…"이 먼저 그려진 뒤 찍는다
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r)))
      const image = (await captureScreen()) ?? undefined
      const res = await req('/api/feedback', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          kind, target: pending.path, text, snippet: pending.snippet, route: pending.route ?? (location.hash || '#/'), note: feedbackNote(),
          viewport: `${innerWidth}×${innerHeight}`, theme: themeName(), image,
        }),
      })
      const b = await res.json()
      if (!res.ok) throw new Error(b.error)
      setPending(null)
      dropDraft(draftId.current)
      setEntries((prev) => [b.entry as Entry, ...prev])
      feedbackChanged()
      onSaved(t(`피드백 저장됨 — ${pending.path || '부위 없음'}`, `Feedback saved: ${targetName(pending.path)}`))
    } catch (e) {
      setError((e as Error).message)
    } finally { setBusy(false) }
  }

  // 코멘트 창을 누른 자리 근처에, 화면 밖으로 나가지 않게
  const pop = pending && { left: Math.max(12, Math.min(pending.x + 12, innerWidth - 380)), top: Math.max(12, Math.min(pending.y + 12, innerHeight - 300)) }

  return (
    <>
      <div className="fb-bar" data-feedback-ui>
        <b>{t('피드백 모드', 'Feedback mode')}</b>
        {only && !pending
          ? <>
            <span className="fb-draft" title={only.text}>{t('적던 글', 'Unsent draft')} · {draftTime(only.at)} · {targetName(only.path)}{only.kind && ` · ${shown(only.kind)}`}</span>
            <TextButton data-ui="적던 글 이어 쓰기" onClick={(e) => resumeDraft(only, e)}>{t('이어 쓰기', 'Continue')}</TextButton>
            <TextButton data-ui="적던 글 버리기" onClick={() => dropDraft(only.id)}>{t('버리기', 'Discard')}</TextButton>
          </>
          : drafts.length > 1 && !pending
          ? <TextButton on={showDrafts} data-ui="적던 글 목록" onClick={() => setShowDrafts((v) => !v)}>{t(`적던 글 ${drafts.length}`, `Unsent drafts ${drafts.length}`)}</TextButton>
          : <span>{t('부위에 마우스를 올리면 이름이 뜹니다. 누르면 피드백으로 남길지 · 열린 대화에 붙일지 고릅니다(Enter는 피드백). 앱은 이 동안 눌러도 반응하지 않습니다.', 'Hover over a part to see its name. Click to choose: leave feedback (Enter) or attach to the open conversation. The app does not respond to clicks while this is on.')}</span>}
        <span className="sp" />
        <TextButton data-ui="부위 없이 적기" title={t('화면 한 곳이 아니라 앱 전체 방향에 대한 의견을 남깁니다', 'Leave feedback about the app as a whole, not one part of the screen')} onClick={openWithoutPart}>{t('부위 없이 적기', 'Without a part')}</TextButton>
        <TextButton data-ui="이번에 남긴 코멘트" onClick={() => setShowList((v) => !v)}>{t(`이번에 남긴 피드백 ${entries.length}`, `Feedback this session ${entries.length}`)}</TextButton>
        {/* 피드백 등록은 피드백 화면 한 곳에서 (10/4 피드백: 같은 일은 담당 화면 하나에서 하고 나머지는 거기로 가는 길) */}
        <TextButton data-ui="모아 보기" title={t('모든 피드백과 반영 여부. 피드백 등록도 여기서 합니다', 'All feedback and whether it was applied. Submit feedback there too')} onClick={() => { onClose(); go({ page: 'feedback' }) }}>{publishable ? t('모아 보기·등록', 'View all · submit') : t('모아 보기', 'View all')}</TextButton>
        <Button primary sm onClick={onClose}>{t('끝내기', 'Exit')} <kbd>Esc</kbd></Button>
      </div>

      <PickHighlight hover={hover} named={!pending} />
      {sendAt && <PickSendMenu at={sendAt} first="feedback" chat={!!chatOf(location.hash)} onCancel={() => setSendAt(null)}
        onChoose={(d) => { const p = sendAt; setSendAt(null); if (d === 'feedback') openAt(p); else void toChat(p) }} />}

      {pending && pop && (
        <SendBox className="fb-pop" data-feedback-ui style={{ ...pop, maxHeight: `calc(100dvh - ${pop.top}px - var(--sp-3))` }} role="dialog" aria-label={t('피드백 남기기', 'Leave feedback')}
          // ⌘↵는 창 전체에서: Tab으로 유형 단추에 간 뒤에도 등록 (11/19 피드백 09:04)
          onSend={() => { if (kind && text.trim() && !busy && !voice.active) void save(kind) }}>
          <div className="fb-pop-head"><div className="fb-target">{targetName(pending.path)}</div><IconButton data-tip={t('닫기', 'Close')} aria-label={t('닫기', 'Close')} onClick={() => setPending(null)}>{Icon.x}</IconButton></div>
          {pending.snippet && <div className="fb-snippet">“{pending.snippet}”</div>}
          {voice.panel}
          <ListArea ref={area} hidden={voice.active} localOnly={voice.active} autoFocus value={text} onText={(v) => { voice.clear(); setText(v) }} placeholder={t('무엇이 어떤지, 어떻게 되면 좋겠는지 (- 로 목록, Tab 들여쓰기 · ⌘↵ 저장)', 'What is wrong and how it should be (- for a list, Tab to indent · ⌘↵ to save)')}
            />
          {voice.result}
          {error && <div className="error-text">{error}</div>}
          <div className="fb-actions" hidden={voice.active}>
            <Segmented small className="fb-kind" role="radiogroup" aria-label={t('코멘트 유형', 'Comment type')}>
              {(['수정', '질문', '제안'] as const).map((k) => <button key={k} type="button" role="radio" className={kind === k ? 'on' : ''} aria-checked={kind === k} onClick={() => setKind(k)}>{shown(k)}</button>)}
            </Segmented>
            {voice.mic}
            <Button primary disabled={!text.trim() || !kind || busy} data-tip={kind ? '⌘↵' : t('유형을 고르면 등록됩니다', 'Choose a type to post')} onClick={() => kind && void save(kind)}>{busy ? t('등록 중…', 'Submitting…') : t('의견 등록', 'Submit')}</Button>
          </div>
        </SendBox>
      )}

      {showDrafts && drafts.length > 1 && !pending && (
        <div className="fb-list fb-drafts" data-feedback-ui data-ui="적던 글 목록 칸">
          <div className="fb-list-head"><b>{t(`적던 글 ${drafts.length}`, `Unsent drafts ${drafts.length}`)}</b><TextButton onClick={() => setShowDrafts(false)}>{t('닫기', 'Close')}</TextButton></div>
          {drafts.map((d) => (
            <div key={d.id} className="fb-entry">
              <div className="fb-entry-head">{d.kind && <Tag>{shown(d.kind)}</Tag>}<span className="muted">{draftTime(d.at)}</span><span className="sp" />
                <TextButton data-ui="적던 글 이어 쓰기" onClick={(e) => resumeDraft(d, e)}>{t('이어 쓰기', 'Continue')}</TextButton>
                <TextButton data-ui="적던 글 버리기" onClick={() => dropDraft(d.id)}>{t('버리기', 'Discard')}</TextButton>
              </div>
              <div className="fb-target">{targetName(d.path)}</div>
              <div className="fb-draft-text">{d.text}</div>
            </div>
          ))}
        </div>
      )}
      {showList && (
        <div className="fb-list" data-feedback-ui>
          <div className="fb-list-head"><b>{t('이번에 남긴 피드백', 'Feedback this session')}</b><TextButton onClick={() => setShowList(false)}>{t('닫기', 'Close')}</TextButton></div>
          {entries.length === 0 ? <p className="muted">{t('아직 없습니다.', 'None yet.')}</p> : entries.map((e, i) => (
            <div key={i} className="fb-entry">
              <div className="fb-entry-head"><Tag>{shown(e.kind)}</Tag><span className="muted">{e.time}</span></div>
              <div className="fb-target">{targetName(e.target)}</div>
              <FeedbackText e={e} onChanged={(text, kind) => setEntries((prev) => text === null ? prev.filter((x) => x !== e) : prev.map((x) => (x === e ? { ...x, text, ...(kind && { kind }) } : x)))} />
            </div>
          ))}
          <p className="muted" style={{ fontSize: 'var(--fs-xs)' }}>{publishable
            ? t('지난 피드백과 반영 여부는 레일의 피드백에서 봅니다. 파일: 개인 저장소의 feedback/', 'See past feedback and whether it was applied under Feedback in the rail. Files: feedback/ in your personal repository')
            : t('지난 피드백과 반영 여부는 레일의 피드백에서 봅니다. 파일: 이 컴퓨터의 설정 폴더 feedback/', "See past feedback and whether it was applied under Feedback in the rail. Files: feedback/ in this computer's settings folder")}</p>
        </div>
      )}
    </>
  )
}

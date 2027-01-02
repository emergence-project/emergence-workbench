import { useVoiceArea } from './VoiceInput'
import { useContext, useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { agentChatsApi, api, APP_RID, CENTRAL_RID, notesApi, type AccountRole, type Attach, type Chat, type ChatEffort, type ChatMessageBody, type ChatModel, type ImageIn } from './api'
import { NextActions } from './NextActions'
import { useCmdEnter } from './cmdEnter'
import { bulletsToMarkdown, markdownToBullets, trustChoices } from '@rw/core'
import { CHAT_IMAGES_MAX, CHAT_TEXT_MAX } from '@rw/core/contract/agentChats'
import { applyEdit, onListCopy, onListKey, onListPaste, onMarkKey } from './listInput'
import { t } from './i18n'
import { Icon } from './icons'
import { isAppFiles } from './appFiles'
import { RepoPathContext } from './repoPaths'
import { qk } from './queries'
import { href, type Route } from './router'
import { usePhone } from './phoneLayout'
import { useDismiss } from './useDismiss'
import { cropSrc } from './attachCrop'
import { ATTACH_NAME, AttachTile, attachKey, chatInbox, ChipPeek, ImageCard, imageSrc, useInbox, withNote } from './ChatChips'
import { ElementPicker, elementAttach, PICK_TO_FEEDBACK, PickSendMenu, type Picked, type PickToFeedback } from './elementPicker'
import { capturePart } from './screenCapture'
import { canRecord, MAX_SHEETS, recordScreen } from './screenRecord'
import { flash } from './flash'
import { useAgentPlace } from './AgentPick'
import { placeOf, readableHash, screenLine } from './screenView'
import { fileAttaches, splitFiles, uploadFiles } from './chatFiles'
import type { UploadTo } from './api/agentChats'
import { CallChips, type ComposerRoom } from './CentralRoom'
import { isCommand, joinCalls, splitCalls, typedCall, type Call } from './roomCalls'
import { pastesText } from './notePictures'
import { AgentLogo } from './agentLogos'
import { ModelPick } from './ModelPick'
import { agentOf, isClaude } from './agentKind'
import { str } from './store'
import { draftMap, keptDrafts } from './unsent'
import { imageType, useFileDrop } from './chatDrop'
import { linksIn, pastedText } from './chatPaste'
import { ROUTE_NAME } from './AppLinkText'
import { CaretMenu, menuAt, useCaretMenu, type MenuPick } from './parts/CaretMenu'
import { TextButton } from './parts/Button'
import { PopButton } from './parts/PopButton'
import type { Trust } from './chatTrust'
import { APP_HINT, CENTRAL_HINT, TRUST_HINT, TRUST_NAME, TrustMenu, TrustPart } from './TrustMenu'

export { APP_HINT, TRUST_NAME }

/**
 * 에이전트 입력란 (AgentChats.tsx의 대화 · 새 대화 · 패널이 함께 쓴다): / 명령 · @ 붙이기 · 그림,
 * 아래 줄 ＋ · 맡기는 정도 ▾ · 모델 · 생각 ▾ · 보내기. 맡기는 정도 · 모델 · 생각의 이름과 노트에서 「에이전트에게」로 붙이기도 여기에 둔다
 */

/** 입력란을 바깥에서 채울 때 (기다리는 지시 고치기). n이 바뀌면 채운다 */
/** 바깥에서 입력란을 채울 것. text가 없으면 쓰던 글은 두고 붙일 것만 더한다 (대화에서 고른 글 「대화에 첨부」) */
export type Fill = { text?: string; n: number; attach?: Attach[]; images?: ImageIn[] }

// ---------- 권한 · 모델 · 생각 깊이 ----------

/** ⇧⇥: 메뉴(list)의 다음 권한. 지금 값이 메뉴에 없으면 첫째 */
export const nextTrust = (v: Trust, list: readonly Trust[]): Trust => list[(list.indexOf(v) + 1) % list.length] ?? v
/** 하나씩 바꿔 권한 이름의 기본값과 다를 때의 이름 */
export const CUSTOM_NAME = t('직접 정함', 'Custom')
/** 권한의 아이콘: 좁은 입력란에서는 이름 대신 이것만 보인다 (11/21 사용자 "아이콘을 두어 글을 생략", 한 줄로) */
const TRUST_ICON: Record<Trust, ReactNode> = { read: Icon.eye, ask: Icon.ask, plan: Icon.list, edit: Icon.pencil, auto: Icon.spark }

/** custom = 권한 표의 토글을 하나씩 바꿔 이름이 「직접 정함」, auto = 새 대화에 걸 자동 허용 (설정 › 에이전트에서 바꾼 때만, 11/9), isolated = 이 대화가 OS 격리 안에서 도는 것을 앎 (명세 138: 아니면 「묻기」도 고를 수 있다) */
export interface Settings { isolated?: boolean; trust: Trust; model: ChatModel; effort: ChatEffort; custom?: boolean; agent: string; auto?: { read: boolean; run: boolean; web: boolean }; /** 이 대화가 도는 Claude · Codex 계정 (11/16), 직접 골랐나 · 대화 종류별 계정을 따르나, 그 종류(없으면 rid에서) */ account?: string; accountBy?: 'pick' | 'kind'; accountRole?: AccountRole }

// ---------- / 명령 ----------

/** send: 고르면 바로 보낸다 (뒤에 쓸 말이 없는 Claude Code 명령. 일하는 중이면 다음 차례로 줄 선다, 11/19 피드백 22:14) */
const COMMANDS: { cmd: string; label: string; text: string; send?: boolean }[] = [
  { cmd: t('/계산', '/run'), label: t('노트의 계산을 다시 돌리고 확인 절과 맞추기', 'Rerun the note\'s computation and match its checks'), text: t('이 노트의 계산을 다시 돌리고 결과를 확인(Checks) 절과 맞춰 줘. 다르면 고치고 무엇이 달랐는지 알려 줘.', 'Rerun the computation in this note and match the result with its Checks section. If it differs, fix it and tell me what changed.') },
  { cmd: t('/검토', '/review'), label: t('노트의 수식 · 논리 단계 검토', 'Review the note\'s equations and steps'), text: t('이 노트의 수식과 논리 단계를 검토해 줘. 틀리거나 빠진 단계는 그 자리에 기록(질문)으로 남기고, 노트는 고치지 마.', 'Review the equations and logical steps in this note. Leave a record (question) where a step is wrong or missing; do not change the note.') },
  // 노트 교정 (12/1 사용자 결정): 지침은 앱이 갖고 있고(docs/note-proofread.md) 에이전트가 rules 도구로 읽는다. 범위는 뒤에 이어 적는다
  { cmd: t('/교정', '/proofread'), label: t('노트 교정: 문장 · 논리 · 출처 · 일관성을 보고 제안과 질문으로', 'Proofread the note: wording, logic, sources, consistency, as suggestions and questions'), text: t('노트 교정 지침(workbench 도구 rules의 part: "proofread")을 읽고 그대로 이 노트를 교정해 줘. ', 'Read the note proofreading guide (workbench tool rules, part: "proofread") and proofread this note as it says. ') },
  { cmd: t('/기록', '/records'), label: t('답할 차례인 기록에 답하기', 'Answer the records waiting for an agent'), text: t('이 프로젝트에서 에이전트가 답할 차례인 기록에 답해 줘.', 'Answer the records in this project that wait for an agent.') },
  { cmd: t('/문헌', '/papers'), label: t('근거 문헌을 찾아 노트에 잇기', 'Find supporting papers and link them'), text: t('이 노트의 주장마다 근거가 되는 문헌을 라이브러리에서 찾아 이어 줘. 없으면 무엇이 없는지 알려 줘.', 'For each claim in this note, find a supporting paper in the library and link it. Tell me where none exists.') },
  { cmd: t('/흐름', '/flow'), label: t('진행 중인 흐름의 다음 시도 하기', 'Work on the next attempt of an open flow'), text: t('진행 중인 흐름의 이어받기 요약을 읽고, 다음 후보를 시작해서 해 본 뒤 보고해 줘. 진행 중인 흐름이 없으면 알려 줘.', 'Read the brief of the open flow, start the next candidate, do the work and report. Tell me if no flow is open.') },
  { cmd: t('/요약', '/summary'), label: t('오늘 이 프로젝트에서 한 일', 'What happened in this project today'), text: t('오늘 이 프로젝트에서 한 일을 짧게 요약해 줘.', 'Summarize briefly what happened in this project today.') },
  // Claude Code 명령: 그대로 보낸다 (에이전트가 아니라 Claude Code가 처리)
  { cmd: t('/곁', '/btw'), label: t('하던 일을 멈추지 않고 짧게 묻기 (작은 모델이 대화 요약만 보고 답함)', 'Ask a quick side question without interrupting (a small model answers from a summary)'), text: t('/곁 ', '/btw ') },
  { cmd: '/compact', label: t('앞 내용을 요약해 컨텍스트 줄이기', 'Summarize earlier messages to shrink the context'), text: '/compact', send: true },
  { cmd: '/context', label: t('컨텍스트가 무엇에 얼마나 쓰였는지 보기', 'Show what fills the context'), text: '/context', send: true },
  // 앱이 직접 처리 (11/30, 서버의 agentChats.send): 에이전트에게 보내지 않고 계정마다 사용량 카드를 대화에 붙인다
  { cmd: '/usage', label: t('계정별 5시간 · 주간 사용량 보기', 'Show 5-hour and weekly usage per account'), text: '/usage', send: true },
]

/** 곁 질문이면 묻는 글 (/곁 · /btw 뒤), 아니면 없음 */
export function sideQuestion(text: string): string | undefined {
  const m = /^\/(곁|btw)\s+([\s\S]+)$/.exec(text.trim())
  return m?.[2]!.trim() || undefined
}

export { ChatQuoteMenu } from './ChatQuote'

// ---------- 노트에서 「에이전트에게」 (고른 글 메뉴) ----------

// ---------- 입력란 ----------

function readImage(f: File): Promise<ImageIn & { name: string }> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve({ type: imageType(f)!, data: String(r.result).split(',')[1] ?? '', name: f.name || t('붙여 넣은 그림', 'Pasted image') })
    r.onerror = () => reject(r.error)
    r.readAsDataURL(f)
  })
}

/**
 * 에이전트 입력란: 붙인 것(지금 보는 노트는 저절로) · 글 칸(/ 명령 · @ 붙이기 · 그림 붙여넣기),
 * 아래 줄 ＋ · 맡기는 정도 ▾ · 모델 · 생각 ▾ · 보내기(도는 중이고 글이 없으면 멈추기). ⇧⇥로 맡기는 정도를 바꾼다.
 * 대화 중에 바꾼 설정은 다음 차례부터 (onSettings)
 */
/** 보내지 않은 글: 다른 화면을 보고 와도 남게 입력란마다(대화 · 새 대화의 프로젝트) 하나, 보내면 지운다. 이 브라우저에도 남아 앱을 새로 열어도 있다 */
const unsent = keptDrafts('chat', str, { onOther: (keep) => syncDraft(keep) })
/** 붙인 그림. of = 이 그림이 딸린 첨부(화면 요소)의 열쇠: 그 첨부와 한 칩으로 보인다 (11/30 시안 1절 안 B) */
type Picture = ImageIn & { name: string; of?: string }
/** 보내지 않은 첨부: 글과 같은 이름(keep)으로 함께 남고 함께 지워진다(앱을 새로 열면 첨부만 없어진다). 글이 「①」 · 「이 그림」으로 가리키는 것이 빠지지 않게 */
const unsentKit = draftMap<{ attach: Attach[]; images: Picture[] }>()
const FILL_DRAFT = 'rw:chat-fill-draft'
/**
 * 다른 대화의 입력란에 글을 넣는다 (검토 카드의 받을 대화 고르기, 12/1). keep = 그 입력란의 이름(대화 id).
 * 그 대화에 보내지 않은 글이 있으면 지우지 않고 뒤에 붙이고, 입력란이 떠 있으면 바로 보인다. 보내지는 않는다.
 * 같은 글이 이미 끝에 있으면 다시 붙이지 않는다 (같은 단추를 두 번 누름)
 */
export function fillDraft(keep: string, text: string) {
  const had = unsent.get(keep)?.trim(), more = markdownToBullets(text)
  if (!had?.endsWith(more.trim())) unsent.set(keep, `${had ? `${had}\n\n` : ''}${more}`)
  window.dispatchEvent(new CustomEvent(FILL_DRAFT, { detail: keep }))
}

/** 그 입력란(keep)에 그림을 붙인다 (화면 녹화). 녹화하는 동안 다른 화면으로 옮겨 가 입력란이 사라졌어도, 돌아오면 붙어 있다. 한 번에 보내는 수를 넘어 못 붙인 수를 준다 */
export function addDraftPictures(keep: string, more: Picture[]): number {
  const had = unsentKit.get(keep), all = [...(had?.images ?? []), ...more]
  unsentKit.set(keep, { attach: had?.attach ?? [], images: all.slice(0, CHAT_IMAGES_MAX) })
  syncDraft(keep)
  return Math.max(0, all.length - CHAT_IMAGES_MAX)
}

/** 같은 대화의 다른 입력란(그림 + 대화 창)에서 쓴 글을 이 대화의 입력란들이 다시 읽게 한다 (창을 닫을 때, PictureChat) */
export const syncDraft = (keep: string) => window.dispatchEvent(new CustomEvent(FILL_DRAFT, { detail: keep }))

export function Composer({ actionChat, rid, auto, settings, onSettings, onSubmit, onStop, placeholder, fail: outerFail, fill, autoFocus, agentFixed, lead, place, room, noTrust: hideTrust, cloud, keep, attachElsewhere, upTo, hold }: {
  rid: string
  /** 이 대화(keep)에 보낸 첨부는 같은 대화의 다른 입력란이 받는다. 받는 곳은 먼저 읽는 입력란 하나뿐이라, 둘이 함께 받으면 어느 쪽에 들어갈지 정해지지 않는다 */
  attachElsewhere?: boolean
  /** 지금은 보내지 못하는 까닭과 고칠 곳 (API 키 없는 Gemini CLI의 새 대화, agentTrouble.ts holdNew). 글과 고른 것은 그대로 둔다 */
  hold?: { text: string; to?: Route }
  /** 붙인 파일을 올릴 곳 (chatFiles.ts) */
  upTo?: UploadTo
  /** 보내지 않은 글을 둘 이름 (없으면 두지 않는다) */
  keep?: string
  /** 아래 줄 ＋ 다음에 둘 것 (새 대화의 프로젝트 고르기) */
  lead?: ReactNode
  /** 모델 고르기 바로 앞에 둘 것 (새 대화의 「대화 도는 곳」 단추, 12/2 ChatHere.tsx) */
  place?: ReactNode
  auto?: Attach
  settings: Settings
  onSettings(s: Partial<Settings>): void
  onSubmit(m: ChatMessageBody): Promise<boolean>
  /** 도는 중이면 멈추기 (글이 비었을 때 보내기 자리) */
  actionChat?: Chat
  onStop?(): void
  placeholder: string
  fail?: string | null
  /** 바깥에서 글 칸을 채울 때 (기다리는 지시 고치기). n이 바뀌면 채운다 */
  fill?: Fill
  autoFocus?: boolean
  /** 이미 시작한 대화: 에이전트를 바꾸지 못한다 */
  agentFixed?: boolean
  /** 중앙 방 (11/20): @ 메뉴 맨 위의 방 사람 · 모두, 입력란 아래 받는 이 */
  room?: ComposerRoom
  /** 맡기는 정도를 고르지 않는 입력란 (중앙 시작, 11/20): 권한 메뉴 · ? · ⇧⇥를 숨긴다 */
  noTrust?: boolean
  /** 클라우드에서 도는 대화 (명세 154): 권한과 모델은 클라우드의 것이라 고르지 않는다. 글만 보낸다 */
  cloud?: boolean
}) {
  const noTrust = !!hideTrust || !!cloud
  // 중앙에서 맨 앞에 부른 이름은 칩으로 따로 갖고(12/31), 남기고 보내는 글(full)에는 `@Codex …`로 넣는다 (roomCalls.ts)
  const read = (v: string) => room?.chips ? splitCalls(v, room.chips.known) : { calls: [], body: v }
  const [first] = useState(() => read((keep && unsent.get(keep)) || ''))
  const [text, setText] = useState(first.body)
  const [calls, setCalls] = useState<Call[]>(first.calls)
  const full = joinCalls(calls, text)
  const [callOpen, setCallOpen] = useState<Call | null>(null)
  const [indent, setIndent] = useState(0)
  const [scrolled, setScrolled] = useState(false)
  const addCall = (c: Call) => setCalls((xs) => xs.includes(c) ? xs : [...xs, c])
  const [caret, setCaret] = useState(text.length)
  const [attach, setAttach] = useState<Attach[]>(() => (keep && unsentKit.get(keep)?.attach) || [])
  const [images, setImages] = useState<Picture[]>(() => (keep && unsentKit.get(keep)?.images) || [])
  const kept = useRef(keep)
  /** 두었던 글과 첨부를 이 입력란에 놓는다 */
  const load = () => {
    const v = read((keep && unsent.get(keep)) || ''), kit = keep ? unsentKit.get(keep) : undefined
    setText(v.body); setCalls(v.calls); setCallOpen(null); setCaret(v.body.length); setAttach(kit?.attach ?? []); setImages(kit?.images ?? []); setOpenChip(null)
  }
  useEffect(() => {
    // 같은 입력란이 다른 대화로 바뀌면 그 대화의 글과 첨부로 바꾼다 (앞 대화의 것은 이미 두었다)
    if (kept.current !== keep) { kept.current = keep; load(); return }
    if (!keep) return
    if (full.trim()) unsent.set(keep, full); else unsent.delete(keep)
    if (attach.length || images.length) unsentKit.set(keep, { attach, images }); else unsentKit.delete(keep)
  }, [keep, full, attach, images]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // 방을 받기 전에 그린 입력란: 두었던 글의 이름을 방을 받은 뒤 칩으로 바꾼다
    const v = read(text)
    if (!calls.length && v.calls.length) { setText(v.body); setCalls(v.calls); setCaret(v.body.length) }
  }, [!!room?.chips]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // 없으면 빈 글: 다른 입력란에서 보내 지운 글 (syncDraft)
    const take = (e: Event) => { if (keep && e instanceof CustomEvent && e.detail === keep) load() }
    window.addEventListener(FILL_DRAFT, take)
    return () => window.removeEventListener(FILL_DRAFT, take)
  }, [keep]) // eslint-disable-line react-hooks/exhaustive-deps
  // 눌러서 펼친 칩 (auto · a:<첨부 차례> · i:<그림 차례>). 빼면 차례가 바뀌니 닫는다
  const [openChip, setOpenChip] = useState<string | null>(null)
  const chips = useRef<HTMLDivElement>(null)
  /** 펼친 칩을 닫는다. 적은 말을 고치던 중이면 커서를 입력란으로 돌려준다 */
  const closeChip = () => {
    if (document.activeElement instanceof HTMLTextAreaElement && chips.current?.contains(document.activeElement)) box.current?.focus()
    setOpenChip(null)
  }
  useDismiss(openChip !== null, chips, closeChip)
  /** 그림을 더한다. 한 번에 보내는 수를 넘으면 조용히 버리지 않고 알린다 (12/22) */
  const addPictures = (more: Picture[]) => {
    if (images.length + more.length > CHAT_IMAGES_MAX) setFail(t(`그림은 한 번에 ${CHAT_IMAGES_MAX}장까지입니다. 나머지는 붙이지 않았습니다`, `Up to ${CHAT_IMAGES_MAX} images at a time. The rest were not attached`))
    setImages((xs) => [...xs, ...more].slice(0, CHAT_IMAGES_MAX))
  }
  const [autoOff, setAutoOff] = useState(false)
  const [fail, setFail] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [closed, setClosed] = useState<number | null>(null)
  const [picking, setPicking] = useState(false)
  // 찍고 있는 부위 수와, 그동안 누른 보내기: 칩이 붙은 뒤에 보낸다 (12/27: 고르고 바로 보내면 칩이 빠지고 다음 메시지에 남았다)
  const [shooting, setShooting] = useState(0)
  const [sendLater, setSendLater] = useState(false)
  // 고른 부위와 보낼 곳 메뉴 (11/30 시안 2절 안 A): 첫 줄은 「열린 대화에 붙이기」
  const [sendAt, setSendAt] = useState<Picked | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const voice = useVoiceArea(box, setText, { keep, disabled: busy || sendLater || !!shooting })
  const capture = voice.active
  const file = useRef<HTMLInputElement>(null)
  useInbox(rid, (got) => {
    setAttach((a) => [...a, ...got.map((g) => g.a)])
    const ims = got.flatMap((g) => (g.im ? [{ ...g.im, of: attachKey(g.a) }] : []))
    if (ims.length) addPictures(ims)
    box.current?.focus()
  }, root)
  // 작업 현황의 물어보기가 이 대화에 붙일 것 (12/23). 대화의 입력란은 keep이 대화 id다
  useInbox(chatInbox((!attachElsewhere && keep) || ''),(got) => { setAttach((a) => [...a, ...got.map((g) => g.a).filter((x) => !a.some((y) => attachKey(y) === attachKey(x)))]); box.current?.focus() })
  const autoKey = auto ? `${auto.kind}:${auto.ref}` : ''
  useEffect(() => setAutoOff(false), [autoKey])
  useEffect(() => {
    if (!fill) return
    // 빼 온 글의 「- 」 목록도 친 글처럼 「• 」로 (12/1, ListArea와 같게)
    // 적던 글이 있으면 지우지 않고 그 뒤에 붙인다 (fillDraft와 같게, 12/22)
    if (fill.text !== undefined) { const had = full.trim(), next = read(`${had ? `${had}\n\n` : ''}${markdownToBullets(fill.text)}`); setText(next.body); setCalls(next.calls); setCaret(next.body.length) }
    // 기다리던 지시를 고칠 때 붙인 것 · 그림도 함께 돌아온다
    if (fill.attach?.length) setAttach((a) => [...a, ...fill.attach!.filter((x) => !a.some((y) => attachKey(y) === attachKey(x)))])
    if (fill.images?.length) addPictures(fill.images.map((im, i) => ({ ...im, name: im.name || t(`그림 ${i + 1}`, `Image ${i + 1}`) })))
    box.current?.focus()
  }, [fill?.n]) // eslint-disable-line react-hooks/exhaustive-deps

  const menu = (() => { const m = menuAt(text, caret); return m && m.start !== closed ? m : null })()
  // 앱 고치기 대화는 연구 프로젝트가 아니라 @로 붙일 노트 · 주제가 없다
  const research = rid !== APP_RID && rid !== CENTRAL_RID
  const notes = useQuery({ queryKey: qk.notes(rid), queryFn: () => notesApi(rid).list(), enabled: research && menu?.kind === '@' }).data
  const topics = useQuery({ queryKey: qk.topics(rid), queryFn: () => api.research(rid).topics(), enabled: research && menu?.kind === '@' }).data
  // 맥의 Claude Code 스킬 · 커넥터 (10/21 22:40): / 메뉴 · @ 메뉴에 함께 보인다. 이 대화가 받는 저장소 스킬도 (12/5 할 일 32). Claude가 아니면 그 에이전트가 읽는 저장소 스킬만 (12/29)
  const agent = agentOf(settings.agent), claude = isClaude(agent)
  const at = useAgentPlace(upTo?.here)
  const extras = useQuery({ queryKey: qk.agentExtras(rid, agent, at.here), queryFn: () => agentChatsApi.extras(rid, agent, at.here), enabled: !!menu, staleTime: 60_000 }).data
  // 앱 고치기 대화의 @ 파일은 그 대화의 작업 폴더에서 (12/23, appFiles.tsx). 새 대화는 아직 작업 폴더가 없다
  const chatFiles = useContext(RepoPathContext)?.rid, filesRid = research ? rid : isAppFiles(chatFiles) ? chatFiles : undefined
  const tree = useQuery({ queryKey: qk.repoTree(filesRid ?? ''), queryFn: () => api.research(filesRid ?? '').repoTree(), enabled: !!filesRid && menu?.kind === '@' && (menu.query.length >= 2) }).data

  // 화면 요소 붙이기 (11/18): 피드백 모드와 같은 고르기로 한 곳을 누르면 부위 이름 · 글자와 그 둘레 그림을 붙인다
  const pickElement = async (p: Picked) => {
    setPicking(false)
    // 에이전트에게 가는 글은 짧게(elementAttach). 그림은 이 첨부에 딸려 한 칩으로
    const item = elementAttach(p)
    box.current?.focus()
    // 고르기 상자가 지워진 뒤 찍는다. 칩은 찍은 뒤에 붙인다: 먼저 붙이면 입력란이 커져 고른 자리가 밀린다 (12/26)
    setShooting((n) => n + 1)
    try {
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r)))
      const im = await capturePart(p.measure).catch(() => null)
      setAttach((a) => [...a, item])
      if (im) addPictures([{ ...im, name: t('화면 요소', 'Screen element'), of: attachKey(item) }])
    } finally { setShooting((n) => n - 1) }
  }

  /** 바꾼 글을 바로 그리고 커서를 옮긴다. 다음 프레임까지 미루면 그사이 친 글자가 엉뚱한 자리에 들어간다 (12/31: 「@codex 하나 더」가 「더하나」, listInput.ts applyEdit과 같게) */
  const focusAt = (at: number) => { flushSync(() => {}); box.current?.focus(); box.current?.setSelectionRange(at, at) }
  const replaceToken = (insert: string) => {
    if (!menu) return
    const v = text.slice(0, menu.start) + insert + text.slice(caret)
    const at = menu.start + insert.length
    if (box.current) applyEdit(box.current, { value: v, start: at, end: at }, setText)
    setCaret(at)
    focusAt(at)
  }
  const addAttach = (a: Attach) => { setAttach((xs) => (xs.some((x) => x.kind === a.kind && x.ref === a.ref && !x.text) ? xs : [...xs, a])); replaceToken('') }

  const picks: MenuPick[] = (() => {
    if (!menu) return []
    const q = menu.query.toLowerCase()
    if (menu.kind === '/') {
      // 고르면 메뉴를 닫는다 (/compact처럼 글이 명령 그대로면 메뉴가 다시 맞아 열려 있었다)
      // 명령 뒤에 적어 둔 글은 지우지 않고 명령 글 뒤에 둔다 (＋ 메뉴의 「명령 고르기」는 적던 글 앞에 / 를 넣는다)
      const rest = text.slice(caret).trimStart()
      const fill = (v: string) => { const at = v.length, next = rest ? `${v}${/\s$/.test(v) ? '' : '\n\n'}${rest}` : v; setText(next); setCaret(at); setClosed(menu.start); focusAt(at) }
      const cmds = [...(room?.commands ?? []), ...COMMANDS].filter((c) => c.cmd.slice(1).toLowerCase().startsWith(q) || c.label.toLowerCase().includes(q))
        .map((c) => ({ key: c.cmd, label: c.cmd, meta: c.label, run: () => { fill(c.text); if (c.send) void submit(c.text, rest) } }))
      // 스킬: 고르면 그 스킬을 쓰라는 글로 시작한다 (에이전트가 Skill 도구로 읽는다)
      const skills = (extras?.skills ?? []).filter((s) => s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q))
        .map((s) => ({ key: `s:${s.name}`, label: s.name, meta: `${s.repo ? t('저장소 스킬', 'Repository skill') : t('스킬', 'Skill')}${s.description ? ` · ${s.description}` : ''}`, run: () => fill(t(`「${s.name}」 스킬로 `, `Using the ${s.name} skill, `)) }))
      return [...cmds, ...skills].slice(0, 12)
    }
    const has = (s: string) => s.toLowerCase().includes(q)
    const out: MenuPick[] = []
    // 방 사람과 「모두」는 맨 위 (시안 §7-6): 고르면 지난번 모델 · 노력 그대로 칩이 된다. 모델 메뉴는 칩을 눌러야 열린다 (12/31). 명령(/토론) 뒤에서는 @이름을 글에 넣는다.
    // @al처럼 다른 이름(@all)으로 찾으면 그 이름을 넣는다
    for (const p of (room?.when?.(text) ?? true) ? room?.people ?? [] : []) {
      const name = has(p.label) ? p.label : p.aka && has(p.aka) ? p.aka : undefined, call = isCommand(text) ? undefined : p.call
      if (name) out.push({ key: `p:${p.label}`, label: `@${name}`, meta: p.meta, run: () => {
        if (!call) return replaceToken(`@${name} `)
        replaceToken(''); addCall(call)
      } })
    }
    // 커넥터는 몇 개뿐이라 앞에 둔다 (노트가 많아도 묻히지 않게)
    for (const c of extras?.connectors ?? []) if (has(c.name)) out.push({ key: `c:${c.name}`, label: c.name, meta: ATTACH_NAME.connector, run: () => addAttach({ kind: 'connector', ref: c.name, label: c.name }) })
    for (const n of notes ?? []) if (has(n.title) || has(n.file)) out.push({ key: `n:${n.file}`, label: n.title, meta: ATTACH_NAME.note, run: () => addAttach({ kind: 'note', ref: n.file, label: n.title }) })
    for (const x of topics ?? []) if (has(x.title) || has(x.id)) out.push({ key: `t:${x.id}`, label: x.title, meta: ATTACH_NAME.topic, run: () => addAttach({ kind: 'topic', ref: x.id, label: x.title }) })
    if (q.length >= 2) for (const f of tree?.files ?? []) if (has(f.path)) out.push({ key: `f:${f.path}`, label: f.path, meta: ATTACH_NAME.file, run: () => addAttach({ kind: 'file', ref: f.path, label: f.path.split('/').pop() ?? f.path }) })
    return out.slice(0, 8)
  })()
  const caretMenu = useCaretMenu(menu, picks, () => setClosed(menu?.start ?? null))

  /** 이 컴퓨터의 파일 붙이기 (고르기 · 끌어 놓기 · 붙여넣기가 함께 쓴다, 12/26): 그림은 그림 카드로, 나머지는 파일 타일로 */
  const addFiles = async (files: File[]) => {
    if (!files.length) return
    setFail(null)
    const { pictures, others } = splitFiles(files)
    try { if (pictures.length) addPictures(await Promise.all(pictures.map(readImage))) } catch (e) { setFail(e instanceof Error ? e.message : String(e)) }
    if (!others.length) return
    const got = await fileAttaches(others, attach.filter((a) => a.kind === 'upload').length)
    if (got.add.length) setAttach((xs) => [...xs, ...got.add])
    if (got.fail) setFail(got.fail)
  }
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...e.clipboardData.files]
    if (files.length && !pastesText(e.clipboardData)) { e.preventDefault(); void addFiles(files); return }
    // 복사한 앱 안 링크는 이름만이 아니라 [이름](#/…)로 (12/23, chatPaste.ts), 「- 」 목록은 친 글처럼 「• 」로 (12/26)
    onListPaste(e, pastedText(e.clipboardData.getData('text/plain'), linksIn(e.clipboardData.getData('text/html')), (r) => ROUTE_NAME[r.page]))
  }
  const record = (to: string) => {
    if (images.length + MAX_SHEETS > CHAT_IMAGES_MAX) return setFail(t(`녹화는 그림 ${MAX_SHEETS}장까지 만듭니다. 붙인 그림을 ${CHAT_IMAGES_MAX - MAX_SHEETS}장 이하로 줄인 뒤 녹화하세요`, `A recording makes up to ${MAX_SHEETS} images. Keep ${CHAT_IMAGES_MAX - MAX_SHEETS} or fewer attached, then record`))
    setFail(null)
    const from = location.hash
    void recordScreen((pics) => {
      const left = addDraftPictures(to, pics)
      flash(left ? t(`녹화를 붙였지만 그림 ${left}장은 자리가 없어 빠졌습니다`, `Recording attached, but ${left} image(s) did not fit`) : t('녹화를 입력란에 붙였습니다. 보내기 전에 눌러서 확인하세요', 'Recording attached to the input box. Click it to check before sending'),
        location.hash === from ? undefined : { label: t('입력란으로 가기', 'Go to the input box'), run: () => { location.hash = from } })
    })
  }
  // 끌어 놓기 (12/2): 입력란이 든 대화 칸 어디에 놓아도 붙이기 · 붙여넣기와 같은 길(addFiles)로 (chatDrop.ts)
  const dropping = useFileDrop(root, (files) => void addFiles(files))

  const all = [...(auto && !autoOff ? [auto] : []), ...attach]
  // 폰의 대화 입력란은 쉬는 동안 한 줄이다 (2027-01-02 사용자 승인 시안 phone-v2, styles/phone.css). 글 칸을 누르면 커지고, 비운 채 바깥을 누르면 돌아간다.
  // 초점만으로 정하지 않는다: 폰에서는 아래 줄의 단추를 누르는 순간 글 칸이 초점을 잃어, 누르려던 단추가 사라진다
  const phone = usePhone(), [wide, setWide] = useState(false)
  useDismiss(phone && wide, root, () => setWide(false), undefined, false)
  const resting = phone && !wide && !full && !all.length && !images.length && !capture && !hold && !fail && !outerFail && !picking && !sendAt
  /** rest = 바로 보내는 / 명령일 때만: 보낸 뒤 입력란에 남길 글 (명령 뒤에 적어 둔 글). 명령은 첨부를 읽지 않으므로 첨부도 보내지 않고 그 글과 함께 남긴다 */
  const submit = async (value = full, rest?: string) => {
    if (capture) return
    const kit = rest === undefined
    if (kit && shooting) return setSendLater(true)
    // 화면에서만 「• 」로 보인 글머리는 마크다운 「- 」로 보낸다
    const v = bulletsToMarkdown(value.trim())
    // 글이 없어도 첨부가 있으면 보낸다 (12/24 피드백 「첨부만으로는 보내지지 않음」)
    if ((!v && !attach.length && !images.length) || busy || hold) return
    if (v.length > CHAT_TEXT_MAX) return setFail(t(`글이 너무 깁니다: ${v.length.toLocaleString()}자. 한 번에 ${CHAT_TEXT_MAX.toLocaleString()}자까지 보냅니다`, `The message is too long: ${v.length.toLocaleString()} characters. Up to ${CHAT_TEXT_MAX.toLocaleString()} at a time`))
    setBusy(true); setFail(null)
    try {
      const ok = await onSubmit({ text: v, view: screenLine(), ...(kit && all.length && { attach: await uploadFiles(all, upTo) }), ...(kit && images.length && { images: images.map(({ type, data, name }) => ({ type, data, name: name.slice(0, 200) })) }) })
      // 새 대화는 보내자마자 그 대화 화면으로 옮겨 가 이 입력란이 먼저 사라진다(setText가 닿지 않는다): 적던 글을 여기서 지운다
      if (ok) {
        // 바로 보낸 명령이면 부른 이름도 남은 글과 함께 남긴다
        const left = rest ?? '', all = joinCalls(kit ? [] : calls, left)
        if (keep) { if (all) unsent.set(keep, all); else unsent.delete(keep); if (kit) unsentKit.delete(keep) }
        voice.clear(); setText(left); setCaret(left.length); setOpenChip(null); setCallOpen(null)
        if (kit) { setAttach([]); setImages([]); setCalls([]) }
      }
    } catch (e) { setFail((e as Error).message) } finally { setBusy(false) }
  }
  useEffect(() => { if (sendLater && !shooting) { setSendLater(false); void submit() } }, [sendLater, shooting]) // eslint-disable-line react-hooks/exhaustive-deps
  const trusts = trustChoices({ isolated: settings.isolated, claude: isClaude(settings.agent), now: settings.trust })
  const sendKey = useCmdEnter(() => void submit())
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) { if (!menu) sendKey.onKeyDown(e); return }
    if (caretMenu.onKey(e)) return
    // 목록 줄에서 Enter는 다음 항목, Tab · Shift+Tab은 들여쓰기 · 내어쓰기 (목록 줄이 아니면 Shift+Tab은 허락 단계)
    if (onMarkKey(e, setText)) { setCaret(e.currentTarget.selectionStart); return }
    if (onListKey(e, setText, { bullets: true })) { setCaret(e.currentTarget.selectionStart); return }
    if (e.key === 'Tab' && e.shiftKey && !noTrust && !room?.plain) { e.preventDefault(); onSettings({ trust: nextTrust(settings.trust, trusts) }); return }
    // 글 맨 앞에서 지우면 마지막 칩이 빠진다 (기록 입력란과 같게)
    if (e.key === 'Backspace' && calls.length && e.currentTarget.selectionStart === 0 && e.currentTarget.selectionEnd === 0) { e.preventDefault(); setCallOpen(null); setCalls(calls.slice(0, -1)); return }
    if (e.key === 'Escape' && onStop && !full) { e.preventDefault(); onStop(); return }
    sendKey.onKeyDown(e)
  }
  // 입력란 밖(모델 · 권한 고르기 등)으로 옮겨 간 뒤에도 ⌘↵로 보낸다 (11/19 피드백 09:04). 입력란 안은 onKey가 받는다
  const startToken = (ch: '@' | '/') => {
    // / 명령은 맨 앞에서만 읽힌다: 적던 글은 지우지 않고 그 앞에 넣는다
    if (ch === '/') { setText(text.trim() ? `/ ${text}` : '/'); setCaret(1); setClosed(null); focusAt(1); return }
    const at = box.current?.selectionStart ?? text.length
    const pre = text.slice(0, at)
    const insert = `${pre && !/\s$/.test(pre) ? ' ' : ''}@`
    setText(pre + insert + text.slice(at)); setClosed(null)
    setCaret(at + insert.length)
    focusAt(at + insert.length)
  }
  /** 글 칸에 적었다. 이름을 끝까지 치고 빈칸을 넣으면 칩으로 바꾼다 (한글 조합 중에는 건드리지 않는다) */
  const onType = (el: HTMLTextAreaElement, composing: boolean) => {
    const got = room?.chips && !composing ? typedCall(el.value, el.selectionStart, room.chips.known) : null
    voice.clear(); setText(got?.body ?? el.value); setCaret(got?.at ?? el.selectionStart); setClosed(null); setCallOpen(null)
    if (got) { addCall(got.call); focusAt(got.at) }
  }
  const stopping = !!onStop && !full.trim() && !attach.length && !images.length
  const shownFail = fail ?? outerFail

  const trustName = settings.custom ? CUSTOM_NAME : TRUST_NAME[settings.trust]
  const trustIcon = settings.custom ? Icon.settings : TRUST_ICON[settings.trust], trustHint = rid === APP_RID ? APP_HINT : rid === CENTRAL_RID ? CENTRAL_HINT : TRUST_HINT

  /** 첨부 하나: 그림 카드와 같은 높이의 타일, 누르면 위에 펼쳐 보기(그림 · 경로 · 전문), × 는 오른쪽 위 (12/25 시안 attach A. 그 전에는 한 줄 칩, 11/30 시안 1절 안 B) */
  const tile = (id: string, a: Attach, im: ImageIn | undefined, remove: () => void) => {
    const at = { open: openChip === id, onOpen: () => setOpenChip(openChip === id ? null : id), onRemove: remove }
    // 그림에서 영역을 골라 모은 댓글은 그 영역의 그림과 번호로 (12/28 시안). 번호는 이름의 끝에 있다 (viewSpots.ts commentMessage)
    const crop = cropSrc(a, keep)
    return crop ? <ImageCard key={id} src={crop} name={a.label} n={a.label.split(' ').at(-1)} {...at} />
      : <AttachTile key={id} kind={a.kind} head={a.kind === 'upload' ? a.text : undefined} label={a.label} title={a.kind === 'upload' ? a.label : a.text ?? a.ref} note={a.note} im={im} {...at} />
  }
  const pictureOf = (a: Attach) => images.find((x) => x.of === attachKey(a))
  const dropPicture = (a: Attach) => setImages((xs) => xs.filter((x) => x.of !== attachKey(a)))
  const removeAttach = (i: number) => {
    const a = attach[i]
    setOpenChip(null); setAttach((xs) => xs.filter((_, j) => j !== i))
    // 같은 것을 두 번 붙였으면 남은 것의 그림은 둔다
    if (a && !attach.some((x, j) => j !== i && attachKey(x) === attachKey(a))) dropPicture(a)
  }
  const removeImage = (i: number) => { setOpenChip(null); setImages((xs) => xs.filter((_, j) => j !== i)) }
  const peek = () => {
    if (!openChip) return null
    const i = Number(openChip.slice(2))
    if (openChip.startsWith('i:')) return <ChipPeek key={openChip} im={images[i]} onDone={closeChip} onDropImage={() => {}} onRemove={() => removeImage(i)} />
    const own = openChip !== 'auto', a = own ? attach[i] : auto
    return a && <ChipPeek key={openChip} a={a} im={pictureOf(a)} crop={cropSrc(a, keep)} onDone={closeChip} onDropImage={() => dropPicture(a)}
      onNote={own && a.kind === 'selection' ? (note) => setAttach((xs) => xs.map((x, j) => (j === i ? withNote(x, note) : x))) : undefined}
      onRemove={() => { if (own) removeAttach(i); else { setOpenChip(null); setAutoOff(true) } }} />
  }
  return (<>
    <NextActions chat={actionChat} blocked={!!(full || busy || onStop || shooting || attach.length || images.length)}
      send={message => void submit(message)} />
    <div ref={root} className={`ac-composer${dropping ? ' drop' : ''}${resting ? ' resting' : ''}`} data-ui="에이전트 입력란" onKeyDown={(e) => { if (e.target !== box.current) sendKey.onKeyDown(e) }}>
      {dropping && <div className="ac-drop-hint" data-ui="파일 놓을 곳" aria-hidden><span className="ac-drop-ico">{Icon.clip}</span>{t('놓으면 파일을 붙입니다', 'Drop to attach files')}</div>}
      {(all.length > 0 || images.length > 0) && (
        <div className="ac-chips ac-tiles" ref={chips}>
          {auto && !autoOff && tile('auto', auto, undefined, () => setAutoOff(true))}
          {attach.map((a, i) => tile(`a:${i}`, a, pictureOf(a), () => removeAttach(i)))}
          {images.map((im, i) => (im.of && attach.some((a) => attachKey(a) === im.of) ? null : <ImageCard key={`i:${i}`} src={imageSrc(im)} name={im.name} open={openChip === `i:${i}`} onOpen={() => setOpenChip(openChip === `i:${i}` ? null : `i:${i}`)} onRemove={() => removeImage(i)} />))}
          {peek()}
        </div>
      )}
      {voice.panel}
      <div className="ac-input" hidden={!!capture}>
        {calls.length > 0 && <CallChips calls={calls} open={callOpen} setOpen={setCallOpen} hide={scrolled} onWidth={setIndent} onPicked={() => box.current?.focus()} onFail={setFail} />}
        <textarea ref={box} rows={resting ? 1 : 2} onFocus={() => setWide(true)} value={text} placeholder={placeholder} aria-label={placeholder} autoFocus={autoFocus} style={indent ? { textIndent: indent } : undefined}
          onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 2)} onChange={(e) => onType(e.target, 'isComposing' in e.nativeEvent && e.nativeEvent.isComposing === true)}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart)} onKeyDown={onKey} onCompositionEnd={sendKey.onCompositionEnd} onPaste={onPaste} onCopy={onListCopy} onCut={onListCopy} />
        {menu && <CaretMenu box={box} picks={picks} hi={caretMenu.hi} setHi={caretMenu.setHi} command={menu.kind === '/'} ui={menu.kind === '/' ? '명령 메뉴' : '붙이기 메뉴'}
          none={menu.kind === '@' ? (menu.query ? t('맞는 것이 없습니다', 'Nothing matches') : claude ? t('노트 · 주제 · 커넥터 이름을 쓰세요 (파일은 두 글자부터)', 'Type a note, topic or connector name (files from two letters)') : t('노트 · 주제 이름을 쓰세요 (파일은 두 글자부터)', 'Type a note or topic name (files from two letters)')) : t('맞는 명령이 없습니다', 'No matching command')} />}
      </div>
      {hold && <span className="error-text ac-hint" data-ui="보내지 못하는 까닭">{hold.text}{hold.to && <> <TextButton sm href={href(hold.to)}>{t('API 키 넣기', 'Add an API key')}</TextButton></>}</span>}{shownFail && <span className="error-text ac-hint">{shownFail}</span>}{room?.hint(full, calls, setFail)}
      {picking && <ElementPicker title={t('화면 고르기', 'Pick on screen')} hint={t('화면 한 곳을 누르면 보낼 곳을 고릅니다 · Esc 취소', 'Click a part of the screen, then choose where it goes · Esc to cancel')}
        skip=".ac-composer" onPick={(p) => { setPicking(false); setSendAt(p) }} onCancel={() => setPicking(false)} />}
      {sendAt && <PickSendMenu at={sendAt} first="chat" chat onCancel={() => setSendAt(null)} onChoose={(d) => {
        const p = sendAt
        setSendAt(null)
        if (d === 'chat') void pickElement(p)
        else window.dispatchEvent(new CustomEvent<PickToFeedback>(PICK_TO_FEEDBACK, { detail: { path: p.path, snippet: p.snippet, x: p.x, y: p.y, route: location.hash || '#/' } }))
      }} />}
      {voice.result}
      <div className="ac-compose-row" style={capture ? {display:"none"} : undefined}>
        {/* ＋ 메뉴 (12/2 사용자 「Claude 데스크톱처럼 단순하게」): 아이콘 · 이름 · 있는 단축키만. 화면 고르기는 바로 옆 핀 단추 하나로.
          * 세 묶음 사이에 얇은 줄 (12/26 사용자가 고른 시안 A): 파일과 앱 안의 것 · 지금 화면 · 명령. 고른 글은 그 글 옆의 「대화에 붙이기」로 붙인다 */}
        <PopButton ui="붙이기 버튼" sheet={t('추가', 'Add')} name={t('추가', 'Add')} tip={t('추가 — 파일 · 노트 · 명령', 'Add files, notes, commands')} label={<span className="ac-pop-ico">{Icon.plus}</span>}>
          {(close) => {
            const item = (ico: ReactNode, name: string, run: () => void, key?: string, divided = false) => (
              <button role="menuitem" className={`ac-add-item${divided ? ' divided' : ''}`} onClick={() => { close(); run() }}>
                <span className="ac-add-ico" aria-hidden>{ico}</span><span className="ac-add-name">{name}</span>{key && <span className="muted mono ac-key">{key}</span>}
              </button>
            )
            return <>
              {item(Icon.clip, t('파일 · 그림 올리기', 'Upload files or images'), () => file.current?.click())}
              {(research || filesRid || claude) && item(Icon.pdf, research ? t('노트 · 프로젝트 파일 추가', 'Add notes or project files') : filesRid ? t('파일 추가', 'Add files') : t('커넥터 추가', 'Add a connector'), () => startToken('@'), '@')}
              {/* 폰은 줄이 좁아 화면 고르기가 이 안에 든다 (2027-01-02 시안 phone-composer) */}
              {phone && item(Icon.feedback, t('화면 고르기', 'Pick on screen'), () => setPicking(true), undefined, true)}
              {item(Icon.screen, t('지금 화면 추가', 'Add current screen'), () => addAttach({ kind: 'screen', ref: readableHash(), label: (placeOf(document.title).at(-1) ?? t('첫 화면', 'Start')).slice(0, 200), text: screenLine() }), undefined, !phone)}
              {keep && canRecord() && item(Icon.record, t('화면 녹화 (10초)', 'Record screen (10 s)'), () => record(keep))}
              {item(Icon.command, t('명령 · 스킬 고르기', 'Pick a command or skill'), () => startToken('/'), '/', true)}
            </>
          }}
        </PopButton>
        {/* 화면 고르기: 피드백 모드와 같은 핀 아이콘 하나 (11/30 시안 2절 안 A · 댓글 「대화에서 화면 요소 고르기는 지금 지도 아이콘으로」) */}
        {!phone && <button type="button" className="ac-pop-btn ac-screen-pick" data-ui="화면 고르기" data-tip={t('화면 고르기 — 화면 한 곳을 골라 붙이기', 'Pick on screen: attach a part of the screen')} aria-label={t('화면 고르기', 'Pick on screen')} onClick={() => setPicking(true)}><span className="ac-pop-ico">{Icon.feedback}</span></button>}
        {lead}
        <input ref={file} type="file" multiple hidden onChange={(e) => { void addFiles([...(e.target.files ?? [])]); e.target.value = '' }} />
        {!room?.plain && <>
        {!noTrust && !phone && <>
        <PopButton ui="맡기는 정도" longTip={!!settings.custom} tip={settings.custom ? t('직접 정한 권한입니다. 세부 패널 「이 대화의 권한」에서 봅니다 (⇧⇥)', 'Custom permissions; see "Permissions here" in the detail pane (⇧⇥)') : t(`권한: ${trustName} (⇧⇥)`, `Permissions: ${trustName} (⇧⇥)`)} wide label={<><span className="ac-pop-ico" aria-hidden>{trustIcon}</span><span className="ac-pop-text">{trustName} ▾</span></>}>
          {(close) => <TrustMenu list={trusts} now={settings.trust} hint={trustHint} onPick={(trust) => onSettings({ trust })} close={close} />}
        </PopButton>
        </>}
        {/* 모델과 생각 깊이는 따로 (11/9 11:07): 왼쪽에서 모델을 고르고, 그 모델이 받는 깊이를 오른쪽에서 */}
        {place}
        {!cloud && <ModelPick settings={settings} rid={rid} fixed={agentFixed} here={!!upTo?.here} onSettings={onSettings} sheet={phone}
          trust={phone && !noTrust ? { icon: trustIcon, name: trustName, part: (close) => <TrustPart list={trusts} now={settings.custom ? undefined : settings.trust} hint={trustHint} onPick={(trust) => onSettings({ trust })} close={close} /> } : undefined} />}
        </>}
        <span className="sp" />
        {voice.mic}
        {stopping
          ? <button className="ac-send stop" data-ui="대화 멈추기" data-tip={t('멈추기 (Esc)', 'Stop (Esc)')} aria-label={t('멈추기', 'Stop')} onClick={onStop}><span className="ac-stop-sq" aria-hidden /></button>
          : <button className="ac-send" data-ui="지시 보내기" data-tip={t('보내기 (⌘↵)', 'Send (⌘↵)')} aria-label={t('보내기', 'Send')} disabled={busy || !!hold || (!full.trim() && !attach.length && !images.length && !shooting)} onClick={() => void submit()}>{Icon.up}</button>}
      </div>
    </div>
  </>)
}

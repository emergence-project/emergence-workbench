import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useCmdEnter } from './cmdEnter'
import { commentsApi, ConflictError, type CommentEntry, type CommentFile, type NoteHighlight, type RecordFile } from './api'
import { bumpPending, keyOf, load, patch, revealComment, usePendingTick, useSlot, type CommentTarget } from './Comments'
import { clearRecordComposerRequest, useRecordComposerRequest } from './RecordContext'
import { PaintPicker } from './RecordMenus'
import { Icon } from './icons'
import { ListArea } from './parts/ListArea'
import { go } from './router'
import { useHighlightColor } from './ui'
import { classifiedRecordCount, inSideKinds, isDoneRecord, recordRoute, SIDE_KINDS, type PanelFilter } from './recordsPanelHelpers'
import { RecordBoard, INSTRUCTION_KIND, useBoardState, type BoardKind } from './RecordBoard'
import { flash } from './flash'
import type { RecordPlaceOf } from './RecordList'
import { recordWrites, useRecordActions } from './useRecordActions'
import { setRecordsWide } from './noteScreen'
import { calledAgent, LIBRARY_RID } from '@rw/core'
import { chooseRecordFilter, chooseRecordPlace } from './workRecords'
import { recordDrafts, attachRecordDraft, type ComposerDraft } from './recordDrafts'
import { t } from './i18n'
import { recordTitleLabel } from './recordLabels'
import { uiShown } from './uiNames'
import { RecordPointer, type PointedPart } from './RecordPointer'
import { useRecords } from './projectQueries'
import { RecordArchive, useArchivedReveal } from './RecordArchive'
import { usePanelTurnTop } from './RecordsPanelTurns'
import { Empty } from './parts/Empty'
import { Button, IconButton, TextButton } from './parts/Button'
import { Banner } from './parts/Banner'

/** 넓게 보기로 넘어갈 때의 종류 필터: 하나만 골랐으면 그 종류, 아니면 전체 */
const tabFilter = (kinds: ReadonlySet<BoardKind>): PanelFilter => { const [only] = kinds; return kinds.size === 1 && only !== INSTRUCTION_KIND ? only! : '전체' }
const CLASSIFY_TIP = t('Claude(작은 모델)가 분류 전 기록을 메모 · 할 일 · 질문으로 나눕니다', 'Claude (a small model) sorts unsorted records into memos, to-dos, and questions')
// Keep a pending target disabled even when its sidebar unmounts and opens again.
const classifying = new Set<string>()
const NO_FILES: RecordFile[] = []

export function RecordsPanel({ rid, target, firstPartOf, onOpenPdf, placeOf }: {
  rid: string; target: CommentTarget; firstPartOf(target: string): string | undefined
  onOpenPdf(file: RecordFile): boolean
  /** 붙은 곳을 줄 번호 대신 이 이름으로 (개념노트는 절 이름, 10/18) */
  placeOf?: RecordPlaceOf
}) {
  const slot = useSlot(rid, target.target)
  // 자동 분류 중(classifying)이 바뀌면 다시 그린다
  usePendingTick()
  const key = keyOf(rid, target.target)
  const activeKey = useRef<string | null>(key)
  activeKey.current = key
  useEffect(() => { activeKey.current = key; return () => { activeKey.current = null } }, [key])
  const classifying_ = classifying.has(key)
  const unsorted = slot.file?.comments.filter((c) => c.unsorted) ?? []
  const project = target.target === 'project'
  const many = project
  const recordsQuery = useRecords(rid, many)
  const files = recordsQuery.data?.files ?? NO_FILES
  const error = recordsQuery.error?.message ?? null
  // 프로젝트 기록에서는 판단할 지시 · 검토할 문서도 맨 위에 (명세 59: 기록 화면과 같은 내 차례)
  const turnTop = usePanelTurnTop(rid, project && rid !== LIBRARY_RID)
  // 둘째 줄 (11/28 결정): 왼쪽 수, 오른쪽 필터 · 정렬 · 선택. 필터는 종류마다 체크, 정렬은 최근 것 · 오래된 것
  const board = useBoardState()
  const { setKinds, setDoneOpen, setPicked } = board
  // 완료한 것과 여럿 선택은 대상을 바꿀 때마다 접고 끈다
  useEffect(() => { setDoneOpen(false); setPicked(null) }, [rid, target.target, setDoneOpen, setPicked])
  const shown = useMemo(() => project ? files : slot.file ? [slot.file] : [], [project, files, slot.file])
  // 고른 기록이 보이게 필터 · 상태를 맞추는 것은 고른 기록이 바뀔 때 한 번만 (10/20 검토: 할 일을 체크할 때마다 "완료"로 넘어갔다).
  // 저장 바로 뒤에는 새 기록이 아직 목록에 없을 수 있어, 찾을 때까지 기다린다
  const aligned = useRef<string | null>(null)
  useEffect(() => {
    if (!slot.active || aligned.current === slot.active) return
    const comments = project ? files.find((file) => file.target === target.target)?.comments ?? [] : slot.file?.comments ?? []
    if (!comments.some((c) => c.id === slot.active)) return
    aligned.current = slot.active
    const entry = comments.find((c) => c.id === slot.active)!
    if (entry.kind === '하이라이트') return
    setKinds((current) => inSideKinds(entry, current) ? current : new Set(SIDE_KINDS))
    if (isDoneRecord(entry)) setDoneOpen(true)
  }, [slot.active, slot.file, files, project, target.target, setKinds, setDoneOpen])
  // 검색에서 고른 보관 기록 (11/29): 「보관」은 종류를 거르지 않을 때만 보이므로 필터를 푼다
  const archivedWant = useArchivedReveal()
  useEffect(() => {
    if (archivedWant && archivedWant.rid === rid && (project || archivedWant.target === target.target)) setKinds((current) => current.size === SIDE_KINDS.length ? current : new Set(SIDE_KINDS))
  }, [archivedWant, rid, project, target.target, setKinds])
  const open = (file: RecordFile, c?: CommentEntry) => {
    if (many && !(c?.page && onOpenPdf(file))) {
      const route = recordRoute(rid, file, firstPartOf)
      if (route) go(route)
    }
    if (c && !c.lost) revealComment(rid, file.target, c.id)
  }
  // 머리줄의 「넓게 보기」: 고른 종류 그대로, 지금 보던 노트를 왼쪽 기록 화면에서 골라 둔 채로 연다 (10/14 13:33, 10/28 22:25). 지식 라이브러리에는 기록 화면이 없다
  const wide = useRef<() => void>(() => undefined)
  wide.current = () => { chooseRecordFilter(tabFilter(board.kinds)); chooseRecordPlace(many ? null : slot.file?.target ?? target.target); go({ page: 'records', rid }) }
  useEffect(() => {
    if (rid === LIBRARY_RID) return
    const openWide = () => wide.current()
    setRecordsWide(openWide)
    return () => setRecordsWide(null)
  }, [rid])
  const classify = async () => {
    const file = slot.file
    if (!file || !unsorted.length || classifying.has(key)) return
    classifying.add(key); bumpPending()
    try {
      const updated = await commentsApi(rid).classify(file.target, file.hash)
      patch(key, { file: updated })
      if (activeKey.current === key) flash(t(`${classifiedRecordCount(file.comments, updated.comments)}개를 나눴습니다`, `Sorted ${classifiedRecordCount(file.comments, updated.comments)}`))
    } catch (e) {
      if (e instanceof ConflictError) await load(rid, file.target, true)
      if (activeKey.current === key) flash((e as Error).message)
    } finally { classifying.delete(key); bumpPending() }
  }
  return <section className="records-panel" data-ui="적기">
    <RecordBoard rid={rid} state={board} files={shown} allKinds={SIDE_KINDS} showSource={project} placeOf={placeOf} onOpen={open} listUi="적기 목록" top={turnTop}
      ready={shown.length > 0 && !error} emptyText={t('아직 기록이 없습니다. 아래에서 적어 보세요.', 'No records yet. Write one below.')}
      between={(unsorted.length > 0 || classifying_) && <div className="records-classify">
        <TextButton data-ui="자동 분류 버튼" data-tip={CLASSIFY_TIP} disabled={classifying_} onClick={() => void classify()}>{classifying_ ? t('분류하는 중…', 'Sorting…') : t(`자동 분류 ${unsorted.length}개`, `Auto-sort ${unsorted.length}`)}</TextButton>
      </div>}
      head={error && <Banner danger>{error}</Banner>}
      footer={(filtered) => <>
        {!filtered && <RecordArchive rid={rid} target={project ? undefined : target.target} onChanged={() => { if (!project) void load(rid, target.target, true) }} />}
        {!shown.length && !error && <Empty className="records-empty">{slot.error ?? t('불러오는 중…', 'Loading…')}</Empty>}
        {!project && !!slot.file?.highlights.some((h) => h.lost) && <LostHighlights rid={rid} file={slot.file} />}
      </>} />
    <RecordComposer key={`${rid}|${target.target}`} rid={rid} target={target} />
  </section>
}

function LostHighlights({ rid, file }: { rid: string; file: CommentFile }) {
  const { busy, run } = useRecordActions(rid, { report: 'flash' })
  const remove = (h: NoteHighlight) => run(file.target, async (w) => {
    await w.remove(file.target, h.id, file.hash)
    flash(t('지웠습니다', 'Deleted'), { label: t('되돌리기', 'Undo'), run: () => { void w.add(file.target, {
      kind: '하이라이트', title: file.title, source: file.source, text: h.body ?? '', quote: h.quote, color: h.color,
      line: h.line, prefix: h.prefix, suffix: h.suffix, page: h.page, rects: h.rects,
    }).catch((e: Error) => flash(e.message)) } })
  })
  return <details className="record-lost"><summary>{t('자리를 잃은 하이라이트', 'Highlights that lost their place')} · {file.highlights.filter((h) => h.lost).length}</summary>
    {file.highlights.filter((h) => h.lost).map((h) => <div className="record-lost-row" key={h.id}><blockquote className="record-quote" style={{ borderColor: `var(--paint-${h.color})` }}>{h.quote}</blockquote><IconButton className="tip-end" data-tip={t('삭제', 'Delete')} aria-label={t('삭제', 'Delete')} disabled={busy} onClick={() => void remove(h)}>{Icon.trash}</IconButton></div>)}
  </details>
}

export function RecordComposer({ rid, target, compact = false }: { rid: string; target: CommentTarget; /** 쓰지 않을 때는 한 줄 (넓은 기록 화면, 12/26): 누르거나 적던 글이 있으면 펼친다 */ compact?: boolean }) {
  const key = keyOf(rid, target.target)
  const defaultColor = useHighlightColor()
  const request = useRecordComposerRequest()
  const state = useSyncExternalStore((listener) => recordDrafts.subscribe(key, listener), () => recordDrafts.read(key, defaultColor))
  const { draft, error } = state
  const busy = state.pending !== null
  const setDraft = (next: ComposerDraft) => recordDrafts.write(key, next)
  const area = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (busy || !request || request.rid !== rid || request.target.target !== target.target) return
    const next = attachRecordDraft(draft, request.draft, defaultColor)
    // 「질문」으로 연 입력란은 @claude를 먼저 적어 준다 (11/21 안 A3: 질문 = @로 부른 메모)
    const fill = request.fill
    setDraft(fill ? { ...next, text: fill.kind === '질문' ? (calledAgent(fill.text || next.text) ? fill.text || next.text : `@claude ${fill.text || next.text}`) : fill.text || next.text, kind: fill.kind === '할 일' ? '할 일' : '메모' } : next)
    clearRecordComposerRequest(request.nonce)
    area.current?.focus()
  }, [request, rid, target.target, busy]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    const ticket = recordDrafts.begin(key, defaultColor)
    if (!ticket) return
    const draft = ticket.draft
    let error: string | null = null
    try {
      const a = draft.attachment
      const result = await recordWrites(rid).add(target.target, { kind: draft.kind, title: target.title, source: target.source, text: draft.text,
        ...a, ...(a.quote && { color: draft.color }) })
      patch(key, { active: result.entry.id })
    } catch (e) { error = (e as Error).message }
    finally { recordDrafts.finish(key, ticket, defaultColor, error); requestAnimationFrame(() => area.current?.focus()) }
  }
  const a = draft.attachment
  const [pointing, setPointing] = useState(false)
  const pick = useCallback((p: PointedPart) => {
    setPointing(false)
    const current = recordDrafts.read(key, defaultColor).draft
    recordDrafts.write(key, { ...current, attachment: { ...current.attachment, ...p } })
    requestAnimationFrame(() => area.current?.focus())
  }, [key, defaultColor])
  const cancelPointing = useCallback(() => setPointing(false), [])
  const sendKey = useCmdEnter(() => { if (draft.text.trim() && !busy) void save() })
  // @로 에이전트를 부른 메모는 보내는 것이라 「보내기」, 그 밖은 「저장」 (10/28 피드백 22:18, 11/21 안 A3)
  const sends = draft.kind === '메모' && !!calledAgent(draft.text)
  const todo = draft.kind === '할 일'
  const where = target.target === 'project' ? t('이 프로젝트', 'This project') : recordTitleLabel(target.title)
  const [within, setWithin] = useState(false)
  const small = compact && !within && !pointing && !busy && !error && !draft.text && !a.part && !a.quote
  return <div className={small ? 'record-composer is-small' : 'record-composer'} data-ui="적기 칸" onFocus={() => setWithin(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setWithin(false) }} onKeyDown={sendKey.onKeyDown} onCompositionEnd={sendKey.onCompositionEnd}>
    {pointing && <RecordPointer onPick={pick} onCancel={cancelPointing} />}
    {a.part && <div className="record-attached"><span title={a.part}>{t('가리킨 곳', 'Pointed at')} · {uiShown(a.part)}{a.partText && ` “${a.partText}”`}</span><IconButton sm aria-label={t('가리킨 곳 제거', 'Remove pointed part')} title={t('제거', 'Remove')} disabled={busy} onClick={() => setDraft({ ...draft, attachment: { ...a, part: undefined, partText: undefined } })}>×</IconButton></div>}
    {a.quote && <>
      {/* 고른 글과 그 색을 한 줄로: 맨 앞 색 동그라미를 누르면 색을 바꾼다 (10/19 피드백 10:09) */}
      <div className="record-attached"><PaintPicker color={draft.color} disabled={busy} onChange={(color) => setDraft({ ...draft, color })} /><span title={a.quote}>{t('고른 글', 'Selection')}{a.line ? t(` · ${a.line}줄`, ` · line ${a.line}`) : a.page ? t(` · ${a.page}쪽`, ` · p. ${a.page}`) : ''} “{a.quote}”</span><IconButton sm aria-label={t('고른 글 제거', 'Remove selection')} title={t('제거', 'Remove')} disabled={busy} onClick={() => setDraft({ ...draft, attachment: {} })}>×</IconButton></div>
    </>}
    {/* 댓글 입력란(ComposeBox)과 같은 상자와 ↑ (12/26). 가리키기 · 할 일 칩이 있어 아랫줄만 따로 그린다 */}
    <div className="ac-composer ac-composer-sm fbp-compose">
      <div className="ac-input">
        <ListArea ref={area} rows={small ? 1 : 2} agents={!todo} aria-label={t('기록 입력란', 'Record input')} placeholder={`${compact && target.target !== 'project' ? t(`${where}에 남길 기록`, `A record for ${where}`) : target.target === 'project' ? t('이 프로젝트에 남길 기록', 'A record for this project') : target.target.startsWith('topic-') ? t('이 주제에 남길 기록', 'A record for this topic') : target.target.startsWith('concept-') ? t('이 개념노트에 남길 기록', 'A record for this concept note') : t('이 노트·PDF에 남길 기록', 'A record for this note or PDF')} · ${t('@로 에이전트 부르기 · 노트 찾기', '@ calls an agent or finds a note')}`} value={draft.text} disabled={busy}
          onText={(text) => setDraft({ ...draft, text })} />
      </div>
      <div className="fbp-compose-row record-composer-actions" hidden={small}>
        {/* 아랫줄 왼쪽: 가리키기와 남길 곳 (10/15 사용자 코멘트), 오른쪽: 저장 */}
        <IconButton on={pointing} data-ui="가리키기" data-tip={t('가리키기: 이 기록이 화면 어디에 대한 것인지 고릅니다', 'Point: choose the part of the screen this record is about')} aria-label={t('가리키기', 'Point')} aria-pressed={pointing} disabled={busy} onClick={() => setPointing((v) => !v)}>{Icon.point}</IconButton>
        {/* 종류 줄 대신 「할 일」 칩 하나 (11/21 안 A3): 켜면 할 일, 끄면 메모 */}
        <Button sm on={todo} className="record-todo-chip" data-ui="할 일 칩" aria-pressed={todo} disabled={busy} data-tip={todo ? t('할 일로 남깁니다. 다시 누르면 메모', 'Saved as a to-do. Press again for a memo') : t('할 일로 남기기', 'Save as a to-do')} onClick={() => setDraft({ ...draft, kind: todo ? '메모' : '할 일' })}><span className="record-kind-ico" aria-hidden>{Icon.todo}</span>{t('할 일', 'To-do')}</Button>
        <span className="record-where" data-ui="남길 곳" title={target.source}>{t('남길 곳', 'Saved to')} <b>{where}</b></span>
        <span className="sp" /><button type="button" className="ac-send tip-end" data-ui="기록 보내기" data-tip={state.pending !== null ? (sends ? t('보내는 중…', 'Sending…') : t('저장 중…', 'Saving…')) : sends ? t('보내기 (⌘↵)', 'Send (⌘↵)') : t('저장 (⌘↵)', 'Save (⌘↵)')} aria-label={sends ? t('보내기', 'Send') : t('저장', 'Save')} disabled={busy || !draft.text.trim()} onClick={() => void save()}>{Icon.up}</button></div>
    </div>
    {error && <Banner danger>{error}</Banner>}
  </div>
}

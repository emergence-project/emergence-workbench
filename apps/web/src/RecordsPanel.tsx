import { useEffect, useMemo, useRef } from 'react'
import { commentsApi, ConflictError, type CommentEntry, type CommentFile, type NoteHighlight, type RecordFile } from './api'
import { bumpPending, keyOf, load, patch, revealComment, usePendingTick, useSlot, type CommentTarget } from './commentStore'
import { Icon } from './icons'
import { RecordComposer } from './RecordComposer'
import { go } from './router'
import { classifiedRecordCount, inSideKinds, isDoneRecord, recordRoute, SIDE_KINDS, type PanelFilter } from './recordsPanelHelpers'
import { RecordBoard, INSTRUCTION_KIND, useBoardState, type BoardKind } from './RecordBoard'
import { flash } from './flash'
import type { RecordPlaceOf } from './RecordList'
import { useRecordActions } from './useRecordActions'
import { setRecordsWide } from './noteScreen'
import { LIBRARY_RID } from '@rw/core'
import { chooseRecordFilter, chooseRecordPlace } from './workRecords'
import { t } from './i18n'
import { useRecords } from './projectQueries'
import { RecordArchive, useArchivedReveal } from './RecordArchive'
import { usePanelTurnTop } from './RecordsPanelTurns'
import { Empty } from './parts/Empty'
import { IconButton, TextButton } from './parts/Button'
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

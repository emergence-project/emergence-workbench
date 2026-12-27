import { useEffect, useMemo, useState } from 'react'
import { briefShown, docHunks, mergeDoc, readSpecDoc, REPORT_LINES, REPORT_PARTS, sectionAt, splitFront, withBody, type DocHunk } from '@rw/core'
import type { AppDocFile } from '../api'
import { InfoOrAgent } from '../AgentSide'
import type { AutoDoc } from '../ChatChips'
import { ConceptEditor } from '../ConceptEditor'
import { flash } from '../flash'
import { t } from '../i18n'
import { EditViewPick, type EditView } from '../NoteToolbar'
import { openRight, rightModeNow, setRightMode, useRightSlotsOwner, type RightMode } from '../noteScreen'
import type { RenderOptions } from '../ObsidianMarkdown'
import { Button, TextButton } from '../parts/Button'
import { PaneHead } from '../parts/PageHead'
import { usePickEditOwner } from '../pickEdit'
import { ScreenInfoPane } from '../ScreenInfo'
import { useDocAgent } from './claims'
import { DocCrumb, LockMark, Sec } from './docParts'
import { APPROVAL, openAt, PieceEdit, SpecEdit } from './SpecEdit'
import { PART_NAMES } from './SpecParts'
import { discardDraft, docDraft, dropDraft, keepDraft, type DocDraft } from './drafts'
import type { DocsModel, SpecRow } from './model'
import { hasLine, posOf, spotOf, type Spot } from './text'
import { Changes, mergeWords, noApproval, RawLine, useSend } from './write'

/**
 * 글을 직접 고치는 화면 (명세 133 PR 5 · 12/27 통일안). 연필은 글 전체를, 고른 글의 「수정」과 빈 칸의 「쓰기」는 그 자리만 연다.
 * 노트와 같은 편집기이고, 저장이 PR을 열기 때문에 저절로 저장하지 않는다. 내가 바꾼 곳은 오른쪽 사이드바의 「수정 검토」에 보인다.
 * 쓰던 글은 이 브라우저에 남는다(drafts.ts). 연 뒤 main의 글이 바뀌면 새 글 위에 내가 바꾼 곳을 얹는다.
 */
interface Placed { base: string; body: string; missed: DocHunk[]; moved: boolean }
/** 남긴 글을 지금의 글 위에 놓는다 */
export function placeDraft(now: string, d: Pick<DocDraft, 'base' | 'body' | 'missed'> | null): Placed {
  if (!d) return { base: now, body: splitFront(now).body, missed: [], moved: false }
  // 앞서 얹지 못한 줄도 잃지 않는다
  const had = d.missed ?? []
  if (d.base === now) return { base: now, body: d.body, missed: had, moved: had.length > 0 }
  const m = mergeDoc(d.base, withBody(d.base, d.body), now)
  return { base: now, body: splitFront(m.text).body, missed: [...had, ...m.missed], moved: true }
}

/** 읽는 화면이 열두 칸으로 보이는 명세인가: 고칠 때도 같은 칸으로 연다 (DocView의 report와 같은 글) */
export const inParts = (row: SpecRow | undefined) => row?.spec?.kind === 'spec' && !row.spec.design
/** 칸의 번호. 정한 이름이 아니면 0 */
const partNo = (name: string | null | undefined) => REPORT_PARTS.findIndex((x) => x === name) + 1
/** 화면에서 고른 곳이 글의 어느 자리인가. 고칠 수 없는 곳(제목 · 앱이 적은 줄 · 승인 칸 · 이미 연 편집기)이면 null */
export function pickedSpot(start: Element, picked: string, body: string, parts: boolean): Spot | null {
  if (start.closest('.cn-edit')) return null
  // 앱이 카드로 보인 물음처럼 한 요소에 여러 줄이 이어진 곳은 고른 글로 찾는다
  const block = start.closest('li, p, h1, h2, h3, h4, h5, h6, td, th, pre')?.textContent?.trim() ?? '', line = [block, picked.split('\n')[0]!].find((x) => hasLine(body, x)) ?? block
  if (parts) {
    const n = partNo(start.closest('[data-ui="명세의 칸"]')?.getAttribute('data-ui-item'))
    return n && n !== APPROVAL ? spotOf(body, n, line) : null
  }
  const page = start.closest('article')
  if (!page || !start.closest('.ob-md')) return null
  // 고른 글 앞의 마지막 제목이 그 절이다. 이름이 같은 절이 여럿이면 몇째인지까지 본다
  const heads = [...page.querySelectorAll('.ob-md :is(h1, h2, h3, h4, h5, h6)')], name = (x: Element) => x.textContent?.trim() ?? ''
  const at = heads.filter((h) => h.contains(start) || !!(h.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING)).length - 1, own = heads[at]
  return spotOf(body, 0, line, own && { text: name(own), nth: heads.slice(0, at).filter((h) => name(h) === name(own)).length })
}

/** 대화에 붙일 고치던 글: 저장하지 않은 줄만. 첨부의 글 한도(4000자) 안에서 자른다 */
export function unsavedWords(from: string, to: string): string {
  const lines = docHunks(from, to).flatMap((h) => { const where = h.add.length ? sectionAt(to, h.to) : sectionAt(from, h.at); return [where && `[${where}]`, ...h.del.map((l) => `- ${l}`), ...h.add.map((l) => `+ ${l}`)].filter((x) => x !== null && x !== '') })
  const all = `${t('내가 고치는 중이고 아직 저장하지 않은 곳', 'Lines I am editing and have not saved')}:\n${lines.join('\n')}`
  return all.length > 4000 ? `${all.slice(0, 3999)}…` : all
}

/** 아직 승인하지 않은 명세의 양식: 빈 칸과 「승인할 내용」의 줄 수 */
function FormLine({ path, text }: { path: string; text: string }) {
  const empty = useMemo(() => readSpecDoc(text, { file: path }).gaps.filter((g) => g !== 'long'), [path, text]), lines = useMemo(() => briefShown(splitFront(text).body)?.lines ?? null, [text])
  const names = empty.map((g) => { const n = partNo(g); return n ? `${n} ${PART_NAMES[REPORT_PARTS[n - 1]!]}` : g })
  return <div className="file-notice" data-ui="양식 안내"><span><b>{t('양식', 'Form')}</b> · {names.length ? `${t('빈 칸', 'Empty')}: ${names.join(' · ')}` : t('빈 칸 없음', 'No empty parts')}{lines !== null && ` · ${t(`승인할 내용(1–6) ${lines} / ${REPORT_LINES}줄`, `What you approve (1–6): ${lines} / ${REPORT_LINES} lines`)}${lines > REPORT_LINES ? ` · ${t(`${lines - REPORT_LINES}줄 넘음`, `${lines - REPORT_LINES} over`)}` : ''}`}</span></div>
}

export function DocEdit({ model, path, title, file, row, line, spot, opts, rightOpen, attached, onSaved, onClose }: {
  model: DocsModel; path: string; title: string; file: AppDocFile & { text: string; hash: string }; row: SpecRow | undefined
  /** 읽던 자리의 글 */
  line: string | undefined
  /** 이 자리만 연다. 없으면 글 전체 */
  spot: Spot | undefined
  opts: RenderOptions; rightOpen: boolean; /** 「에이전트 대화」에 붙는 이 글 */ attached: AutoDoc; onSaved(m: string): void; onClose(): void
}) {
  const [placed, setPlaced] = useState<Placed & { n: number; hash: string; at: number }>(() => { const p = placeDraft(file.text, docDraft(path)); return { ...p, n: 0, hash: file.hash, at: line ? posOf(p.body.replace(/\r/g, ''), line) : 0 } })
  const [body, setBody] = useState(placed.body), [view, setView] = useState<EditView>('live'), [kept, setKept] = useState(true)
  const parts = inParts(row), [open, setOpen] = useState(() => (spot ? openAt(placed.body, spot) : null))
  const { busy, write } = useSend()
  const next = useMemo(() => withBody(placed.base, body), [placed.base, body]), changed = next !== placed.base
  // 자리를 고치는 동안 다른 곳을 골라 「수정」을 누르면 그 자리로 옮긴다. 앞에서 고친 글은 본문에 들어 있다
  usePickEditOwner(open ? (start, text) => { const to = pickedSpot(start, text, body, parts); return to && (() => setOpen(openAt(body, to))) } : null)
  useRightSlotsOwner(EDIT_SLOTS)
  // 정보 칸을 보다가 편집기를 열면 내가 바꾼 곳부터 보인다. 닫으면 수정 검토가 없는 화면이라 저절로 정보로 돌아간다
  useEffect(() => { if (rightModeNow() === 'info') setRightMode('review') }, [])
  const doc = useMemo<AutoDoc>(() => (changed ? { file: path, title: `${t('고치는 중', 'Editing')} · ${title}`, text: unsavedWords(placed.base, next) } : attached), [changed, path, title, placed.base, next, attached.title]) // eslint-disable-line react-hooks/exhaustive-deps -- attached는 그릴 때마다 새 것이다
  const agent = useDocAgent(model.admin, doc, onSaved)
  const edit = (b: string) => { setBody(b); setKept(keepDraft({ path, title, base: placed.base, body: b, at: Date.now(), ...(placed.missed.length && { missed: placed.missed }) })) }
  const save = async () => {
    if (!changed || busy) return
    const r = await write({ op: 'save', path, hash: placed.hash, body })
    if (r?.changed) {
      const p = placeDraft(r.changed.text, { base: placed.base, body, missed: placed.missed })
      setPlaced({ ...p, n: placed.n + 1, hash: r.changed.hash, at: 0 }); setBody(p.body); setOpen(open && openAt(p.body, open.spot))
      keepDraft({ path, title, base: p.base, body: p.body, at: Date.now(), ...(p.missed.length && { missed: p.missed }) })
    } else if (r) { dropDraft(path); flash(t('저장했습니다', 'Saved')); onClose() }
  }
  const spec = row?.spec?.approved && row.spec.kind === 'spec'
  const how = `${t('저장하면 이 글만 바꾼 PR이 열리고', 'Saving opens a pull request with this doc only')}${mergeWords(model.highRisk(path))}`
  // 저장이 승인이 되는 글만 알린다. 저장한 뒤의 길은 「저장」의 툴팁에 있다
  const note = row?.spec?.changedSections.length ? noApproval()
    : spec ? t('승인한 명세입니다. 승인할 내용 · 목표 · 완료 조건 · 하지 않을 것 · 건드릴 영역을 직접 고쳐 저장하면 승인한 것으로 적습니다.', 'This spec is approved. If you change "What you approve", the goal, conditions, exclusions or areas yourself and save, that is recorded as your approval.')
    : file.locked && row?.spec?.kind !== 'spec' ? t('잠긴 글입니다. 내가 고쳐 저장하면 승인한 것으로 봅니다.', 'This doc is locked. Saving your own edit counts as approval.') : null
  const shared = { title, opts, onBody: edit, onSave: () => void save(), onCancel: () => { if (!changed) onClose() } }
  return <main className={`stage full${rightOpen ? ' about-with-side' : ''}`} data-ui="앱 문서 글">
    <section className="pane file-tab">
      <PaneHead className="about-tools ad-edit-head" ui="편집 머리줄">
        <DocCrumb model={model} path={path} title={title} />{file.locked && <LockMark />}
        {!open && <EditViewPick view={view} onView={setView} />}
        <span className="ad-acts" data-ui="글에 하는 일">
          {changed && <span className="muted ad-kept" data-ui="남겨 둠" role="status">{kept ? t('고치는 중 · 이 컴퓨터에 남겨 둠', 'Editing · kept on this computer') : t('이 컴퓨터에 남기지 못함', 'Could not be kept on this computer')}</span>}
          <Button sm data-ui="고치기 취소" disabled={busy} onClick={() => { discardDraft(path); onClose() }}>{t('취소', 'Cancel')}</Button>
          <Button sm primary data-ui="글 저장" className="tip-wrap tip-end" data-tip={how} disabled={!changed || busy} onClick={() => void save()}>{t('저장', 'Save')}</Button>
        </span>
      </PaneHead>
      {placed.moved && <div className="file-notice" data-ui="그새 바뀜" role="alert"><span>{t('글을 고치는 동안 main의 글이 바뀌었습니다. 새 글 위에 내가 바꾼 곳을 얹었습니다.', 'The doc on main changed while you were editing. Your changes are placed on the new text.')}{placed.missed.length > 0 && ` ${t(`${placed.missed.length}곳은 같은 줄이 함께 바뀌어 얹지 못했습니다. 「수정 검토」에서 봅니다.`, `${placed.missed.length} could not be placed because the same lines changed. See Edit review.`)}`}</span>
        <TextButton onClick={() => openRight('review')}>{t('수정 검토 ›', 'Edit review ›')}</TextButton></div>}
      {!open && parts && !row?.spec?.approved && <FormLine path={path} text={next} />}
      {note && <div className="file-notice" data-ui="저장 안내"><span>{note}</span></div>}
      {!open ? <ConceptEditor key={placed.n} initial={body} options={opts} editView={view} at={placed.at} label={t('글의 본문', 'Doc text')} hint={t('본문을 적습니다.', 'Write the text.')} onChange={edit} onSave={() => void save()} onCancel={(dirty) => { if (!dirty && !changed) onClose() }} />
        : parts ? <SpecEdit key={placed.n} {...shared} open={open} onWrite={(n) => setOpen(openAt(body, { n, i: 0 }))} /> : <PieceEdit key={placed.n} {...shared} open={open} />}
    </section>
    {rightOpen && <InfoOrAgent ui="앱 문서 정보" infoClass="about-rs" ownSlots={false} onSaved={onSaved} agent={agent} review={<>
      <div className="rs-head rs-name"><span className="rs-name-t">{t('수정 검토', 'Edit review')}</span></div>
      <div className="rs-scroll"><div className="note-info about-info ad-info" data-ui="내 수정">
        <Changes from={placed.base} to={next} />
        {placed.missed.length > 0 && <Sec ui="얹지 못한 곳" name={t('얹지 못한 내 글', 'My text that could not be placed')} n={placed.missed.length}>{placed.missed.map((h, n) => <div key={n} className="kcard-diff ad-hunk">{h.add.map((l, i) => <RawLine key={i} text={l} />)}</div>)}</Sec>}
      </div></div></>}>
      <ScreenInfoPane page="docs" name={title} />
    </InfoOrAgent>}
  </main>
}
const EDIT_SLOTS: RightMode[] = ['info', 'review', 'agent']

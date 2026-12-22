import { useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { canPutInNote, claimLink, claimLinkState, claimParagraph, markHash, refKey, type ClaimRef } from '@rw/core'
import type { ClaimNotes } from '@rw/core/contract/claimNotes'
import type { Claim, TaskMarks, TaskV2 } from '@rw/core/contract/tasks'
import { ConflictError, notesApi, tasksApi, type NoteRow, type Task } from './api'
import { claimCaution, openClaimInNote } from './claimLinks'
import { useConceptRender } from './conceptRender'
import { flash } from './flash'
import { lang, plural, t } from './i18n'
import { ObsidianMarkdown } from './ObsidianMarkdown'
import { Button, TextButton } from './parts/Button'
import { Card } from './parts/Card'
import { EvidenceList, EvidenceRow } from './parts/Facts'
import { Select } from './parts/Select'
import { Tag } from './parts/Tag'
import { qk } from './queries'

/**
 * 「노트에 반영」 (명세 109, 규칙은 명세 102 절 9): 사용자가 승인한 주장을 고른 노트와 절에 넣는다. 에이전트를 부르지 않는다.
 * 어느 노트에 들었는지는 노트 본문의 출처 링크에서 서버가 계산한다(notes). 넣은 문단은 수정 검토에 올라간다.
 */

type Row = ClaimNotes['notes'][number]
const DOC = 'doc'
/** 묻는 줄을 접어 둔 것: 주장과 판마다. 앱을 다시 열면 다시 묻는다 (저장하지 않는다) */
const left = new Set<string>()

/** 반영할 수 없는 까닭 한 줄 (승인한 주장) */
function whyNot(c: Claim, result: 'match' | 'changed' | 'unable' | undefined): string {
  if (c.replacedBy) return t('다른 주장으로 바뀌어 반영하지 못합니다.', 'Replaced by another claim, so it cannot go into a note.')
  if (!result) return t('근거를 확인하는 중입니다.', 'Checking the evidence.')
  return result === 'changed' ? t('다시 보고 승인하면 반영할 수 있습니다.', 'Look again and approve it before it can go into a note.') : t('근거를 판정 때와 비교하지 못해 반영하지 못합니다.', 'The evidence could not be compared with the verdict, so it cannot go into a note.')
}

/** 작업 문서가 쓰는 묶음: 주장 카드의 줄 · 단추 · ⋯ 항목과 문서 아래 단추. 반영 창은 한 번에 하나만 연다 */
export function useClaimToNote({ rid, task, v2, marks, canWrite }: { rid: string; task: Task; v2: TaskV2; marks: TaskMarks | undefined; canWrite: boolean }) {
  const [open, setOpen] = useState<{ from: string; ids: string[] } | null>(null)
  const [, redraw] = useState(0)
  const notes = useQuery({ queryKey: qk.claimNotes(rid, task.id), queryFn: () => tasksApi(rid).notes(task.id), refetchOnMount: 'always' }).data ?? []
  const rows = useQuery({ queryKey: qk.notes(rid), queryFn: () => notesApi(rid).list() }).data ?? []
  const resultOf = (c: Claim) => marks?.claims.find((m) => m.id === c.id)?.result
  const can = (c: Claim) => canPutInNote(c, resultOf(c))
  const refOf = (c: Claim): ClaimRef => ({ task: task.id, claim: c.id, mark: c.mark ? markHash(c.mark) : '' })
  const jump = (n: Row) => openClaimInNote(rid, n, keyOf(rows, n.file))
  const box = (from: string) => open?.from === from && <NotePicker rid={rid} task={task} claims={v2.claims.filter((c) => open.ids.includes(c.id) && can(c))} refOf={refOf} notes={rows} held={notes} onJump={jump} onClose={() => setOpen(null)} />

  /** 카드의 사실 줄: 이 주장이 든 노트 */
  const row = (c: Claim): ReactNode => {
    const mine = notes.filter((n) => n.claim === c.id)
    return mine.length > 0 && <><dt>{t('노트', 'Note')}</dt><dd data-ui="노트에 반영됨"><EvidenceList>{mine.map((n) => {
      const caution = marks && claimCaution(claimLinkState(c, n.mark, resultOf(c)), c.replacedBy)
      return <EvidenceRow key={`${n.file}@${n.mark}`}>
        <TextButton type="button" onClick={() => jump(n)}>{t(`노트에 반영됨: ${n.title}`, `In note: ${n.title}`)}</TextButton>
        {n.reviewing && <Tag line>{t('수정 검토 중', 'In edit review')}</Tag>}
        {caution && <Tag caution>{caution}</Tag>}
      </EvidenceRow>
    })}</EvidenceList></dd></>
  }
  /** 카드 본문의 끝: 다시 반영할지 묻는 줄과 반영 단추 · 창 */
  const foot = (c: Claim): ReactNode => {
    if (!canWrite || c.verdict !== 'approve') return null
    const ready = can(c), ref = refOf(c)
    const again = ready ? notes.filter((n) => n.claim === c.id && n.again && !left.has(`${n.file} ${refKey(ref)}`)) : []
    return <div className="td-put">
      {again.map((n) => <Again key={`${n.file}@${n.mark}`} rid={rid} task={task} n={n} now={ref} onLeave={() => { left.add(`${n.file} ${refKey(ref)}`); redraw((x) => x + 1) }} />)}
      {open?.from === c.id && ready ? box(c.id) : <div className="td-line">
        <Button sm disabled={!ready} data-ui="노트에 반영" onClick={() => setOpen({ from: c.id, ids: [c.id] })}>{t('노트에 반영', 'Put in a note')}</Button>
        {!ready && <span className="muted">{whyNot(c, resultOf(c))}</span>}
      </div>}
    </div>
  }
  /** ⋯ 맨 아래 「출처 링크 복사」: 손으로 쓰는 글에 붙이면 반영한 것과 똑같이 센다 */
  const copy = (c: Claim): (() => void) | undefined => can(c) ? () => {
    void navigator.clipboard.writeText(claimLink(task.title, refOf(c))).then(() => flash(t('출처 링크를 복사했습니다. 노트의 글 뒤에 붙이세요', 'Source link copied. Paste it after your text in a note')), () => flash(t('복사하지 못했습니다', 'Could not copy'), undefined, { error: true }))
  } : undefined
  const ready = canWrite ? v2.claims.filter(can) : []
  const all: ReactNode = open?.from === DOC ? <div className="td-put">{box(DOC)}</div> : ready.length > 1 && <div className="td-line">
    <Button sm data-ui="모두 노트에 반영" onClick={() => setOpen({ from: DOC, ids: ready.map((c) => c.id) })}>{t(`승인한 주장 ${ready.length}개 노트에 반영`, `Put ${ready.length} approved claims in a note`)}</Button>
  </div>
  return { row, foot, copy, all }
}

const keyOf = (notes: readonly NoteRow[], file: string) => notes.find((n) => n.file === file)?.ms ?? file
const failText = (e: unknown) => e instanceof ConflictError ? t('그사이 노트나 주장이 바뀌어 아무것도 쓰지 않았습니다. 다시 보고 눌러 주세요.', 'The note or the claim changed in the meantime, so nothing was written. Look again and retry.') : e instanceof Error ? e.message : String(e)

function useRefresh(rid: string) {
  const client = useQueryClient()
  return () => { void client.invalidateQueries({ queryKey: qk.claimLinks(rid) }); void client.invalidateQueries({ queryKey: qk.agentEdits(rid) }) }
}

/** 노트와 절을 고르고 넣을 문단을 먼저 보인다 */
function NotePicker({ rid, task, claims, refOf, notes, held, onJump, onClose }: {
  rid: string; task: Task; claims: Claim[]; refOf(c: Claim): ClaimRef; notes: NoteRow[]; held: Row[]; onJump(n: Row): void; onClose(): void
}) {
  const usable = notes.filter((n) => n.format === 'md' && !n.locked)
  const [picked, setPicked] = useState('')
  const [section, setSection] = useState<{ at: number; path: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState('')
  const refresh = useRefresh(rid), render = useConceptRender(rid)
  // 처음 고르는 노트: 이 작업의 주제에 든 노트, 없으면 최근에 고친 노트
  const note = usable.find((n) => n.file === picked) ?? usable.find((n) => task.topic && n.topics.includes(task.topic)) ?? usable[0]
  const file = note?.file ?? ''
  const at = useQuery({ queryKey: qk.noteSections(rid, file), queryFn: () => tasksApi(rid).noteSections(file), enabled: !!file, refetchOnMount: 'always' })
  // 노트가 바뀌어 차례가 어긋난 절은 고른 것으로 보지 않는다
  const sec = section && at.data?.sections[section.at]?.path === section.path ? section : null
  const has = new Set(at.data?.refs.map(refKey))
  const todo = claims.filter((c) => !has.has(refKey(refOf(c))))
  const put = async () => {
    if (!note || !at.data || busy || !todo.length) return
    setBusy(true); setFail('')
    try {
      await tasksApi(rid).toNote(task.id, { file, baseHash: at.data.hash, ...(sec && { section: sec.at }), claims: todo.map((c) => ({ id: c.id, mark: refOf(c).mark })) })
      const where = sec ? t(`「${note.title}」의 「${sec.path}」 끝`, `the end of "${sec.path}" in "${note.title}"`) : t(`「${note.title}」 끝`, `the end of "${note.title}"`)
      flash(t(`${where}에 문단 ${todo.length}개를 넣었습니다. 수정 검토에서 확인할 때까지 「수정 검토 중」으로 보입니다.`, `Added ${plural(todo.length, 'paragraph')} at ${where}. It shows as "In edit review" until you review it.`))
      refresh(); onClose()
    } catch (e) { setFail(failText(e)); refresh() } finally { setBusy(false) }
  }
  return (
    <Card data-ui="노트에 반영 창">
      <b>{t('노트에 반영', 'Put in a note')} · {claims.map((c) => c.id).join(' · ')}</b>
      <div className="td-line">
        <span className="muted">{t('노트', 'Note')}</span>
        <Select mini aria-label={t('노트', 'Note')} value={file} onChange={(e) => { setPicked(e.target.value); setSection(null); setFail('') }}>
          {usable.map((n) => <option key={n.file} value={n.file}>{n.title}</option>)}
          {notes.filter((n) => !usable.includes(n)).map((n) => <option key={n.file} value={n.file} disabled>{n.title} ({n.format === 'md' ? t('잠근 노트', 'locked') : 'LaTeX'})</option>)}
        </Select>
        <span className="muted">{t('절', 'Section')}</span>
        <Select mini aria-label={t('절', 'Section')} value={sec ? String(sec.at) : ''} onChange={(e) => setSection(at.data?.sections[Number(e.target.value || NaN)] ?? null)}>
          <option value="">{t('노트 끝 (기본)', 'End of the note (default)')}</option>
          {at.data?.sections.map((s) => <option key={s.at} value={s.at}>{s.path}</option>)}
        </Select>
      </div>
      <p className="muted">{note ? t(`Markdown 노트만 고릅니다. 주장마다 문단 하나(주장 문장 + 조건 + 출처 링크)를 ${sec ? `「${sec.path}」` : '노트'} 끝에 넣고, 기존 문단은 건드리지 않습니다.`, `Markdown notes only. Each claim becomes one paragraph (statement + condition + source link) at the end of ${sec ? `"${sec.path}"` : 'the note'}. Existing paragraphs stay as they are.`)
        : t('넣을 수 있는 Markdown 노트가 없습니다.', 'There is no Markdown note to add to.')}</p>
      <div className="kcard-diff" data-ui="넣을 문단">
        {claims.map((c) => {
          const ref = refOf(c)
          if (!has.has(refKey(ref))) return <div key={c.id} className="kcard-diff-add"><span className="kcard-diff-sign" role="img" aria-label={t('새 글', 'New text')}>+</span><ObsidianMarkdown text={claimParagraph(task.title, c, ref, lang)} options={render} /></div>
          const there = held.find((n) => n.file === file && refKey({ task: task.id, claim: n.claim, mark: n.mark }) === refKey(ref))
          return <div key={c.id} className="td-line"><Tag line>{t(`${c.id} 이미 넣음 (같은 버전)`, `${c.id} already added (same version)`)}</Tag>{there && <TextButton type="button" onClick={() => onJump(there)}>{t('넣은 자리 열기 ›', 'Open where it is ›')}</TextButton>}</div>
        })}
      </div>
      {(fail || at.error) && <p className="error-text" role="alert">{fail || at.error?.message}</p>}
      <div className="td-line">
        <span className="muted td-grow">{t('넣기 직전에 지문과 노트를 다시 확인하고, 하나라도 어긋나면 아무것도 쓰지 않습니다. 넣은 문단은 수정 검토에 올라갑니다.', 'The fingerprints and the note are checked again right before writing. If anything differs, nothing is written. The paragraphs go to edit review.')}</span>
        <span className="td-acts">
          <Button sm onClick={onClose}>{t('취소', 'Cancel')}</Button>
          <Button sm primary disabled={busy || !todo.length || !at.data} onClick={() => void put()}>{t('넣기', 'Add')}</Button>
        </span>
      </div>
    </Card>
  )
}

/** 다시 승인한 주장: 노트의 문단이 이전 버전을 가리킨다. 저절로 바꾸지 않고 묻는다 */
function Again({ rid, task, n, now, onLeave }: { rid: string; task: Task; n: Row; now: ClaimRef; onLeave(): void }) {
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState('')
  const refresh = useRefresh(rid)
  const put = async () => {
    if (busy) return
    setBusy(true); setFail('')
    try {
      await tasksApi(rid).toNoteAgain(task.id, { file: n.file, baseHash: n.hash, claim: { id: now.claim, mark: now.mark } })
      flash(n.again === 'paragraph' ? t(`「${n.title}」의 문단을 새 버전으로 바꿨습니다. 수정 검토에 올라갔습니다.`, `Replaced the paragraph in "${n.title}" with the new version. It is in edit review.`)
        : t(`「${n.title}」의 글은 바꾸지 않고 출처만 새 버전으로 맞췄습니다. 글이 새 주장과 맞는지 직접 봐 주세요.`, `Updated only the source in "${n.title}"; the text stays. Check that it fits the new claim.`))
    } catch (e) { setFail(failText(e)) } finally { setBusy(false); refresh() }
  }
  return (
    <Card data-ui="다시 반영">
      <div className="td-line">
        <span className="td-grow">{t('노트의 문단도 다시 반영할까요?', 'Update the paragraph in the note too?')} <b>{n.title}</b> <span className="muted">{n.again === 'paragraph'
          ? t('넣은 그대로인 문단이라 새 주장으로 바꿉니다.', 'The paragraph is as it was added, so it is replaced with the new claim.')
          : t('글은 바꾸지 않고 출처만 새 버전으로 맞춥니다. 글이 새 주장과 맞는지 직접 봐 주세요.', 'Only the source is updated; the text stays. Check that it fits the new claim.')}</span></span>
        <span className="td-acts">
          <Button sm disabled={busy} onClick={onLeave}>{t('그대로 두기', 'Leave it')}</Button>
          <Button sm disabled={busy} onClick={() => void put()}>{t('다시 반영', 'Update')}</Button>
        </span>
      </div>
      {fail && <p className="error-text" role="alert">{fail}</p>}
    </Card>
  )
}

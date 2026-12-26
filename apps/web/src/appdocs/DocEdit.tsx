import { useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { mergeDoc, splitFront, withBody, type DocHunk } from '@rw/core'
import { appDocsApi, type AppDocFile } from '../api'
import { ConceptEditor } from '../ConceptEditor'
import { flash } from '../flash'
import { t } from '../i18n'
import { EditViewPick, type EditView } from '../NoteToolbar'
import type { RenderOptions } from '../ObsidianMarkdown'
import { Button, TextButton } from '../parts/Button'
import { PaneHead } from '../parts/PageHead'
import { Segmented } from '../parts/Segmented'
import { qk } from '../queries'
import { go } from '../router'
import { DocCrumb, LockMark, Sec } from './docParts'
import { SpecEdit } from './SpecEdit'
import { discardDraft, docDraft, dropDraft, keepDraft, type DocDraft } from './drafts'
import type { DocsModel, SpecRow } from './model'
import { posOf } from './text'
import { Changes, mergeWords, noApproval, RawLine, useSend } from './write'

/**
 * 글을 직접 고치는 화면 (명세 133 PR 5). 노트와 같은 편집기이고, 저장이 PR을 열기 때문에 저절로 저장하지 않는다.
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
/** 여파의 답이 지금 쓰는 글의 것인가 */
export const askedNow = (d: Pick<DocDraft, 'asked'> | null, body: string) => d?.asked?.body === body

export function DocEdit({ model, path, title, file, row, line, opts, onClose }: {
  model: DocsModel; path: string; title: string; file: AppDocFile & { text: string; hash: string }; row: SpecRow | undefined
  /** 읽던 자리의 글 */
  line: string | undefined
  opts: RenderOptions; onClose(): void
}) {
  const [placed, setPlaced] = useState<Placed & { n: number; hash: string; at: number }>(() => { const p = placeDraft(file.text, docDraft(path)); return { ...p, n: 0, hash: file.hash, at: line ? posOf(p.body.replace(/\r/g, ''), line) : 0 } })
  const [body, setBody] = useState(placed.body), [view, setView] = useState<EditView>('live'), [diff, setDiff] = useState(false), [kept, setKept] = useState(true)
  // 읽는 화면이 열두 칸으로 보이는 명세는 고칠 때도 같은 칸으로 연다 (DocView의 report와 같은 글)
  const bySpec = row?.spec?.kind === 'spec' && !row.spec.design, [whole, setWhole] = useState(false), parts = bySpec && !whole
  const asked = useRef(docDraft(path)?.asked), [, redraw] = useState(0)
  const { busy, run, write } = useSend(), client = useQueryClient()
  const way = model.way(path, row?.spec), direct = way?.way === 'direct', ask = file.locked && !direct
  const next = useMemo(() => withBody(placed.base, body), [placed.base, body]), changed = next !== placed.base
  const same = askedNow({ ...(asked.current && { asked: asked.current }) }, body), answer = asked.current ? model.checks.find((c) => c.id === asked.current!.id) : undefined
  const answered = same && answer?.state === 'done', waiting = same && answer?.state === 'running'
  const reach = useQuery({ queryKey: qk.appDocReach(path), queryFn: () => appDocsApi.reach(path), staleTime: 5 * 60_000, enabled: ask })
  const keep = (b: string) => keepDraft({ path, title, base: placed.base, body: b, at: Date.now(), ...(asked.current && { asked: asked.current }), ...(placed.missed.length && { missed: placed.missed }) })
  const edit = (b: string) => { setBody(b); setKept(keep(b)) }
  const save = async () => {
    if (!changed || busy) return
    const r = await write({ op: 'save', path, hash: placed.hash, body })
    if (r?.changed) {
      const p = placeDraft(r.changed.text, { base: placed.base, body, missed: placed.missed })
      setPlaced({ ...p, n: placed.n + 1, hash: r.changed.hash, at: 0 }); setBody(p.body); setDiff(false)
      keepDraft({ path, title, base: p.base, body: p.body, at: Date.now(), ...(p.missed.length && { missed: p.missed }) })
    } else if (r) { dropDraft(path); flash(t('저장했습니다', 'Saved')); onClose() }
  }
  const impact = async () => {
    const c = await run(() => appDocsApi.check({ kind: 'impact', path, hash: placed.hash, body }))
    if (c) { asked.current = { id: c.id, body }; setKept(keep(body)); await client.invalidateQueries({ queryKey: qk.appDocs }); redraw((x) => x + 1) }
  }
  const spec = row?.spec?.approved && row.spec.kind === 'spec'
  const how = `${t('저장하면 이 글만 바꾼 PR이 열리고', 'Saving opens a pull request with this doc only')}${mergeWords(model.highRisk(path))}`
  return <main className="stage full" data-ui="앱 문서 글">
    <section className="pane file-tab">
      <PaneHead className="about-tools ad-edit-head" ui="편집 머리줄">
        <DocCrumb model={model} path={path} title={title} />{file.locked && <LockMark />}
        {!diff && bySpec && <Segmented small role="radiogroup" aria-label={t('수정할 범위', 'What to edit')} data-ui="수정할 범위">
          <button className={whole ? '' : 'on'} role="radio" aria-checked={!whole} title={t('읽는 화면과 같은 칸으로 보고 칸마다 고칩니다', 'The same parts as the reading view, edited one at a time')} onClick={() => setWhole(false)}>{t('칸별로', 'By part')}</button>
          <button className={whole ? 'on' : ''} role="radio" aria-checked={whole} title={t('파일에 적힌 차례 그대로 온 글을 고칩니다', 'The whole file, in the order it is written')} onClick={() => setWhole(true)}>{t('전체 글', 'Whole doc')}</button>
        </Segmented>}
        {!diff && !parts && <EditViewPick view={view} onView={setView} />}
        <span className="ad-acts" data-ui="글에 하는 일">
          {changed && <span className="muted ad-kept" data-ui="남겨 둠" role="status">{kept ? t('고치는 중 · 이 컴퓨터에 남겨 둠', 'Editing · kept on this computer') : t('이 컴퓨터에 남기지 못함', 'Could not be kept on this computer')}</span>}
          <Button sm data-ui="고치기 취소" disabled={busy} onClick={() => { discardDraft(path); onClose() }}>{t('취소', 'Cancel')}</Button>
          <Button sm data-ui="바뀐 곳 보기" disabled={!changed} onClick={() => setDiff(!diff)}>{diff ? t('수정으로', 'Back to editing') : t('변경사항', 'Changes')}</Button>
          <Button sm primary={!ask || answered} data-ui="글 저장" disabled={!changed || busy} onClick={() => void save()}>{ask && !answered ? t('묻지 않고 저장', 'Save without asking') : t('저장', 'Save')}</Button>
          {ask && !answered && <Button sm primary data-ui="여파 물어보기" disabled={!changed || busy || waiting} onClick={() => void impact()}>{waiting ? t('묻는 중…', 'Asking…') : t('여파 물어보기', 'Ask about the impact')}</Button>}
        </span>
      </PaneHead>
      {placed.moved && <div className="file-notice" data-ui="그새 바뀜" role="alert"><span>{t('글을 고치는 동안 main의 글이 바뀌었습니다. 새 글 위에 내가 바꾼 곳을 얹었습니다.', 'The doc on main changed while you were editing. Your changes are placed on the new text.')}{placed.missed.length > 0 && ` ${t(`${placed.missed.length}곳은 같은 줄이 함께 바뀌어 얹지 못했습니다. 「변경사항」에서 봅니다.`, `${placed.missed.length} could not be placed because the same lines changed. See Changes.`)}`}</span>
        {!diff && <TextButton onClick={() => setDiff(true)}>{t('변경사항 ›', 'Changes ›')}</TextButton>}</div>}
      <div className="file-notice" data-ui="저장 안내"><span>
        {answered ? <><b>{t('여파', 'Impact')}</b> {answer.impact}</>
          : same && answer?.state === 'failed' ? <>{t('여파의 답을 받지 못했습니다', 'No answer about the impact')}: {answer.error}</>
          : waiting ? t('에이전트가 이 수정의 여파를 살펴보는 중입니다. 답은 여기에 보입니다.', 'An agent is looking at the impact of this change. The answer appears here.')
          : <>{ask && <>{t('잠긴 글입니다. 저장하기 전에 에이전트에게 여파를 물어보는 것을 권합니다.', 'This doc is locked. Before you save, ask an agent about the impact.')} {reach.data && `${t(`이 글을 받는 에이전트의 환경 ${reach.data.agents}곳 · 이 글을 가리키는 파일 ${reach.data.files}개.`, `Received in ${reach.data.agents} agent environments, mentioned in ${reach.data.files} files.`)} `}</>}
            {row?.spec?.changedSections.length ? `${noApproval()} ` : spec && `${t('승인한 명세입니다. 승인할 내용 · 목표 · 완료 조건 · 하지 않을 것 · 건드릴 영역을 직접 고쳐 저장하면 승인한 것으로 적습니다.', 'This spec is approved. If you change "What you approve", the goal, conditions, exclusions or areas yourself and save, that is recorded as your approval.')} `}
            {!ask && file.locked && !row?.spec?.changedSections.length && `${t('내가 고쳐 저장하면 승인한 것으로 봅니다.', 'Saving your own edit counts as approval.')} `}
            {how}</>}
      </span>{waiting && answer?.chat && <TextButton onClick={() => go({ page: 'agent', id: answer.chat! })}>{t('대화 보기 ›', 'Open the conversation ›')}</TextButton>}</div>
      {diff ? <div className="scroll"><article className="page-body about">
        <Changes from={placed.base} to={next} />
        {placed.missed.length > 0 && <Sec ui="얹지 못한 곳" name={t('얹지 못한 내 글', 'My text that could not be placed')} n={placed.missed.length}>{placed.missed.map((h, n) => <div key={n} className="kcard-diff ad-hunk">{h.add.map((l, i) => <RawLine key={i} text={l} />)}</div>)}</Sec>}
      </article></div>
        : parts ? <SpecEdit key={placed.n} title={title} body={body} line={placed.n ? undefined : line} opts={opts} onBody={edit} onSave={() => void save()} />
        : <ConceptEditor key={placed.n} initial={body} options={opts} editView={view} at={placed.at} label={t('글의 본문', 'Doc text')} hint={t('본문을 적습니다.', 'Write the text.')} onChange={edit} onSave={() => void save()} onCancel={(dirty) => { if (!dirty && !changed) onClose() }} />}
    </section>
  </main>
}

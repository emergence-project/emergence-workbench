import { useCallback, useEffect, useRef, useState } from 'react'
import { type NoteRow, type ResearchApi, type ResearchSummary, type WorkbenchEvent } from './api'
import { Editor, type EditorHandle } from './Editor'
import { statusLabel, statusOf } from './format'
import { ProofMark, StatusDot } from './parts/StatusDot'
import { isGiven, KIND_LABEL, kindTagClass, PROOF_TEXT, proofState, proofsOf, shortLabel, usedBy } from './notes'
import { NoteHead, NoteToolbar } from './NoteToolbar'
import { go } from './router'
import { targetOfTab, useSlot } from './Comments'
import { recordRevealRange } from './recordHelpers'
import { onOutside, reread, useAutosave } from './autosave'
import { DraftOffer } from './DraftOffer'
import { useSaverMerge } from './textMerge'
import { t } from './i18n'
import { EmptyBox } from './parts/Empty'
import { LinkChip } from './parts/LinkChip'
import { Button } from './parts/Button'
import { Banner } from './parts/Banner'
import { ConflictBanner } from './parts/ConflictBanner'

/**
 * 진술 노트: 저장소 statements/의 파일을 그 자리에서 읽고 고친다.
 * 위는 관계(사용·쓰이는 곳·증명 작업·출처), 아래는 LaTeX 원문. 저장은 블록과 같은 안전장치(바깥에서 바뀌었으면 덮어쓰지 않음).
 */
export function StatementTab({ rid, sid, rapi, summary, notes, bus, onChanged }: {
  rid: string; sid: string; rapi: ResearchApi; summary: ResearchSummary; notes: NoteRow[]; bus: EventTarget; onChanged(): void
}) {
  const s = summary.statements.find((x) => x.id === sid)
  const [loaded, setLoaded] = useState<{ content: string; file: string } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const editor = useRef<EditorHandle>(null)
  const { saver, state } = useAutosave(`${rid}/${sid}`, {
    write: (text, hash) => rapi.saveStatement(sid, text, hash),
    onSaved: () => onChanged(),
    onError: (e) => setNotice(e.message),
  })
  const merge = useSaverMerge(saver, state, { rid, path: s?.file ?? sid, title: s?.title ?? sid,
    read: () => rapi.readStatement(sid).then((d) => ({ text: d.content, hash: d.hash })), show: (text) => editor.current?.replaceContent(text) })
  const recordTarget = targetOfTab({ k: 'statement', sid }, () => s?.title ?? sid)!
  const recordSlot = useSlot(rid, recordTarget.target)
  useEffect(() => {
    if (!recordSlot.reveal || !loaded) return
    const record = recordSlot.file?.comments.find((entry) => entry.id === recordSlot.reveal!.id)
    const range = record && recordRevealRange(saver.text, record)
    if (range) editor.current?.revealLines(saver.text.slice(0, range.from).split('\n').length, saver.text.slice(0, range.to).split('\n').length)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 기록 열기(nonce)가 바뀔 때만 그 자리로 간다
  }, [recordSlot.reveal?.nonce, loaded])

  const load = useCallback((msg?: string, discard = false) => reread(saver, () => rapi.readStatement(sid), (d) => {
    saver.load(d.content, d.hash)
    if (loaded) editor.current?.replaceContent(d.content, !discard)
    else setLoaded({ content: d.content, file: d.file })
    if (msg) setNotice(msg)
  }, { discard }).catch((e: Error) => setNotice(e.message)), [rapi, sid, loaded, saver])
  useEffect(() => { void load() }, [sid]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = useCallback(() => saver.flush(), [saver])
  const onChange = useCallback((text: string) => saver.edit(text), [saver])

  // 에이전트가 진술 파일을 바꾸면: 고치던 중이 아니면 새로 읽고, 고치던 중이면 저장을 멈춘다
  useEffect(() => {
    const on = (ev: Event) => {
      const e = (ev as CustomEvent<WorkbenchEvent>).detail
      if (e.research !== rid || e.type !== 'statement' || e.id !== sid) return
      onOutside(saver, e.hash, { gone: () => setNotice(t('이 진술 파일이 지워졌습니다.', 'This statement file was deleted.')), reload: () => void load(t('바깥(에이전트나 다른 편집기)에서 바뀐 내용을 불러왔습니다.', 'Loaded changes made outside (by an agent or another editor).')) })
    }
    bus.addEventListener('rw', on)
    return () => bus.removeEventListener('rw', on)
  }, [bus, rid, sid, load, saver])

  if (!s) return <EmptyBox center>{t('진술을 찾지 못했습니다: ', 'Statement not found: ')}{sid}</EmptyBox>
  const ctx = { statements: summary.statements, notes }
  const p = proofState(ctx, s)
  const byS = new Map(summary.statements.map((x) => [x.id, x]))
  const uses = s.uses.map((u) => byS.get(u)).filter((x): x is NonNullable<typeof x> => !!x)
  const users = usedBy(ctx, s.id)
  const proofs = proofsOf(ctx, s)
  const chip = (x: (typeof uses)[number]) => (
    <LinkChip key={x.id} onClick={() => go({ page: 'statement', rid, sid: x.id })} title={x.title}>{shortLabel(x)}</LinkChip>
  )

  return (
    <div className="ws-doc" data-ui="진술">
      <section className="pane">
        <div data-ui="머리줄">
          <NoteToolbar status={<span className="note-status"><ProofMark p={p} /><span className="g-name">{PROOF_TEXT[p]}</span></span>}
            save={state} saveUi="상태줄" editing={false}
            saveAction={state === 'conflict'
              ? <Button sm onClick={() => void load(t('파일을 다시 읽었습니다. 이 화면에서 고친 내용은 버렸습니다.', 'Reloaded the file. Edits made on this screen were discarded.'), true)}>{t('파일 다시 읽기', 'Reload file')}</Button>
              : state === 'error' ? <Button sm onClick={() => void save()}>{t('다시 저장', 'Save again')}</Button> : undefined}
            menu={[
              { label: t('지도', 'Map'), tip: t('지도에서 이 진술의 이웃 보기', 'Show this statement\'s neighbors on the map'), onClick: () => go({ page: 'map', rid }) },
              { label: t('파일 다시 읽기', 'Reload file'), onClick: () => void load(t('파일을 다시 읽었습니다. 이 화면에서 고친 내용은 버렸습니다.', 'Reloaded the file. Edits made on this screen were discarded.'), true) },
            ]} />
        </div>
        {state === 'conflict' && <ConflictBanner c={{ merge, text: () => saver.text }} />}
        <DraftOffer saver={saver} onRestore={(d) => { saver.restore(d); editor.current?.replaceContent(d.text) }} />
        {notice && <Banner data-ui="알림" onClose={() => setNotice(null)}>{notice}</Banner>}
        <div className="statement-head" data-ui="진술 머리">
          <NoteHead title={s.title ?? s.id} editing={false}>
            <span className={kindTagClass(s.kind)}>{KIND_LABEL[s.kind] ?? s.kind}</span>
          </NoteHead>
          <dl className="statement-relations" data-ui="관계 표">
            {!isGiven(s) && <>
              <dt>{t('증명 작업', 'Proof work')}</dt>
              <dd>{proofs.length ? proofs.map((b) => (
                <LinkChip key={b.id} onClick={() => go({ page: 'part', rid, file: b.file })}>
                  {b.title} · <StatusDot s={statusOf(b.status)} /> {statusLabel(statusOf(b.status))}
                </LinkChip>
              )) : <span className="muted">{t('없음', 'None')}</span>}</dd>
            </>}
            <dt>{t('기대는 것', 'Depends on')}</dt><dd>{uses.length ? uses.map(chip) : <span className="muted">{t('없음', 'None')}</span>}</dd>
            <dt>{t('쓰이는 곳', 'Used by')}</dt><dd>{users.length ? users.map(chip) : <span className="muted">{t('없음', 'None')}</span>}</dd>
            {s.source && <><dt>{t('출처', 'Source')}</dt><dd>{s.source}{s.page ? ` · p.${s.page}` : ''}</dd></>}
            <dt>{t('파일', 'File')}</dt><dd className="mono muted" title={s.file}>{s.file.split('/').pop() ?? s.file}</dd>
          </dl>
        </div>
        {loaded && <Editor key={sid} ref={editor} initial={loaded.content} errorLines={[]} onChange={onChange} onCursorLine={() => undefined} onSave={() => void save()} onCompile={() => void save()} />}
      </section>
    </div>
  )
}

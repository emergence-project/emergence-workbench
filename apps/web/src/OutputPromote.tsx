// 작업물을 라이브러리로 올리기 (12/2 「작업물 · Outputs」): 갈 곳은 둘뿐 — 그림(라이브러리 figures/ · figures.yaml)과 지식(개념노트 초안).
// 올리는 것은 사본이다: 작업물은 그대로 남고, 상태는 「확인함」으로 센다
import { useState, useSyncExternalStore } from 'react'
import { figuresApi, libraryCalls, outputsApi, type OutputRow } from './api'
import { Dialog } from './parts/Dialog'
import { flash } from './flash'
import { go } from './router'
import { t } from './i18n'
import { Segmented } from './parts/Segmented'
import { Button } from './parts/Button'

export type PromoteTo = 'figure' | 'knowledge'

/** 그림으로 올릴 수 있는 작업물: 미리보기가 그림인 것 (라이브러리 그림 칸이 그릴 수 있는 꼴) */
export const promoteTargets = (o: OutputRow): PromoteTo[] => [...(o.preview === 'image' && !o.missing ? ['figure' as const] : []), 'knowledge']

/** 이름에서 확장자를 뗀 제목 */
export const titleOf = (name: string) => name.replace(/\.[^.]+$/, '').trim() || name

// 열린 창 (카드 메뉴 · 정보 칸이 열고 작업물 화면이 그린다)
let asking: string | null = null
const listeners = new Set<() => void>()
export function askPromote(id: string | null) { asking = id; listeners.forEach((f) => f()) }
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const useAskingPromote = () => useSyncExternalStore(subscribe, () => asking)

export function OutputPromoteDialog({ rid, o, onDone, onChecked }: { rid: string; o: OutputRow; onDone(): void; onChecked(): Promise<unknown> }) {
  const targets = promoteTargets(o)
  const [to, setTo] = useState<PromoteTo>(targets[0]!)
  const [name, setName] = useState(titleOf(o.name))
  const [description, setDescription] = useState(o.description ?? '')
  const [busy, setBusy] = useState(false)
  const close = () => { if (!busy) onDone() }
  const run = async () => {
    setBusy(true)
    try {
      if (to === 'figure') {
        const blob = await fetch(outputsApi(rid).fileUrl(o.id, undefined, o.updated)).then((r) => { if (!r.ok) throw new Error(t('작업물 파일을 읽지 못했습니다', 'Could not read the output file')); return r.blob() })
        const { id } = await figuresApi.upload(new File([blob], o.name), 'library')
        await figuresApi.setMeta(id, { name: name.trim() || titleOf(o.name), ...(description.trim() && { description: description.trim() }) })
        if (o.state === 'waiting') await onChecked()
        onDone()
        flash(t('라이브러리 그림으로 올렸습니다', 'Added to the library figures'))
        go({ page: 'figures', open: id })
      } else {
        const { id } = await libraryCalls.createConcept({ title: name.trim() || titleOf(o.name) })
        if (o.state === 'waiting') await onChecked()
        onDone()
        flash(t('개념노트 초안을 만들었습니다. 본문은 그 노트에서 씁니다', 'Created a concept note draft. Write its body in the note'))
        go({ page: 'library', topic: id })
      }
    } catch (e) {
      flash(e instanceof Error ? e.message : String(e), undefined, { error: true })
      setBusy(false)
    }
  }
  return (
    <Dialog title={t('라이브러리로 올리기', 'Add to the library')} ui="작업물 올리기" onClose={close}
      footer={<>
        <Button onClick={close} disabled={busy}>{t('취소', 'Cancel')}</Button>
        <Button primary onClick={() => void run()} disabled={busy || !name.trim()}>{t('올리기', 'Add')}</Button>
      </>}>
      <div className="out-promote" data-ui="작업물 올리기 내용">
        <Segmented small role="radiogroup" aria-label={t('갈 곳', 'Destination')} data-ui="올릴 곳">
          {(['figure', 'knowledge'] as const).map((k) => <button key={k} role="radio" aria-checked={to === k} className={to === k ? 'on' : ''} disabled={!targets.includes(k)}
            title={k === 'figure' && !targets.includes(k) ? t('그림 파일만 그림으로 올립니다', 'Only image files go to figures') : undefined}
            onClick={() => setTo(k)}>{k === 'figure' ? t('그림', 'Figure') : t('지식', 'Knowledge')}</button>)}
        </Segmented>
        <p className="out-hint">{to === 'figure'
          ? t('라이브러리 그림(figures.yaml)에 이 파일의 사본을 더합니다. 다른 프로젝트 · 노트에서 같은 그림을 씁니다.', 'Adds a copy of this file to the library figures (figures.yaml), so other projects and notes can use it.')
          : t('이 이름으로 개념노트 초안을 만들고 엽니다. 본문은 그 노트에서 씁니다.', 'Creates and opens a concept note draft with this name. Write its body there.')}</p>
        <label className="field"><span>{to === 'figure' ? t('그림 이름', 'Figure name') : t('개념노트 제목', 'Concept note title')}</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></label>
        {to === 'figure' && <label className="field"><span>{t('설명', 'Description')}</span>
          <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></label>}
        <p className="out-hint">{t('작업물은 그대로 남습니다. 기다림이었으면 확인함으로 셉니다.', 'The output stays where it is. If it was waiting, it counts as checked.')}</p>
      </div>
    </Dialog>
  )
}

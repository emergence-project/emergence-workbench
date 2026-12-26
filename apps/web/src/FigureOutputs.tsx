// 라이브러리 › 작업물 › 프로젝트별의 작업물 카드와 「공용으로 가져오기」 창 (12/9 사용자 결정 「올리기 대신 라이브러리에서 가져오기」).
// 그림 형식(tikz · svg · png · jpg · pdf)인 프로젝트 작업물만 보인다(서버 GET /api/figures/outputs). 상태(기다림 · 확인함)는 보이지 않는다: 상태는 프로젝트 화면의 것이다.
// 가져오면 라이브러리 figures/에 사본을 두고 figures.yaml에 from(프로젝트 · 작업물 · 판)을 적는다. 작업물 폴더는 그대로다
import { useState, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { figuresApi, outputsApi, type FigureOutput } from './api'
import { forgetFigures } from './figureEmbed'
import { FigureUrlPreview } from './FigurePreview'
import { OutputPreview } from './OutputPreview'
import { pickOutput } from './outputsView'
import { openRight } from './noteScreen'
import { qk } from './queries'
import { flash } from './flash'
import { go } from './router'
import { josa, t } from './i18n'
import { Card, CardActions } from './parts/Card'
import { Dialog } from './parts/Dialog'
import { ListArea } from './parts/ListArea'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { Tag } from './parts/Tag'
import { Button } from './parts/Button'

/** 모든 프로젝트의 그림 형식 작업물 (사이드바 수 · 프로젝트별 목록이 함께 쓴다) */
export function useFigureOutputs() {
  return useQuery({ queryKey: qk.figureOutputs, queryFn: () => figuresApi.outputs() })
}

/** 찾기: 파일 이름 · 설명 (낱말마다 모두 맞아야, 그림 찾기와 같게) */
export function matchFigureOutput(o: FigureOutput, q: string): boolean {
  const hay = [o.file, o.description ?? ''].join(' ').toLowerCase()
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w))
}

/** 이름에서 확장자를 뗀 것 (공용 그림 이름의 기본값) */
export const stemOfFile = (file: string) => file.replace(/\.[^.]+$/, '').trim() || file

/** 그 프로젝트의 자료 › 작업물에서 이 작업물을 고르고 정보 칸을 연다 (대화 안 작업물 카드와 같게) */
export function openInProject(o: Pick<FigureOutput, 'rid' | 'id'>) {
  pickOutput(o.rid, o.id)
  go({ page: 'outputs', rid: o.rid })
  setTimeout(() => openRight('info'))
}

// 열린 가져오기 창 (카드 메뉴가 열고 작업물 화면이 그린다)
let asking: FigureOutput | null = null
const listeners = new Set<() => void>()
export function askImport(o: FigureOutput | null) { asking = o; listeners.forEach((f) => f()) }
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const useAskingImport = () => useSyncExternalStore(subscribe, () => asking)

/** 카드 ⋯ 메뉴: 공용으로 가져오기(가져온 것은 새 판이 있을 때만 「공용 그림 바꾸기」) · 프로젝트에서 열기 */
export function figureOutputMenu(o: FigureOutput): MoreItem[] {
  const pull: MoreItem = !o.pulled
    ? { label: t('공용으로 가져오기', 'Import to shared'), ui: '공용으로 가져오기', onClick: () => askImport(o) }
    : o.newer
      ? { label: t('공용 그림 바꾸기', 'Replace shared figure'), ui: '공용 그림 바꾸기', onClick: () => askImport(o) }
      : { label: t('공용 그림 바꾸기', 'Replace shared figure'), ui: '공용 그림 바꾸기', disabled: true, desc: t(`가져온 판 ${o.pulled.v}${josa(String(o.pulled.v), '이')} 지금 판입니다`, `The imported version ${o.pulled.v} is the current one`), onClick: () => undefined }
  return [pull, { label: t('프로젝트에서 열기', 'Open in project'), ui: '프로젝트에서 열기', onClick: () => openInProject(o) }]
}

/** 작업물 카드 (라이브러리): 미리보기 · 상단줄 파일 이름과 ⋯ · 하단줄 형식 · 프로젝트 · 가져옴/새 버전 있음. 누르면 그 프로젝트에서 연다 */
export function FigureOutputCard({ o }: { o: FigureOutput }) {
  const url = outputsApi(o.rid).fileUrl(o.id, undefined, o.updated)
  return (
    <Card link className="fg-card fg-out-card" role="button" tabIndex={0} data-ui="라이브러리 작업물 카드" data-ui-item={o.file}
      onClick={() => openInProject(o)} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openInProject(o) } }}
      preview={o.kind === 'pdf' ? <FigureUrlPreview url={url} pdf name={o.file} big={false} /> : <OutputPreview rid={o.rid} o={o} />}
      top={<>
        <span className="kcard-title" title={o.description ? `${o.file}\n${o.description}` : o.file}>{o.file}</span>
        <CardActions onClick={(e) => e.stopPropagation()}><MoreMenu small items={figureOutputMenu(o)} ui="라이브러리 작업물 메뉴" tip={t('공용으로 가져오기 · 프로젝트에서 열기', 'Import to shared, open in project')} /></CardActions>
      </>}
      bottomTip={`${o.ext} · ${o.project}`}
      bottom={<>
        <span className="mono">{o.ext}</span>
        <span className="kcard-fill">{o.project}</span>
        {o.pulled && (o.newer
          ? <Tag line title={t(`가져온 판 ${o.pulled.v} 뒤에 판 ${o.v}${josa(String(o.v), '이')} 있습니다`, `Version ${o.v} came after the imported version ${o.pulled.v}`)}>{t('새 버전 있음', 'Newer version')}</Tag>
          : <Tag line title={t(`공용 그림으로 가져옴 (판 ${o.pulled.v})`, `Imported as a shared figure (version ${o.pulled.v})`)}>{t('가져옴', 'Imported')}</Tag>)}
      </>} />
  )
}

/** 「공용으로 가져오기」 창: 공용 그림의 이름 · 설명 · 파일 이름. 가져온 것을 바꿀 때는 그 그림의 것을 채운다 */
export function FigureImportDialog({ o, shared, onSaved }: { o: FigureOutput; shared?: { name: string; description?: string; file: string }; onSaved(m: string): void }) {
  const client = useQueryClient()
  const replace = !!o.pulled
  const [name, setName] = useState(shared?.name ?? stemOfFile(o.file))
  const [description, setDescription] = useState(shared?.description ?? o.description ?? '')
  const [file, setFile] = useState(shared?.file ?? o.file)
  const [busy, setBusy] = useState(false)
  const close = () => { if (!busy) askImport(null) }
  const run = async () => {
    setBusy(true)
    try {
      const { id } = await figuresApi.importOutput({ rid: o.rid, output: o.id, file: file.trim(), name: name.trim(), description: description.trim(), ...(replace && { replace: true }) })
      forgetFigures()
      await client.invalidateQueries({ queryKey: qk.figureOutputs })
      askImport(null)
      onSaved(replace ? t('공용 그림을 새 버전으로 바꿨습니다', 'Replaced the shared figure with the new version') : t('공용 그림으로 가져왔습니다', 'Imported as a shared figure'))
      go({ page: 'figures', open: id })
    } catch (e) {
      flash(e instanceof Error ? e.message : String(e), undefined, { error: true })
      setBusy(false)
    }
  }
  return (
    <Dialog title={replace ? t('공용 그림 바꾸기', 'Replace shared figure') : t('공용으로 가져오기', 'Import to shared')} ui="공용으로 가져오기" onClose={close}
      footer={<>
        <Button onClick={close} disabled={busy}>{t('취소', 'Cancel')}</Button>
        <Button primary onClick={() => void run()} disabled={busy || !name.trim() || !file.trim()}>{replace ? t('바꾸기', 'Replace') : t('가져오기', 'Import')}</Button>
      </>}>
      <div className="fg-import" data-ui="공용으로 가져오기 내용">
        <p className="out-hint">{replace
          ? t(`${o.project}의 이 작업물 판 ${o.v}${josa(String(o.v), '로')} 공용 그림 파일을 바꿉니다. 그 그림을 넣은 노트는 새 버전을 보입니다.`, `Replaces the shared figure file with version ${o.v} of this output from ${o.project}. Notes that use the figure show the new version.`)
          : t(`${o.project}의 이 작업물(판 ${o.v})의 사본을 공용 그림에 둡니다. 다른 프로젝트 · 노트에서 같은 그림을 씁니다.`, `Puts a copy of this output (version ${o.v}) from ${o.project} in the shared figures, so other projects and notes can use it.`)}</p>
        <label className="field"><span>{t('그림 이름', 'Figure name')}</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span>{t('설명', 'Description')}</span>
          <ListArea rows={3} rid={o.rid} value={description} onText={setDescription} /></label>
        <label className="field"><span>{t('파일 이름', 'File name')}</span>
          <input className="mono" value={file} disabled={replace} onChange={(e) => setFile(e.target.value)} /></label>
        <p className="out-hint">{t('작업물은 프로젝트에 그대로 남습니다. 같은 파일 이름의 공용 그림이 있으면 다른 파일 이름을 고릅니다.', 'The output stays in its project. If a shared figure has the same file name, choose another file name.')}</p>
      </div>
    </Dialog>
  )
}

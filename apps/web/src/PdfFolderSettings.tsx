import { useEffect, useState } from 'react'
import type { CloudPlace } from '@rw/core/contract/library'
import { papersApi, type PaperFolder } from './api'
import { Icon } from './icons'
import { PAPERS_CHANGED } from './papersChanged'
import { HERE, t } from './i18n'
import { Banner } from './parts/Banner'
import { Button, IconButton } from './parts/Button'
import { SetRow } from './parts/SetRow'

/** 클라우드 안의 폴더는 긴 맥 경로 대신 「클라우드 이름/그 안의 경로」로 보인다 (전체는 툴팁) */
export function folderLabel(path: string, clouds: readonly CloudPlace[]): string {
  const c = clouds.find((x) => path === x.id || path.startsWith(`${x.id}/`) || path.startsWith(`${x.id}\\`))
  return c ? `${c.name}${path.slice(c.id.length)}` : path
}

/** 설정 › 라이브러리 › 논문 PDF › 폴더 설정 (명세 172): 새 PDF를 저장하는 폴더(첫째)와 PDF를 더 찾는 폴더. 경로를 적는 칸은 연필이나 「폴더 추가」를 눌렀을 때만 보인다 */
export function PdfFolderSettings({ clouds, onSaved }: { clouds: readonly CloudPlace[]; onSaved(m: string): void }) {
  const [folders, setFolders] = useState<PaperFolder[] | null>(null)
  const [others, setOthers] = useState<{ path: string }[]>([])
  const [edit, setEdit] = useState<'first' | 'add' | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { papersApi.folders().then((v) => { setFolders(v.folders); setOthers(v.others) }).catch((e: Error) => setErr(e.message)) }, [])
  const save = async (next: string[], msg: string) => {
    setBusy(true)
    try {
      const v = await papersApi.setFolders(next)
      setFolders(v.folders); setOthers(v.others); setErr(''); setEdit(null)
      window.dispatchEvent(new Event(PAPERS_CHANGED)); onSaved(msg)
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  if (!folders) return err ? <Banner danger>{err}</Banner> : <p className="set-desc">{t('폴더를 읽는 중…', 'Reading folders…')}</p>
  const paths = folders.map((x) => x.path), [first, ...rest] = folders
  const add = (p: string) => save([...paths, p], t('PDF 폴더를 더했습니다', 'Added the PDF folder'))
  const where = (f: { path: string; exists?: boolean }) => <div className="library-path-row mono" title={f.path}>{folderLabel(f.path, clouds)}{f.exists === false && ` ${t(`(${HERE.ko}에 없음)`, `(not on ${HERE.en})`)}`}</div>
  return (
    <div className="pl-folders">
      <div className="set-rows">
        <SetRow ui="새 PDF를 저장하는 폴더" name={t('새 PDF를 저장하는 폴더', 'New PDFs are saved in')} desc={first ? where(first) : t('없음', 'None')}
          note={edit === 'first' && <PathField init={first?.path ?? ''} busy={busy} action={t('저장', 'Save')} onSave={(p) => void save([p, ...paths.filter((x) => x !== p)], t('새 PDF를 저장하는 폴더를 바꿨습니다. 앞의 폴더에서도 계속 찾습니다', 'Changed the folder where new PDFs are saved. The previous one is still searched'))} />}>
          <IconButton data-tip={t('수정', 'Edit')} aria-label={t('새 PDF를 저장하는 폴더 수정', 'Edit the folder where new PDFs are saved')} onClick={() => setEdit(edit === 'first' ? null : 'first')}>{Icon.pencil}</IconButton>
        </SetRow>
        {rest.map((f) => (
          <SetRow key={f.path} ui="PDF를 더 찾는 폴더" item={f.path} name={t('PDF를 더 찾는 폴더', 'Also looks in')} desc={where(f)}>
            <IconButton aria-label={t('제거', 'Remove')} data-tip={t('목록에서 제거', 'Remove from the list')} disabled={busy} onClick={() => void save(paths.filter((x) => x !== f.path), t('PDF 폴더를 뺐습니다 (폴더와 PDF는 그대로 있습니다)', 'Removed the PDF folder (the folder and its PDFs stay as they are)'))}>{Icon.x}</IconButton>
          </SetRow>
        ))}
        {others.map((o) => (
          <SetRow key={o.path} ui="다른 컴퓨터에서 쓰는 폴더" item={o.path} name={t('다른 컴퓨터에서 쓰는 폴더', 'Used on your other computers')} desc={where(o)}>
            <Button disabled={busy} onClick={() => void add(o.path)}>{t('추가', 'Add')}</Button>
          </SetRow>
        ))}
      </div>
      {edit === 'add' ? <PathField init="" busy={busy} action={t('추가', 'Add')} onSave={(p) => void add(p)} />
        : <Button data-ui="폴더 추가" onClick={() => setEdit('add')}>＋ {t('폴더 추가', 'Add folder')}</Button>}
      {err && <Banner danger>{err}</Banner>}
    </div>
  )
}

function PathField({ init, busy, action, onSave }: { init: string; busy: boolean; action: string; onSave(path: string): void }) {
  const [text, setText] = useState(init)
  const ok = !busy && !!text.trim() && text.trim() !== init
  return (
    <div className="pl-folder-add">
      <input value={text} autoFocus disabled={busy} placeholder="/Users/name/Documents/papers" aria-label={t('폴더 경로', 'Folder path')} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && ok) onSave(text.trim()) }} />
      <Button disabled={!ok} onClick={() => onSave(text.trim())}>{action}</Button>
    </div>
  )
}

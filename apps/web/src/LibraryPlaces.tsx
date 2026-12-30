import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import type { CloudPlace, LibraryPlaces as Places, SetLibraryPlacesBody } from '@rw/core/contract/library'
import { api, papersApi, pickFolder } from './api'
import { flash } from './flash'
import { HERE, t } from './i18n'
import { Icon } from './icons'
import { PAPERS_CHANGED } from './papersChanged'
import { PdfFolderSettings } from './PdfFolderSettings'
import { Button } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { SecHead } from './parts/PageHead'
import { SetRow } from './parts/SetRow'
import { PlaceIcon, PlaceName } from './placeLogos'
import { qk } from './queries'
import { go } from './router'

const cloudLabel = (c: CloudPlace): string => c.account ? `${c.name} · ${c.account}` : c.name

/** 앱을 받는 공식 쪽과 계정을 더하는 공식 안내. 앱은 클라우드에 대신 로그인하지 않는다. 이 목록에 없는 클라우드도 연결되면 고르는 목록에 나온다 */
const SERVICES: readonly { name: string; get: string; more?: string }[] = [
  { name: 'iCloud Drive', get: 'https://support.apple.com/guide/icloud/set-up-icloud-drive-mm203b05aec8/icloud' },
  { name: 'Google Drive', get: 'https://support.google.com/drive/answer/10838124', more: 'https://support.google.com/drive/answer/13470231' },
  { name: 'Dropbox', get: 'https://www.dropbox.com/desktop' },
  { name: 'OneDrive', get: 'https://www.microsoft.com/en-us/microsoft-365/onedrive/download' },
]

/** 설정 › 라이브러리의 「저장 위치」 (명세 172): 노트와 기록, 논문 PDF의 저장 위치를 각각 목록에서 고른다. 목록에는 이 컴퓨터에 연결된 곳만 나온다 */
export function LibraryPlaces({ onSaved, onChanged }: { onSaved(message: string): void; /** 노트와 기록 저장 위치가 바뀐 뒤: Git 줄을 다시 읽는다 */ onChanged(): void }) {
  const client = useQueryClient()
  const places = useQuery({ queryKey: qk.libraryPlaces, queryFn: api.libraryPlaces, staleTime: 0 })
  // 클라우드 앱에 로그인하고 돌아오면 목록이 저절로 바뀌게, 창으로 돌아올 때마다 다시 읽는다. react-query는 창이 가려졌다 보일 때만 읽어, 앱만 바꿨다 돌아오면 읽지 않는다
  const { refetch } = places
  useEffect(() => {
    const back = () => void refetch()
    window.addEventListener('focus', back)
    return () => window.removeEventListener('focus', back)
  }, [refetch])
  const [open, setOpen] = useState<'add' | 'set' | null>(null)
  const [busy, setBusy] = useState(false)
  const v = places.data
  const choose = async (body: SetLibraryPlacesBody, message: string) => {
    setBusy(true)
    try {
      client.setQueryData(qk.libraryPlaces, await api.setLibraryPlaces(body))
      if (body.files !== undefined) window.dispatchEvent(new Event(PAPERS_CHANGED))
      else onChanged()
      onSaved(message)
    } catch (e) { flash(e instanceof Error ? e.message : String(e), undefined, { error: true }) } finally { setBusy(false) }
  }
  const reload = () => void client.invalidateQueries({ queryKey: qk.libraryPlaces })
  return (
    <section id="library-places" data-ui="저장 위치">
      <SecHead><h2>{t('저장 위치', 'Save location')}</h2></SecHead>
      <p className="set-desc">{t('라이브러리의 자료를 어디에 저장할지 종류마다 고릅니다.', 'Choose where each kind of library material is saved.')}</p>
      <div className="set-rows">
        <SetRow ui="노트와 기록 저장 위치" name={t('노트와 기록', 'Notes and records')} desc={v?.text.at === 'here' ? t('개념노트, 기록, 참고문헌, 작은 그림. 다른 컴퓨터로 가지 않습니다.', 'Concept notes, records, references and small figures. They do not reach your other computers.') : t('개념노트, 기록, 참고문헌, 작은 그림', 'Concept notes, records, references and small figures')}>
          {v && (v.text.at === 'folder' ? <span className="muted">{t('동기화 폴더', 'Sync folder')}</span>
            : <MoreMenu pop ui="노트와 기록 저장 위치 고르기" menuUi="노트와 기록 저장 위치 목록" tip={t('노트와 기록 저장 위치', 'Where notes and records are saved')} disabled={busy} chip={{ label: <PlaceName of={v.text.at === 'here' ? 'here' : 'GitHub'}>{textLabel(v.text)}</PlaceName> }} items={textItems(v.text, choose)} />)}
        </SetRow>
        <SetRow ui="논문 PDF 저장 위치" name={t('논문 PDF', 'Paper PDFs')} desc={v?.files.at === 'gone' ? <span className="error-text">{t('고른 폴더를 지금 열 수 없습니다. 클라우드 앱이 켜져 있는지 보세요. 다시 연결될 때까지 새 PDF는 「폴더 설정」의 다음 폴더에 저장합니다.', 'The chosen folder cannot be opened now. Check that the cloud app is running. Until it is back, new PDFs go to the next folder in Folder settings.')}</span> : t('용량이 커서 클라우드에 두면 좋습니다.', 'They are large, so a cloud suits them.')}>
          {v && <MoreMenu pop ui="논문 PDF 저장 위치 고르기" menuUi="논문 PDF 저장 위치 목록" tip={t('논문 PDF 저장 위치', 'Where paper PDFs are saved')} title={t('이 컴퓨터에 연결된 곳', 'Connected to this computer')} disabled={busy} chip={{ label: v.files.at === 'gone' ? filesLabel(v.files) : <PlaceName of={v.files.clouds.find((c) => c.id === v.files.at)?.name ?? 'here'}>{filesLabel(v.files)}</PlaceName> }} items={fileItems(v.files, choose)}
            foot={[
              { label: t('클라우드 추가', 'Add cloud'), ui: '클라우드 추가', icon: Icon.plus, onClick: () => setOpen('add') },
              { label: t('폴더 설정', 'Folder settings'), ui: '논문 PDF 폴더', icon: Icon.settings, onClick: () => setOpen('set') },
            ]} />}
        </SetRow>
      </div>
      {places.error && <p className="error-text">{places.error.message}</p>}
      {open === 'add' && v && <AddCloud clouds={v.files.clouds} onClose={() => setOpen(null)} onPicked={(m) => { setOpen(null); reload(); onSaved(m) }} />}
      {open === 'set' && <Dialog title={t('논문 PDF 폴더', 'Paper PDF folders')} ui="논문 PDF 폴더" onClose={() => setOpen(null)} footer={<><span className="sp" /><Button onClick={() => setOpen(null)}>{t('닫기', 'Close')}</Button></>}>
        <PdfFolderSettings clouds={v?.files.clouds ?? []} onSaved={(m) => { reload(); onSaved(m) }} />
      </Dialog>}
    </section>
  )
}

const HERE_ONLY = () => t(`${HERE.ko}만`, `${HERE.En} only`)
const textLabel = (x: Places['text']) => x.at === 'here' ? HERE_ONLY() : x.account ? `GitHub · ${x.account}` : 'GitHub'

function textItems(x: Places['text'], choose: (b: SetLibraryPlacesBody, m: string) => Promise<void>): MoreItem[] {
  const radio = { group: t('노트와 기록 저장 위치', 'Where notes and records are saved') }
  const github: MoreItem = x.canGithub
    ? { label: 'GitHub', lead: <PlaceIcon of="GitHub" />, desc: x.account ?? undefined, radio, checked: x.at === 'github', onClick: () => { if (x.at !== 'github') void choose({ text: 'github' }, t('이제 노트와 기록을 GitHub에 맞춥니다', 'Notes and records are now kept in step with GitHub')) } }
    : x.signedIn ? { label: 'GitHub', lead: <PlaceIcon of="GitHub" />, desc: t('라이브러리에 이어진 GitHub 저장소가 없습니다', 'No GitHub repository is linked to the library'), disabled: true, onClick: () => undefined }
      : { label: t('GitHub 연결…', 'Connect GitHub…'), lead: <PlaceIcon of="GitHub" />, ui: 'GitHub 연결', onClick: () => go({ page: 'account' }) }
  const here: MoreItem = { label: HERE_ONLY(), lead: <PlaceIcon of="here" />, radio, checked: x.at === 'here', onClick: () => { if (x.at !== 'here') void choose({ text: 'here' }, t('노트와 기록을 이 컴퓨터에만 저장합니다. GitHub에 있는 것은 그대로 있습니다', 'Notes and records now stay on this computer. What is on GitHub stays there')) } }
  return [github, here]
}

function filesLabel(f: Places['files']): string {
  if (f.at === 'gone') return t('연결 끊김', 'Not connected')
  const c = f.clouds.find((x) => x.id === f.at)
  return c ? cloudLabel(c) : t(HERE.ko, HERE.En)
}

function fileItems(f: Places['files'], choose: (b: SetLibraryPlacesBody, m: string) => Promise<void>): MoreItem[] {
  const radio = { group: t('논문 PDF 저장 위치', 'Where paper PDFs are saved') }
  const pick = (id: string, name: string) => () => { if (f.at !== id) void choose({ files: id }, t(`새 PDF를 ${name}에 저장합니다. 있던 PDF는 그 자리에 있습니다`, `New PDFs go to ${name}. Existing PDFs stay where they are`)) }
  return [
    ...f.clouds.map((c): MoreItem => ({ id: c.id, label: c.name, lead: <PlaceIcon of={c.name} />, desc: c.account, tip: c.id, radio, checked: f.at === c.id, onClick: pick(c.id, cloudLabel(c)) })),
    { id: 'here', label: t(HERE.ko, HERE.En), lead: <PlaceIcon of="here" />, desc: f.onGithub ? t('GitHub로도 맞춤', 'Also synced with GitHub') : undefined, radio, checked: f.at === 'here', onClick: pick('here', t(HERE.ko, HERE.en)) },
  ]
}

function AddCloud({ clouds, onClose, onPicked }: { clouds: CloudPlace[]; onClose(): void; onPicked(message: string): void }) {
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState('')
  const other = async () => {
    setPicking(true); setError('')
    try {
      const { path } = await pickFolder(undefined, 'papers')
      if (path) {
        const { folders } = await papersApi.folders()
        await papersApi.setFolders([path, ...folders.map((f) => f.path).filter((p) => p !== path)])
        window.dispatchEvent(new Event(PAPERS_CHANGED))
        onPicked(t('새 PDF를 고른 폴더에 저장합니다', 'New PDFs go to the folder you chose'))
      }
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setPicking(false) }
  }
  return (
    <Dialog title={t('클라우드 추가', 'Add cloud')} ui="클라우드 추가" onClose={onClose} footer={<><span className="sp" /><Button onClick={onClose}>{t('닫기', 'Close')}</Button></>}>
      <p className="set-desc">{t('클라우드의 앱을 설치하고 로그인하면 목록에 자동으로 나옵니다.', 'Install the cloud\'s app and sign in, and it appears in the list by itself.')}</p>
      <div className="set-rows">
        {SERVICES.map((s) => {
          const on = clouds.some((c) => c.name === s.name), url = on ? s.more : s.get
          return <SetRow key={s.name} ui="클라우드 줄" item={s.name} name={<PlaceName of={s.name}>{s.name}</PlaceName>}>
            {url ? <Button href={url} target="_blank" rel="noreferrer">{on ? t('계정 추가', 'Add account') : s.name === 'iCloud Drive' ? t('켜는 법', 'How to turn on') : t('앱 받기', 'Get app')}</Button> : <span className="muted">{t('연결됨', 'Connected')}</span>}
          </SetRow>
        })}
        <SetRow ui="다른 폴더" name={<PlaceName of="folder">{t('다른 폴더', 'Other folder')}</PlaceName>} desc={t('연구실 저장 장치나 다른 클라우드의 폴더', 'A folder on lab storage or in another cloud')}>
          <Button disabled={picking} onClick={() => void other()}>{picking ? t('고르는 중…', 'Choosing…') : t('고르기', 'Choose')}</Button>
        </SetRow>
      </div>
      {error && <p className="error-text">{error}</p>}
    </Dialog>
  )
}

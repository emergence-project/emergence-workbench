import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { setupApi, type SetupView } from './api'
import { forgetFigures } from './figureEmbed'
import { Icon } from './icons'
import { t } from './i18n'
import { Button, IconButton } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { SetRow } from './parts/SetRow'
import { qk } from './queries'

/** 설정 › 라이브러리의 「경로」 줄: 이 컴퓨터의 공용 라이브러리 폴더를 보고 정한다 (명세 161, 그 전에는 계정 › 공용 라이브러리에서 정했다) */
export function LibraryPathRow({ onSaved, onChanged }: { onSaved(message: string): void; /** 폴더가 바뀐 뒤: 이 쪽의 수와 Git 상태를 다시 읽는다 */ onChanged(): void }) {
  const client = useQueryClient()
  const setup = useQuery({ queryKey: qk.setup, queryFn: setupApi.get })
  const lib = setup.data?.library
  const [open, setOpen] = useState(false)
  const took = (v: SetupView, message: string) => {
    client.setQueryData(qk.setup, v)
    // 지식 · 논문 · 그림 · 홈의 숫자가 모두 라이브러리를 읽는다. 그림 목록은 react-query 밖의 캐시
    void client.invalidateQueries(); forgetFigures()
    setOpen(false); onSaved(message); onChanged()
  }
  const failed = (e: Error) => onSaved(e.message)
  return <>
    <SetRow ui="라이브러리 경로" name={t('폴더', 'Folder')}
      desc={!lib ? setup.error?.message ?? t('라이브러리를 읽는 중…', 'Reading the library…')
        : lib.path ? <div className="library-path-row mono" aria-label={t('라이브러리 경로', 'Library path')} title={lib.path}>{lib.path}</div>
          : lib.suggest ? <>{t('다른 컴퓨터가 쓰는 라이브러리를 이 컴퓨터에서 찾았습니다: ', 'Found the library your other computer uses on this computer: ')}<code>{lib.suggest}</code>.</>
            : lib.create ? <>{t('없음. 「만들기」는 ', 'None. Create makes a new folder at ')}<code>{lib.create}</code>{t('에 새 폴더를 만들고 바로 연결합니다. 있는 폴더를 쓰려면 「수정」.', ' and connects it. To use a folder you have, choose Edit.')}</>
              : t('라이브러리 폴더가 연결되지 않았습니다.', 'No library folder is linked.')}>
      <span className="setup-act">
        {lib?.suggest && <Button onClick={() => void setupApi.setLibrary({ path: lib.suggest! }).then((v) => took(v, t('공용 라이브러리를 연결했습니다', 'Shared library connected')), failed)}>{t('연결', 'Connect')}</Button>}
        {!lib?.suggest && lib?.create && <Button primary onClick={() => void setupApi.createLibrary().then((v) => took(v, t('공용 라이브러리를 만들었습니다', 'Shared library created')), failed)}>{t('만들기', 'Create')}</Button>}
        {lib && !lib.suggest && <IconButton data-tip={t('수정', 'Edit')} aria-label={t('라이브러리 경로 수정', 'Edit library path')} onClick={() => setOpen(true)}>{Icon.pencil}</IconButton>}
      </span>
    </SetRow>
    {open && lib && <LibraryDialog init={lib.path ?? ''} onClose={() => setOpen(false)} onDone={(v) => took(v, t('공용 라이브러리를 저장했습니다', 'Shared library saved'))} />}
  </>
}

function LibraryDialog({ init, onClose, onDone }: { init: string; onClose(): void; onDone(v: SetupView): void }) {
  const [dir, setDir] = useState(init)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async () => {
    setBusy(true); setError('')
    try { onDone(await setupApi.setLibrary({ path: dir })) } catch (e) { setError((e as Error).message); setBusy(false) }
  }
  return (
    <Dialog title={t('공용 라이브러리', 'Shared library')} onClose={onClose} footer={<>
      <span className="sp" />
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || !dir.trim()} onClick={() => void save()}>{t('저장', 'Save')}</Button>
    </>}>
      <label className="field"><span>{t('이 컴퓨터의 라이브러리 폴더 (절대 경로)', 'Library folder on this computer (absolute path)')}</span>
        <input value={dir} autoFocus placeholder="/Users/name/GitHub/research-library" onChange={(e) => setDir(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && dir.trim()) void save() }} /></label>
      <p className="setup-desc">{t('개념노트(concepts/) · 논문 · 서식(preamble/)이 든 저장소 폴더입니다. 아직 없으면 홈의 "＋ 프로젝트 등록"과 같은 GitHub 목록에서 받아 둔 뒤 그 경로를 적습니다.', 'The repository folder that holds concept notes (concepts/), papers and styles (preamble/). If it is not on this computer yet, clone it first, then enter its path.')}</p>
      {error && <p className="error-text">{error}</p>}
    </Dialog>
  )
}

// 앱 열쇠가 없어 서버가 거절할 때 창 전체에 한 번 보이는 안내 (서버 appKey.ts). 화면은 그대로 두고 위에 띄운다: 적던 글이 남는다.
// 거절은 api/http.ts가 알아보고, 이 창은 다시 이어지면 스스로 닫힌다 (다른 탭이 열쇠를 받음 · 이 화면으로 돌아옴 · 「다시 확인」)
import { useEffect, useState, useSyncExternalStore } from 'react'
import { appLink, KEY_ITEM, linkPage, relinkHere, type RelinkHow } from './api/http'
import { CopyCommandButton } from './CopyCommandButton'
import { flash } from './flash'
import { t } from './i18n'
import { Button } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { queryClient } from './queries'

/** 다시 이어졌는지 본다. 이어졌으면 거절당한 자료를 다시 받는다 */
async function relink(): Promise<boolean> {
  const ok = await linkPage().catch(() => false) && !appLink.lost()
  if (ok) void queryClient.invalidateQueries()
  return ok
}

export function UnlinkedDialog() {
  const lost = useSyncExternalStore(appLink.watch, appLink.lost, appLink.lost)
  return lost ? <Unlinked /> : null
}

function Unlinked() {
  const [closed, setClosed] = useState(false)
  const [still, setStill] = useState(false)
  // 닫은 뒤에도 듣는다: 글을 복사하는 동안 다른 탭이 이어질 수 있다
  useEffect(() => {
    const onStore = (e: StorageEvent) => { if (e.key === KEY_ITEM && e.newValue) void relink() }
    const onBack = () => { if (document.visibilityState === 'visible') void relink() }
    window.addEventListener('storage', onStore)
    document.addEventListener('visibilitychange', onBack)
    return () => { window.removeEventListener('storage', onStore); document.removeEventListener('visibilitychange', onBack) }
  }, [])
  // Esc는 이 안내만 닫는다: 뒤에 열린 창이 함께 닫히면 거기 적던 글이 사라진다
  useEffect(() => {
    if (closed) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.isComposing) { e.stopImmediatePropagation(); setClosed(true) } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [closed])
  if (closed) return null
  return (
    <Dialog ui="앱 연결 끊김" title={t('앱과 연결이 끊겼습니다', 'Disconnected from the app')} onClose={() => setClosed(true)} footer={<>
      <Button onClick={() => setClosed(true)}>{t('닫기', 'Close')}</Button>
      <Button primary data-ui="연결 다시 확인" onClick={() => { setStill(false); void relink().then((ok) => setStill(!ok)) }}>{t('다시 확인', 'Check again')}</Button>
    </>}>
      <UnlinkedBody how={relinkHere()} still={still} />
    </Dialog>
  )
}

export function UnlinkedBody({ how, still }: { how: RelinkHow; still: boolean }) {
  return <>
    <p>{t('이 창에는 앱 열쇠가 없어 새 내용을 받거나 저장하지 못합니다. 적던 글은 이 창에 그대로 있습니다.', 'This window has no app key, so it cannot load or save anything. What you were writing is still in this window.')}</p>
    <p>{how.text}</p>
    {how.commands.map((c) => <div key={c} className="tex-command"><code>{c}</code><CopyCommandButton text={c} label={t(`${c} 복사`, `Copy ${c}`)} onSaved={flash} /></div>)}
    {still && <p className="error-text" role="status">{t('아직 연결되지 않았습니다.', 'Still not connected.')}</p>}
  </>
}

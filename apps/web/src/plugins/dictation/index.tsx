import { onLocalMac } from '../input'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { DICTATION_MANIFEST } from '@rw/core/plugins/dictation'
import { DictationSetup } from '@rw/core/contract/dictation'
import { BY_USER, json, req } from '../../api/http'
import { t } from '../../i18n'
import { Button } from '../../parts/Button'
import { go } from '../../router'
import { queryClient } from '../../queries'

export const dictationWeb = { manifest: DICTATION_MANIFEST }
const setupKey = ['dictation-setup']
function useSetup() {
  return useQuery({ queryKey: setupKey, enabled: onLocalMac(), staleTime: 30000,
    queryFn: async () => DictationSetup.parse(await json(await req('/api/dictation/setup', { headers: BY_USER, cache: 'no-store' }))) })
}
export function DictationSetupInfo() {
  const { data } = useSetup()
  if (!onLocalMac() || data?.supported === false) return <p className="set-desc">{t('Mac에서 Workbench를 직접 열어 주세요.', 'Open Workbench locally on your Mac.')}</p>
  return <p className="set-desc">{data?.ready
    ? t('설치됨 · 끄면 마이크 버튼이 사라집니다. 다시 켤 때는 파일을 받지 않습니다.', 'Installed. Turning off hides the microphone. Turn it back on without downloading again.')
    : t('Whisper large-v3-turbo · GitHub와 Hugging Face에서 약 1.7 GB를 받습니다. 기존 모델이 있으면 재사용합니다. Mac 개발자 명령줄 도구가 필요합니다.', 'Whisper large-v3-turbo · About 1.7 GB from GitHub and Hugging Face. Reuses an existing model. Requires Mac Command Line Tools.')}</p>
}
export function DictationToggle({ toggle, detail, enable, on }: { toggle: React.ReactNode; detail: boolean; enable: () => void; on: boolean }) {
  const q = useSetup()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const task = useRef<AbortController | null>(null)
  useEffect(() => () => task.current?.abort(), [])
  if (!onLocalMac() || q.data?.supported === false) return null
  if (q.isLoading) return <span role="status" className="muted">{t('확인 중…', 'Checking…')}</span>
  if (q.data?.ready || (on && !detail)) return toggle
  const install = async () => {
    if (!detail) { go({ page: 'settings', part: 'features', item: 'dictation' }); return }
    const job = new AbortController()
    task.current = job
    setError('')
    setBusy(true)
    try {
      const res = await req('/api/dictation/install', { method: 'POST', headers: BY_USER, signal: job.signal })
      const state = DictationSetup.parse(await json(res))
      if (job.signal.aborted) return
      queryClient.setQueryData(setupKey, state)
      if (state.ready && !on) enable()
    } catch (e) {
      if (!job.signal.aborted) setError(e instanceof Error ? e.message : t('설치 실패', 'Installation failed'))
    } finally { setBusy(false) }
  }
  return <span onClick={event => event.stopPropagation()}>
    {error && <span role="alert" className="set-desc">{error} </span>}
    {busy ? <><span role="status">{t('설치 중…', 'Installing…')}</span> <Button sm onClick={() => task.current?.abort()}>{t('취소','Cancel')}</Button></>
      : <Button sm primary={detail} onClick={() => void install()}>{error ? t('다시 시도','Retry') : detail ? t('설치하고 켜기','Install and enable') : t('설치','Install')}</Button>}
  </span>
}

import { useEffect, useState, useSyncExternalStore } from 'react'
import { t } from './i18n'
import { Button } from './parts/Button'
import { RECORD_MS, recordingNow, watchRecording } from './screenRecord'

/** 화면을 찍는 동안 떠 있는 막대 (screenRecord.ts). 앱의 맨 바깥에 있어 다른 화면으로 옮겨 가도 남는다 */
export function RecordBar() {
  const rec = useSyncExternalStore(watchRecording, recordingNow)
  const [sec, setSec] = useState(0)
  useEffect(() => {
    if (!rec) return
    setSec(0)
    const timer = setInterval(() => setSec((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [rec])
  if (!rec) return null
  const max = RECORD_MS / 1000
  return (
    <div className="fb-bar" data-picker-ui data-ui="녹화 막대" role="status">
      <i className="rec-dot" aria-hidden />
      <b aria-live="off">{t(`녹화 중 ${Math.min(sec, max)}초`, `Recording ${Math.min(sec, max)} s`)}</b>
      <span>{t(`${max}초에 자동으로 멈춥니다`, `Stops automatically at ${max} s`)}</span>
      <Button sm onClick={rec.stop}>{t('멈추기', 'Stop')}</Button>
    </div>
  )
}

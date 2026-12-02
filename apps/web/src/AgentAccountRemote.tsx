// 다른 기기에 로그인하기 (12/2, 12/1 결정 5의 목표 「이 화면에서 로그인까지」): 기기별 계정 표의 다른 기기 · 서버 줄에서
// 그 기기에 로그인을 걸고(계정 일, 서버를 거쳐 그 기기가 다음 알림 때 받음), 그 기기가 보낸 로그인 주소로 이 브라우저에서 로그인한다.
// Claude는 브라우저가 보여 준 코드를 여기 넣어 그 기기로 돌려보내고, Codex는 로그인 페이지에 이 코드를 넣는다(기기 코드 로그인)
import { useState } from 'react'
import { devicesApi, type AccountKind, type DeviceAccountJob, type Devices } from './api'
import { t } from './i18n'

/** 로그인 중 상태 (다른 기기의 알림 · 서버의 계정 목록이 함께 쓰는 모양) */
export interface RemoteSigning { url?: string; userCode?: string; error?: string }

/** 계정 일 하나를 건다 (이 컴퓨터 · 서버 · 다른 기기). 서버가 없으면 서버가 오류로 알린다 */
export const accountJob = (device: string, job: DeviceAccountJob): Promise<Devices> => devicesApi.accountJob(device, job)

/** 다른 기기 · 서버 줄의 「로그인」 단추: 그 기기에 다시 로그인을 건다 */
export function RemoteLoginButton({ device, kind, id, onDone, onError }: { device: string; kind: AccountKind; id: string; onDone(v?: Devices): void; onError(m: string): void }) {
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    try { onDone(await accountJob(device, { op: 'login', kind, id })) } catch (e) { onError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return <button className="btn" data-ui="다른 기기 로그인" disabled={busy} onClick={() => void go()}>{t('로그인', 'Sign in')}</button>
}

/**
 * 줄 아래 한 줄: 그 기기의 로그인 단계. 주소가 오기 전에는 기다림, 오면 「이 주소를 열어 로그인」과
 * Codex는 넣을 코드(복사), Claude는 브라우저가 준 코드를 넣는 칸. 오류면 그 까닭
 */
export function RemoteSignRow({ device, kind, id, signing, onDone, onSaved, onError }: {
  device: string; kind: AccountKind; id: string; signing: RemoteSigning
  onDone(v?: Devices): void; onSaved(m: string): void; onError(m: string): void
}) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true)
    try { onDone(await accountJob(device, { op: 'code', kind, id, code: code.trim() })); setCode(''); onSaved(t(`코드를 ${device}에 보냈습니다. 그 기기가 받으면 로그인됩니다`, `Sent the code to ${device}. It signs in when that device takes it`)) }
    catch (e) { onError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  if (signing.error) return <span className="error-text" data-ui="다른 기기 로그인 오류">{t(`${device}에서 로그인하지 못했습니다: `, `Sign-in on ${device} failed: `)}{signing.error}</span>
  if (!signing.url) return <span className="muted" data-ui="다른 기기 로그인 기다림">{t(`${device}가 로그인을 여는 중입니다. 로그인 주소가 곧 여기에 보입니다.`, `${device} is starting the sign-in. The sign-in link shows here shortly.`)}</span>
  return (
    <span className="ac-acct-signing" data-ui="다른 기기 로그인 단계">
      <a className="a" href={signing.url} target="_blank" rel="noreferrer">{t('이 주소를 열어 그 계정으로 로그인하세요 ↗', 'Open this link and sign in with that account ↗')}</a>
      {kind === 'codex'
        ? signing.userCode && <span className="ac-acct-code">{t('로그인 페이지에 이 코드를 넣으세요', 'Enter this code on the sign-in page')} <code className="setup-cmd">{signing.userCode}</code><CopyCode text={signing.userCode} onSaved={onSaved} /></span>
        : <span className="ac-acct-code">
          <input className="input" value={code} placeholder={t('브라우저가 보여 준 코드', 'Code shown in the browser')} aria-label={t('로그인 코드', 'Sign-in code')} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && code.trim()) void send() }} />
          <button className="btn" disabled={!code.trim() || busy} onClick={() => void send()}>{t('코드 넣기', 'Enter code')}</button>
        </span>}
    </span>
  )
}

/** 한 번 쓰는 코드 복사 */
function CopyCode({ text, onSaved }: { text: string; onSaved(m: string): void }) {
  const copy = () => {
    const failed = () => onSaved(t(`복사하지 못했습니다: ${text}`, `Could not copy: ${text}`))
    try { void navigator.clipboard.writeText(text).then(() => onSaved(t('복사했습니다. 로그인 페이지에 붙여 넣으세요', 'Copied. Paste it on the sign-in page')), failed) } catch { failed() }
  }
  return <button className="btn" onClick={copy}>{t('코드 복사', 'Copy code')}</button>
}

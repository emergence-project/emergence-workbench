// 설정 › 에이전트 › 에이전트 계정의 Google 줄과 「Google로 연결」 창 (12/30 사용자 결정, 시안 .agents/notes/designs/2026-12-30-google-connect).
// Google 계정은 Antigravity CLI(agy)로 쓴다. 설치 · 로그인은 그 기기의 터미널에서 사람이 하고, 앱은 토큰을 받지 않으며 「연결 확인」으로만 본다.
// 창은 터미널을 가리므로 명령을 넣으면 닫고, 줄이 기다리다가 설치가 보이면 다음 단계의 창을 다시 연다
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { agentChatsApi } from './api'
import { passwordApi } from './api/appPassword'
import { ANTIGRAVITY, useAgentKinds } from './AgentPick'
import { AgentLogo } from './agentLogos'
import { askPassword } from './appPassword'
import { CopyCommandButton } from './CopyCommandButton'
import { HERE, t } from './i18n'
import { Button, TextButton } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { SetupRow } from './parts/SetupRow'
import { qk } from './queries'
import { shortStamp } from './taskView'
import { putInTerminal, useTerminalAvailable } from './TerminalPane'

const LOGIN = 'agy'
/** 터미널에서 마치기를 기다리는 동안: 설치는 목록만 다시 읽고, 로그인은 agy를 띄워 봐야 알아 더 드물게 본다 */
const WAIT = { install: 5_000, login: 15_000 }
const WAIT_MAX = 10 * 60_000

type Kind = NonNullable<ReturnType<typeof useAgentKinds>>[number]
/** 없음 → 로그인 전 → 연결됨. error = 로그인 말고 다른 까닭의 실패, new = 깔렸지만 아직 확인하지 않음 */
export type GoogleState = 'missing' | 'new' | 'login' | 'ok' | 'error'
export const googleState = (k: Pick<Kind, 'installed' | 'checked'> | undefined): GoogleState => (!k?.installed ? 'missing' : k.checked?.state ?? 'new')

/** 한 기기의 Google 계정 줄. at = 서버의 것을 이 컴퓨터에서 볼 때 서버의 이름 (설치 · 로그인은 그 기기의 앱에서만) */
export function GoogleRow({ at, roles, onSaved }: { at?: string; roles: boolean; onSaved(m: string): void }) {
  const client = useQueryClient()
  const kinds = useAgentKinds(!at), k = kinds?.find((x) => x.id === ANTIGRAVITY)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [wait, setWait] = useState<keyof typeof WAIT | null>(null)
  const state = googleState(k), known = !!kinds
  const reread = useCallback(() => client.invalidateQueries({ queryKey: qk.agentKinds }), [client])
  /** quiet = 기다리는 동안 저절로 본 것: 아직 로그인하지 않은 것은 실패로 알리지 않는다 */
  const check = useCallback(async (quiet = false) => {
    setBusy(true); setErr(null)
    try {
      const r = await agentChatsApi.acpCheck(ANTIGRAVITY, !!at)
      await reread()
      if (r.state === 'ok') { setWait(null); setOpen(false); if (!quiet) onSaved(t('Google 연결을 확인했습니다', 'Google connection checked')) }
      return r.state
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); return undefined } finally { setBusy(false) }
  }, [at, onSaved, reread])

  // 깔린 것을 처음 찾으면 한 번 저절로 확인한다: 이미 로그인한 사람은 누를 것이 없다
  const looked = useRef(false)
  useEffect(() => { if (state === 'new' && !looked.current) { looked.current = true; void check(true) } }, [state, check])

  const run = useRef(check)
  useEffect(() => { run.current = check }, [check])
  useEffect(() => {
    if (!wait) return
    let going = false
    const tick = async () => {
      if (going) return
      going = true
      try { if (wait === 'install') await reread(); else if (await run.current(true) === 'ok') onSaved(t('Google로 연결했습니다. 새 대화에서 Antigravity를 고를 수 있습니다', 'Connected Google. You can pick Antigravity in a new conversation')) } finally { going = false }
    }
    const every = setInterval(() => void tick(), WAIT[wait]), end = setTimeout(() => setWait(null), WAIT_MAX)
    return () => { clearInterval(every); clearTimeout(end) }
  }, [wait, reread, onSaved])
  // 설치가 끝났다: 로그인 단계로 창을 다시 연다
  useEffect(() => { if (wait === 'install' && state !== 'missing') { setWait(null); setOpen(true) } }, [wait, state])

  const login = (again = false) => askPassword({
    title: again ? t('Google 로그인을 다른 계정으로 바꿀까요?', 'Switch Google to another account?') : t('터미널에서 Google에 로그인할까요?', 'Sign in to Google in the terminal?'),
    ok: t('터미널 열기', 'Open terminal'), kept: t('로그인은 그대로입니다.', 'The sign-in is unchanged.'),
    hint: again ? t('앱 안 터미널에 agy를 넣습니다. Enter를 누른 뒤 /logout으로 로그아웃하고 새 계정으로 로그인하세요. 터미널에서 쓰는 계정도 함께 바뀝니다.', 'This puts agy in the app\'s terminal. Press Enter, sign out with /logout, then sign in with the new account. The account the terminal uses changes too.')
      : t('앱 안 터미널에 agy를 넣습니다. Enter를 누르고 「Google OAuth」를 고르면 브라우저에 로그인 화면이 열립니다.', 'This puts agy in the app\'s terminal. Press Enter, then choose "Google OAuth" to open the sign-in page in the browser.'),
    run: passwordApi.check,
  }).then((ok) => { if (ok) { setOpen(false); putInTerminal(LOGIN); if (!again) setWait('login') } }, (e: Error) => setErr(e.message))

  const terminal = useTerminalAvailable()
  if (!known) return null
  const here = at ?? HERE.ko, hereEn = at ?? HERE.en
  const v = k?.version ? ` ${k.version}` : ''
  const dot = <span className="g blocked" aria-hidden />
  const sub: ReactNode = state === 'missing' ? <>{dot} {t(`${here}에 Antigravity가 없습니다`, `Antigravity is not on ${hereEn}`)}</>
    : state === 'login' ? <>{dot} {t(`Antigravity${v} · 로그인이 필요합니다`, `Antigravity${v} · sign-in needed`)}</>
    : state === 'error' ? <>{dot} {t('연결하지 못했습니다', 'Could not connect')}{k?.checked && ` · ${shortStamp(k.checked.at)}`}</>
    : state === 'ok' ? t('Antigravity로 연결됨 · 기기 기본 로그인', 'Connected through Antigravity · Default sign-in on the device')
    : busy ? t(`Antigravity${v} · 연결을 확인하는 중…`, `Antigravity${v} · checking the connection…`) : t(`Antigravity${v} · 연결을 확인하지 않았습니다`, `Antigravity${v} · not checked`)
  const checkButton = <Button data-ui="Google 연결 확인" disabled={busy} onClick={() => void (state === 'missing' ? reread() : check())}>{busy ? t('확인하는 중…', 'Checking…') : at && state !== 'ok' ? t('다시 확인', 'Check again') : t('연결 확인', 'Check connection')}</Button>
  const note = err ? <span className="error-text">{err}</span>
    : at && state !== 'ok' ? <span className="muted">{t(`설치와 로그인은 ${at}의 앱에서 「Google로 연결」을 누릅니다. 이 컴퓨터의 로그인은 ${at}로 넘어가지 않습니다.`, `Install and sign in with "Connect Google" in the app on ${at}. The sign-in on this computer does not carry over to ${at}.`)}</span>
    : wait ? <span className="muted" data-ui="Google 연결 기다림">{wait === 'install' ? t('터미널에서 Enter를 눌러 설치하세요. 끝나면 로그인으로 이어집니다.', 'Press Enter in the terminal to install. Sign-in follows once it is done.') : t('터미널에서 로그인하세요. 마치면 앱이 자동으로 확인합니다.', 'Sign in in the terminal. The app checks by itself once you are done.')}</span>
    : state === 'error' ? <span className="error-text">{k?.checked?.error ?? t('Antigravity가 답하지 않았습니다.', 'Antigravity did not answer.')} {t('터미널에서 agy를 열어 확인하세요.', 'Open agy in a terminal to check.')}</span> : null
  return (
    <tbody data-ui="Google 계정">
      <tr data-ui="Google 계정 줄">
        <td><span className="ag-name"><AgentLogo agent={ANTIGRAVITY} /><b>Google</b></span><span className="ag-cell-sub">{sub}</span></td>
        <td>{state === 'ok' && <span className="ag-cell-sub">{t('Google에서 한도를 읽지 못합니다', 'The app cannot read limits from Google')}</span>}</td>
        {roles && <td>{state === 'ok' && <span className="ag-cell-sub">{t('기본', 'Default')}</span>}</td>}
        <td className="ag-manage"><span className="setup-acts ag-acts-base">
          {!at && state === 'missing' ? <Button data-ui="Google로 연결" onClick={() => setOpen(true)}>{t('Google로 연결', 'Connect Google')}</Button>
            : !at && state === 'login' ? <Button data-ui="Google 로그인" onClick={() => (terminal ? void login() : setOpen(true))}>{t('터미널에서 로그인', 'Sign in in terminal')}</Button> : checkButton}
          {!at && state === 'ok' && terminal && <TextButton sm data-ui="Google 다른 계정으로" onClick={() => void login(true)}>{t('다른 계정으로 ›', 'Switch account ›')}</TextButton>}
        </span></td>
      </tr>
      {note && <tr className="ag-extra"><td colSpan={roles ? 4 : 3}>{note}</td></tr>}
      {open && !at && createPortal(<GoogleDialog state={state} busy={busy} terminal={terminal} {...(k?.install && { install: k.install })} onSaved={onSaved} onClose={() => setOpen(false)}
        onInstall={(command) => { setOpen(false); putInTerminal(command); setWait('install') }} onLogin={() => void login()} onCheck={() => void check()} />, document.body)}
    </tbody>
  )
}

/** 「Google로 연결」 창: 설치 → 로그인 → 연결 확인. 지금 단계의 단추만 눌린다 */
export function GoogleDialog({ state, busy, terminal, install, onSaved, onClose, onInstall, onLogin, onCheck }: {
  state: GoogleState; busy: boolean; terminal: boolean; install?: string
  onSaved(m: string): void; onClose(): void; onInstall(command: string): void; onLogin(): void; onCheck(): void
}) {
  const missing = state === 'missing', ok = state === 'ok'
  return (
    <Dialog title={t('Google로 연결', 'Connect Google')} onClose={onClose} footer={<Button onClick={onClose}>{t('닫기', 'Close')}</Button>}>
      <p className="set-desc">{t(`${HERE.ko}에 설치하고 로그인합니다. Google 계정은 Antigravity(Google의 에이전트)로 씁니다.`, `Install and sign in on ${HERE.en}. A Google account is used through Antigravity, Google's agent.`)}</p>
      <div className="set-rows">
        <SetupRow ui="Antigravity 설치" ok={!missing} name={t('1. Antigravity 설치', '1. Install Antigravity')}
          action={missing && install ? (terminal ? <Button data-ui="설치 명령 터미널에 넣기" onClick={() => onInstall(install)}>{t('터미널에 넣기', 'Put in terminal')}</Button> : <CopyCommandButton text={install} onSaved={onSaved} />) : undefined}>
          {!missing ? t('설치되어 있습니다.', 'Installed.') : <>
            {terminal ? t('Google의 설치 명령을 앱 안 터미널에 넣습니다. 확인하고 Enter를 누르세요.', 'This puts Google\'s install command in the app\'s terminal. Check it, then press Enter.') : t('Google의 설치 명령입니다. 터미널에서 실행하세요.', 'This is Google\'s install command. Run it in a terminal.')}
            {install && <><br /><code className="setup-cmd">{install}</code></>}
          </>}
        </SetupRow>
        <SetupRow ui="Google 로그인 단계" ok={ok} optional={missing} name={t('2. Google 로그인', '2. Sign in to Google')}
          action={terminal ? <Button data-ui="Google 터미널 로그인" disabled={missing} onClick={onLogin}>{t('터미널에서 로그인', 'Sign in in terminal')}</Button> : <CopyCommandButton text={LOGIN} onSaved={onSaved} />}>
          {t('agy를 열고 「Google OAuth」를 고른 뒤, 브라우저에서 로그인합니다.', 'Open agy, choose "Google OAuth", then sign in in the browser.')}
        </SetupRow>
        <SetupRow ui="Google 연결 확인 단계" ok={ok} optional={state !== 'new'} name={t('3. 연결 확인', '3. Check the connection')}
          action={<Button data-ui="Google 연결 확인" disabled={missing || busy} onClick={onCheck}>{busy ? t('확인하는 중…', 'Checking…') : t('연결 확인', 'Check connection')}</Button>}>
          {t('로그인하면 앱이 자동으로 확인합니다.', 'The app checks by itself once you sign in.')}
        </SetupRow>
      </div>
      <p className="set-desc">{t('Gemini API 키를 쓰려면 이 창 대신 아래 「API 키」에 키를 넣습니다. 그러면 새 대화에서 Gemini CLI를 고를 수 있습니다.', 'To use a Gemini API key, add it under "API keys" below instead. Then you can pick Gemini CLI in new conversations.')}</p>
    </Dialog>
  )
}

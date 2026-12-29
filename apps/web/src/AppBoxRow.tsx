// 설정 › 에이전트 › 대화 기본 설정의 「계정 · 모델 · 노력」 아래의 한 줄: 앱 개발 대화의 격리를 처음 한 번 켠다 (명세 134, 12/25 사용자 결정).
// 스위치가 아니다: 켠 뒤에는 단추가 사라지고 「격리됨」만 보인다. 끄는 명령은 설명에 적는다
import type { AgentSettings } from '@rw/core/contract/settings'
import { useEffect, useState } from 'react'
import { askConfirm } from './askText'
import { appBoxApi, type AppBoxView } from './api/appBox'
import { isChrome, relinkHere, windowMayStayOut, type RelinkHow } from './api/http'
import { t } from './i18n'
import { Button } from './parts/Button'
import { SetRow } from './parts/SetRow'

const POLL_MS = 2000
/** 이만큼 기다려도 켜지지 않으면 풀 길을 보인다 (서버의 late와 같은 2분. 앱이 답하지 못할 때는 화면이 센다) */
const LATE_MS = 2 * 60_000

/** 누르면 묻는 글. stayOut: 맥 앱 창이 다시 열어도 이어지지 않을 수 있는가 (null = 맥 앱 창이 아님, api/http.ts windowMayStayOut) */
export function boxConfirm(stayOut: boolean | null = null): { lead: string; hint: string } {
  const mac = stayOut === null ? ''
    : stayOut ? t('지금 쓰는 맥 앱 창은 켜면 연결이 끊깁니다. 2026-12-22 전에 만든 옛 앱이면 다시 열어도 연결되지 않습니다. 그때는 취소하고, 앱 폴더에서 pnpm desktop:build로 앱을 새로 만들거나 pnpm app:open:chrome으로 크롬에서 열어 켜세요. ', 'Turning this on disconnects this Mac app window. If the app was built before 2026-12-22, it does not reconnect even after you open it again. In that case cancel, then rebuild the app with pnpm desktop:build in the app folder, or open the app in Chrome with pnpm app:open:chrome and turn it on there. ')
      : t('지금 쓰는 맥 앱 창은 켜면 연결이 끊깁니다. 앱을 종료하고(⌘Q) 다시 열면 연결됩니다. ', 'Turning this on disconnects this Mac app window. Quit the app (⌘Q) and open it again to reconnect. ')
  return {
    lead: t('앱이 다시 시작합니다.', 'The app restarts.'),
    hint: mac + t('이 컴퓨터의 브라우저는 앱이 다시 열어 잇습니다. 지금과 다른 브라우저가 열릴 수 있습니다. 폰과 다른 기기는 설정 › 여러 기기로 쓰기의 「폰에서 보기」에 있는 QR로 한 번씩 다시 이어야 합니다.', 'The app reopens the browser on this computer to link it. A different browser may open. Link each phone and other device once more with the QR code in Settings › Use on several devices › On your phone.'),
  }
}

/** 켤 수 있거나 켜는 중인 줄의 설명 */
export function boxDesc(view: AppBoxView | null, wait: 'wait' | 'unlinked' | null, late: boolean, how: () => RelinkHow = relinkHere): string {
  if (wait === 'unlinked') { const h = how(); return [t('앱이 켜졌지만 이 창은 연결되지 않았습니다.', 'The app is running, but this window is not connected.'), h.text, h.commands.join(' · ')].filter(Boolean).join(' ') }
  if (wait && late) return t('2분이 넘도록 다시 켜지지 않았습니다. 앱이 도는 컴퓨터의 앱 폴더에서 pnpm service:restart로 다시 켜거나, pnpm app:box off로 격리를 끄세요.', 'The app has not restarted for over 2 minutes. In the app folder on the computer it runs on, restart it with pnpm service:restart or turn isolation off with pnpm app:box off.')
  if (wait) return t('앱을 다시 시작하는 중입니다…', 'Restarting the app…')
  if (view?.state === 'off' && view.chats > 0) return t(`대화 ${view.chats}개가 일하는 중이라 지금은 켤 수 없습니다. 켜면 앱이 다시 시작합니다.`, `${view.chats} ${view.chats === 1 ? 'conversation is' : 'conversations are'} working, so it cannot be turned on now. Turning it on restarts the app.`)
  return t('켜면 셸 명령을 묻지 않고 돌리고, 작업 폴더 밖은 운영체제가 막습니다.', 'When on, shell commands run without asking and the operating system blocks everything outside the work folder.')
}

/** 화면이 켜기를 기다리는 동안 받은 답으로 할 일. reload = 이어졌다, undone = 켜지 못해 격리를 껐다 */
export function boxNext(got: AppBoxView | 'unlinked' | null): 'wait' | 'unlinked' | 'reload' | 'undone' {
  if (got === null) return 'wait'
  if (got === 'unlinked') return 'unlinked'
  return got.state === 'on' ? 'reload' : got.state === 'restarting' ? 'wait' : 'undone'
}

export function AppBoxRow({ s }: { s: AgentSettings }) {
  const [view, setView] = useState<AppBoxView | null>(null)
  const [wait, setWait] = useState<'wait' | 'unlinked' | null>(null)
  const [late, setLate] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  // 서버로 정한 컴퓨터가 따로 있으면 대화는 거기서 돈다: 이 컴퓨터의 격리를 켜도 바뀌는 것이 없다
  const server = s.place?.server
  useEffect(() => { if (!server) appBoxApi.view().then((v) => { setView(v); if (v.state === 'restarting') { setLate(!!v.late); setWait('wait') } }, (e: Error) => setErr(e.message)) }, [server])
  // 일하는 대화가 끝나면 단추가 열리게 다시 묻는다
  const busy = !wait && view?.state === 'off' && view.chats > 0
  useEffect(() => {
    if (!busy) return
    const timer = setInterval(() => void appBoxApi.view().then(setView, () => {}), 5000)
    return () => clearInterval(timer)
  }, [busy])
  const waiting = wait !== null
  useEffect(() => {
    if (!waiting) return
    const from = Date.now()
    const timer = setInterval(() => void appBoxApi.again().then((got) => {
      const next = boxNext(got)
      if (next === 'reload') return location.reload()
      if (next !== 'undone') { setLate((l) => l || Date.now() - from > LATE_MS); return setWait(next) }
      setWait(null)
      if (got && got !== 'unlinked') setView(got)
      setErr(t('격리를 켠 앱이 켜지지 않아 격리를 껐습니다. 폰과 다른 창은 다시 이어야 할 수 있습니다. 이유는 컴퓨터에서 pnpm service:logs로 봅니다.', 'The app did not start with isolation, so isolation was turned off. Phones and other windows may need to be linked again. See why with pnpm service:logs on the computer.'))
    }), POLL_MS)
    return () => clearInterval(timer)
  }, [waiting])

  const press = async () => {
    setErr(null)
    try {
      const now = await appBoxApi.view()
      setView(now)
      if (now.state !== 'off' || now.chats > 0 || !await askConfirm({ title: t('앱 개발 대화의 격리 켜기', 'Turn on isolation for app development'), ...boxConfirm(windowMayStayOut(window.__rwStandalone)), ok: t('격리 켜기', 'Turn on isolation') })) return
      // 크롬에서 눌렀으면 기본 브라우저가 달라도 크롬을 잇는다
      setView(await appBoxApi.on({ chrome: isChrome() }))
      setLate(false)
      setWait('wait')
    } catch (e) { setErr((e as Error).message) }
  }

  const on = server ? s.isolation?.kinds.app === 'on' : view?.state === 'on'
  const why = on ? undefined
    : server ? t(`앱 개발 대화는 서버(${server})에서 돕니다. 그 컴퓨터의 앱에서 켜 주세요.`, `App development conversations run on the server (${server}). Turn it on in the app on that computer.`)
    : view?.state === 'cannot' ? view.why : undefined
  return (
    <div className="set-rows">
      <SetRow ui="앱 개발 격리" name={t('앱 개발 대화의 격리', 'Isolation for app development')}
        desc={why ?? (on ? t('작업 폴더 밖은 운영체제가 막습니다. 문제가 생기면 앱이 도는 컴퓨터에서 pnpm app:box off로 끕니다.', 'The operating system blocks everything outside the work folder. If something goes wrong, turn it off with pnpm app:box off on the computer the app runs on.')
          : boxDesc(view, wait, late))}
        note={err && <div className="error-text">{err}</div>}>
        {on ? <span>{t('격리됨', 'Isolated')}</span>
          : view?.state === 'off' && !wait && !server ? <Button data-ui="격리 켜기" disabled={busy} onClick={() => void press()}>{t('격리 켜기', 'Turn on isolation')}</Button> : null}
      </SetRow>
    </div>
  )
}

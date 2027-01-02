// 설정 › 알림 (12/25 피드백 12/18 23:22의 코멘트 「알림과 소리는 에이전트가 아니라 설정 다른 페이지에」): 대화 알림 · 피드백 알림 · 소리.
// 전에는 설정 › 에이전트 › 권한과 자동화 범위 안에 있었다. 값은 그대로 이 브라우저에만 저장. 맥이 막았으면 어디서 풀지 알린다
import { useEffect, useState } from 'react'
import type { BrowserAlerts } from '@rw/core'
import { errorOf, notifyOn, setNotifyOn } from './AgentChatParts'
import { flash } from './flash'
import { phoneApi, type PhoneAlertState } from './api/phone'
import { askNotifyPermission, inDesktopWindow, notifyPermission, onOtherServer, phoneAlertsOn, refreshNotifyPermission } from './osNotify'
import { phoneAlertsNow, switchPhoneAlerts } from './phoneStart'
import { feedbackNotifyOn, setFeedbackNotifyOn } from './feedbackNotify'
import { playChime, setSoundOn, soundOn } from './chatSound'
import { onWindows, t } from './i18n'
import { useAdmin } from './admin'
import { phoneNow } from './phoneLayout'
import { Button } from './parts/Button'
import { SetRow, Switch } from './parts/SetRow'

/**
 * 맥 앱 창 안의 안내 (12/25 피드백 13:45, 12/25 결정으로 맥 알림을 띄움). 같은 화면이 새 판 창과 예전 판 창에 모두 뜬다(화면은 서버가, 창은 설치한 앱이 정한다):
 * - 예전 판 창(알림 명령 없음, osNotify.ts 'none'): 맥 알림이 뜨지 않으니 다시 설치하면 뜬다고, 그때까지 알림 종 · 레일의 수 · 소리로 알린다고
 * - 다른 컴퓨터의 서버 화면('none'이고 127.0.0.1이 아님): 창이 그 화면에서는 알림을 받지 않는다고 (다시 설치해도 같다)
 * - 새 판 창: 플러그인은 맥이 막았는지 알려 주지 않는다(데스크톱에서 늘 허락). 뜨지 않을 때 풀 곳을 알린다
 */
export const OLD_APP_NOTE = t('지금 쓰는 맥 앱은 맥 알림을 띄우지 못하는 예전 버전입니다. 맥 앱을 새 버전으로 다시 설치하면 맥 알림이 뜹니다. 그때까지 알림은 상단바의 알림 종과 레일의 수로 보이고, 아래 소리를 켜면 소리로도 알립니다.', 'This Mac app is an older build that cannot show Mac notifications. Install the new build of the Mac app to get them. Until then, alerts show in the bell on the top bar and the counts on the rail, and with a sound if you turn on Sound below.')
export const REMOTE_NOTE = t('다른 컴퓨터의 서버 화면에서는 맥 알림이 뜨지 않습니다. 알림은 상단바의 알림 종과 레일의 수로 보이고, 아래 소리를 켜면 소리로도 알립니다.', 'Mac notifications do not show on a screen from another computer\'s server. Alerts show in the bell on the top bar and the counts on the rail, and with a sound if you turn on Sound below.')
export const MAC_SETTINGS_NOTE = t('맥 알림이 뜨지 않으면 맥의 시스템 설정 › 알림에서 Emergence Workbench의 알림을 허락하세요.', 'If Mac notifications do not show, allow notifications for Emergence Workbench in System Settings › Notifications on the Mac.')

/** 설정 제안 카드(settingSource.ts)가 읽는 이 브라우저의 알림 셋 */
export const browserAlerts = (): BrowserAlerts => ({ chats: phoneAlertsOn() ?? notifyOn(), feedback: feedbackNotifyOn(), sound: soundOn() })
/** 카드에서 승인한 알림. 아래 화면에서 누른 것과 같다: 켜면 맥 알림의 허락을 묻고, 소리는 한 번 들려준다 */
export function saveAlert(body: Record<string, unknown>): void {
  const set = { chats: setNotifyOn, feedback: setFeedbackNotifyOn, sound: setSoundOn }
  for (const k of ['chats', 'feedback', 'sound'] as const) {
    const on = body[k]
    if (typeof on !== 'boolean') continue
    if (k === 'chats' && phoneAlertsOn() !== undefined) { void switchPhoneAlerts(on).catch((e: unknown) => flash(errorOf(e))); continue }
    set[k](on)
    if (on) void (k === 'sound' ? playChime() : askNotifyPermission())
  }
}

/** 폰의 「대화 알림」 (명세 194 시안): 앱을 닫아도 온다. 켜면 시험 알림을 보내 볼 수 있다 */
function PhoneChatAlerts({ st, setSt }: { st: PhoneAlertState; setSt(v: PhoneAlertState): void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const act = (f: () => Promise<PhoneAlertState>) => { setBusy(true); setErr(null); f().then(setSt, (e: unknown) => setErr(errorOf(e))).finally(() => setBusy(false)) }
  const why = err ?? st.error
  return <>
    <SetRow ui="대화 알림" name={t('대화 알림', 'Conversation alerts')} desc={t('앱을 닫아도, 답할 대화가 생기면 이 폰에 알림이 옵니다. 내용은 「허락을 기다림 1」처럼만 보입니다.', 'A notification on this phone when a conversation needs your answer, even while the app is closed. It only says things like "Waiting for permission 1".')}
      note={<>
        {notifyPermission() === 'denied' && <div className="error-text">{t('이 앱의 알림이 막혀 있습니다. 안드로이드의 설정 › 알림에서 이 앱을, 크롬으로 열었으면 크롬의 사이트 설정에서 알림을 허락하세요.', 'Notifications for this app are blocked. Allow them for this app in Android Settings › Notifications, or in the site settings of Chrome if you opened it there.')}</div>}
        {why && <div className="error-text">{t(`알림을 보내지 못했습니다: ${why}`, `Could not send a notification: ${why}`)}</div>}
      </>}
    >
      <Switch on={st.on} label={t('대화 알림', 'Conversation alerts')} disabled={busy} onChange={(v) => act(() => switchPhoneAlerts(v))} />
    </SetRow>
    {st.on && <SetRow ui="시험 알림" name={t('시험 알림', 'Test notification')} desc={t('알림이 이 폰에 오는지 지금 하나 보내 봅니다.', 'Sends one now to see if it reaches this phone.')}>
      <Button data-ui="시험 알림 보내기" disabled={busy} onClick={() => act(phoneApi.alertTest)}>{t('보내기', 'Send')}</Button>
    </SetRow>}
  </>
}

export function AlertSettings() {
  const phone = phoneNow()
  const [push, setPush] = useState<PhoneAlertState | null>(() => { const on = phoneAlertsOn(); return on === undefined ? null : { can: true, on } })
  useEffect(() => { void phoneAlertsNow().then(setPush, () => undefined) }, [])
  const desktop = inDesktopWindow()
  const admin = useAdmin()
  const [on, setOn] = useState(notifyOn)
  const [fb, setFb] = useState(feedbackNotifyOn)
  const [perm, setPerm] = useState(notifyPermission)
  // 맥 앱 창은 알림 플러그인이 있는지 확인한 뒤에 안내를 고른다 (확인 전 'default'에는 안내가 없다)
  useEffect(() => { void refreshNotifyPermission().then(setPerm) }, [])
  const ask = (v: boolean) => { if (v && perm === 'default') void askNotifyPermission().then(setPerm) }
  const pick = (v: boolean) => { setOn(v); setNotifyOn(v); ask(v) }
  const pickFb = (v: boolean) => { setFb(v); setFeedbackNotifyOn(v); ask(v) }
  const [sound, setSound] = useState(soundOn)
  const [muted, setMuted] = useState(false)
  const pickSound = (v: boolean) => { setSound(v); setSoundOn(v); if (v) void playChime().then((ok) => setMuted(!ok)) }
  return (
    <div className="set-rows" data-ui="알림">
      {push ? <PhoneChatAlerts st={push} setSt={setPush} /> : <SetRow ui="대화 알림" name={t('대화 알림', 'Conversation alerts')} desc={phone
        ? t('에이전트가 답을 마치거나 나를 기다리면 이 폰에 알림을 띄웁니다. 앱을 닫으면 알림이 오지 않습니다.', 'A notification on this phone when an agent finishes or waits for you. None arrive while the app is closed.')
        : t('에이전트가 답을 마치거나 나를 기다리면 맥 알림을 띄웁니다.', 'A Mac notification when an agent finishes or waits for you.')}
        note={<>
          {(on || admin && fb) && desktop && perm === 'none' && <div className="muted">{onOtherServer() ? REMOTE_NOTE : OLD_APP_NOTE}</div>}
          {(on || admin && fb) && desktop && !onWindows && (perm === 'granted' || perm === 'denied') && <div className="muted">{MAC_SETTINGS_NOTE}</div>}
          {(on || admin && fb) && !desktop && perm === 'denied' && <div className="error-text">{t('브라우저가 이 앱의 알림을 막았습니다. 주소 입력란 왼쪽의 사이트 설정에서 알림을 허락하세요.', 'The browser blocks notifications for this app. Allow them in the site settings left of the address bar.')}</div>}
          {(on || admin && fb) && !desktop && perm === 'none' && <div className="muted">{t('이 브라우저는 알림을 띄우지 못합니다.', 'This browser cannot show notifications.')}</div>}
        </>}
      >
        {/* 켬 · 끔이라 스위치 (11/29 결정 안 A) */}
        <Switch on={on} label={t('대화 알림', 'Conversation alerts')} onChange={pick} />
      </SetRow>}
      {/* 10/31 시안 7절: 새로 확인 필요가 된 피드백 항목마다 한 번. 처리 답을 받는 관리자 앱에서만 (admin.ts) */}
      {admin && <SetRow ui="피드백 알림" name={t('피드백 알림', 'Feedback alerts')} desc={phone
        ? t('앱을 열어 둔 동안, 피드백이 새로 「확인 필요」가 되면 알립니다.', 'While the app is open, a notification when feedback newly needs your review.')
        : t('피드백이 새로 「확인 필요」가 되면 맥 알림을 띄웁니다.', 'A Mac notification when feedback newly needs your review.')}>
        <Switch on={fb} label={t('피드백 알림', 'Feedback alerts')} onChange={pickFb} />
      </SetRow>}
      {/* 12/18 피드백 23:22: 처음에는 끔. 켜면 그 자리에서 앱의 두 음을 한 번 들려준다 */}
      <SetRow name={t('소리', 'Sound')} desc={phone
        ? t('앱을 열어 둔 동안, 대화가 나를 기다리면 짧은 소리를 냅니다.', 'While the app is open, a short sound when a conversation waits for you.')
        : t('대화가 나를 기다리면 짧은 소리를 냅니다.', 'A short sound when a conversation waits for you.')}
        note={sound && muted && <div className="error-text">{t('브라우저가 소리를 막았습니다. 이 앱의 사이트 설정에서 소리를 허락하세요.', 'The browser blocked the sound. Allow sound for this app in the site settings.')}</div>}
      >
        <Switch on={sound} label={t('소리', 'Sound')} onChange={pickSound} />
      </SetRow>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { googleApi, type CalendarFeed } from './api'
import { askPassword, PasswordField, passwordReady, usePasswordInput } from './appPassword'
import { Dialog } from './parts/Dialog'
import { flash } from './flash'
import { Icon } from './icons'
import { t } from './i18n'
import { href } from './router'
import { SetRow } from './parts/SetRow'
import { Button, IconButton, TextButton } from './parts/Button'

/** 한 일 달력의 「구글 캘린더 연결」이 여는 주소 (계정 › 구글의 이 줄로 내려와 넣기 창을 연다) */
export const CALENDAR_HASH = '#/account/calendar'

/**
 * 계정 › 구글의 「구글 캘린더」 줄 (11/30 사용자 결정): 한 일 달력에 겹쳐 볼 달력의 「iCal 형식의 비공개 주소」를 넣고 뺀다.
 * 구글 계정 연결과 따로다(로그인하지 않아도 된다). 주소는 서버가 이 컴퓨터의 보안 저장소에 두고, 화면에는 이름 · 호스트만 돌아온다.
 * legacy: 구글 계정이 연결되어 있는데 주소가 없음 = 예전에 계정 연결로 캘린더를 보던 사람. 이제는 주소를 넣어야 한다고 알린다.
 */
export function CalendarFeedSettings({ googleConnected }: { googleConnected: boolean }) {
  const [feeds, setFeeds] = useState<CalendarFeed[] | null>(null)
  const [adding, setAdding] = useState(false)
  const [renaming, setRenaming] = useState<CalendarFeed | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const row = useRef<HTMLDivElement>(null)

  // 앱 비밀번호가 없으면 정하는 창이 먼저 뜬다 (명세 140)
  const openAdd = () => { setErr(null); passwordReady().then((ok) => { if (ok) setAdding(true) }, (e: Error) => setErr(e.message)) }

  useEffect(() => {
    let live = true
    googleApi.calendars().then((r) => {
      if (!live) return
      setFeeds(r.calendars)
      // 한 일 달력의 「구글 캘린더 연결」로 왔으면 이 줄을 보이고, 아직 없으면 넣기 창을 연다
      if (location.hash === CALENDAR_HASH) {
        row.current?.scrollIntoView({ block: 'center' })
        if (!r.calendars.length) openAdd()
        // 한 번만: 새로 고침해도 창이 다시 열리지 않게 주소를 계정으로 되돌린다 (화면 이동은 없다)
        history.replaceState(history.state, '', href({ page: 'account' }))
      }
    }, (e: Error) => { if (live) setErr(e.message) })
    return () => { live = false }
  }, [])

  const remove = (f: CalendarFeed) => {
    setErr(null)
    askPassword({
      title: t(`「${f.label}」 달력을 제거할까요?`, `Remove the calendar "${f.label}"?`), ok: t('제거', 'Remove'), danger: true, kept: t('달력은 그대로입니다.', 'The calendar is unchanged.'),
      hint: t('이 컴퓨터에 저장한 주소를 지웁니다. 다시 보려면 주소를 다시 추가합니다.', 'This removes the address saved on this computer. To see it again, add the address again.'),
      run: async (password) => { setFeeds((await googleApi.removeCalendar(f.id, password)).calendars) },
    }).then((ok) => { if (ok) flash(t(`「${f.label}」 달력을 제거했습니다.`, `Removed the calendar "${f.label}".`)) }, (e: Error) => setErr(e.message))
  }
  const legacy = googleConnected && feeds !== null && feeds.length === 0

  return (
    <>
      <SetRow ui="구글 캘린더" ref={row} name={t('구글 캘린더', 'Google Calendar')} desc={<>
            {t('홈의 한 일 달력에 구글 캘린더 일정을 겹쳐 봅니다(읽기만). 달력마다 「iCal 형식의 비공개 주소」를 넣습니다. 주소는 이 컴퓨터의 보안 저장소에만 두고 화면에 다시 보이지 않습니다.',
              'Shows Google Calendar events on the Home activity calendar (read only). Add each calendar\'s "Secret address in iCal format". The address stays only in this computer\'s secure storage and is not shown again.')}
            {legacy && <span data-ui="캘린더 연결 바뀜">{t(' 이제 구글 계정 연결은 캘린더 권한을 묻지 않습니다. 예전처럼 일정을 보려면 주소를 추가해 주세요.', ' Connecting a Google account no longer asks for calendar access. To keep seeing your events, add the address.')}</span>}
          </>}>
        <div className="g-actions">
          <Button data-ui="달력 주소 추가" onClick={openAdd}><span className="ico" aria-hidden>{Icon.plus}</span>{t('추가', 'Add')}</Button>
        </div>
      </SetRow>
      {feeds?.map((f) => (
        <SetRow key={f.id} ui="달력 주소" name={f.label} desc={<>{f.missing
              ? <span className="g-err">{t('이 컴퓨터에 주소가 없습니다. 제거하고 다시 추가해 주세요.', 'This computer has no address for it. Remove it and add it again.')}</span>
              : t(`${f.host} · 주소 저장됨`, `${f.host} · address saved`)}</>}>
          <div className="g-actions">
            <IconButton data-ui="달력 이름 수정" data-tip={t('이름 수정', 'Rename')} aria-label={t(`이름 수정 — ${f.label}`, `Rename: ${f.label}`)} onClick={() => setRenaming(f)}>{Icon.pencil}</IconButton>
            <IconButton data-tip={t('제거', 'Remove')} aria-label={t(`제거 — ${f.label}`, `Remove: ${f.label}`)} onClick={() => remove(f)}>{Icon.x}</IconButton>
          </div>
        </SetRow>
      ))}
      {err && <p className="g-err" role="alert">{err}</p>}
      {adding && <AddFeedDialog onClose={() => setAdding(false)} onDone={(list) => {
        setFeeds(list); setAdding(false)
        flash(t('달력을 추가했습니다. 홈의 한 일 달력에 일정이 겹쳐 보입니다.', 'Calendar added. Its events now show on the Home activity calendar.'))
      }} />}
      {renaming && <RenameFeedDialog feed={renaming} onClose={() => setRenaming(null)} onDone={(list) => { setFeeds(list); setRenaming(null); flash(t('달력 이름을 바꿨습니다.', 'Calendar renamed.')) }} />}
    </>
  )
}

/** 달력 이름 수정 창 (주소는 그대로) */
function RenameFeedDialog({ feed, onClose, onDone }: { feed: CalendarFeed; onClose(): void; onDone(list: CalendarFeed[]): void }) {
  const [label, setLabel] = useState(feed.label)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async () => {
    setBusy(true); setError('')
    try { onDone((await googleApi.renameCalendar(feed.id, label.trim())).calendars) } catch (e) { setError(e instanceof Error ? e.message : String(e)); setBusy(false) }
  }
  return (
    <Dialog title={t('달력 이름 수정', 'Rename calendar')} ui="달력 이름 수정" onClose={onClose} footer={<>
      <span className="sp" />
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || !label.trim() || label.trim() === feed.label} onClick={() => void save()}>{t('저장', 'Save')}</Button>
    </>}>
      <label className="field"><span>{t('이름', 'Name')}</span>
        <input value={label} autoFocus autoComplete="off" onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && label.trim() && !busy) void save() }} /></label>
      <p className="setup-desc">{t(`${feed.host}의 주소는 그대로입니다. 한 일 달력의 일정 툴팁에 이 이름이 보입니다.`, `The address on ${feed.host} stays the same. This name shows in the event tooltips on the activity calendar.`)}</p>
      {error && <p className="error-text">{error}</p>}
    </Dialog>
  )
}

/** 주소 넣기 창: 주소 · (적으면) 이름, 구글 캘린더에서 주소 찾는 법 */
function AddFeedDialog({ onClose, onDone }: { onClose(): void; onDone(list: CalendarFeed[]): void }) {
  const [url, setUrl] = useState('')
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const pw = usePasswordInput(t('달력은 추가하지 않았습니다.', 'The calendar was not added.'))
  const ok = !!url.trim() && !busy && pw.ready
  const save = async () => {
    setBusy(true)
    try { onDone((await googleApi.addCalendar(pw.value, url.trim(), label.trim() || undefined)).calendars) } catch (e) { pw.failed(e); setBusy(false) }
  }
  return (
    <Dialog title={t('구글 캘린더 추가', 'Add a Google Calendar')} ui="달력 주소 추가" onClose={onClose} footer={<>
      <span className="sp" />
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={!ok} onClick={() => void save()}>{busy ? t('확인하는 중…', 'Checking…') : t('추가', 'Add')}</Button>
    </>}>
      <label className="field"><span>{t('iCal 형식의 비공개 주소', 'Secret address in iCal format')}</span>
        <input value={url} autoFocus autoComplete="off" spellCheck={false} placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
          onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && ok) void save() }} /></label>
      <label className="field"><span>{t('이름 (비우면 달력의 이름)', 'Name (empty: the calendar\'s own name)')}</span>
        <input value={label} autoComplete="off" onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && ok) void save() }} /></label>
      <ol className="g-steps" data-ui="달력 주소 찾는 법">
        <li><TextButton href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noreferrer">{t('구글 캘린더 설정', 'Google Calendar settings')}</TextButton>{t('을 열고 왼쪽 「내 캘린더의 설정」에서 달력을 고릅니다.', ', then pick the calendar under "Settings for my calendars" on the left.')}</li>
        <li>{t('「캘린더 통합」의 「iCal 형식의 비공개 주소」를 복사해 위에 붙여 넣습니다. 달력마다 하나씩 추가합니다.', 'Under "Integrate calendar", copy "Secret address in iCal format" and paste it above. Add one per calendar.')}</li>
        <li>{t('학교 · 회사(Google Workspace) 계정은 관리자가 이 주소를 막았을 수 있습니다. 그때는 그 주소가 보이지 않습니다.', 'For a school or work (Google Workspace) account, an administrator may have turned this address off; then the address is missing.')}</li>
      </ol>
      <p className="setup-desc">{t('이 주소를 아는 사람은 누구나 일정을 볼 수 있습니다. 남에게 보였다면 같은 자리의 「재설정」으로 바꾼 뒤 여기서 다시 추가하세요.', 'Anyone with this address can see your events. If someone else saw it, use "Reset" in the same place and add the new address here.')}</p>
      <PasswordField input={pw} onEnter={() => void save()} />
    </Dialog>
  )
}

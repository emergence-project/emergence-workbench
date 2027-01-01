import { useEffect, useRef, useState, type Ref } from 'react'
import { googleApi, type CalendarFeed, type CalendarFeeds } from './api'
import { askPassword, PasswordField, passwordReady, usePasswordInput } from './appPassword'
import { Dialog } from './parts/Dialog'
import { flash } from './flash'
import { askGoogleConnect } from './GoogleSettings'
import { Icon } from './icons'
import { everywhere, syncFailed } from './MemoSyncRow'
import { t } from './i18n'
import { href } from './router'
import { SetRow } from './parts/SetRow'
import { Button, IconButton, TextButton } from './parts/Button'

/** 한 일 달력의 「구글 캘린더 연결」이 여는 주소 (계정 › 구글의 이 줄로 내려와 넣기 창을 연다) */
export const CALENDAR_HASH = '#/account/calendar'

/**
 * 계정 › 구글의 「구글 캘린더」 줄 (11/30 사용자 결정): 한 일 달력에 겹쳐 볼 달력의 「iCal 형식의 비공개 주소」를 넣고 뺀다.
 * 로그인하지 않아도 된다. 주소는 서버가 이 컴퓨터의 보안 저장소에 두고, 화면에는 이름 · 호스트만 돌아온다.
 * 구글에 연결했으면 서버가 드라이브의 앱 전용 공간으로 내 컴퓨터끼리 맞춘다 (2027-01-01 사용자 승인 시안). 좋을 때는 한 줄, 문제가 있을 때만 까닭과 할 일을 보인다.
 * legacy: 구글 계정이 연결되어 있는데 주소가 없음 = 예전에 계정 연결로 캘린더를 보던 사람. 이제는 주소를 넣어야 한다고 알린다.
 * canConnect: 구글에 연결할 클라이언트가 있음
 */
export function CalendarFeedSettings({ googleConnected, canConnect }: { googleConnected: boolean; canConnect: boolean }) {
  const [got, setGot] = useState<CalendarFeeds | null>(null)
  const feeds = got?.calendars ?? null, sync = got?.sync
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
      setGot(r)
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
  // 맞추는 중이면 끝날 때까지 다시 읽는다 (넣거나 뺀 직후, 앱을 막 켠 때)
  useEffect(() => {
    if (!sync?.running) return
    let live = true
    const timer = setTimeout(() => { googleApi.calendars().then((r) => { if (live) setGot(r) }, () => {}) }, 1500)
    return () => { live = false; clearTimeout(timer) }
  }, [got]) // eslint-disable-line react-hooks/exhaustive-deps

  const [busy, setBusy] = useState(false)
  const syncNow = () => { setErr(null); setBusy(true); googleApi.syncCalendars().then(setGot, (e: Error) => setErr(e.message)).finally(() => setBusy(false)) }
  const connect = () => { setErr(null); askGoogleConnect().catch((e: Error) => setErr(e.message)) }

  const remove = (f: CalendarFeed) => {
    setErr(null)
    askPassword({
      title: t(`「${f.label}」 달력을 제거할까요?`, `Remove the calendar "${f.label}"?`), ok: t('제거', 'Remove'), danger: true, kept: t('달력은 그대로입니다.', 'The calendar is unchanged.'),
      hint: sync?.connected ? t('내 컴퓨터 모두에서 빠집니다. 다시 보려면 주소를 다시 추가합니다.', 'It goes away on all your computers. To see it again, add the address again.')
        : t('이 컴퓨터에 저장한 주소를 지웁니다. 다시 보려면 주소를 다시 추가합니다.', 'This removes the address saved on this computer. To see it again, add the address again.'),
      run: async (password) => { setGot(await googleApi.removeCalendar(f.id, password)) },
    }).then((ok) => { if (ok) flash(t(`「${f.label}」 달력을 제거했습니다.`, `Removed the calendar "${f.label}".`)) }, (e: Error) => setErr(e.message))
  }

  return (
    <>
      <CalendarRow ref={row} got={got} googleConnected={googleConnected} canConnect={canConnect} busy={busy} onConnect={connect} onSync={syncNow} onAdd={openAdd} />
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
      {adding && <AddFeedDialog onClose={() => setAdding(false)} onDone={(v) => {
        setGot(v); setAdding(false)
        flash(t('달력을 추가했습니다. 홈의 한 일 달력에 일정이 겹쳐 보입니다.', 'Calendar added. Its events now show on the Home activity calendar.'))
      }} />}
      {renaming && <RenameFeedDialog feed={renaming} onClose={() => setRenaming(null)} onDone={(v) => { setGot(v); setRenaming(null); flash(t('달력 이름을 바꿨습니다.', 'Calendar renamed.')) }} />}
    </>
  )
}

/** 맨 위 「구글 캘린더」 줄: 내 컴퓨터끼리 맞춘 상태와 지금 할 일. got이 null이면 아직 읽지 못함 */
export function CalendarRow({ got, googleConnected, canConnect, busy, onConnect, onSync, onAdd, ref }: { got: CalendarFeeds | null; googleConnected: boolean; canConnect: boolean; busy: boolean; onConnect(): void; onSync(): void; onAdd(): void; ref?: Ref<HTMLDivElement> }) {
  const feeds = got?.calendars ?? null, sync = got?.sync
  const legacy = googleConnected && feeds !== null && feeds.length === 0
  const since = sync?.at ? Date.parse(sync.at) : null
  const intro = t('홈의 달력에 겹쳐 봅니다.', 'Shown over the Home calendar.')
  const broken = sync?.connected && (sync.expired ? t('구글 로그인이 만료되어 다른 컴퓨터와 맞추지 못합니다.', 'The Google sign-in expired, so this computer cannot sync with your others.') : sync.error && syncFailed(since, sync.error))
  const desc = broken ? <span className="g-err" role="alert">{broken}</span>
    // 주소가 없을 때: 무엇을 넣는지
    : !feeds?.length ? <>{intro} {t('달력마다 「iCal 형식의 비공개 주소」를 추가합니다.', 'Add each calendar\'s "Secret address in iCal format".')}
      {legacy && <span data-ui="캘린더 연결 바뀜">{t(' 이제 구글 계정 연결은 캘린더 권한을 묻지 않습니다. 예전처럼 일정을 보려면 주소를 추가해 주세요.', ' Connecting a Google account no longer asks for calendar access. To keep seeing your events, add the address.')}</span>}</>
      : sync?.connected ? <>{intro} {since === null && sync.running ? t('다른 컴퓨터와 맞추는 중…', 'Syncing with your other computers…') : everywhere(since)}</>
        : <>{intro} {t('이 컴퓨터에서만 보입니다. 구글에 연결하면 내 컴퓨터 모두에서 보입니다.', 'Only on this computer. Connect Google to see it on all your computers.')}</>

  return (
    <SetRow ui="구글 캘린더" ref={ref} name={t('구글 캘린더', 'Google Calendar')} desc={desc}>
      <div className="g-actions">
        {sync && !sync.connected && canConnect && !!feeds?.length && <Button data-ui="캘린더 구글에 연결" onClick={onConnect}>{t('구글에 연결', 'Connect to Google')}</Button>}
        {sync?.connected && sync.expired && <Button data-ui="캘린더 구글 다시 연결" onClick={onConnect}>{t('다시 연결', 'Reconnect')}</Button>}
        {sync?.connected && !sync.expired && sync.error && <Button data-ui="캘린더 동기화하기" disabled={busy || sync.running} onClick={onSync}>{busy || sync.running ? t('맞추는 중…', 'Syncing…') : t('동기화하기', 'Sync now')}</Button>}
        <Button data-ui="달력 주소 추가" onClick={onAdd}><span className="ico" aria-hidden>{Icon.plus}</span>{t('추가', 'Add')}</Button>
      </div>
    </SetRow>
  )
}

/** 달력 이름 수정 창 (주소는 그대로) */
function RenameFeedDialog({ feed, onClose, onDone }: { feed: CalendarFeed; onClose(): void; onDone(v: CalendarFeeds): void }) {
  const [label, setLabel] = useState(feed.label)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async () => {
    setBusy(true); setError('')
    try { onDone(await googleApi.renameCalendar(feed.id, label.trim())) } catch (e) { setError(e instanceof Error ? e.message : String(e)); setBusy(false) }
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
function AddFeedDialog({ onClose, onDone }: { onClose(): void; onDone(v: CalendarFeeds): void }) {
  const [url, setUrl] = useState('')
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const pw = usePasswordInput(t('달력은 추가하지 않았습니다.', 'The calendar was not added.'))
  const ok = !!url.trim() && !busy && pw.ready
  const save = async () => {
    setBusy(true)
    try { onDone(await googleApi.addCalendar(pw.value, url.trim(), label.trim() || undefined)) } catch (e) { pw.failed(e); setBusy(false) }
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
      <p className="setup-desc">{t('주소는 이 컴퓨터의 보안 저장소에 두고 화면에 다시 보이지 않습니다. 구글에 연결했으면 내 구글 드라이브의 앱 전용 공간에도 두어 내 컴퓨터 모두에서 보입니다.', 'The address stays in this computer\'s secure storage and is not shown again. If Google is connected, it is also kept in the app\'s own space on your Google Drive, so the calendar shows on all your computers.')}</p>
      <p className="setup-desc">{t('이 주소를 아는 사람은 누구나 일정을 볼 수 있습니다. 남에게 보였다면 같은 자리의 「재설정」으로 바꾼 뒤 여기서 다시 추가하세요.', 'Anyone with this address can see your events. If someone else saw it, use "Reset" in the same place and add the new address here.')}</p>
      <PasswordField input={pw} onEnter={() => void save()} />
    </Dialog>
  )
}

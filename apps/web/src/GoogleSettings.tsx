import type { UiSettings } from '@rw/core'
import { useEffect, useState } from 'react'
import { api, googleApi, req, type GoogleStatus, type GoogleSync, type SyncedResearch } from './api'
import { askPassword } from './appPassword'
import { CalendarFeedSettings } from './CalendarFeedSettings'
import { flash } from './flash'
import { parseGoogleClient } from './googleClient'
import { t, plural, locale, HERE } from './i18n'
import { Button, TextButton } from './parts/Button'
import { SetRow } from './parts/SetRow'

/**
 * 설정 화면의 "구글 계정" 묶음.
 * 1) 클라이언트 ID 넣기(처음 한 번) 2) 구글에 연결 3) 설정 올리기·불러오기, 이 컴퓨터에 없는 프로젝트 받아 오기.
 * 구글 캘린더 일정은 계정 연결이 아니라 iCal 비공개 주소로 받는다(CalendarFeedSettings, 11/30): 연결하지 않아도 넣을 수 있다.
 * 설치판에 공용 클라이언트가 들었으면(st.builtIn, 11/30 「안 A」) 1)은 없고 「구글에 연결」 하나다.
 * 직접 만든 클라이언트는 접힌 「고급 설정 · 직접 만든 클라이언트」 안에서 넣고 바꾸고 제거한다.
 * 연구 파일 내용은 구글로 가지 않는다. 화면 설정과 프로젝트 목록(GitHub 주소·태그)만 간다.
 */
export function GoogleSettings({ onUiRestored }: { onUiRestored(ui: UiSettings): void }) {
  const [st, setSt] = useState<GoogleStatus | null>(null)
  const [sync, setSync] = useState<GoogleSync | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [editClient, setEditClient] = useState(false)
  const [id, setId] = useState('')
  const [secret, setSecret] = useState('')

  const load = async () => {
    try {
      const s = await googleApi.status()
      setSt(s)
      if (s.connected && !s.expired) setSync(await googleApi.sync().catch((e) => { setErr((e as Error).message); return null }))
    } catch (e) { setErr((e as Error).message) }
  }
  useEffect(() => { void load() }, [])

  const run = async (f: () => Promise<string | void>) => {
    setBusy(true); setErr(null)
    // 결과 글은 화면 아래 알림으로 (11/20 시안 2절). 오류는 이 묶음 안에 남긴다
    try { const m = await f(); if (m) flash(m); await load() } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  // 구글 연결 상태를 읽지 못해도 달력 주소 줄은 보인다: 구글 로그인과 따로 돈다
  if (!st) return err
    ? <div className="g-set" data-ui="구글 계정"><p className="g-err" role="alert">{err}</p><div className="set-rows"><CalendarFeedSettings googleConnected={false} /></div></div>
    : <p className="muted">{t('구글 연결 상태를 읽는 중…', 'Checking Google connection…')}</p>

  const saveClient = (cid = id, csecret = secret) => run(async () => {
    if (!await askPassword({
      title: t('구글 클라이언트를 저장할까요?', 'Save the Google client?'), ok: t('저장', 'Save'), kept: t('클라이언트는 저장하지 않았습니다.', 'The client was not saved.'),
      hint: t('이 컴퓨터의 구글 로그인을 이 클라이언트로 합니다.', 'Google sign-in on this computer will use this client.'), run: (password) => googleApi.setClient(cid, csecret, password),
    })) return
    setEditClient(false); setId(''); setSecret('')
    return t('클라이언트 ID를 저장했습니다. 이제 구글에 연결하세요.', 'Saved the client ID. Now connect to Google.')
  })

  // 받은 JSON을 붙여 넣거나 파일로 고르면 두 칸을 채우고 바로 저장한다
  const fromJson = (text: string): boolean => {
    const c = parseGoogleClient(text)
    if (!c) return false
    setId(c.id); setSecret(c.secret); void saveClient(c.id, c.secret)
    return true
  }
  const pickJson = (file: File | undefined) => {
    if (!file) return
    void file.text().then((text) => { if (!fromJson(text)) setErr(t('구글 클라이언트 JSON이 아닙니다. Google Cloud에서 "JSON 다운로드"로 받은 파일을 고르세요.', 'Not a Google client JSON. Pick the file from "Download JSON" in Google Cloud.')) })
  }
  const connect = () => {
    setErr(null)
    askPassword({
      title: t('구글에 연결할까요?', 'Connect to Google?'), ok: t('연결', 'Connect'), kept: t('연결하지 않았습니다.', 'It was not connected.'),
      hint: t('구글의 로그인 화면으로 이동합니다.', 'You go to the Google sign-in page.'), run: (password) => googleApi.connect(password),
    }).catch((e: Error) => setErr(e.message))
  }
  const clientForm = editClient || (!st.mock && !st.configured)
  const removeClient = () => run(async () => {
    if (!await askPassword({
      title: t('직접 만든 클라이언트를 제거할까요?', 'Remove your own client?'), ok: t('제거', 'Remove'), danger: true, kept: t('클라이언트는 그대로입니다.', 'The client is unchanged.'), run: (password) => googleApi.removeClient(password),
    })) return
    return t('직접 만든 클라이언트를 제거했습니다. 앱에 든 공용 클라이언트로 연결합니다.', 'Removed your own client. The app\'s built-in client is used to connect.')
  })

  // 직접 만든 클라이언트: 공용 클라이언트가 없으면 지금처럼 늘 보이고, 있으면 「고급 설정」 안에
  const clientRows = !st.mock && <>
    <SetRow ui="구글 클라이언트" name={<>{st.builtIn ? t('직접 만든 클라이언트', 'Your own client') : t('구글 클라이언트 ID', 'Google client ID')}</>}
      desc={<>
          {st.clientId ? <>{t('저장됨: ', 'Saved: ')}<code>{st.clientId}</code>{st.builtIn && t('. 앱에 든 공용 클라이언트 대신 이것으로 연결합니다.', '. Used to connect instead of the app\'s built-in client.')}</>
            : st.builtIn ? t('지금은 앱에 든 공용 클라이언트로 연결합니다. 내 Google Cloud 프로젝트에서 만든 클라이언트를 쓰려면 추가합니다.', 'The app\'s built-in client is used to connect. To use a client from your own Google Cloud project, add it.')
            : t('Google Cloud에서 처음 한 번 만듭니다. 만드는 법은 아래에 있습니다.', 'Create it once in Google Cloud. Steps are below.')}
      </>}
    >
      {!clientForm && <div className="g-actions">
        <Button onClick={() => setEditClient(true)}>{st.clientId ? t('바꾸기', 'Change') : t('추가', 'Add')}</Button>
        {st.clientId && st.builtIn && <Button disabled={busy} onClick={() => void removeClient()}>{t('제거', 'Remove')}</Button>}
      </div>}
    </SetRow>
    {clientForm && (
      <div className="set-row g-client" data-ui="클라이언트 넣기">{/* 부품 예외: 클라이언트를 넣는 입력 칸 묶음 */}
        <div className="g-fields">
          {/* 부품 예외: 파일 고르기는 <label>이라야 한다 */}
          <label className="btn g-file">{t('받은 JSON 파일 고르기', 'Choose the downloaded JSON file')}
            <input type="file" accept=".json,application/json" hidden onChange={(e) => { pickJson(e.target.files?.[0]); e.target.value = '' }} /></label>
          <span className="set-desc">{t('또는 JSON 내용이나 ID · 비밀번호를 붙여 넣습니다.', 'Or paste the JSON content, or the ID and secret.')}</span>
          <input className="input" placeholder={t('클라이언트 ID (….apps.googleusercontent.com)', 'Client ID (….apps.googleusercontent.com)')} value={id} onChange={(e) => setId(e.target.value)} onPaste={(e) => { if (fromJson(e.clipboardData.getData('text'))) e.preventDefault() }} autoComplete="off" spellCheck={false} />
          <input className="input" type="password" placeholder={t('클라이언트 보안 비밀번호', 'Client secret')} value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" />
          <div className="g-actions">
            <Button primary disabled={busy || !id.trim() || !secret.trim()} onClick={() => void saveClient()}>{t('저장', 'Save')}</Button>
            {st.configured && <Button onClick={() => setEditClient(false)}>{t('취소', 'Cancel')}</Button>}
          </div>
        </div>
      </div>
    )}
  </>

  return (
    <div className="g-set" data-ui="구글 계정">
      <div className="set-rows">
        <SetRow ui="구글 연결" name={<>{st.connected && st.expired ? t(`로그인이 만료됨: ${st.email ?? '구글 계정'} — 다시 연결해 주세요`, `Sign-in expired: ${st.email ?? 'Google account'}. Connect again`)
              : st.connected ? t(`연결됨: ${st.email ?? '구글 계정'}`, `Connected: ${st.email ?? 'Google account'}`) : t('연결 안 됨', 'Not connected')}{st.mock && <span className="muted">{t(' (예제 모드의 가짜 구글)', ' (fake Google in sample mode)')}</span>}</>} desc={<>{t('설정과 프로젝트 목록을 구글 드라이브의 앱 전용 공간에 보관합니다. 연결할 때 구글 계정의 이름 · 이메일 · 사진으로 내 이름과 네트워킹 내 페이지의 빈 칸을 채웁니다(적어 둔 값은 그대로). 캘린더는 읽지 않습니다: 일정은 아래 「구글 캘린더」에 주소를 넣어 봅니다.', 'Keeps settings and the project list in the app folder on Google Drive. When you connect, empty fields of your name and your Networking page are filled from your Google name, email and photo (values you typed stay). It does not read your calendar: to see events, add an address under "Google Calendar" below.')}
              {st.connected && st.filled && <span data-ui="구글에서 채운 것">{t(` 구글 계정에서 채움: ${st.filled.items.map(filledName).join(' · ')} (${new Date(st.filled.at).toLocaleDateString(locale())}).`, ` Filled from Google: ${st.filled.items.map(filledName).join(', ')} (${new Date(st.filled.at).toLocaleDateString(locale())}).`)}</span>}
              {st.connected && !st.expired && !st.name && <span>{t(' 이름 · 사진을 채우려면 연결을 끊고 다시 연결해 이름 · 사진 권한을 허용해 주세요.', ' To fill your name and photo, disconnect and connect again to allow name and photo access.')}</span>}</>}>
          {st.connected && st.expired && <Button primary data-ui="구글 다시 연결" onClick={connect}>{t('다시 연결', 'Reconnect')}</Button>}
          {st.connected
            ? <Button disabled={busy} onClick={() => void run(async () => { 
              if (!await askPassword({
                title: t('구글 연결을 끊을까요?', 'Disconnect Google?'), ok: t('연결 끊기', 'Disconnect'), danger: true, kept: t('구글 연결은 그대로입니다.', 'Google is still connected.'),
                hint: t('이 컴퓨터에 저장한 구글 로그인을 지웁니다.', 'This removes the Google sign-in saved on this computer.'), run: (password) => googleApi.disconnect(password),
              })) return
              setSync(null)
              return t('연결을 끊었습니다.', 'Disconnected.')
            })}>{t('연결 끊기', 'Disconnect')}</Button>
            : <Button primary disabled={!st.configured} onClick={connect}>{t('구글에 연결', 'Connect to Google')}</Button>}
        </SetRow>

        {!st.builtIn && clientRows}

        {st.connected && !st.expired && (
          <SetRow ui="설정 동기화" name={t('설정과 프로젝트 목록', 'Settings and project list')}
            desc={<>
                {sync?.remote
                  ? <>{t('구글에 저장된 것: ', 'Saved on Google: ')}{new Date(sync.remote.savedAt).toLocaleString(locale())} · {sync.remote.machine} · {t(`프로젝트 ${sync.remote.researches.length}개`, plural(sync.remote.researches.length, 'project'))}.</>
                  : t('구글에 아직 저장된 설정이 없습니다.', 'No settings saved on Google yet.')}
                {st.synced ? t(' 이 컴퓨터에서 바꾸면 자동으로 올립니다.', ' Changes on this computer are uploaded automatically.') : t(' 올리거나 불러오면 그다음부터 자동으로 올립니다.', ' After you upload or restore once, changes are uploaded automatically.')}
                {st.lastPush?.error && <span className="g-err">{t(' 마지막 올리기 실패: ', ' Last upload failed: ')}{st.lastPush.error}</span>}
            </>}
          >
            <div className="g-actions">
              {sync?.remote && <Button disabled={busy} onClick={() => void run(async () => {
                const r = await googleApi.restore()
                onUiRestored(await api.settings())
                return t(`불러왔습니다. 화면 설정과 태그 ${r.restored}개 프로젝트를 맞췄습니다.${r.missing.length ? ` 이 컴퓨터에 없는 프로젝트 ${r.missing.length}개는 아래에서 받아 오세요.` : ''}`, `Restored display settings and tags for ${plural(r.restored, 'project')}.${r.missing.length ? ` Download the ${plural(r.missing.length, 'project')} missing on this computer below.` : ''}`)
              })}>{t('구글에서 불러오기', 'Restore from Google')}</Button>}
              <Button disabled={busy} onClick={() => void run(async () => { await googleApi.push(); return t('이 컴퓨터의 설정을 구글에 올렸습니다.', 'Uploaded this computer\'s settings to Google.') })}>{t('구글에 올리기', 'Upload to Google')}</Button>
            </div>
          </SetRow>
        )}

        <CalendarFeedSettings googleConnected={st.connected && !st.mock} />
      </div>

      {sync && sync.missing.length > 0 && (
        <div className="g-missing" data-ui="없는 프로젝트">
          <div className="set-name">{t('이 컴퓨터에 없는 프로젝트', 'Projects not on this computer')}</div>
          {sync.missing.map((r) => <MissingRow key={r.id} r={r} onDone={(m) => { flash(m); void load() }} onError={setErr} />)}
        </div>
      )}

      {err && <p className="g-err" role="alert">{err}</p>}

      {!st.mock && !st.builtIn && !st.configured && <ClientHelp open />}

      {!st.mock && st.builtIn && (
        <details className="g-help g-adv" data-ui="구글 고급 설정" open={!!st.clientId}>
          <summary>{t('고급 설정 · 직접 만든 클라이언트', 'Advanced · your own client')}</summary>
          <div className="set-rows">{clientRows}</div>
          <ClientHelp open={false} />
        </details>
      )}
    </div>
  )
}

/** 구글 클라이언트 ID 만드는 법 (Google Cloud 단계마다 그 쪽 링크) */
function ClientHelp({ open }: { open: boolean }) {
  return (
    <details className="g-help" data-ui="클라이언트 만드는 법" open={open}>
      <summary>{t('구글 클라이언트 ID 만드는 법 (처음 한 번, 5분)', 'How to create a Google client ID (once, 5 minutes)')}</summary>
      <ol>
        <li><TextButton href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">{t('새 프로젝트 만들기', 'Create a new project')}</TextButton>{t(' (이름 예: research-workspace).', ' (for example research-workspace).')}</li>
        <li><TextButton href="https://console.cloud.google.com/flows/enableapi?apiid=drive.googleapis.com" target="_blank" rel="noreferrer">{t('드라이브 API 켜기', 'Enable the Drive API')}</TextButton>{t(' (캘린더 API는 쓰지 않습니다).', ' (the Calendar API is not used).')}</li>
        <li><TextButton href="https://console.cloud.google.com/auth/overview" target="_blank" rel="noreferrer">{t('동의 화면 정하기', 'Set up the consent screen')}</TextButton>{t(': 사용자 유형 ', ': user type ')}<b>{t('외부', 'External')}</b>{t(', 앱 이름, 그리고 대상 › 테스트 사용자에 내 구글 주소.', ', an app name, and your Google address under Audience › Test users.')}</li>
        <li><TextButton href="https://console.cloud.google.com/auth/clients/create" target="_blank" rel="noreferrer">{t('클라이언트 만들기', 'Create a client')}</TextButton>{t(': 애플리케이션 유형 ', ': application type ')}<b>{t('데스크톱 앱', 'Desktop app')}</b>{t(' → 만든 뒤 ', ' → after creating, ')}<b>{t('JSON 다운로드', 'Download JSON')}</b>.</li>
        <li>{t(`받은 파일을 위의 "받은 JSON 파일 고르기"로 고르면 끝입니다. ${HERE.ko}의 ~/.config/research-workspace/google.yaml에만 저장됩니다.`, `Choose that file with "Choose the downloaded JSON file" above and you are done. It is saved only in ~/.config/research-workspace/google.yaml on ${HERE.en}.`)}</li>
      </ol>
    </details>
  )
}

const filledName = (k: 'name' | 'email' | 'photo') => ({ name: t('이름', 'name'), email: t('이메일', 'email'), photo: t('사진', 'photo') })[k]

/** 구글에 있는데 이 컴퓨터에 없는 프로젝트: GitHub에서 받아 등록한다 */
function MissingRow({ r, onDone, onError }: { r: SyncedResearch; onDone(msg: string): void; onError(msg: string): void }) {
  const [busy, setBusy] = useState(false)
  const post = async (url: string, body: unknown) => {
    const res = await req(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const b = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error((b as { error?: string }).error ?? t(`요청 실패 (${res.status})`, `Request failed (${res.status})`))
    return b
  }
  const fetchIt = async () => {
    if (!r.remote) return
    setBusy(true)
    try {
      const gh = await post('/api/researches/github', { url: r.remote }) as { parent: string }
      const { path } = await post('/api/researches/clone', { url: r.remote, parent: gh.parent }) as { path: string }
      await post('/api/researches', { path, tags: r.tags })
      onDone(t(`${r.title}을(를) ${path}에 받아 등록했습니다.`, `Downloaded ${r.title} to ${path} and registered it.`))
    } catch (e) { onError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="g-mrow">
      <span className="g-mt">{r.title}</span>
      <span className="muted g-mr">{r.remote ?? t('GitHub 주소 없음', 'No GitHub address')}</span>
      {r.remote && <Button disabled={busy} onClick={() => void fetchIt()}>{busy ? t('받는 중…', 'Downloading…') : t('받아 오기', 'Download')}</Button>}
    </div>
  )
}

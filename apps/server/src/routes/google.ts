// 구글 계정: 로그인, 설정 동기화 (서버 google.ts), 달력 주소와 일정 (calendarFeeds.ts)
import os from 'node:os'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/google'
import { parseBody, replies } from '../contract.js'
import { parseGitHubRepo } from '../clone.js'
import type { CalendarFeeds } from '../calendarFeeds.js'
import { CalendarSync } from '../calendarSync.js'
import { repeat } from '../scheduler.js'
import type { Google, SyncedResearch, SyncedSettings } from '../google.js'
import { fillFromGoogle } from '../googleProfile.js'
import { WorkbenchError } from '../workbench.js'
import { git, GIT_TIMEOUT } from '../git.js'
import type { RouteContext } from './context.js'
import { setDeviceAccounts, setDeviceLogout } from '../devices.js'
import { t } from '../i18n.js'

/** 이 컴퓨터 안에서 온 주소만 로그인 돌아올 곳으로 쓴다 */
const LOOPBACK = /^(127\.0\.0\.1|localhost|\[::1\]):\d{2,5}$/

/** 저장소의 GitHub 주소 (origin). 없으면 null */
/** 구글에 올릴 원격 주소. https://user:token@host/… 꼴이면 로그인 정보를 뺀다(드라이브에 토큰이 남지 않게) */
export function publicRemote(url: string): string | null {
  return parseGitHubRepo(url)?.url ?? (url.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@]*@/i, '$1') || null)
}

export async function remoteOf(repoPath: string): Promise<string | null> {
  try { return publicRemote(await git(repoPath, ['config', '--get', 'remote.origin.url'], { timeout: GIT_TIMEOUT.read })) } catch { return null }
}

export const sameRepo = (a: string | null, b: string | null) => !!a && !!b && (parseGitHubRepo(a)?.url ?? a).toLowerCase() === (parseGitHubRepo(b)?.url ?? b).toLowerCase()

export function registerGoogle(app: FastifyInstance, ctx: RouteContext, google: Google, calendars: CalendarFeeds): void {
  setDeviceLogout('google', async () => { if (google.status().connected) { await google.disconnect(); lastPush = null } })
  setDeviceAccounts('google', () => { const s = google.status(); return s.connected && !s.mock ? [{ kind: 'google' }] : [] })
  const { registry } = ctx
  // 앱 비밀번호를 잊었을 때 지우는 것 (명세 140 D4)
  ctx.password.keeps('google', { names: () => { const s = google.status(); return s.connected ? [s.email ?? 'Google'] : [] }, wipe: async () => { if (google.status().connected) { await google.disconnect(); lastPush = null } } })

  const snapshot = async (): Promise<SyncedSettings> => ({
    version: 1,
    savedAt: new Date().toISOString(),
    machine: os.hostname(),
    ui: registry.ui,
    engine: registry.engine,
    latexTemplates: registry.latexTemplates,
    latexDefault: registry.latexDefault,
    authors: registry.authors,
    people: registry.people,
    researches: await Promise.all(registry.list().map(async (r) => ({ id: r.id, title: r.title, tags: r.tags, remote: await remoteOf(r.path), folder: path.basename(r.path) }))),
  })

  /** 구글에 있는 프로젝트 중 이 컴퓨터에 등록된 것과 아닌 것 */
  const compare = async (remote: SyncedSettings | null) => {
    const local = await Promise.all(registry.list().map(async (r) => ({ ...r, remote: await remoteOf(r.path), folder: path.basename(r.path) })))
    const match = (s: SyncedResearch) => local.find((l) => sameRepo(l.remote, s.remote)) ?? (!s.remote ? local.find((l) => l.folder === s.folder) : undefined)
    const rs = remote?.researches ?? []
    return {
      missing: rs.filter((s) => !match(s)),
      matched: rs.flatMap((s) => { const l = match(s); return l ? [{ remote: s, localId: l.id }] : [] }),
    }
  }

  // 설정이 바뀌면 잠시 모아 구글에 올린다. 한 번이라도 동기화를 맞춘 뒤에만 (새 컴퓨터의 빈 설정이 덮지 않게)
  let lastPush: { at: string; error?: string } | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  const push = async () => {
    try { await google.writeSettings(await snapshot()); lastPush = { at: new Date().toISOString() } } catch (e) { lastPush = { at: new Date().toISOString(), error: (e as Error).message } }
  }
  registry.onSave(() => {
    const s = google.status()
    if (!s.connected || !s.synced) return
    clearTimeout(timer)
    timer = setTimeout(() => void push(), 3000)
  })
  app.addHook('onClose', async () => clearTimeout(timer))

  // 달력 주소를 내 다른 컴퓨터와 맞춘다: 켠 뒤 곧, 5분마다, 바꿀 때마다 (calendarSync.ts). 구글에 연결하지 않았으면 아무 일도 하지 않는다
  const calendarSync = new CalendarSync(google, calendars)
  repeat(app, { first: 5_000, every: 5 * 60_000, run: () => calendarSync.run() })

  app.get('/api/google', replies(C.GoogleStatus), async (): Promise<C.GoogleStatus> => ({ ...google.status(), lastPush }))

  app.put('/api/google/client', replies(C.GoogleStatus), async (req): Promise<C.GoogleStatus> => {
    const { clientId, clientSecret } = parseBody(C.GoogleClientBody, req.body)
    return google.setClient(clientId, clientSecret)
  })
  /** 직접 만든 클라이언트를 지운다 (설치판의 공용 클라이언트로 돌아간다) */
  app.delete('/api/google/client', replies(C.GoogleStatus), async (): Promise<C.GoogleStatus> => google.removeClient())

  /** 구글 로그인 화면의 주소. 끝나면 /api/google/callback 으로 돌아온다. 화면이 열쇠를 실어 부르도록 GET 이동이 아니라 POST다 (appKey.ts) */
  app.post('/api/google/connect', replies(C.GoogleConnect), async (req): Promise<C.GoogleConnect> => {
    const host = req.headers.host ?? ''
    if (!LOOPBACK.test(host)) throw new WorkbenchError(400, t('이 컴퓨터의 앱(127.0.0.1)에서만 구글에 연결할 수 있습니다.', 'You can connect to Google only from the app on this computer (127.0.0.1).'))
    const back = parseBody(C.GoogleConnectBody, req.body).return
    const ret = back !== undefined && /^\/(?![/\\])/.test(back) ? back : '/#/settings'
    return { url: google.authUrl(`http://${host}/api/google/callback`, ret) }
  })

  app.get<{ Querystring: { code?: string; state?: string; error?: string } }>('/api/google/callback', async (req, reply) => {
    const { code, state, error } = req.query
    try {
      if (error) throw new WorkbenchError(400, error === 'access_denied' ? t('구글에서 허용하지 않았습니다.', 'Google did not allow access.') : t(`구글 로그인 오류: ${error}`, `Google sign-in error: ${error}`))
      if (!code || !state) throw new WorkbenchError(400, t('구글이 돌려준 값이 없습니다.', 'Google returned no values.'))
      const back = await google.finish(code, state)
      // 내 이름 · 이메일 · 사진을 저자와 네트워킹에 채운다 (비어 있는 것만). 실패해도 로그인은 끝낸다
      try { await fillFromGoogle(registry, google) } catch (e) { app.log.warn(e, 'google profile fill failed') }
      void calendarSync.run()
      return reply.redirect(back)
    } catch (e) {
      const msg = String((e as Error).message).replace(/[<>&]/g, '')
      return reply.status(400).type('text/html; charset=utf-8').send(`<!doctype html><meta charset="utf-8"><title>${t('구글 연결', 'Connect Google')}</title><body style="font:15px system-ui;padding:40px"><p>${msg}</p><p><a href="/#/settings">${t('설정으로 돌아가기', 'Back to Settings')}</a></p>`)
    }
  })

  app.post('/api/google/disconnect', replies(C.GoogleStatus), async (): Promise<C.GoogleStatus> => { await google.disconnect(); lastPush = null; return google.status() })

  /**
   * 한 일 달력에 겹쳐 보는 일정: 넣은 iCal 주소들에서 (11/30, 구글 계정 연결과 따로).
   * 주소가 없으면 빈 목록. 구글 계정이 연결되어 있으면 googleConnected로 알려 「이제 주소로」 안내를 보이게 한다
   */
  app.get<{ Querystring: { from?: string; to?: string } }>('/api/google/events', replies(C.GoogleEvents), async (req): Promise<C.GoogleEvents> => {
    const { feeds, events, failed } = await calendars.events(String(req.query.from ?? ''), String(req.query.to ?? ''))
    const st = google.status()
    return { feeds, events, ...(failed.length && { failed }), ...(st.connected && !st.mock && { googleConnected: true as const }) }
  })

  /** 넣은 달력 주소들 (이름 · 호스트만, 주소는 보내지 않는다) */
  const feedsNow = async (): Promise<C.CalendarFeeds> => ({ calendars: await calendars.list(), sync: calendarSync.view() })
  /** 바꾼 뒤 바로 맞추기 시작한다. 답은 기다리지 않는다: 이 컴퓨터에는 이미 적용됐다 */
  const changed = (): Promise<C.CalendarFeeds> => { void calendarSync.run(); return feedsNow() }
  app.get('/api/google/calendars', replies(C.CalendarFeeds), async (): Promise<C.CalendarFeeds> => feedsNow())
  /** iCal 주소를 넣는다: 한 번 받아 달력인지 확인하고 주소는 이 컴퓨터의 보안 저장소에. 구글에 연결했으면 내 다른 컴퓨터도 받는다 */
  app.post('/api/google/calendars', replies(C.CalendarFeeds), async (req): Promise<C.CalendarFeeds> => {
    const { url, label } = parseBody(C.CalendarFeedBody, req.body)
    await calendars.add(url, label)
    return changed()
  })
  /** 달력 이름만 바꾼다 (주소는 그대로) */
  app.patch<{ Params: { id: string } }>('/api/google/calendars/:id', replies(C.CalendarFeeds), async (req): Promise<C.CalendarFeeds> => {
    const { label } = parseBody(C.CalendarRenameBody, req.body)
    await calendars.rename(req.params.id, label)
    return changed()
  })
  app.delete<{ Params: { id: string } }>('/api/google/calendars/:id', replies(C.CalendarFeeds), async (req): Promise<C.CalendarFeeds> => {
    await calendars.remove(req.params.id, calendarSync.on)
    return changed()
  })
  /** 계정 화면의 「동기화하기」: 지금 맞추고 끝난 상태를 돌려준다 */
  app.post('/api/google/calendars/sync', replies(C.CalendarFeeds), async (): Promise<C.CalendarFeeds> => { await calendarSync.run(); return feedsNow() })

  /** 구글에 저장된 설정과 이 컴퓨터를 비교한다 */
  app.get('/api/google/sync', replies(C.GoogleSync), async (): Promise<C.GoogleSync> => {
    const remote = await google.readSettings()
    return { remote, ...(await compare(remote)), localCount: registry.list().length }
  })

  /** 이 컴퓨터의 설정을 구글에 올린다 (덮어씀) */
  app.post('/api/google/sync/push', replies(C.GooglePushed), async (): Promise<C.GooglePushed> => {
    await google.writeSettings(await snapshot())
    lastPush = { at: new Date().toISOString() }
    return { ok: true, lastPush }
  })

  /**
   * 구글의 설정을 이 컴퓨터에 들인다: 화면 설정, LaTeX 공통 설정과 저자, 이미 등록한 프로젝트의 태그.
   * 아직 없는 프로젝트는 목록만 돌려준다 (화면에서 GitHub 주소로 받아 등록).
   */
  app.post('/api/google/sync/restore', replies(C.GoogleRestored), async (): Promise<C.GoogleRestored> => {
    const remote = await google.readSettings()
    if (!remote) throw new WorkbenchError(404, t('구글에 저장된 설정이 없습니다.', 'No settings are saved in Google.'))
    const { matched, missing } = await compare(remote)
    if (remote.ui) registry.setUi(remote.ui)
    if (remote.latexTemplates) registry.restoreTemplates(remote.latexTemplates, remote.latexDefault)
    if (Array.isArray(remote.authors)) registry.setAuthors(remote.authors)
    if (Array.isArray(remote.people)) registry.setPeople(remote.people)
    for (const m of matched) {
      if (m.remote.tags?.length) registry.setTags(m.localId, m.remote.tags)
    }
    google.markSynced()
    return { ok: true, restored: matched.length, missing }
  })
}

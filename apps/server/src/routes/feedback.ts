// 앱 피드백 (피드백 모드). 연구 기록 올리기는 recordsPublish.ts
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/feedback'
import { parseBody, replies } from '../contract.js'
import fs from 'node:fs'
import path from 'node:path'
import { addFeedbackComment, appendFeedback, editFeedback, editFeedbackNote, feedbackAccount, feedbackStatusError, listAllFeedback, listFeedback, publishFeedback, PublishError, FEEDBACK_TEXT_MAX, setFeedbackReview, unpublishedFeedback } from '../feedback.js'
import { feedbackVerdictError } from '../feedbackVerdict.js'
import { WorkbenchError, assertRealInside } from '../workbench.js'
import { commitChecker, prChecker } from '../commitsInApp.js'
import { appIssuesUrl } from '../appupdate.js'
import type { RouteContext } from './context.js'
import { t } from '../i18n.js'
import { syncDelayMs } from '../syncTiming.js'
import { repeat } from '../scheduler.js'
import { CLAIM_TTL_MS, claimSince, isLiveClaim, readClaims, releaseClaims } from '../feedbackClaims.js'
import { exportFeedback, importFeedback, senderId } from '../feedbackBundle.js'
import { MOCKUP_FILE, mockupTitles, mockupType } from '../feedbackMockups.js'
import { withMockupPlace } from '../mockupPlace.js'
import { reportEditNote } from '../feedbackSpec.js'
import { approvableLines, feedbackBucket, handledRef } from '@rw/core'
import { chatWorks, talkingNow } from '../feedbackTalking.js'
import { revealInFinder } from '../materials.js'
import { repoInfo } from '../gitsync.js'
import { differingFiles } from '../personalRepo.js'
import os from 'node:os'

/** 설치 파일로 깐 앱이 피드백을 보내는 곳: 이 앱의 공개 저장소의 새 이슈 */
const APP_ISSUES_URL = 'https://github.com/emergence-project/emergence-workbench/issues/new'

/** 피드백 폴더 파일(날짜 파일 · status.yaml · reviews.yaml)과 홈 메모(memos/, 12/1)의 이름 · 크기 · 고친 시각. 받기 전후가 다르면 새 기록이 들어온 것 */
export function feedbackFingerprint(dir: string | undefined): string {
  if (!dir) return ''
  const files = (sub: string) => {
    try {
      return fs.readdirSync(path.join(dir, sub)).filter((f) => /\.(md|yaml)$/.test(f)).sort()
        .map((f) => { const s = fs.statSync(path.join(dir, sub, f)); return `${sub}${f}:${s.size}:${s.mtimeMs}` })
    } catch { return [] }
  }
  return [...files(''), ...files('memos/')].join('|')
}

/**
 * Version written on new feedback (the issue form's 「앱 버전」). A release build (build.json has version, scripts/bundle-app.mjs)
 * gives 「0.4.0 (2e8a68b)」 so the issue names the release and keeps the commit; a test build or a source app gives the commit only
 */
export function releaseVersion(commit: string | undefined, version: string | undefined): string | undefined {
  return commit && version ? `${version} (${commit})` : commit
}

export function registerFeedback(app: FastifyInstance, ctx: RouteContext): void {
  const { opts } = ctx

  // 올리기는 한 번에 하나씩 (버튼과 자동 올리기가 겹쳐 git이 부딪히지 않게)
  let publishing: Promise<unknown> = Promise.resolve()
  const publishOnce = () => {
    const run = publishing.catch(() => undefined).then(() => publishFeedback(opts.feedbackDir!))
    publishing = run
    return run
  }
  // 피드백을 남기면 잠시 뒤 저절로 올린다. 여러 개를 이어 남기면 마지막 것 뒤에 한 번만 올린다
  let autoTimer: NodeJS.Timeout | null = null
  let lastAuto: { at: number; error: string | null } | null = null
  // 피드백 파일의 보내는 이름: 계정의 내 이름, 없으면 로그인한 GitHub 계정의 이름이나 아이디, 그것도 없으면 이 컴퓨터 사용자 이름(윈도우는 흔히 USER) (11/9)
  const named = () => ctx.registry.authors[0]?.name || ctx.account.account?.name || ctx.account.account?.login || ''
  const sender = () => named() || os.userInfo().username
  const scheduleAutoPublish = () => {
    // 설정 › 동기화의 올리기 칸 (10/19): 수동이면 저절로 올리지 않는다
    const delay = syncDelayMs(ctx.registry, 'publish', opts.feedbackAutoPublishMs)
    if (!opts.feedbackDir || !opts.feedbackPublish || delay === null) return
    if (autoTimer) clearTimeout(autoTimer)
    autoTimer = setTimeout(() => {
      autoTimer = null
      // 기다리는 사이 수동으로 바꿨으면 올리지 않는다
      if (syncDelayMs(ctx.registry, 'publish', opts.feedbackAutoPublishMs) === null) return
      publishOnce().then(() => { lastAuto = { at: Date.now(), error: null } }, (e) => {
        lastAuto = { at: Date.now(), error: (e as Error).message }
        app.log.warn({ err: e }, '피드백 자동 올리기 실패')
      })
    }, delay)
  }
  // 에이전트가 처리 기록을 적으면 바로 화면에 알린다 (1/2): 대화가 마칠 때에야 알려서, 그동안 화면에는 앞 판이 남았다
  ctx.feedbackWritten = () => { scheduleAutoPublish(); ctx.broadcast({ type: 'feedback', research: null }) }
  // 개인 저장소 사본에 GitHub의 새 처리 기록을 받는다: 피드백 화면을 열 때(1분에 한 번까지)와 5분마다
  let lastSync = 0
  let syncing: Promise<unknown> | null = null
  // 마지막 받기와 그 오류 (11/9): 저장소 화면 「앱」 묶음의 개인 저장소 줄이 보인다. 받지 못하면 화면에 아무 표시가 없었다 (11/8 20:45)
  let lastPull: { at: number; error: string | null } | null = null
  // 마지막으로 받은 때 (2027-01-01): 계정의 「메모」 줄이 언제부터 맞추지 못했는지 보인다
  let lastOk: number | null = null
  const syncSoon = (force = false) => {
    if (!opts.feedbackSync || (!force && (syncing || Date.now() - lastSync < 60_000))) return syncing
    lastSync = Date.now()
    const before = feedbackFingerprint(opts.feedbackDir)
    syncing = (syncing ?? Promise.resolve()).catch(() => undefined).then(() => publishing.catch(() => undefined)).then(() => opts.feedbackSync!()).then((r) => {
      lastPull = { at: Date.now(), error: r.ok ? null : r.error ?? t('알 수 없는 오류', 'Unknown error') }
      if (r.ok) lastOk = lastPull.at
      if (!r.ok) app.log.warn(`개인 저장소 받기 실패: ${r.error}`)
      // 받은 기록을 화면에 알린다. 알리지 않으면 화면 캐시가 앱을 다시 시작할 때까지 옛 기록을 보였다 (11/4)
      else if (feedbackFingerprint(opts.feedbackDir) !== before) ctx.broadcast({ type: 'feedback', research: null })
    }).finally(() => { syncing = null })
    return syncing
  }
  // 켤 때 받기를 기다리지 않은 앱은 연 뒤에 바로 받는다 (명세 141). 받는 동안 남긴 피드백은 5분마다 받을 때와 같이 저장소 잠금과 합치기가 지킨다
  if (opts.feedbackSyncOnOpen) app.addHook('onListen', () => { void syncSoon() })
  if (opts.feedbackSync) repeat(app, { first: 5 * 60_000, every: 5 * 60_000, run: async () => { syncSoon() } })

  const infoOf = (dir: string | undefined) => (dir ? repoInfo(dir).catch(() => null) : Promise.resolve(null))
  const personalNow = async (): Promise<C.PersonalRepo> => {
    const [mine, differs, app] = await Promise.all([infoOf(opts.personalDir), opts.personalDir ? differingFiles(opts.personalDir) : null, infoOf(opts.appRepo?.root)])
    return { repo: mine, differs, app, lastPull, lastOk, pushError: lastAuto?.error ?? null }
  }
  app.get('/api/feedback/personal', replies(C.PersonalRepo), async (): Promise<C.PersonalRepo> => personalNow())
  /** 저장소 화면의 동기화하기: 남은 피드백을 올리고 바로 받는다 (1분 기다림 없이) */
  app.post('/api/feedback/personal/sync', replies(C.PersonalRepo), async (): Promise<C.PersonalRepo> => {
    if (!opts.personalDir) throw new WorkbenchError(404, t('개인 저장소가 없습니다', 'There is no personal repository'))
    let pushError: string | null = null
    if (opts.feedbackDir && opts.feedbackPublish) await publishOnce().then(() => { if (lastAuto?.error) lastAuto = { at: Date.now(), error: null } }, (e: Error) => { pushError = e.message })
    await syncSoon(true)
    if (pushError && lastPull && !lastPull.error) lastPull = { ...lastPull, error: pushError }
    return personalNow()
  })
  app.addHook('onClose', async () => { if (autoTimer) clearTimeout(autoTimer) })

  app.get('/api/feedback/unpublished', replies(C.UnpublishedFiles), async (): Promise<C.UnpublishedFiles> => (opts.feedbackDir && opts.feedbackPublish ? unpublishedFeedback(opts.feedbackDir) : { files: [], count: 0 }))

  // 공개 저장소의 새 이슈 주소: 다른 사용자가 피드백을 관리자에게 보내는 곳. RW_ISSUES_URL로 바꿀 수 있다(예제 모드 확인용).
  // 설치 파일로 깐 앱은 git 폴더가 아니어서 이 저장소의 주소를 쓴다 (12/12 공개 준비 2번: 중계를 끈 뒤 바깥 사용자가 보내는 곳)
  let issues: Promise<string | null> | null = null
  const issuesUrl = () => (issues ??= process.env.RW_ISSUES_URL ? Promise.resolve(process.env.RW_ISSUES_URL) : opts.appRepo ? appIssuesUrl(opts.appRepo.root) : Promise.resolve(opts.bundled ? APP_ISSUES_URL : null))

  const repo = opts.appRepo
  // 화면만 바꿔 끼운 업데이트는 다시 시작하지 않고 돌고 있는 커밋을 바꾼다 (routes/settings.ts)
  const appVersion = () => repo?.running.slice(0, 7) ?? releaseVersion(opts.appVersion, opts.bundled?.version)
  app.get('/api/feedback', replies(C.FeedbackToday), async (): Promise<C.FeedbackToday> => ({
    issues: await issuesUrl(), version: appVersion() ?? null,
    enabled: !!opts.feedbackDir, publishable: !!opts.feedbackDir && !!opts.feedbackPublish,
    autoPublish: !!opts.feedbackDir && !!opts.feedbackPublish && opts.feedbackAutoPublishMs !== undefined,
    delay: (() => { const d = syncDelayMs(ctx.registry, 'publish', opts.feedbackAutoPublishMs); return d === null ? null : Math.round(d / 1000) })(),
    lastAutoPublish: lastAuto,
    entries: opts.feedbackDir ? listFeedback(opts.feedbackDir) : [],
  }))

  const inApp = repo ? commitChecker(repo.root, () => repo.running) : null
  // 처리 기록의 commit이 "#1275"처럼 PR 번호뿐이면(클라우드 · 앱 밖 처리) 합친 커밋 제목의 「(#n)」으로 본다 (12/13 피드백 14:03 댓글 「✓가 안 붙음」)
  const prInApp = repo ? prChecker(repo.root, () => repo.running) : null
  let account: Promise<string | null> | null = null
  app.get('/api/feedback/all', replies(C.FeedbackAll), async (): Promise<C.FeedbackAll> => {
    syncSoon()
    const entries = opts.feedbackDir ? listAllFeedback(opts.feedbackDir) : []
    if (inApp) {
      await Promise.all(entries.map(async (e) => {
        // commit이 없으면 처리 첫 줄의 「(#n)」 (12/25 피드백 13:44: 화면은 그 PR을 보이는데 ✓는 붙지 않았다)
        const c = handledRef(e.status)
        if (!c) return
        const prs = [...c.matchAll(/#(\d+)/g)].map((m) => Number(m[1]))
        const v = (await inApp(c)) ?? (prs.length && prInApp ? await allIn(prs, prInApp) : undefined)
        if (v !== undefined) e.inApp = v
      }))
    }
    // 에이전트가 맡아 처리 중인 것 (11/9: 맡은 쪽이 사라져도 보이고 풀 수 있게)
    if (opts.feedbackDir) {
      const claims = readClaims(opts.feedbackDir)
      for (const e of entries) {
        const titles = mockupTitles(opts.feedbackDir, e.status)
        if (titles) e.mockupTitles = titles
        const c = claims[e.key]
        if (isLiveClaim(c, claimSince(e))) e.claim = { machine: c.machine, at: c.at, until: new Date(Date.parse(c.at) + CLAIM_TTL_MS).toISOString() }
      }
    }
    const chats = ctx.agentChats, talks = chats?.list().filter(chatWorks).map((c) => chats.get(c.id)) ?? []
    for (const e of entries) if (talkingNow(e, talks)) e.talking = true
    // 예제 모드는 예제 계정 (githubRepos.ts의 예제 저장소 주인과 같다)
    const user = opts.sandbox ? 'example-user' : opts.feedbackDir ? await (account ??= feedbackAccount(opts.feedbackDir)) : null
    return { enabled: !!opts.feedbackDir, entries, user, statusError: opts.feedbackDir ? feedbackStatusError(opts.feedbackDir) : null }
  })
  /** 한 항목 전문 (11/30, MCP feedback_read): feedback_list는 글을 줄여 보이므로 처리 · 판단 전에 원문 · 처리 기록 · 답 · 코멘트를 잘림 없이 읽는다 */
  app.get<{ Querystring: { key?: string } }>('/api/feedback/item', replies(C.FeedbackOne), async (req): Promise<C.FeedbackOne> => {
    if (!opts.feedbackDir) throw new WorkbenchError(404, t('피드백 폴더가 설정되지 않았음', 'No feedback folder is set'))
    const key = req.query.key?.trim()
    if (!key) throw new WorkbenchError(400, t('key가 필요함', 'key is required'))
    const entry = listAllFeedback(opts.feedbackDir).find((e) => e.key === key)
    if (!entry) throw new WorkbenchError(404, t(`그 피드백이 없습니다: ${key}`, `No such feedback: ${key}`))
    return { entry }
  })
  /** 맡음 풀기 (11/9): 맡은 에이전트가 끝내지 못하고 사라졌을 때 기다리지 않고 다른 곳이 맡게 */
  app.delete('/api/feedback/claim', replies(C.FeedbackOk), async (req): Promise<C.FeedbackOk> => {
    if (!opts.feedbackDir) throw new WorkbenchError(404, t('피드백 폴더가 설정되지 않았음', 'No feedback folder is set'))
    const b = parseBody(C.FeedbackClaimBody, req.body)
    if (releaseClaims(opts.feedbackDir, [b.key])) scheduleAutoPublish()
    return { ok: true }
  })
  /**
   * 피드백 파일로 보내기 (11/8): GitHub 없이 쓰는 사람이 남긴 피드백을 한 파일로 묶어 내려받기 폴더에 두고 탐색기 · Finder에서 보여 준다.
   * 보낸 사람 이름은 계정의 첫 저자, 없으면 이 컴퓨터의 사용자 이름
   */
  app.post('/api/feedback/export', replies(C.FeedbackExported), async (): Promise<C.FeedbackExported> => {
    if (!opts.feedbackDir) throw new WorkbenchError(404, t('피드백 폴더가 설정되지 않았음', 'No feedback folder is set'))
    const r = exportFeedback(opts.feedbackDir, sender(), undefined, undefined, senderId(ctx.registry.configDir))
    if (!opts.sandbox && !process.env.VITEST) void revealInFinder(r.file)
    return r
  })
  /** 받은 피드백 파일 가져오기 (11/8): feedback/from/<보낸 사람>/에 두고, 개인 저장소면 내 피드백처럼 올린다 */
  app.post('/api/feedback/import', { bodyLimit: 100 * 1024 * 1024, ...replies(C.FeedbackImported) }, async (req): Promise<C.FeedbackImported> => {
    if (!opts.feedbackDir) throw new WorkbenchError(404, t('피드백 폴더가 설정되지 않았음', 'No feedback folder is set'))
    const r = importFeedback(opts.feedbackDir, parseBody(C.FeedbackBundleBody, req.body))
    ctx.broadcast({ type: 'feedback', research: null })
    scheduleAutoPublish()
    return r
  })
  /** 피드백의 그림 (feedback/pictures/ 안의 파일만): 남길 때의 화면, 처리 전후 그림, 처리 · 답에 붙인 시안(그림 · html. html은 /api/ 응답 머리의 sandbox로 연다) */
  app.get<{ Querystring: { path?: string; place?: string } }>('/api/feedback/picture', async (req, reply) => {
    const rel = req.query.path ?? ''
    if (!opts.feedbackDir || !new RegExp(`^pictures/${MOCKUP_FILE}$`, 'u').test(rel)) throw new WorkbenchError(404, t('그림이 없음', 'No picture'))
    const file = assertRealInside(path.join(opts.feedbackDir, 'pictures'), path.join(opts.feedbackDir, rel), t('그림이 없음', 'No picture'))
    // 크게 보기가 여는 html: 스크롤한 자리를 앱에 알린다 (mockupPlace.ts)
    if (req.query.place && rel.endsWith('.html')) return reply.type(mockupType(rel)).send(withMockupPlace(fs.readFileSync(file, 'utf8')))
    return reply.type(mockupType(rel)).send(fs.readFileSync(file))
  })
  /** 코멘트: 처리를 바꾸지 않고 묻거나 덧붙인다. reviews.yaml comments에 적고 피드백처럼 올린다 */
  app.post('/api/feedback/comment', replies(C.FeedbackCommented), async (req): Promise<C.FeedbackCommented> => {
    if (!opts.feedbackDir) throw new WorkbenchError(404, t('피드백 폴더가 설정되지 않았음', 'No feedback folder is set'))
    const b = parseBody(C.FeedbackCommentBody, req.body)
    if (!b.note.trim()) throw new WorkbenchError(400, t('키와 내용이 필요함', 'key and note are required'))
    notTooLong(b.note)
    if (!listAllFeedback(opts.feedbackDir).some((e) => e.key === b.key)) throw new WorkbenchError(404, t('그 피드백을 찾지 못했습니다', 'That feedback was not found'))
    const comment = addFeedbackComment(opts.feedbackDir, b.key, b.note)
    scheduleAutoPublish()
    ctx.feedbackSaved?.()
    return { comment }
  })
  /**
   * 보고서 고치기 (12/2 PR1b): 처리 기록은 에이전트만 쓰므로 사용자 답 파일의 코멘트 한 줄(edit)로 적는다. 답 없는 코멘트라 에이전트 차례가 되고
   * 에이전트가 다음 판에 반영한다. base(필수) = 고친 값을 견준 판의 처리 시각: 그 사이 새 판이 생겼으면 적지 않는다(409). 끝난 항목은 거절
   */
  app.post('/api/feedback/report-edit', replies(C.FeedbackCommented), async (req): Promise<C.FeedbackCommented> => {
    if (!opts.feedbackDir) throw new WorkbenchError(404, t('피드백 폴더가 설정되지 않았음', 'No feedback folder is set'))
    const b = parseBody(C.FeedbackReportEditBody, req.body)
    if (!Object.keys(b.edit).length) throw new WorkbenchError(400, t('고친 칸이 없습니다', 'Nothing was changed'))
    const e = listAllFeedback(opts.feedbackDir).find((x) => x.key === b.key)
    if (!e) throw new WorkbenchError(404, t('그 피드백을 찾지 못했습니다', 'That feedback was not found'))
    if (!e.status?.handled_at) throw new WorkbenchError(400, t('아직 고칠 보고서가 없습니다', 'There is no report to edit yet'))
    // 끝난 항목(승인 · 중단)은 고치지 않는다: 다시 열려면 의견을 보낸다 (화면의 연필도 끝남에는 없다)
    if (feedbackBucket(e) === '완료') throw new WorkbenchError(400, t('끝난 피드백의 보고서는 고칠 수 없습니다. 다시 열려면 의견을 보내세요', 'A finished item\'s report cannot be edited. Send a reply to reopen it'))
    if (b.base !== e.status.handled_at) throw new WorkbenchError(409, t('새 판이 생겨 다시 열어 고쳐 주세요', 'A new version came in. Open it again and edit that one'))
    const comment = addFeedbackComment(opts.feedbackDir, b.key, reportEditNote(b.edit), new Date(), b.edit)
    scheduleAutoPublish()
    ctx.feedbackSaved?.()
    return { comment }
  })
  /** 내가 쓴 글(수정 요청 · 승인 · 코멘트) 고치기: at으로 찾는다 */
  app.patch('/api/feedback/review', replies(C.FeedbackOk), async (req): Promise<C.FeedbackOk> => {
    if (!opts.feedbackDir) throw new WorkbenchError(404, t('피드백 폴더가 설정되지 않았음', 'No feedback folder is set'))
    const b = parseBody(C.FeedbackNoteBody, req.body)
    if (!b.note.trim()) throw new WorkbenchError(400, t('키 · 시각 · 내용이 필요함', 'key, at and note are required'))
    notTooLong(b.note)
    if (!editFeedbackNote(opts.feedbackDir, b.key, b.at, b.note)) throw new WorkbenchError(404, t('그 글을 찾지 못했습니다', 'That message was not found'))
    scheduleAutoPublish()
    return { ok: true }
  })
  app.post('/api/feedback/publish', replies(C.FeedbackPublished), async (): Promise<C.FeedbackPublished> => {
    if (!opts.feedbackDir || !opts.feedbackPublish) throw new WorkbenchError(404, t('이 모드에서는 피드백을 올리지 않습니다', 'Feedback is not pushed in this mode'))
    try { return await publishOnce() } catch (e) {
      if (e instanceof PublishError) throw new WorkbenchError(409, e.message)
      throw e
    }
  })

  /** 남긴 피드백 고치기(text) · 지우기(text: null) */
  app.patch('/api/feedback', replies(C.FeedbackOk), async (req): Promise<C.FeedbackOk> => {
    if (!opts.feedbackDir) throw new WorkbenchError(404, t('피드백 폴더가 설정되지 않았음', 'No feedback folder is set'))
    const b = parseBody(C.EditFeedbackBody, req.body)
    if (b.text !== null && !b.text.trim()) throw new WorkbenchError(400, t('내용이 필요함 (지우려면 text: null)', 'text is required (to delete, send text: null)'))
    if (b.text !== null) notTooLong(b.text)
    if (!editFeedback(opts.feedbackDir, b, b.text, b.kind)) throw new WorkbenchError(404, t('그 피드백을 찾지 못했습니다', 'That feedback was not found'))
    scheduleAutoPublish()
    return { ok: true }
  })
  /** 처리한 피드백을 승인·반려한다 (verdict: null이면 마지막 것을 취소, 그 전의 것은 history에 남는다). feedback/reviews.yaml에 적고 피드백처럼 올린다 */
  app.put('/api/feedback/review', replies(C.FeedbackReviewed), async (req): Promise<C.FeedbackReviewed> => {
    if (!opts.feedbackDir) throw new WorkbenchError(404, t('피드백 폴더가 설정되지 않았음', 'No feedback folder is set'))
    const b = parseBody(C.FeedbackReviewBody, req.body)
    const item = listAllFeedback(opts.feedbackDir).find((e) => e.key === b.key)
    if (!item) throw new WorkbenchError(404, t('그 피드백을 찾지 못했습니다', 'That feedback was not found'))
    // 화면이 새 판을 받기 전에 누른 답은 적지 않는다 (1/2 피드백: 앞 판의 시안 이름이 새 판의 진행으로 적혔다)
    if (b.base && b.verdict && b.verdict !== '논의' && b.base !== item.status?.handled_at) throw new WorkbenchError(409, t('그 사이 새 판이 생겨 보내지 않았습니다', 'Not sent: a new version came in'))
    // 이 길은 피드백 화면의 길이다 (에이전트 도구는 /api/agent-chats/:id/feedback/answer로만 판정을 적는다. 앱 밖 입구 /api/agent-feedback/answer는 판정을 받지 않는다). MCP 입구가 붙이는 x-rw-agent가 있으면 화면이 아니다:
    // 뒤에 이 길을 부르는 도구가 생겨도 확인 전 중앙 대화의 글을 대신 확인하지 못하게 (12/1)
    const via = req.headers['x-rw-agent'] === undefined ? 'screen' : 'agent'
    const bad = b.verdict !== null && feedbackVerdictError(item, b.verdict, b.note, via, b.part)
    if (bad) throw new WorkbenchError(400, bad)
    const review = setFeedbackReview(opts.feedbackDir, b.key, b.verdict, b.note, undefined, b.part ? approvableLines(item) : undefined)
    scheduleAutoPublish()
    ctx.feedbackSaved?.()
    return { review }
  })
  app.post('/api/feedback', replies(C.FeedbackAdded), async (req): Promise<C.FeedbackAdded> => {
    if (!opts.feedbackDir) throw new WorkbenchError(404, t('피드백 폴더가 설정되지 않았음', 'No feedback folder is set'))
    const b = parseBody(C.NewFeedbackBody, req.body)
    if (!b.text.trim()) throw new WorkbenchError(400, t('내용이 필요함', 'text is required'))
    notTooLong(b.text)
    const entry = appendFeedback(opts.feedbackDir, { ...b, version: appVersion() })
    scheduleAutoPublish()
    ctx.feedbackSaved?.()
    return { entry }
  })
  /** 이 피드백이 기다리는 PR의 지금 (명세 145): 제목 · 맡은 대화 · 검사 결과 · 내 허락이 필요한지 */
  app.get<{ Querystring: { key?: string } }>('/api/feedback/wait', replies(C.FeedbackWait), async (req): Promise<C.FeedbackWait> => {
    if (!ctx.agentChats) throw new WorkbenchError(404, t('에이전트 대화가 없습니다', 'There are no agent conversations'))
    return ctx.agentChats.feedbackWait(parseBody(C.FeedbackWaitBody, req.query).key)
  })
  /** 피드백 하나의 관련 대화(key)나 대화 하나의 관련 피드백(chat) (명세 155) */
  app.get('/api/feedback/links', replies(C.FeedbackLinks), async (req): Promise<C.FeedbackLinks> => {
    const q = parseBody(C.FeedbackLinksQuery, req.query)
    return ctx.agentChats?.linksOf(q) ?? { links: [] }
  })
  /** 「합치기 요청」: 그 PR을 만든 대화에 정해진 글을 보낸다. 사용자가 화면에서만 (다른 대화에 일을 시키는 일이라 에이전트 도구로는 받지 않는다) */
  app.post('/api/feedback/wait/request', replies(C.FeedbackWait), async (req): Promise<C.FeedbackWait> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('합치기 요청은 사용자가 피드백 화면에서만 보냅니다', 'Only the user hands this over, on the feedback screen'))
    if (!ctx.agentChats) throw new WorkbenchError(404, t('에이전트 대화가 없습니다', 'There are no agent conversations'))
    return ctx.agentChats.requestMerge(parseBody(C.FeedbackWaitBody, req.body).key)
  })
  // 중앙 대화의 feedback_add(POST /api/agent-central/feedback/add)는 이제 여기서 쓰지 않는다 (12/1): 중앙 대화에 카드를 열고, 사용자가 카드에서 올리기를 눌러야 적힌다 (routes/agentCentral.ts)
  ctx.feedbackVersion = appVersion
}

/** 한도를 넘는 글은 자르지 않고 거절한다: 화면은 적던 글을 그대로 두고 까닭을 보인다 */
function notTooLong(text: string): void {
  if (text.trim().length > FEEDBACK_TEXT_MAX) throw new WorkbenchError(400, t(`글이 너무 깁니다 (${text.trim().length}자, 한 번에 ${FEEDBACK_TEXT_MAX}자까지). 나눠서 보내세요`, `The text is too long (${text.trim().length} characters, up to ${FEEDBACK_TEXT_MAX} at once). Send it in parts`))
}

/** PR 번호가 모두 지금 도는 앱에 들어 있는가 (하나라도 모르면 undefined) */
async function allIn(prs: number[], has: (pr: number) => Promise<boolean | undefined>): Promise<boolean | undefined> {
  const got = await Promise.all(prs.map(has))
  return got.includes(undefined) ? undefined : got.every(Boolean)
}

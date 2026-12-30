// 연구 저장소와 GitHub (홈 카드의 최신 여부, 프로젝트 정보의 저장소 칸)
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/research'
import * as F from '@rw/core/contract/feedback'
import { replies } from '../contract.js'
import { writeStatusFor } from '../agentStatus.js'
import { autoPull, fastForward, mergeDiverged, offDefaultBranch, repoInfo, repoSync, switchToDefault, SyncError, syncNow } from '../gitsync.js'
import { WorkbenchError } from '../workbench.js'
import { PathSyncError, publishPaths } from '../pathsync.js'
import { ensureWorkbenchIgnore } from '../workbenchIgnore.js'
import { t } from '../i18n.js'
import type { RouteContext } from './context.js'
import { SYNC_RECHECK_MS, syncDelayMs } from '../syncTiming.js'
import { errorLog, repeat } from '../scheduler.js'
import { gitUsable } from '../git.js'

/** workbench/를 올릴 때 빼는 것: 컴파일 폴더와 앱이 저절로 쓰는 요약 (Workbench.scaffold와 같은 줄) */

export function registerSync(app: FastifyInstance, ctx: RouteContext): void {
  const { repoPath, registry, opts } = ctx
  const refreshStatus = async (rid: string): Promise<void> => {
    try { await writeStatusFor(registry, rid) } catch { /* retry on the next change, without hiding the sync result */ }
  }
  app.get<{ Params: { rid: string }; Querystring: { fetch?: string } }>('/api/researches/:rid/sync', replies(C.SyncReply), async (req): Promise<C.SyncReply> => {
    const sync = await repoSync(repoPath(req.params.rid), { fetch: req.query.fetch === '1' })
    if (req.query.fetch === '1') await refreshStatus(req.params.rid)
    return { sync }
  })
  /** 프로젝트 정보의 저장소 칸. fetch=1이면 원격을 바로 확인한다("확인" 버튼). 받아오기·올리기는 하지 않는다 */
  app.get<{ Params: { rid: string }; Querystring: { fetch?: string } }>('/api/researches/:rid/repo', replies(C.RepoReply), async (req): Promise<C.RepoReply> => {
    const repo = await repoInfo(repoPath(req.params.rid), { fetch: req.query.fetch === '1' })
    if (req.query.fetch === '1') await refreshStatus(req.params.rid)
    return { repo }
  })
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/sync/update', replies(C.SyncUpdated), async (req): Promise<C.SyncUpdated> => {
    try { return { sync: await fastForward(repoPath(req.params.rid)) } } catch (e) {
      if (e instanceof SyncError) throw new WorkbenchError(409, e.message)
      throw e
    } finally { await refreshStatus(req.params.rid) }
  })

  // 프로젝트 정보 › 저장소의 「동기화」(받기 또는 올리기)와 「main으로 돌리기」 (10/28), 양쪽에 새 커밋이 있을 때 「합치기」 (11/5)
  for (const [name, run] of [['now', syncNow], ['main', switchToDefault], ['merge', mergeDiverged]] as const) {
    app.post<{ Params: { rid: string } }>(`/api/researches/:rid/sync/${name}`, replies(C.SyncUpdated), async (req): Promise<C.SyncUpdated> => {
      try { return { sync: await run(repoPath(req.params.rid)) } } catch (e) {
        if (e instanceof SyncError) throw new WorkbenchError(409, e.message)
        throw e
      } finally { await refreshStatus(req.params.rid) }
    })
  }

  /**
   * 「커밋하고 올리기」 (10/30 "워크벤치 폴더를 만들자"): git에 한 번도 들어가지 않은 workbench/를 커밋해 GitHub에 올린다.
   * workbench/ 밖은 커밋하지 않고(pathsync.ts), 앱이 저절로 쓰는 STATUS.md와 컴파일 폴더는 .gitignore로 뺀다
   */
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/repo/workbench', replies(F.RecordsPublished), async (req): Promise<F.RecordsPublished> => {
    if (opts.sandbox) throw new WorkbenchError(404, t('개발용 예제 모드에서는 GitHub에 올리지 않습니다', 'Sample mode does not push to GitHub'))
    const root = repoPath(req.params.rid)
    ensureWorkbenchIgnore(root)
    try {
      const off = await offDefaultBranch(root)
      if (off) throw new PathSyncError(off)
      return await publishPaths(root, ['workbench'], { message: 'Add workbench folder from the research workspace app', adopt: true, merge: true })
    } catch (e) {
      if (e instanceof PathSyncError) throw new WorkbenchError(409, e.message)
      throw e
    } finally {
      ctx.broadcast({ type: 'research', research: req.params.rid })
    }
  })

  // 저절로 받기 (실사용만, 10/14): 정한 간격마다 연구 저장소를 하나씩 확인해 안전할 때만 받는다.
  // 받은 파일은 파일 감시가 화면에 알린다. 처음 받은 사본(workbench/가 막 생김)은 연구 목록도 다시 읽게 알린다
  const every = opts.researchAutoPullMs
  if (every) {
    let running = false
    // 이어지는 같은 실패는 한 번만 적는다
    const logs = new Map<string, ReturnType<typeof errorLog>>()
    const logOf = (label: string) => logs.get(label) ?? logs.set(label, errorLog(label)).get(label)!
    const tick = async () => {
      if (running) return
      // git을 쓸 수 없는 컴퓨터(맥의 명령줄 도구 없음)에서는 저절로 git을 부르지 않는다: /usr/bin/git이 설치 창을 띄운다 (12/1, git.ts gitUsable).
      // 오류 알림 없이 넘어가고, 다음 차례에 다시 본다(그사이 git을 깔면 앱을 다시 켜지 않아도 받기 시작)
      running = true
      try {
        if (!await gitUsable()) return
        // 진행 중인 프로젝트만 (10/20 사용자 결정: 저절로 도는 일은 멈춤 · 완료 프로젝트에 손대지 않는다). 받기 버튼은 그대로 된다
        for (const r of registry.list().filter((x) => x.state === 'active')) {
          const log = logOf(`research auto pull ${r.id}`)
          try {
            if (!await autoPull(r.path)) { log.ok(); continue }
            await refreshStatus(r.id)
            ctx.ensureWatch(r.id)
            ctx.broadcast({ type: 'research', research: r.id })
            log.ok()
          } catch (e) { log.fail(e) }
        }
        // 지식 라이브러리도 같은 간격으로 받는다 (10/18 "지식 라이브러리도 같은 장치로"). 받은 파일은 라이브러리 감시가 화면에 알린다
        // 동기화 폴더가 맞추는 라이브러리는 받지 않는다 (librarySync: folder, 명세 91). 이 컴퓨터에만 두기로 한 것(off, 명세 172)도 같다
        const lib = registry.librarySync !== 'github' ? undefined : registry.libraryPath
        if (lib) {
          const log = logOf('library auto pull')
          try { await autoPull(lib); log.ok() } catch (e) { log.fail(e) }
        }
      } finally { running = false }
    }
    // 간격은 설정 › 동기화의 받기 칸 (바꾸면 1분 안에 적용, 10/19). 수동이면 받지 않는다
    repeat(app, { first: Math.min(60_000, syncDelayMs(ctx.registry, 'pull', every) ?? SYNC_RECHECK_MS), every: () => syncDelayMs(ctx.registry, 'pull', every), run: tick })
  }
}

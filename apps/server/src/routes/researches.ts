// 연구 목록·등록·개괄
import type { FastifyInstance } from 'fastify'
import { CloneBody, Cloned, GitHubRepoList, GitHubRepoParsed, GitHubUrlBody, InspectBody, Inspection, NewProjectBody, PickFolderBody, PickedFolder, RegisterBody } from '@rw/core/contract/register'
import * as C from '@rw/core/contract/research'
import { parseBody, replies } from '../contract.js'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { cloneInto, createProjectFolder, defaultCloneDir, parseGitHubRepo } from '../clone.js'
import { listGitHubRepos, realIO, type RepoIO } from '../githubRepos.js'
import { AgentEditStore } from '../agentEdits.js'
import { listStatements } from '../statements.js'
import { openTodos } from '../todos.js'
import { generateOverview, overviewRow, userTurnOf } from '../agentOverview.js'
import { outsideApp } from '../adminApp.js'
import { Workbench, WorkbenchError } from '../workbench.js'
import { chooseFolder } from '../materials.js'
import type { RouteContext } from './context.js'
import { t } from '../i18n.js'

/** 이미 있는 workbench/에 적힌 프로젝트 제목 (못 읽으면 없음) */
const titleIn = (repo: string): { title?: string } => { try { return { title: new Workbench(path.join(repo, 'workbench')).readResearch().title } } catch { return {} } }

export function registerResearches(app: FastifyInstance, ctx: RouteContext, io: RepoIO = ctx.opts.repoIO ?? realIO): void {
  const { registry, opts, wbOf, ensureWatch, watchers } = ctx
  app.get('/api/researches', replies(C.ResearchList), async (): Promise<C.ResearchList> => ({ engine: registry.engine, sandbox: !!opts.sandbox, admin: !outsideApp(opts), researches: registry.list() }))

  /**
   * 왼쪽 띠의 프로젝트 버튼에 붙는 수와 첫 화면의 "확인 필요" 점: 프로젝트마다 확인이 필요한 노트(첫 화면의 tree.issues와 같다, 10/4 18:16 피드백)
   * + 판단을 기다리는 맡긴 일(결과·완료 조건 제안, 10/7). counts는 둘의 합, notes·tasks는 툴팁에 쓰는 내역.
   * + 에이전트 고침(검토를 기다리는 노트와 확인된 노트 쓰기 시도, 10/8). 검토는 기록만 세고 노트 파일을 비교하지 않는다.
   * + 에이전트가 물은 기록 중 답을 기다리는 것(10/15, records).
   * + problems: 흐름이 읽기 전용이 된 뒤(명세 113) 늘 0이다. 옛 화면이 읽는 칸이라 계약에 남겨 두었고, 확장의 userTurns만 채울 수 있다.
   * + 사용자 검토를 기다리는 문서(12/12 명세 59 덧붙임, reviews: 현황 화면 · 기록 칸의 「검토할 문서」와 같은 셈).
   * 완료 조건을 통과해 승인만 남은 맡긴 일은 confirm으로 따로 세고 counts에 넣지 않는다(11/23 「결정 필요」만 센다).
   * 노트 머리 · 작업 파일 머리 · 검토 문서 머리만 보므로 원고·진술은 읽지 않는다. 읽지 못하는 프로젝트는 뺀다.
   */
  app.get('/api/research-issues', replies(C.ProjectIssues), async (): Promise<C.ProjectIssues> => {
    const counts: Record<string, number> = {}
    const tasks: Record<string, number> = {}
    const edits = new AgentEditStore(AgentEditStore.fileFor(registry.configDir, registry.libraryPath)).byProject()
    const records: Record<string, number> = {}
    const problems: Record<string, number> = {}
    const confirm: Record<string, number> = {}
    const reviews: Record<string, number> = {}
    for (const id of registry.ids()) {
      try {
        const u = userTurnOf(wbOf(id), edits[id] ?? 0)
        tasks[id] = u.tasks
        edits[id] = u.edits
        records[id] = u.records
        problems[id] = u.problems
        confirm[id] = u.confirm
        reviews[id] = u.reviews
        counts[id] = u.tasks + u.edits + u.records + u.problems + u.reviews
      } catch { delete edits[id] /* 없는 폴더 등 */ }
    }
    for (const id of Object.keys(edits)) if (!(id in counts)) delete edits[id]
    return { counts, tasks, edits, records, problems, confirm, reviews }
  })

  /** 에이전트용 여러 프로젝트 한눈에 (pnpm agent:status 여러 폴더, MCP overview): 사용자 차례는 위 research-issues와 같은 계산 */
  app.get('/api/agent-overview', replies(C.AgentStatusPreview), async (): Promise<C.AgentStatusPreview> => {
    const edits = new AgentEditStore(AgentEditStore.fileFor(registry.configDir, registry.libraryPath)).byProject()
    const rows = await Promise.all(registry.list().filter((r) => r.state === 'active').map(async (r) => {
      try { return await overviewRow(wbOf(r.id), edits[r.id] ?? 0) } catch (e) { return { folder: r.path, problem: (e as Error).message } }
    }))
    return { markdown: generateOverview(rows) }
  })


  /**
   * 등록 창의 "GitHub에서" 목록 (10/4 19:22 피드백). 이 컴퓨터의 gh 또는 git 로그인으로 내 저장소를 읽는다.
   * 로그인을 못 찾으면 ok: false와 이유만 돌려준다 (화면은 주소 칸을 보여 준다). 예제 모드는 예제 목록.
   */
  app.get('/api/researches/github-repos', replies(GitHubRepoList), async (): Promise<GitHubRepoList> => {
    const list = registry.list()
    const parent = defaultCloneDir(list.map((r) => r.path))
    return { ...(await listGitHubRepos(io, list, parent, !!opts.sandbox, await ctx.account.token())), parent }
  })

  /** GitHub 주소로 등록할 때: 주소를 읽고 받을 곳의 기본값을 알려 준다 */
  app.post('/api/researches/github', replies(GitHubRepoParsed), async (req): Promise<GitHubRepoParsed> => {
    const repo = parseGitHubRepo(parseBody(GitHubUrlBody, req.body).url)
    if (!repo) throw new WorkbenchError(400, t('GitHub 저장소 주소가 아닙니다 (예: https://github.com/이름/저장소)', 'Not a GitHub repository address (for example https://github.com/name/repo)'))
    return { ...repo, parent: defaultCloneDir(registry.list().map((r) => r.path)) }
  })

  /** GitHub 저장소를 parent 폴더 아래로 받는다. 등록은 받은 뒤 평소처럼 경로로 한다 */
  app.post('/api/researches/clone', replies(Cloned), async (req): Promise<Cloned> => {
    const b = parseBody(CloneBody, req.body)
    const repo = parseGitHubRepo(b.url)
    if (!repo) throw new WorkbenchError(400, t('GitHub 저장소 주소가 아닙니다 (예: https://github.com/이름/저장소)', 'Not a GitHub repository address (for example https://github.com/name/repo)'))
    return { path: await cloneInto(repo.url, b.parent, repo.name) }
  })

  /** 등록 창의 "Finder에서 고르기": 맥의 폴더 고르기 창 (10/15 피드백) */
  app.post('/api/researches/pick-folder', replies(PickedFolder), async (req): Promise<PickedFolder> => {
    const b = parseBody(PickFolderBody, req.body ?? {})
    return { path: await chooseFolder(b.what === 'papers' ? t('논문 PDF를 둘 폴더를 고르세요', 'Choose a folder for paper PDFs') : t('연구 저장소 폴더를 고르세요', 'Choose a project repository folder'), b.start) }
  })

  app.post('/api/researches/inspect', replies(Inspection), async (req): Promise<Inspection> => {
    const ins = registry.inspect(parseBody(InspectBody, req.body).path)
    return { ...ins, home: os.homedir(), ...(ins.hasWorkbench && titleIn(ins.path)) }
  })

  app.post('/api/researches', replies(C.ResearchListItem), async (req): Promise<C.ResearchListItem> => {
    const b = parseBody(RegisterBody, req.body)
    const item = registry.register(b.path, b)
    ensureWatch(item.id)
    return item
  })

  /** 저장소 없이 새로 시작 (10/30 "누구나 쓰는 공개 앱"): 폴더를 만들고 git 저장소로 시작한 뒤 workbench/를 만들어 등록한다 */
  app.post('/api/researches/new', replies(C.ResearchListItem), async (req): Promise<C.ResearchListItem> => {
    const b = parseBody(NewProjectBody, req.body)
    const made = await createProjectFolder(b.parent ?? defaultCloneDir(registry.list().map((r) => r.path)), b.title)
    try {
      const item = registry.register(made.path, { createWorkbench: true, title: b.title, question: b.question, kind: b.kind, fields: b.fields })
      ensureWatch(item.id)
      return item
    } catch (e) {
      // 방금 만든 빈 폴더만 지운다 (등록하지 못했으면 남길 것이 없다)
      fs.rmSync(made.path, { recursive: true, force: true })
      throw e
    }
  })

  /**
   * 성격(kind: research · work) · 분야(fields) · 진행 상태(state: active · paused · done) 중 보낸 것만 바꾼다.
   * 예전 모양 tags(업무 + 분야)도 받는다. 이 컴퓨터의 설정에만 남는다
   */
  app.patch<{ Params: { rid: string } }>('/api/researches/:rid', replies(C.ResearchListItem), async (req): Promise<C.ResearchListItem> => {
    const b = parseBody(C.ProfileBody, req.body)
    if (b.tags !== undefined && b.kind === undefined && b.fields === undefined && b.state === undefined) return registry.setTags(req.params.rid, b.tags)
    const item = registry.setProfile(req.params.rid, b)
    // 진행으로 되돌리면 멈춘 동안 미뤄 둔 일지 할 일 옮기기를 한다
    if (b.state === 'active') ensureWatch(req.params.rid)
    // 주 대화는 진행 상태를 따른다: 완료면 보관, 되돌리면 꺼냄 (agentMainChat.ts followState)
    if (b.state !== undefined) ctx.agentChats?.followState(req.params.rid)
    return item
  })

  /** 프로젝트 순서 (홈에서 카드를 끌어 바꾼다). ids에 없는 것은 뒤에 원래 순서대로 */
  app.put('/api/researches/order', replies(C.ResearchOrder), async (req): Promise<C.ResearchOrder> => ({ researches: registry.setOrder(parseBody(C.OrderBody, req.body).ids) }))

  app.delete<{ Params: { rid: string } }>('/api/researches/:rid', replies(C.Ok), async (req): Promise<C.Ok> => {
    registry.unregister(req.params.rid)
    ctx.agentChats?.foldersChanged() // 열린 격리 대화가 이 폴더를 더 읽지 않게
    await watchers.get(req.params.rid)?.close()
    watchers.delete(req.params.rid)
    return { ok: true as const }
  })

  /** 최근에 목록에서 뺀 프로젝트 (등록 창 안의 되돌리기 목록, 12/2) */
  app.get('/api/research-removed', replies(C.RemovedProjects), async (): Promise<C.RemovedProjects> => ({ removed: registry.removed() }))

  /** 목록에서 뺀 프로젝트를 되돌린다 (뺀 뒤 뜨는 알림 · 등록 창의 「되돌리기」). 앱을 다시 켠 뒤에도 된다 */
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/restore', replies(C.ResearchListItem), async (req): Promise<C.ResearchListItem> => {
    const item = registry.restore(req.params.rid)
    ensureWatch(item.id)
    return item
  })

  /** 연구 개괄에 필요한 것 전부: 연구 정보, 진술, 할 일 */
  app.get<{ Params: { rid: string } }>('/api/researches/:rid', replies(C.ResearchSummary), async (req): Promise<C.ResearchSummary> => {
    const wb = wbOf(req.params.rid)
    return {
      id: req.params.rid,
      root: wb.root,
      research: wb.readResearch(),
      engine: registry.engine,
      todos: openTodos(wb.root),
      statements: listStatements(wb.root),
    }
  })
}

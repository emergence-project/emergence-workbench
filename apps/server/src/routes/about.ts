// 소개 절 확인 기록 (about.yaml, 11/11 「안 C′」). 피드백처럼 개인 저장소에 두고 저절로 올린다
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/about'
import { parseBody, replies } from '../contract.js'
import { prChanges, prInfo, readAboutChecks, writeAboutCheck } from '../aboutChecks.js'
import { WorkbenchError } from '../workbench.js'
import { aboutFind, aboutList, aboutText } from '@rw/core'
import { readAboutEntries } from '../aboutGuide.js'
import { agentGuide, devReportOn, guideSkills } from '../agentGuide.js'
import { outsideApp } from '../adminApp.js'
import { appFile } from '../agentPaths.js'
import { withNames } from '../names.js'
import { t } from '../i18n.js'
import type { RouteContext } from './context.js'

export function registerAbout(app: FastifyInstance, ctx: RouteContext): void {
  const { opts, registry } = ctx
  // PR 날짜 · 제목은 앱이 도는 동안 바뀌지 않는다(새 버전은 다시 시작한 뒤): 한 번만 읽는다
  let info: ReturnType<typeof prInfo> | null = null
  const repo = opts.aboutRepo ?? opts.appRepo
  const infoOnce = (): ReturnType<typeof prInfo> => (info ??= repo ? prInfo(repo.root, repo.running) : Promise.resolve({ prDates: {}, prTitles: {}, prCommits: {} }))

  app.get('/api/about/checks', replies(C.AboutChecks), async (): Promise<C.AboutChecks> => {
    const dir = opts.feedbackDir
    const r = dir ? readAboutChecks(dir) : { exists: false, sections: {} }
    return { enabled: !!dir, ...r, ...(await infoOnce()) }
  })
  // 업데이트 하나가 바꾼 소개 문장과 요약 (11/20 시안 2절). 합친 PR은 바뀌지 않으니 한 번 읽은 것은 둔다
  const changes = new Map<number, ReturnType<typeof prChanges>>()
  app.get('/api/about/changes', replies(C.AboutChanges), async (req): Promise<C.AboutChanges> => {
    const { pr } = parseBody(C.AboutChangesQuery, req.query)
    if (!repo) return { pr, sentences: [], summary: [] }
    if (!changes.has(pr)) changes.set(pr, infoOnce().then((i) => prChanges(repo.root, repo.running, pr, i.prCommits[pr])))
    return { pr, ...(await changes.get(pr)!) }
  })
  app.put('/api/about/checks', replies(C.AboutChecks), async (req): Promise<C.AboutChecks> => {
    const dir = opts.feedbackDir
    if (!dir) throw new WorkbenchError(404, t('피드백 폴더가 설정되지 않았음', 'No feedback folder is set'))
    const b = parseBody(C.AboutCheckBody, req.body)
    if (!/^[\w-]+\/[\w-]+$/.test(b.key)) throw new WorkbenchError(400, t(`절 이름이 맞지 않음: ${b.key}`, `Not a section name: ${b.key}`))
    writeAboutCheck(dir, b.key, b.action, b.pr)
    ctx.feedbackWritten?.()
    return { enabled: true, ...readAboutChecks(dir), ...(await infoOnce()) }
  })
  // 에이전트가 읽는 소개 (11/27): 물음이 없으면 절 목록, 있으면 맞는 절 전문. 옮기는 중이라 .md로 옮긴 절만 나온다
  app.get('/api/about/guide', replies(C.AboutGuide), async (req): Promise<C.AboutGuide> => {
    const q = parseBody(C.AboutGuideQuery, req.query)
    const { entries, errors, found } = readAboutEntries()
    const lang = q.lang ?? 'ko'
    if (!found) return { text: t('이 앱에는 소개 절 파일이 들어 있지 않습니다 (내려받은 앱). 앱 저장소에서 pnpm agent:about을 쓰세요.', 'This app does not include the About section files (downloaded app). Use pnpm agent:about in the app repository.'), keys: [], errors }
    if (!q.section && !q.file && !q.tool) return { text: aboutList(entries, lang), keys: entries.map((e) => e.key), errors }
    const hit = aboutFind(entries, q)
    // 이름 사전 절(STATUS 할 일 16)에는 docs/names.yaml의 이름을 붙인다: 앱을 쓰는 에이전트는 앱 저장소를 읽지 못한다. 절 파일과 같은 앱 폴더에서 읽는다
    const texts = hit.map((e) => withNames(appFile(''), e.key, aboutText(e, { lang, full: true }), lang))
    for (const x of texts) if (x.error) errors.push(x.error)
    return {
      text: hit.length ? texts.map((x) => x.text).join('\n\n') : t('맞는 소개 절이 없습니다. 물음 없이 불러 목록을 보세요.', 'No About section matches. Call it without arguments to list the sections.'),
      keys: hit.map((e) => e.key),
      errors,
    }
  })
  const guideRepo = (q: C.AgentGuideQuery) => (q.kind === 'project' && q.project && registry.list().some((r) => r.id === q.project) ? ctx.repoPath(q.project) : undefined)
  // 대화 종류마다 받는 지침 (12/4 D1): 대화를 열 때 프롬프트에 넣는 글과 같은 함수로 만든다. 읽기만
  app.get('/api/agent-guide', replies(C.AgentGuide), async (req): Promise<C.AgentGuide> => {
    const q = parseBody(C.AgentGuideQuery, req.query)
    const repo = guideRepo(q)
    return { kind: q.kind, text: agentGuide({ kind: q.kind, configDir: registry.configDir, devReport: devReportOn(outsideApp(opts), registry.agents), ...(repo && { repo }) }) }
  })
  // 그 종류가 받는 스킬 (12/5 할 일 34). 읽기만
  app.get('/api/agent-guide/skills', replies(C.AgentGuideSkills), async (req): Promise<C.AgentGuideSkills> => {
    const q = parseBody(C.AgentGuideQuery, req.query)
    return guideSkills(q.kind, guideRepo(q))
  })
}

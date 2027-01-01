// Markdown 개념노트 (shared-library/concepts/*.md, 2026-10-04 개념노트 재설계)
import { conceptRules } from '../agentRules.js'
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/concepts'
import * as H from '@rw/core/contract/history'
import { parseBody, replies } from '../contract.js'
import fs from 'node:fs'
import path from 'node:path'
import { ISSUE_SQL, type ConceptFilter, type ListQuery } from '../conceptIndex.js'
import { conceptBrief, conceptChecks, directConceptProjects } from '../conceptBrief.js'
import { conceptSources } from '../conceptSources.js'
import { conceptUsage } from '../conceptUsage.js'
import { missingConcept, relinkConcepts, undoRelink } from '../conceptRelink.js'
import { noteLastChange } from '../fileHistory.js'
import { followNote } from '../studyLinks.js'
import { conceptAsset, inlineCites, noteFile, writeConceptBody, readConceptMd, readConceptMemo, readMacros, setConceptScope, setConceptTitle, assertConceptTitleFree } from '../conceptNotes.js'
import { contentTypeOf, listMaterials } from '../materials.js'
import { LIBRARY_RID } from '@rw/core'
import { libraryBibEntries } from '../papers.js'
import { WorkbenchError } from '../workbench.js'
import { linkTargetOf, resolveLink } from '../conceptLinks.js'
import { fromScreen } from './claudeAccounts.js'
import type { RouteContext } from './context.js'
import { t } from '../i18n.js'

export function registerConcepts(app: FastifyInstance, ctx: RouteContext): void {
  const { registry } = ctx
  /** 프로젝트의 bib (research.yaml의 sources.bib, 없으면 저장소 맨 위 *.bib). 읽지 못하면 빈 목록 */
  const projectBib = (rid: string) => { try { const wb = registry.get(rid); return listMaterials(wb.root, wb.readResearch().sources).bib } catch { return [] } }
  /** 색인 (노트가 수만 개여도 목록·찾기·링크를 바로): 설정 폴더 안 SQLite, 원본은 .md 그대로 */
  const index = () => {
    const ix = ctx.conceptIndex()
    if (!ix) throw new WorkbenchError(404, t('공유 라이브러리가 설정되지 않았음', 'No shared library is set'))
    return ix
  }
  type ListQs = { subjectPrefix?: string; issue?: string; check?: string; ids?: string; sort?: string; dir?: string; q?: string; subject?: string; filter?: string; showEmpty?: string; scope?: string; offset?: string; limit?: string }
  const listQuery = (qs: ListQs): ListQuery => ({
    subjectPrefix: qs.subjectPrefix,
    issue: Object.hasOwn(ISSUE_SQL, qs.issue ?? '') ? qs.issue as ListQuery['issue'] : undefined,
    check: ['unchecked', 'changedAfterCheck', 'draftsToReview', 'nonEnglishTitles'].includes(qs.check ?? '') ? qs.check as ListQuery['check'] : undefined,
    ids: qs.ids === undefined ? undefined : qs.ids.split(',').filter(Boolean),
    sort: ['title', 'subject', 'sources', 'links', 'issues', 'mtime', 'projects', 'aliases', 'checked'].includes(qs.sort ?? '') ? qs.sort as ListQuery['sort'] : undefined,
    dir: qs.dir === 'desc' ? 'desc' : 'asc',
    q: qs.q, subject: qs.subject,
    filter: (['all', 'unfinished', 'checked'].includes(qs.filter ?? '') ? qs.filter : 'all') as ConceptFilter,
    showEmpty: qs.showEmpty === '1', scope: qs.scope === 'shared' ? 'shared' : undefined, offset: Number(qs.offset) || 0, limit: Number(qs.limit) || 50,
  })
  /** 목록 한 쪽 (찾기·분류·거르기, offset부터 limit개). 화면은 전체 목록을 받지 않는다 */
  // 라이브러리를 아직 정하지 않았으면 빈 목록 (오류 대신, 10/21 맥미니: 지식 · 네트워킹 · 설정 › 라이브러리가 404를 냈다)
  app.get<{ Querystring: ListQs }>('/api/concepts/list', replies(C.ConceptList), async (req): Promise<C.ConceptList> => {
    if (!ctx.conceptIndex()) return { total: 0, items: [] }
    const ix = index()
    const query = listQuery(req.query)
    query.projects = directConceptProjects(registry, ix)
    if (query.check) {
      const checks = conceptChecks(registry, ix, registry.libraryPath!, query.projects)
      const ids = query.check === 'draftsToReview' ? checks.draftsToReview.concepts : checks[query.check]?.ids ?? []
      query.ids = query.ids === undefined ? ids : ids.filter((id) => query.ids!.includes(id))
    }
    // [[ 자동완성이 쓰는 링크 이름 (명세 86 PR 3)
    const list = ix.list(query)
    return { ...list, items: list.items.map((r) => ({ ...r, link: linkTargetOf(ix, r.id) })) }
  })
  /** 분류마다 노트 수 (분류 나무를 접어 둔 채) */
  app.get<{ Querystring: ListQs }>('/api/concepts/subjects', replies(C.ConceptSubjects), async (req): Promise<C.ConceptSubjects> => ({ subjects: ctx.conceptIndex() ? index().subjects(listQuery(req.query)) : [] }))
  /** [[이름]]이 가리키는 노트 (없으면 null) */
  app.get<{ Querystring: { name?: string } }>('/api/concepts/resolve', replies(C.ConceptResolved), async (req): Promise<C.ConceptResolved> => ({ note: resolveLink(index(), String(req.query.name ?? '')) }))
  /** 없는 개념노트 화면 (11/30 결정 2 B): 가리키는 개념노트(hash와 함께) · 프로젝트 노트 수 · 비슷한 노트 */
  app.get<{ Querystring: { name?: string } }>('/api/concepts/missing', replies(C.ConceptMissing), async (req): Promise<C.ConceptMissing> => missingConcept(registry, index(), registry.libraryPath, String(req.query.name ?? '')))
  /** 「링크를 이 노트로」: 가리키는 개념노트의 [[from]]을 to 노트로. 받은 hash를 모두 대 보고 하나라도 다르면 409로 아무것도 쓰지 않는다 */
  app.post('/api/concepts/relink', replies(C.ConceptRelinked), async (req): Promise<C.ConceptRelinked> => {
    const body = parseBody(C.ConceptRelinkBody, req.body)
    return relinkConcepts(registry.libraryPath, ctx.conceptIndex(), body)
  })
  /** 알림의 「되돌리기」: 바꾼 노트를 원래 글로 (그 사이 또 바뀐 노트는 건너뜀) */
  app.post('/api/concepts/relink/undo', replies(C.ConceptRelinkUndone), async (req): Promise<C.ConceptRelinkUndone> => undoRelink(registry.libraryPath, ctx.conceptIndex(), parseBody(C.ConceptRelinkUndoBody, req.body).undo))
  /** 개념노트 규칙: 공유 라이브러리 README의 개념노트 절 (MCP rules 도구가 모아 준다). 라이브러리가 없으면 null */
  app.get('/api/concepts/rules', replies(C.ConceptRules), async (): Promise<C.ConceptRules> => ({ rules: conceptRules(registry.libraryPath) }))
  /** 본문 찾기 (에이전트 입구 library_search): 모든 낱말이 든 노트와, 낱말이 있는 줄·그 줄의 절 제목 */
  app.get<{ Querystring: { q?: string; limit?: string } }>('/api/concepts/search', replies(C.ConceptSearch), async (req): Promise<C.ConceptSearch> => ({ items: index().searchBody(String(req.query.q ?? ''), { limit: Number(req.query.limit) || 20 }) }))
  /** id 몇 개의 목록 줄 (최근 연 노트) */
  app.get<{ Querystring: { ids?: string } }>('/api/concepts/rows', replies(C.ConceptRows), async (req): Promise<C.ConceptRows> => ({ items: index().rows(String(req.query.ids ?? '').split(',').filter(Boolean).slice(0, 100)) }))
  /** 지식 첫 화면: 최근 고친 노트 · 점검(연구가 쓰는 노트 중 확인 전 · 확인 뒤 바뀜, 초안 검토) · 통계(이상 종류마다 수와 id). 색인 위에서. detail=1이면 끊긴 링크 이름 · 들어오는 링크 없음 · 나무에 없는 분류도 (MCP library_check) */
  app.get<{ Querystring: { recent?: string; detail?: string } }>('/api/concepts/brief', replies(C.ConceptBrief), async (req): Promise<C.ConceptBrief> => conceptBrief(registry, index(), registry.libraryPath!, Number(req.query.recent) || 8, req.query.detail === '1'))
  /** 기호 모음: concepts/macros.tex의 \newcommand들을 KaTeX macros로 */
  app.get('/api/concepts/macros', replies(C.ConceptMacros), async (): Promise<C.ConceptMacros> => readMacros(registry.libraryPath))
  /** 편집기의 [@ 찾기: references.bib에서 키·제목·저자·연도로. 띄어 쓴 낱말은 모두 들어 있어야 하고(순서 무관), 키가 그 말로 시작하는 것이 앞 (많아도 20개까지) */
  // rid를 주면(프로젝트 노트 편집기) 그 프로젝트 bib의 키를 앞에, 라이브러리 bib을 뒤에 함께 (명세 70 10번). 같은 키는 한 번
  app.get<{ Querystring: { q?: string; rid?: string } }>('/api/concepts/bib', replies(C.ConceptBib), async (req): Promise<C.ConceptBib> => {
    const words = String(req.query.q ?? '').toLowerCase().split(/\s+/).filter(Boolean)
    const text = (e: { key: string; title?: string; author?: string; year?: string }) => [e.key, e.title, e.author, e.year].join(' ').toLowerCase().replace(/[{}]/g, '')
    // 글자를 칠 때마다 불리므로, 파일이 그대로면 파싱한 것을 다시 쓴다
    const rid = req.query.rid
    const project = rid && rid !== LIBRARY_RID ? projectBib(rid) : []
    const seen = new Set(project.map((e) => e.key))
    const all = [...project, ...libraryBibEntries(registry.libraryPath).filter((e) => !seen.has(e.key))].filter((e) => { const t = text(e); return words.every((w) => t.includes(w)) })
    const first = words[0]
    const ranked = first ? [...all.filter((e) => e.key.toLowerCase().startsWith(first)), ...all.filter((e) => !e.key.toLowerCase().startsWith(first))] : all
    const items = ranked.slice(0, 20).map(({ key, title, author, year }) => ({ key, title, author, year }))
    return { items }
  })
  /** 개념노트 그림 (concepts/attachments/ 먼저, 없으면 라이브러리 어디서든 파일 이름으로) */
  app.get<{ Querystring: { name: string } }>('/api/concepts/asset', async (req, reply) => {
    const file = conceptAsset(registry.libraryPath, String(req.query.name ?? ''))
    if (!file) return reply.status(404).send({ error: t('그림을 찾지 못함', 'Figure not found') })
    return reply.type(contentTypeOf(file)).header('cache-control', 'max-age=600').send(fs.createReadStream(file))
  })
  app.get<{ Params: { id: string } }>('/api/concepts/:id', replies(C.ConceptMd), async (req): Promise<C.ConceptMd> => readConceptMd(registry.libraryPath, req.params.id))
  /** 본문 고치기 (머리말은 그대로, 잠긴 노트는 423) */
  app.put<{ Params: { id: string } }>('/api/concepts/:id', replies(C.ConceptMd), async (req): Promise<C.ConceptMd> => {
    const { body, baseHash } = parseBody(C.ConceptBodyBody, req.body)
    return writeConceptBody(registry.libraryPath, req.params.id, body, baseHash)
  })
  /** 문서 정보 칸 「고친 때」 (11/30 8e): 라이브러리 저장소에서 이 노트 파일의 마지막 커밋과 커밋하지 않은 고침 */
  app.get<{ Params: { id: string } }>('/api/concepts/:id/last', replies(H.FileLastChange), async (req): Promise<H.FileLastChange> => {
    const lib = registry.libraryPath
    const file = noteFile(lib, req.params.id)
    return noteLastChange(lib!, path.relative(lib!, file).split(path.sep).join('/'))
  })
  /** 나가는 링크·들어오는 링크(이 개념을 쓰는 개념)·노트가 없는 링크 이름: 색인에서 바로 */
  app.get<{ Params: { id: string } }>('/api/concepts/:id/links', replies(C.ConceptLinks), async (req): Promise<C.ConceptLinks> => index().links(req.params.id))
  /** 출처: 머리말 sources와 본문 [@키]를 references.bib에서 찾아서 (본문에 글로 적지 않는다) */
  const sourcesOf = (id: string): C.ConceptSources => {
    const lib = registry.libraryPath
    const n = readConceptMd(lib, id)
    const bibFile = lib ? path.join(lib, 'references.bib') : ''
    const bib = bibFile && fs.existsSync(bibFile) ? fs.readFileSync(bibFile, 'utf8') : null
    const cited = inlineCites(n.body)
    return { sources: conceptSources([...cited, ...n.meta.sources], bib), cited, unsorted: n.meta.sourcesUnsorted }
  }
  app.get<{ Params: { id: string } }>('/api/concepts/:id/sources', replies(C.ConceptSources), async (req): Promise<C.ConceptSources> => sourcesOf(req.params.id))
  /** 쓰는 곳과 인용: 이 개념을 쓰는 프로젝트마다, 개념노트의 출처를 그 프로젝트 bib도 갖고 있는지 */
  app.get<{ Params: { id: string } }>('/api/concepts/:id/usage', replies(C.ConceptUsage), async (req): Promise<C.ConceptUsage> => ({ uses: conceptUsage(registry, req.params.id, sourcesOf(req.params.id).sources) }))
  // 잠금 · 사용자 확인은 노트 문서 머리말 경로(PATCH /api/researches/_library/docs/head, 명세 70)가 맡는다
  /** 지식 종류: 프로젝트 공통지식 표시를 켜고 끈다 (명세 165). 본문은 그대로라 「확인함」이 풀리지 않는다. 화면의 사용자만 바꾸고 에이전트는 concept_edit로 제안한다 */
  app.put<{ Params: { id: string } }>('/api/concepts/:id/scope', replies(C.ConceptMd), async (req): Promise<C.ConceptMd> => {
    if (!fromScreen(req)) throw new WorkbenchError(403, t('지식 종류는 사용자가 화면에서 바꿉니다. 에이전트는 concept_edit로 제안합니다', 'Only the user changes the kind of knowledge, on the screen. An agent proposes it with concept_edit'))
    const { shared, baseHash } = parseBody(C.ConceptScopeBody, req.body)
    const out = setConceptScope(registry.libraryPath, req.params.id, shared, baseHash)
    ctx.conceptIndex()?.invalidate()
    return out
  })
  /** 제목 바꾸기 (명세 58, 머리줄 제목). 도구줄 이름 고치기는 docs/head가 같은 일을 한다: 옛 제목은 별칭으로 남긴다. 다른 노트가 이미 쓰는 이름이면 바꾸지 않는다 */
  app.post<{ Params: { id: string } }>('/api/concepts/:id/title', replies(C.ConceptMd), async (req): Promise<C.ConceptMd> => {
    const { title, baseHash, aliases } = parseBody(C.ConceptTitleBody, req.body)
    assertConceptTitleFree(index().resolve(title), req.params.id, title)
    const was = readConceptMd(registry.libraryPath, req.params.id).meta.title
    const out = setConceptTitle(registry.libraryPath, req.params.id, title, baseHash, aliases)
    const at = { kind: 'concept' as const, id: req.params.id }
    followNote(registry.libraryPath, { from: at, to: at, was, title: out.meta.title })
    ctx.conceptIndex()?.invalidate()
    return out
  })
  /** 메모: 본문 밖의 옛 메모 파일(concepts/<id>.memo.md) 읽기. 안전 검사(scripts/safety/check-repo.mjs)가 저장 · 복원 비교에 쓴다 */
  app.get<{ Params: { id: string } }>('/api/concepts/:id/memo', replies(C.ConceptMemo), async (req): Promise<C.ConceptMemo> => readConceptMemo(registry.libraryPath, req.params.id))
}

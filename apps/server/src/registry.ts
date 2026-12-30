import fs from 'node:fs'
import path from 'node:path'
import { isLatexSafePath } from './fsutil.js'
import { libraryRecordsRoot } from './libraryRecordsDir.js'
import { describeTex, findRepoPreambles, listLibraryPreambles } from './library.js'
import { Workbench, WorkbenchError } from './workbench.js'
import { t as tl } from './i18n.js'
import { PROJECT_COLORS, PROJECT_KIND_NAME_MAX, PROJECT_KINDS_MAX, type ProjectChatStart, type ProjectKind, type ProjectKindBody, type ProjectKindRow, type ProjectState, type RemovedProject, type ResearchListItem } from '@rw/core/contract/research'
export { type AppConfig, type Inspection, MAX_TAGS, MAX_TAG_LENGTH, normalizeTags, PROJECT_KINDS, PROJECT_STATES, LEGACY_WORK_TAG, MAX_FIELD_LENGTH, type ProjectProfile } from './registryConfig.js'
import { type Inspection, MAX_TAGS, normalizeTags, PROJECT_KINDS, PROJECT_STATES, LEGACY_WORK_TAG, MAX_FIELD_LENGTH, type RegisteredResearch, REMOVED_KEEP, type ProjectKindsSaved, type ProjectProfile, slug, uniqueId } from './registryConfig.js'
import { isColor, kindNameOf, RegistrySettings } from './registrySettings.js'

export type { ProjectKind, ProjectState, ResearchListItem } from '@rw/core/contract/research'
export function profileOf(r: RegisteredResearch): ProjectProfile {
  const tags = r.tags ?? []
  const fresh = Array.isArray(r.fields)
  const work = r.kind === 'work' || (!fresh && tags.includes(LEGACY_WORK_TAG))
  const fields = fresh ? r.fields! : tags.filter((t) => t !== LEGACY_WORK_TAG)
  return { kind: work ? 'work' : 'research', ...(r.kindName && { kindName: r.kindName }), fields, state: PROJECT_STATES.includes(r.state as ProjectState) ? r.state! : 'active', rail: r.rail === true, ...(isColor(r.color) && { color: r.color }) }
}

/** 예전 태그 하나 목록 모양 (구글 동기화 · 검색이 아직 쓴다): 업무면 "업무"를 앞에, 그 뒤에 분야 */
const legacyTags = (p: ProjectProfile) => [...(p.kind === 'work' ? [LEGACY_WORK_TAG] : []), ...p.fields.filter((f) => f !== LEGACY_WORK_TAG)]

export class Registry extends RegistrySettings {
  private readonly workbenches = new Map<string, Workbench>()
  private shared: Workbench | undefined

  /** 파일에서 설정을 다시 읽는다 (GitHub에서 받은 설정으로 바뀌었을 때, backup.ts) */
  reload(): void {
    this.config = this.load()
    this.workbenches.clear()
  }

  list(): ResearchListItem[] {
    return this.config.researches.map((r) => {
      const { id, path: p } = r
      const profile = profileOf(r)
      const shown = profile.kindName ?? this.config.projectKinds?.names?.[profile.kind]
      const base = { id, path: p, ...profile, ...(shown && { kindName: shown }), ...(r.chat && { chat: r.chat }), tags: legacyTags(profile) }
      try {
        return { ...base, title: this.get(id).readResearch().title, available: true }
      } catch (e) {
        return { ...base, title: path.basename(p), available: false, problem: (e as Error).message }
      }
    })
  }

  /** 예전 태그 하나 목록으로 고칠 때 (구글에서 되살리기): "업무"는 성격, 나머지는 분야로 나눠 새 키로 쓴다 */
  setTags(id: string, raw: unknown): ResearchListItem {
    const tags = normalizeTags(raw, MAX_FIELD_LENGTH)
    if (!tags) throw new WorkbenchError(400, tl(`태그는 ${MAX_TAGS}개까지, 하나에 ${MAX_FIELD_LENGTH}자까지`, `Up to ${MAX_TAGS} tags, ${MAX_FIELD_LENGTH} characters each`))
    return this.setProfile(id, { kind: tags.includes(LEGACY_WORK_TAG) ? 'work' : 'research', fields: tags.filter((t) => t !== LEGACY_WORK_TAG) })
  }

  /** 다른 컴퓨터와 나누는 모양: 성격 · 분야 · 진행 상태 · 띠 · 색과 마지막으로 고친 때 (없으면 고친 적 없음) */
  sharedProfile(id: string): { profile: ProjectProfile; profileAt?: string } | null {
    const entry = this.config.researches.find((r) => r.id === id)
    return entry ? { profile: profileOf(entry), ...(entry.profileAt && { profileAt: entry.profileAt }) } : null
  }

  /**
   * 성격 · 분야 · 진행 상태 · 띠에 보이기 · 색 중 받은 것만 바꾼다. 고치면 새 키로 쓰고 예전 tags는 뺀다.
   * at: 고친 때 (기본 지금). 다른 컴퓨터에서 받은 것을 적을 때는 그 컴퓨터가 고친 때를 그대로 적는다
   */
  setProfile(id: string, patch: { kind?: unknown; kindName?: unknown; chat?: ProjectChatStart | null; fields?: unknown; state?: unknown; rail?: unknown; color?: unknown }, at = new Date().toISOString()): ResearchListItem {
    const entry = this.config.researches.find((r) => r.id === id)
    if (!entry) throw new WorkbenchError(404, tl(`등록되지 않은 프로젝트: ${id}`, `Project not registered: ${id}`))
    const next = { ...profileOf(entry) }
    if (patch.kind !== undefined) {
      if (!PROJECT_KINDS.includes(patch.kind as ProjectKind)) throw new WorkbenchError(400, tl('성격은 research(연구) · work(업무) 중 하나', 'kind must be research or work'))
      next.kind = patch.kind as ProjectKind
      delete next.kindName // 유형만 보내면 처음 둘 가운데 하나로 (옛 화면 · 에이전트의 제안)
    }
    if (patch.kindName !== undefined) {
      delete next.kindName
      if (patch.kindName !== null) next.kindName = this.newKindName(patch.kindName)
    }
    if (patch.chat !== undefined) {
      if (patch.chat && Object.keys(patch.chat).length) entry.chat = patch.chat
      else delete entry.chat
      // 새 대화의 시작 값은 이 컴퓨터만의 것이라, 이것만 바꾸면 고친 때(컴퓨터 사이 맞추기)를 적지 않는다
      if (Object.keys(patch).length === 1) { this.save(); return this.list().find((r) => r.id === id)! }
    }
    if (patch.fields !== undefined) {
      const fields = normalizeTags(patch.fields, MAX_FIELD_LENGTH)
      if (!fields) throw new WorkbenchError(400, tl(`분야는 ${MAX_TAGS}개까지, 하나에 ${MAX_FIELD_LENGTH}자까지`, `Up to ${MAX_TAGS} fields, ${MAX_FIELD_LENGTH} characters each`))
      next.fields = fields
    }
    if (patch.state !== undefined) {
      if (!PROJECT_STATES.includes(patch.state as ProjectState)) throw new WorkbenchError(400, tl('진행 상태는 active(진행) · paused(멈춤) · done(완료) 중 하나', 'state must be active, paused or done'))
      next.state = patch.state as ProjectState
    }
    if (patch.rail !== undefined) {
      if (typeof patch.rail !== 'boolean') throw new WorkbenchError(400, tl('rail은 true · false', 'rail must be true or false'))
      next.rail = patch.rail
    }
    if (patch.color !== undefined) {
      if (patch.color !== null && !isColor(patch.color)) throw new WorkbenchError(400, tl(`색은 ${PROJECT_COLORS.join(' · ')} 중 하나이거나 null(자동)`, `color must be one of ${PROJECT_COLORS.join(', ')} or null (auto)`))
      if (patch.color === null) delete next.color
      else next.color = patch.color
    }
    delete entry.tags
    entry.kind = next.kind
    if (next.kindName) entry.kindName = next.kindName
    else delete entry.kindName
    entry.fields = next.fields
    if (next.state === 'active') delete entry.state
    else entry.state = next.state
    if (next.rail) entry.rail = true
    else delete entry.rail
    if (next.color) entry.color = next.color
    else delete entry.color
    entry.profileAt = at
    this.save()
    return this.list().find((r) => r.id === id)!
  }

  /** 더한 유형의 이름으로 쓸 수 있는 값. 처음 둘의 id나 고친 이름과 같으면 받지 않는다 */
  private newKindName(raw: unknown): string {
    const name = kindNameOf(raw)
    if (!name) throw new WorkbenchError(400, tl(`유형 이름은 1–${PROJECT_KIND_NAME_MAX}자`, `A type name has 1 to ${PROJECT_KIND_NAME_MAX} characters`))
    const names = this.config.projectKinds?.names
    const taken = [...PROJECT_KINDS, names?.research ?? '연구', names?.work ?? '업무', ...(names?.research ? [] : ['Research']), ...(names?.work ? [] : ['Work'])]
    if (taken.some((x) => x.toLowerCase() === name.toLowerCase())) throw new WorkbenchError(409, tl(`이미 있는 유형입니다: ${name}`, `This type already exists: ${name}`))
    return name
  }

  /** 다른 컴퓨터가 쓰는 유형 이름을 이 컴퓨터에서도 쓸 수 있나 (이 컴퓨터가 처음 둘을 그 이름으로 고쳤으면 아니다) */
  kindNameFree(name: string): boolean { try { this.newKindName(name); return true } catch { return false } }

  /** 유형 목록 (명세 171): 처음 둘, 더한 것(이름을 적어 둔 것과 프로젝트가 쓰는 것) */
  kinds(): ProjectKindRow[] {
    const saved = this.config.projectKinds, rows = this.config.researches.map(profileOf)
    const extra = [...new Set([...(saved?.extra ?? []), ...rows.flatMap((p) => p.kindName ?? [])])]
    return [
      ...PROJECT_KINDS.map((id) => ({ id, ...(saved?.names?.[id] && { name: saved.names[id] }), used: rows.filter((p) => !p.kindName && p.kind === id).length })),
      ...extra.map((name) => ({ id: name, name, used: rows.filter((p) => p.kindName === name).length })),
    ]
  }

  /** 유형을 더하거나 이름을 고치거나 지운다. 이름을 고치면 그 유형인 프로젝트가 모두 따라 바뀐다 */
  editKinds(b: ProjectKindBody): ProjectKindRow[] {
    const saved = this.config.projectKinds ?? {}, extra = this.kinds().slice(PROJECT_KINDS.length).map((k) => k.id)
    const put = (names: ProjectKindsSaved['names'], list: string[]) => {
      if (Object.keys(names ?? {}).length || list.length) this.config.projectKinds = { ...(names && Object.keys(names).length && { names }), ...(list.length && { extra: list }) }
      else delete this.config.projectKinds
      this.save()
      return this.kinds()
    }
    const same = (a: string, c: string) => a.toLowerCase() === c.toLowerCase()
    const clash = (name: string, but?: string) => { if (extra.some((x) => x !== but && same(x, name))) throw new WorkbenchError(409, tl(`이미 있는 유형입니다: ${name}`, `This type already exists: ${name}`)) }
    if (b.op === 'add') {
      const name = this.newKindName(b.name)
      clash(name)
      if (extra.length >= PROJECT_KINDS_MAX) throw new WorkbenchError(400, tl(`유형은 ${PROJECT_KINDS_MAX}개까지 더합니다`, `Up to ${PROJECT_KINDS_MAX} types can be added`))
      return put(saved.names, [...extra, name])
    }
    const builtin = PROJECT_KINDS.find((k) => k === b.id)
    if (!builtin && !extra.includes(b.id)) throw new WorkbenchError(404, tl(`없는 유형: ${b.id}`, `No such type: ${b.id}`))
    if (b.op === 'remove') {
      if (builtin) throw new WorkbenchError(400, tl('처음부터 있는 유형은 지우지 않습니다. 이름은 고칠 수 있습니다', 'The built-in types cannot be deleted, only renamed'))
      if (this.config.researches.some((r) => r.kindName === b.id)) throw new WorkbenchError(409, tl('프로젝트가 쓰는 유형은 지우지 않습니다', 'A type in use cannot be deleted'))
      return put(saved.names, extra.filter((x) => x !== b.id))
    }
    if (builtin) {
      const { [builtin]: _, ...others } = saved.names ?? {}
      const back = builtin === 'research' ? ['연구', 'Research'] : ['업무', 'Work']
      const typed = b.name.replace(/\s+/g, ' ').trim()
      if (back.includes(typed)) return put(others, extra) // 처음 이름으로 되돌림
      // 자기 자신의 옛 이름은 겹침으로 보지 않는다
      const kept = this.config.projectKinds
      this.config.projectKinds = { ...saved, names: others }
      let name: string
      try { name = this.newKindName(typed); clash(name) } finally { if (kept) this.config.projectKinds = kept; else delete this.config.projectKinds }
      return put({ ...others, [builtin]: name }, extra)
    }
    const name = this.newKindName(b.name)
    clash(name, b.id)
    const at = new Date().toISOString()
    for (const r of this.config.researches) if (r.kindName === b.id) { r.kindName = name; r.profileAt = at }
    return put(saved.names, extra.map((x) => (x === b.id ? name : x)))
  }

  /** 이 프로젝트의 새 대화가 시작하는 값 (명세 171). 정하지 않았거나 등록하지 않았으면 undefined */
  chatStart(id: string): ProjectChatStart | undefined { return this.config.researches.find((r) => r.id === id)?.chat }

  /** 프로젝트 순서 (홈 카드를 끌어 바꾼다, 왼쪽 띠도 이 순서). ids에 없는 프로젝트는 원래 순서대로 뒤에 */
  setOrder(ids: unknown): ResearchListItem[] {
    if (!Array.isArray(ids) || ids.some((x) => typeof x !== 'string')) throw new WorkbenchError(400, tl('ids는 프로젝트 id 목록', 'ids must be a list of project ids'))
    const rank = new Map((ids as string[]).map((x, i) => [x, i]))
    const at = (id: string) => rank.get(id) ?? Number.MAX_SAFE_INTEGER
    this.config.researches = this.config.researches.map((r, i) => ({ r, i })).sort((a, b) => at(a.r.id) - at(b.r.id) || a.i - b.i).map((x) => x.r)
    this.save()
    return this.list()
  }

  get(id: string): Workbench {
    const entry = this.config.researches.find((r) => r.id === id)
    if (!entry) throw new WorkbenchError(404, tl(`등록되지 않은 프로젝트: ${id}`, `Project not registered: ${id}`))
    let wb = this.workbenches.get(id)
    if (!wb) {
      const root = path.join(entry.path, 'workbench')
      if (!fs.existsSync(root)) throw new WorkbenchError(404, tl(`workbench 폴더가 없음: ${root}`, `No workbench folder: ${root}`))
      wb = new Workbench(root, { shared: () => this.library() })
      this.workbenches.set(id, wb)
    }
    return wb
  }

  /** 지식 라이브러리를 작업 저장소처럼 본 것 (명세 123 차례 6): 개념노트의 블록과, 그 블록을 검증한 작업. 라이브러리가 없으면 undefined */
  library(): Workbench | undefined {
    const lib = this.libraryPath
    if (!lib) return undefined
    if (this.shared?.repo !== lib) this.shared = new Workbench(libraryRecordsRoot(lib), { concepts: { lib, skipDirs: () => this.researchPaths() }, code: () => this.config.researches.find((r) => r.id === this.libraryCode)?.path })
    return this.shared
  }
  /** 라이브러리와 짝인 저장소: 여러 연구가 함께 쓰는 검증 코드를 둔다. 등록한 프로젝트 가운데 사용자가 고른다 */
  get libraryCode(): string | undefined {
    const id = this.config.libraryCode
    return id && this.ids().includes(id) ? id : undefined
  }
  setLibraryCode(id: string | null): void {
    if (id !== null) this.get(id)
    if (id === null) delete this.config.libraryCode
    else this.config.libraryCode = id
    this.save()
  }

  ids(): string[] { return this.config.researches.map((r) => r.id) }
  /** 프로젝트 폴더: 라이브러리 안에 있어도 개념노트로 읽지 않는다 (명세 86) */
  researchPaths(): string[] { return this.config.researches.map((r) => r.path) }

  inspect(input: string): Inspection {
    const errors: string[] = []
    const warnings: string[] = []
    const abs = path.resolve(input)
    const exists = path.isAbsolute(input) && fs.existsSync(abs)
    if (!path.isAbsolute(input)) errors.push(tl('절대 경로가 필요합니다.', 'An absolute path is required.'))
    else if (!exists) errors.push(tl('폴더가 없습니다.', 'The folder does not exist.'))
    const real = exists ? fs.realpathSync(abs) : abs
    const isDirectory = exists && fs.statSync(real).isDirectory()
    if (exists && !isDirectory) errors.push(tl('폴더가 아니라 파일입니다.', 'This is a file, not a folder.'))
    const isGitRepo = isDirectory && fs.existsSync(path.join(real, '.git'))
    const hasWorkbench = isDirectory && fs.existsSync(path.join(real, 'workbench'))
    const alreadyRegistered = this.config.researches.find((r) => r.path === real)?.id ?? null
    if (alreadyRegistered) errors.push(tl(`이미 등록된 연구입니다 (${alreadyRegistered}).`, `This project is already registered (${alreadyRegistered}).`))
    if (isDirectory && !isGitRepo) warnings.push(tl('git 저장소가 아닙니다. 변경 이력이 남지 않습니다.', 'Not a git repository. No change history will be kept.'))
    if (!isLatexSafePath(real)) warnings.push(tl('경로에 공백이나 특수문자가 있어 지금은 컴파일할 수 없습니다.', 'The path has spaces or special characters, so compiling is not possible for now.'))
    const repoPreambles = isDirectory ? findRepoPreambles(real) : []
    const repoPreambleDetails = Object.fromEntries(repoPreambles.map((f) => [f, describeTex(fs.readFileSync(path.join(real, f), 'utf8'))]))
    return { path: real, exists, isDirectory, isGitRepo, hasWorkbench, repoPreambles, repoPreambleDetails, alreadyRegistered, suggestedTitle: path.basename(real), warnings, errors }
  }

  /**
   * 등록. workbench/가 없으면 createWorkbench가 true일 때만 만든다(사용자가 화면에서 확인한 경우).
   * 저장소의 다른 파일은 건드리지 않는다.
   */
  register(input: string, opts: { createWorkbench?: boolean; title?: string; question?: string; kind?: unknown; fields?: unknown; tags?: string[]; libraryPreambles?: string[]; repoPreambles?: string[] } = {}): ResearchListItem {
    const ins = this.inspect(input)
    if (ins.errors.length) throw new WorkbenchError(400, ins.errors.join(' '))
    const wbRoot = path.join(ins.path, 'workbench')
    if (!ins.hasWorkbench) {
      if (!opts.createWorkbench) throw new WorkbenchError(409, tl('workbench/ 폴더가 없습니다. 만들려면 확인이 필요합니다.', 'There is no workbench/ folder. Creating it needs confirmation.'))
      Workbench.scaffold(wbRoot, { title: opts.title?.trim() || ins.suggestedTitle, question: opts.question, preamble: this.preambleChoice(ins, opts) })
    }
    const id = uniqueId(slug(ins.suggestedTitle), new Set(this.ids()))
    // 성격 · 분야를 새 키로. 예전 화면이 보내는 tags도 받는다("업무"는 성격, 나머지는 분야)
    const tags = normalizeTags(opts.tags ?? [], MAX_FIELD_LENGTH)
    if (!tags) throw new WorkbenchError(400, tl(`태그는 ${MAX_TAGS}개까지, 하나에 ${MAX_FIELD_LENGTH}자까지`, `Up to ${MAX_TAGS} tags, ${MAX_FIELD_LENGTH} characters each`))
    const fields = opts.fields === undefined ? tags.filter((t) => t !== LEGACY_WORK_TAG) : normalizeTags(opts.fields, MAX_FIELD_LENGTH)
    if (!fields) throw new WorkbenchError(400, tl(`분야는 ${MAX_TAGS}개까지, 하나에 ${MAX_FIELD_LENGTH}자까지`, `Up to ${MAX_TAGS} fields, ${MAX_FIELD_LENGTH} characters each`))
    const kind = opts.kind === undefined ? (tags.includes(LEGACY_WORK_TAG) ? 'work' : 'research') : opts.kind
    if (!PROJECT_KINDS.includes(kind as ProjectKind)) throw new WorkbenchError(400, tl('성격은 research(연구) · work(업무) 중 하나', 'kind must be research or work'))
    this.config.researches.push({ id, path: ins.path, kind: kind as ProjectKind, fields })
    this.dropRemoved(ins.path)
    this.save()
    return this.list().find((r) => r.id === id)!
  }

  /** 등록 창에서 고른 서식을 \\input 경로로 바꾼다. 아무것도 고르지 않았으면 기본 서식 */
  private preambleChoice(ins: Inspection, opts: { libraryPreambles?: string[]; repoPreambles?: string[] }) {
    const libNames = opts.libraryPreambles ?? []
    const repoFiles = opts.repoPreambles ?? []
    if (libNames.length === 0 && repoFiles.length === 0) return undefined
    const lib = listLibraryPreambles(this.libraryPath)
    for (const n of libNames) if (!lib.some((p) => p.name === n)) throw new WorkbenchError(400, tl(`라이브러리에 없는 서식: ${n}`, `Template not in the library: ${n}`))
    for (const f of repoFiles) if (!ins.repoPreambles.includes(f)) throw new WorkbenchError(400, tl(`저장소에서 쓸 수 없는 서식 파일: ${f}`, `Template file not usable from the repository: ${f}`))
    const chosen = lib.filter((p) => libNames.includes(p.name))
    return {
      first: chosen.filter((p) => p.place === 'first').map((p) => p.file),
      repo: repoFiles.map((f) => `../${f}`),
      last: chosen.filter((p) => p.place === 'last').map((p) => p.file),
    }
  }

  /**
   * 목록에서만 뺀다. 저장소의 파일은 지우지 않는다. 뺀 줄(설정 · 자리 · 제목)은 이 컴퓨터의 설정(removedResearches)에
   * 최근 REMOVED_KEEP개까지 남아, 앱을 다시 켠 뒤에도 restore로 그 자리에 되돌린다 (12/2)
   */
  unregister(id: string): void {
    const at = this.config.researches.findIndex((r) => r.id === id)
    if (at < 0) throw new WorkbenchError(404, tl(`등록되지 않은 프로젝트: ${id}`, `Project not registered: ${id}`))
    const entry = this.config.researches[at]!
    const title = this.list().find((r) => r.id === id)?.title ?? path.basename(entry.path)
    const kept = (this.config.removedResearches ?? []).filter((x) => x.entry.id !== id && x.entry.path !== entry.path)
    this.config.removedResearches = [{ entry, at, title, removedAt: new Date().toISOString() }, ...kept].slice(0, REMOVED_KEEP)
    this.config.researches = this.config.researches.filter((r) => r.id !== id)
    this.workbenches.delete(id)
    this.save()
  }

  /** 만들다 만 프로젝트를 목록에서 흔적 없이 뺀다 (「최근에 목록에서 뺀 프로젝트」에도 남기지 않는다) */
  forget(at: string): void {
    const real = fs.existsSync(at) ? fs.realpathSync(at) : at
    if (!this.config.researches.some((r) => r.path === real)) return
    this.config.researches = this.config.researches.filter((r) => r.path !== real)
    this.workbenches.clear()
    this.save()
  }

  /** 최근에 목록에서 뺀 프로젝트 (새것부터). 등록 창의 「최근에 목록에서 뺀 프로젝트」 */
  removed(): RemovedProject[] {
    return (this.config.removedResearches ?? []).map((x) => ({ id: x.entry.id, path: x.entry.path, title: x.title, removedAt: x.removedAt, missing: !fs.existsSync(path.join(x.entry.path, 'workbench')) }))
  }

  /**
   * 목록에서 뺀 프로젝트를 설정(성격 · 분야 · 색 · 순서)째 되돌린다 (알림 · 등록 창의 「되돌리기」).
   * 폴더가 없으면 줄을 남긴 채 까닭을 알린다(외장 디스크를 다시 꽂으면 된다). 그 사이 같은 id를 다른 폴더가 쓰면 새 id로 되돌린다
   */
  restore(id: string): ResearchListItem {
    const list = this.config.removedResearches ?? []
    const got = list.find((x) => x.entry.id === id)
    if (!got) throw new WorkbenchError(404, tl('되돌릴 프로젝트가 없습니다. 「프로젝트 등록」으로 그 폴더를 다시 등록하세요', 'Nothing to restore. Register the folder again with Register project'))
    if (this.config.researches.some((r) => r.path === got.entry.path)) {
      this.dropRemoved(got.entry.path)
      throw new WorkbenchError(409, tl('이미 목록에 있습니다', 'Already in the list'))
    }
    const wb = path.join(got.entry.path, 'workbench')
    if (!fs.existsSync(wb)) throw new WorkbenchError(409, tl(`폴더를 찾을 수 없어 되돌리지 못했습니다: ${wb}. 폴더를 옮겼으면 「프로젝트 등록」으로 새 자리를 등록하세요`, `Could not restore: the folder is missing (${wb}). If you moved it, register the new place with Register project`))
    const entry = this.ids().includes(id) ? { ...got.entry, id: uniqueId(id, new Set(this.ids())) } : got.entry
    this.config.removedResearches = list.filter((x) => x !== got)
    if (!this.config.removedResearches.length) delete this.config.removedResearches
    this.config.researches.splice(Math.min(got.at, this.config.researches.length), 0, entry)
    this.save()
    return this.list().find((r) => r.id === entry.id)!
  }

  /** 같은 폴더를 다시 등록하면 뺀 줄을 지운다 (저장은 부르는 쪽이) */
  private dropRemoved(folder: string): void {
    const left = (this.config.removedResearches ?? []).filter((x) => x.entry.path !== folder && realOr(x.entry.path) !== folder)
    if (left.length) this.config.removedResearches = left
    else delete this.config.removedResearches
  }
}

const realOr = (p: string) => { try { return fs.realpathSync(p) } catch { return p } }

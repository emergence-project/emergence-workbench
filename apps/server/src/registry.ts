import fs from 'node:fs'
import path from 'node:path'
import { identityOf } from './meSync.js'
import { BUILTIN_TEMPLATES, DEFAULT_TEMPLATE_ID, newTemplateId, normalizeAuthors, normalizePeople, normalizeTemplate, normalizeTemplates, normalizeUi, normalizeAgentSettings, agentSettingsAtInstall, normalizeSyncSettings, normalizePluginStates, withInstallDefaults, type PluginStates, type AgentSettings, type SyncSettings, type Author, type LatexTemplate, type Person, type UiSettings } from '@rw/core'
import { isLatexSafePath } from './fsutil.js'
import { readYaml, writeYaml } from './yamlFile.js'
import { describeTex, findRepoPreambles, listLibraryPreambles } from './library.js'
import type { Engine } from './latex.js'
import { Workbench, WorkbenchError } from './workbench.js'
import { t as tl } from './i18n.js'
import { PROJECT_COLORS, type ProjectColor, type ProjectKind, type ProjectState, type RemovedProject, type ResearchListItem } from '@rw/core/contract/research'
export { type AppConfig, type Inspection, MAX_TAGS, MAX_TAG_LENGTH, normalizeTags, PROJECT_KINDS, PROJECT_STATES, LEGACY_WORK_TAG, MAX_FIELD_LENGTH, type ProjectProfile } from './registryConfig.js'
import { CONFIG_HEADER, CONFIG_KEYS, type AppConfig, type Inspection, MAX_TAGS, normalizeTags, PROJECT_KINDS, PROJECT_STATES, LEGACY_WORK_TAG, MAX_FIELD_LENGTH, type RegisteredResearch, type RemovedResearch, REMOVED_KEEP, type ProjectProfile, slug, tutorialOf, uniqueId, withLanguage } from './registryConfig.js'

export type { ProjectKind, ProjectState, ResearchListItem } from '@rw/core/contract/research'
export function profileOf(r: RegisteredResearch): ProjectProfile {
  const tags = r.tags ?? []
  const fresh = Array.isArray(r.fields)
  const work = r.kind === 'work' || (!fresh && tags.includes(LEGACY_WORK_TAG))
  const fields = fresh ? r.fields! : tags.filter((t) => t !== LEGACY_WORK_TAG)
  return { kind: work ? 'work' : 'research', fields, state: PROJECT_STATES.includes(r.state as ProjectState) ? r.state! : 'active', rail: r.rail === true, ...(isColor(r.color) && { color: r.color }) }
}

const isColor = (v: unknown): v is ProjectColor => PROJECT_COLORS.includes(v as ProjectColor)
/** 예전 태그 하나 목록 모양 (구글 동기화 · 검색이 아직 쓴다): 업무면 "업무"를 앞에, 그 뒤에 분야 */
const legacyTags = (p: ProjectProfile) => [...(p.kind === 'work' ? [LEGACY_WORK_TAG] : []), ...p.fields.filter((f) => f !== LEGACY_WORK_TAG)]

const ENGINES: Engine[] = ['xelatex', 'lualatex', 'pdflatex']

/** 기본 서식 id: 있는 것만. 없으면 PRL, 그것도 없으면 첫 서식 */
function defaultOf(list: LatexTemplate[], id: unknown): string {
  if (typeof id === 'string' && list.some((t) => t.id === id)) return id
  return list.some((t) => t.id === DEFAULT_TEMPLATE_ID) ? DEFAULT_TEMPLATE_ID : (list[0] ?? BUILTIN_TEMPLATES[0]!).id
}

type TutorialSaved = NonNullable<AppConfig['tutorial']>

export class Registry {
  private readonly file: string
  private config: AppConfig
  private readonly workbenches = new Map<string, Workbench>()
  private readonly saveListeners: (() => void)[] = []

  constructor(readonly configDir: string) {
    this.file = path.join(configDir, 'config.yaml')
    this.config = this.load()
  }

  get engine(): Engine { return this.config.engine }

  /** 라이브러리 폴더. 설정에 없거나 폴더가 없거나 LaTeX 경로로 쓸 수 없으면 undefined */
  get libraryPath(): string | undefined {
    const p = this.config.library
    if (!p || !fs.existsSync(p)) return undefined
    const real = fs.realpathSync(p)
    return isLatexSafePath(real) ? real : undefined
  }

  /** 설정에 적힌 라이브러리 경로 그대로 (없어진 폴더도). 처음 켠 때인지 볼 때 (starter.ts) */
  get librarySet(): string | undefined { return this.config.library }

  setLibrary(p: string): void {
    if (!path.isAbsolute(p) || !fs.existsSync(p) || !fs.statSync(p).isDirectory()) throw new WorkbenchError(400, tl('라이브러리 폴더가 없습니다.', 'The library folder does not exist.'))
    if (!isLatexSafePath(fs.realpathSync(p))) throw new WorkbenchError(400, tl('라이브러리 경로에 공백이나 특수문자가 있어 쓸 수 없습니다.', 'The library path has spaces or special characters, so it cannot be used.'))
    this.config.library = fs.realpathSync(p)
    this.save()
  }

  /** Obsidian vault (읽기만). 설정(config.yaml `study:`)에 없거나 폴더가 없으면 undefined */
  get studyPath(): string | undefined {
    const p = this.config.study
    return p && fs.existsSync(p) ? p : undefined
  }

  /** Topic Review 폴더 (읽기만). 설정(config.yaml `reviews:`)에 없거나 폴더가 없으면 undefined */
  get reviewsPath(): string | undefined {
    const p = this.config.reviews
    return p && fs.existsSync(p) ? p : undefined
  }

  setReviews(p: string): void {
    if (!path.isAbsolute(p) || !fs.existsSync(p)) throw new WorkbenchError(400, tl('Topic Review 폴더가 없습니다.', 'The Topic Review folder does not exist.'))
    this.config.reviews = p
    this.save()
  }

  get gitIdentity(): { name: string; email: string } | undefined { return this.config.gitIdentity }
  setGitIdentity(id: { name: string; email: string }): void {
    this.config.gitIdentity = id
    this.config.meAt = new Date().toISOString()
    this.save()
  }
  get meAt(): string | undefined { return this.config.meAt }
  get peopleAt(): string | undefined { return this.config.peopleAt }
  /** 다른 컴퓨터의 내 정보 · 네트워킹 사람 목록을 그대로 적는다 (meSync.ts). 고친 때는 그쪽 것 */
  adoptMe(me: { authors?: Author[]; gitIdentity?: { name: string; email: string }; meAt?: string; people?: Person[]; peopleAt?: string }): void {
    Object.assign(this.config, me.authors && { authors: normalizeAuthors(me.authors) }, me.gitIdentity && { gitIdentity: me.gitIdentity }, me.meAt && { meAt: me.meAt }, me.people && { people: normalizePeople(me.people) }, me.peopleAt && { peopleAt: me.peopleAt })
    this.save()
  }

  /** 논문 PDF 폴더 중 지금 있는 것. 하나도 적지 않았으면 기본 폴더 (11/20 피드백 22:33) */
  get pdfFolders(): string[] { return this.config.pdfFolders?.length ? this.config.pdfFolders.filter((p) => fs.existsSync(p)) : this.defaultPdfFolder(true) }
  /** 설정에 적힌 PDF 폴더 전부 (없어진 폴더도: 설정 화면에서 "찾을 수 없음"으로 보인다). 없으면 기본 폴더 */
  get pdfFoldersSet(): string[] { return this.config.pdfFolders?.length ? this.config.pdfFolders : this.defaultPdfFolder(false) }
  get pdfFoldersSetByUser(): boolean { return !!this.config.pdfFolders?.length }
  /** 기본 PDF 폴더: 라이브러리 안의 pdfs (라이브러리 .gitignore가 이미 뺀다, 모든 컴퓨터에 있다). make면 없을 때 만든다 */
  defaultPdfFolder(make: boolean): string[] {
    const dir = this.libraryPath && path.join(this.libraryPath, 'pdfs')
    try { if (dir && make) fs.mkdirSync(dir, { recursive: true }); return dir ? [dir] : [] } catch { return [] }
  }

  setPdfFolders(list: unknown): string[] {
    if (!Array.isArray(list) || list.some((p) => typeof p !== 'string')) throw new WorkbenchError(400, tl('PDF 폴더 목록이 아닙니다.', 'Not a list of PDF folders.'))
    const out: string[] = []
    for (const raw of list as string[]) {
      const p = raw.trim()
      if (!p) continue
      if (!path.isAbsolute(p)) throw new WorkbenchError(400, tl(`절대 경로가 아닙니다: ${p}`, `Not an absolute path: ${p}`))
      if (!fs.existsSync(p) || !fs.statSync(p).isDirectory()) throw new WorkbenchError(400, tl(`폴더가 없습니다: ${p}`, `Folder does not exist: ${p}`))
      if (!out.includes(p)) out.push(p)
    }
    if (out.length) this.config.pdfFolders = out
    else delete this.config.pdfFolders
    this.save()
    return out
  }

  setStudy(p: string): void {
    if (!path.isAbsolute(p) || !fs.existsSync(p)) throw new WorkbenchError(400, tl('Study 폴더가 없습니다.', 'The Study folder does not exist.'))
    this.config.study = p
    this.save()
  }

  get ui(): UiSettings { return this.config.ui }

  /** 바꾼 항목만 받아 합친다. 고를 수 없는 값은 무시한다 */
  setUi(patch: unknown): UiSettings {
    this.config.ui = normalizeUi(patch, this.config.ui)
    this.save()
    return this.config.ui
  }

  get agents(): AgentSettings { return this.config.agents }

  /** 바꾼 항목만 받아 합친다. 고를 수 없는 값은 무시한다 */
  setAgents(patch: unknown): AgentSettings {
    this.config.agents = normalizeAgentSettings(patch, this.config.agents)
    this.save()
    return this.config.agents
  }

  get sync(): Partial<SyncSettings> { return this.config.sync }

  /** 바꾼 칸만 받아 합친다. 고를 수 없는 값은 무시한다 */
  setSync(patch: unknown): Partial<SyncSettings> {
    this.config.sync = normalizeSyncSettings(patch, this.config.sync)
    this.save()
    return this.config.sync
  }

  /** 설정 › 기능의 설치 상태(저장은 routes/plugins.ts가 계산). 표식 firstRun이 없는 옛 설치는 적지 않은 실험이 켜짐 (12/2, 단체방 · 토론은 group-room) */
  get plugins(): PluginStates { return withInstallDefaults(this.pluginsSaved, this.newInstall) }
  /** 설정 파일에 적힌 것만 (「언제 바꿨나」와, 바꾼 줄만 더해 저장할 때) */
  get pluginsSaved(): PluginStates { return this.config.plugins ?? {} }
  get newInstall(): boolean { return !!this.config.firstRun } // 12/2부터 처음 켠 설치 (실험이 처음에 꺼져 있다)
  /** 시작하기의 진행 (12/2, tutorial.ts가 읽고 쓴다). 빈 것을 주면 지운다 */
  get tutorial(): TutorialSaved { return this.config.tutorial ?? {} }
  setTutorial(next: TutorialSaved): void { if (Object.keys(next).length) this.config.tutorial = next; else delete this.config.tutorial; this.save() }
  setPlugins(states: PluginStates): PluginStates {
    this.config.plugins = normalizePluginStates(states)
    if (!Object.keys(this.config.plugins).length) delete this.config.plugins
    this.save()
    return this.plugins
  }

  /** 설정 › 고급 › 「여러 기기로 쓰기」에서 켜고 끈 값 (12/2). 적은 적이 없으면 undefined: 기본은 multiDevice.ts가 정한다 */
  get multiDeviceSaved(): boolean | undefined { return this.config.multiDevice }
  setMultiDevice(on: boolean): void {
    this.config.multiDevice = on
    this.save()
  }

  /** 설정 › 기기 관리 「닿으면 서버 화면으로 열기」 (1단계, 11/30): 이 컴퓨터의 역할이라 컴퓨터마다. 끄면 키를 지운다 */
  get openServer(): boolean { return this.config.openServer === true }
  setOpenServer(on: boolean): boolean {
    if (on) this.config.openServer = true
    else delete this.config.openServer
    this.save()
    return this.openServer
  }

  /** 설정 › 앱 기본정보 「작업 폴더」 (12/1): 적힌 그대로 (없어진 폴더도). 쓸 수 있는지는 workFolder.ts가 볼 때마다 판정한다. 빈 글이면 지운다 */
  get workFolder(): string | undefined { return this.config.workFolder }
  setWorkFolder(dir: string): void {
    if (dir) this.config.workFolder = dir
    else delete this.config.workFolder
    this.save()
  }

  get personalRepo(): string | undefined { return this.config.personalRepo }
  /** 개인 저장소 주소 (계정 › 시작 준비). 빈 글이면 지운다. 앱을 다시 시작할 때 받는다(server.ts) */
  setPersonalRepo(remote: string): void {
    const r = remote.trim()
    if (r) this.config.personalRepo = r
    else delete this.config.personalRepo
    this.save()
  }

  get latexTemplates(): LatexTemplate[] { return this.config.latexTemplates }
  get latexDefault(): string { return this.config.latexDefault }
  get authors(): Author[] { return this.config.authors }

  template(id: string): LatexTemplate {
    const t = this.config.latexTemplates.find((x) => x.id === id)
    if (!t) throw new WorkbenchError(404, tl(`없는 LaTeX 서식: ${id}`, `No such LaTeX template: ${id}`))
    return t
  }

  /** 서식 하나의 바꾼 항목만 합친다 */
  setTemplate(id: string, patch: unknown): LatexTemplate {
    const next = normalizeTemplate(patch, this.template(id))
    this.config.latexTemplates = this.config.latexTemplates.map((t) => (t.id === id ? next : t))
    this.save()
    return next
  }

  /** 새 서식: from(없으면 기본 서식)을 복사해 이름만 바꾼다 */
  addTemplate(name: unknown, from?: unknown): LatexTemplate {
    const src = this.template(typeof from === 'string' ? from : this.config.latexDefault)
    const title = typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : tl(`${src.name} 사본`, `${src.name} copy`)
    const t = normalizeTemplate({ ...src, name: title }, { ...src, id: newTemplateId(title, this.config.latexTemplates.map((x) => x.id)) })
    this.config.latexTemplates = [...this.config.latexTemplates, t]
    this.save()
    return t
  }

  /** 서식을 지운다. 하나는 남긴다. 기본 서식을 지우면 첫 서식이 기본이 된다 */
  removeTemplate(id: string): void {
    this.template(id)
    if (this.config.latexTemplates.length <= 1) throw new WorkbenchError(400, tl('서식은 하나 이상 있어야 합니다.', 'At least one template is required.'))
    this.config.latexTemplates = this.config.latexTemplates.filter((t) => t.id !== id)
    if (this.config.latexDefault === id) this.config.latexDefault = this.config.latexTemplates[0]!.id
    this.save()
  }

  setDefaultTemplate(id: unknown): void {
    this.template(String(id))
    this.config.latexDefault = String(id)
    this.save()
  }

  /** 구글에서 되살릴 때: 목록 전체 */
  restoreTemplates(list: unknown, def: unknown): void {
    if (!Array.isArray(list)) return
    this.config.latexTemplates = normalizeTemplates(list)
    this.config.latexDefault = defaultOf(this.config.latexTemplates, def)
    this.save()
  }

  get people(): Person[] { return this.config.people }

  /** 네트워킹에 더한 사람 목록 전체를 바꾼다 */
  setPeople(list: unknown): Person[] {
    if (!Array.isArray(list)) throw new WorkbenchError(400, tl('사람 목록이 아닙니다.', 'Not a list of people.'))
    Object.assign(this.config, { people: normalizePeople(list), peopleAt: new Date().toISOString() })
    this.save()
    return this.config.people
  }

  /** 목록 전체를 바꾼다 (순서가 곧 저자 순서) */
  setAuthors(list: unknown): Author[] {
    if (!Array.isArray(list)) throw new WorkbenchError(400, tl('저자 목록이 아닙니다.', 'Not a list of authors.'))
    this.config.authors = normalizeAuthors(list)
    this.config.meAt = new Date().toISOString()
    this.save()
    return this.config.authors
  }

  private load(): AppConfig {
    const raw = readYaml(this.file) ?? {}
    const engine = ENGINES.includes(raw.engine) ? raw.engine : 'xelatex'
    const library = typeof raw.library === 'string' ? raw.library : undefined
    const study = typeof raw.study === 'string' ? raw.study : undefined
    const reviews = typeof raw.reviews === 'string' ? raw.reviews : undefined
    const personalRepo = typeof raw.personalRepo === 'string' && raw.personalRepo.trim() ? raw.personalRepo : undefined
    const gitIdentity = identityOf(raw.gitIdentity)
    const [meAt, peopleAt] = [raw.meAt, raw.peopleAt].map((v: unknown) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : undefined))
    const pdfFolders = Array.isArray(raw.pdfFolders) ? raw.pdfFolders.filter((p: unknown): p is string => typeof p === 'string' && path.isAbsolute(p)) : []
    const researches: RegisteredResearch[] = Array.isArray(raw.researches) ? raw.researches.filter(isEntry).map(entryOf) : []
    const removedResearches = removedOf(raw.removedResearches)
    const firstRun: string | undefined = typeof raw.firstRun === 'string' && Number.isFinite(Date.parse(raw.firstRun)) ? raw.firstRun : undefined
    // 예전 설정의 latex:(서식 하나)는 PRL 서식으로 옮긴다
    const latexTemplates = normalizeTemplates(raw.latexTemplates, raw.latex, raw.latexBuiltins)
    const latexBuiltins = BUILTIN_TEMPLATES.map((t) => t.id)
    return { engine, library, ...(study && { study }), ...(reviews && { reviews }), ...(pdfFolders.length && { pdfFolders }), ...(personalRepo && { personalRepo }), ...(gitIdentity && { gitIdentity }), ...(removedResearches.length && { removedResearches }), ...(meAt && { meAt }), ...(peopleAt && { peopleAt }), researches, ui: normalizeUi(withLanguage(raw.ui, researches.length > 0, !!firstRun)), agents: agentSettingsAtInstall(raw.agents, !!firstRun), sync: normalizeSyncSettings(raw.sync), ...pluginsOf(raw.plugins), ...(raw.openServer === true && { openServer: true }), ...(typeof raw.multiDevice === 'boolean' && { multiDevice: raw.multiDevice }), ...(typeof raw.workFolder === 'string' && path.isAbsolute(raw.workFolder) && { workFolder: raw.workFolder }), ...(firstRun && { firstRun }), ...tutorialOf(raw.tutorial), latexTemplates, latexDefault: defaultOf(latexTemplates, raw.latexDefault), latexBuiltins, authors: normalizeAuthors(raw.authors, []), people: normalizePeople(raw.people) }
  }

  private save(): void {
    writeYaml(this.file, { ...this.unknownKeys(), ...this.config }, { header: CONFIG_HEADER })
    for (const f of this.saveListeners) f()
  }

  /**
   * 파일에 있지만 이 앱이 모르는 맨 위 키 (다른 맥의 새 버전이 더한 설정, 손으로 적은 키).
   * 설정을 저장할 때 함께 써서 잃지 않는다 (10/10: personalRepo가 저장할 때마다 사라지던 것과 같은 종류)
   */
  private unknownKeys(): Record<string, unknown> {
    let raw: unknown
    try { raw = readYaml(this.file) } catch { return {} }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    return Object.fromEntries(Object.entries(raw).filter(([k]) => !CONFIG_KEYS.has(k)))
  }

  /** 파일에서 설정을 다시 읽는다 (GitHub에서 받은 설정으로 바뀌었을 때, backup.ts) */
  reload(): void {
    this.config = this.load()
    this.workbenches.clear()
  }

  /** 설정이 바뀔 때마다 부른다 (구글 동기화가 저절로 올릴 때) */
  onSave(f: () => void): void { this.saveListeners.push(f) }

  list(): ResearchListItem[] {
    return this.config.researches.map((r) => {
      const { id, path: p } = r
      const profile = profileOf(r)
      const base = { id, path: p, ...profile, tags: legacyTags(profile) }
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
  setProfile(id: string, patch: { kind?: unknown; fields?: unknown; state?: unknown; rail?: unknown; color?: unknown }, at = new Date().toISOString()): ResearchListItem {
    const entry = this.config.researches.find((r) => r.id === id)
    if (!entry) throw new WorkbenchError(404, tl(`등록되지 않은 프로젝트: ${id}`, `Project not registered: ${id}`))
    const next = { ...profileOf(entry) }
    if (patch.kind !== undefined) {
      if (!PROJECT_KINDS.includes(patch.kind as ProjectKind)) throw new WorkbenchError(400, tl('성격은 research(연구) · work(업무) 중 하나', 'kind must be research or work'))
      next.kind = patch.kind as ProjectKind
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
      wb = new Workbench(root)
      this.workbenches.set(id, wb)
    }
    return wb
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
    if (isDirectory && !hasWorkbench) warnings.push(tl('workbench/ 폴더가 없습니다. 만들지 확인한 뒤에만 새로 만듭니다.', 'There is no workbench/ folder. It is created only after you confirm.'))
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
const isEntry = (r: unknown): r is RegisteredResearch => !!r && typeof (r as { id?: unknown }).id === 'string' && typeof (r as { path?: unknown }).path === 'string'

/** 설정 파일의 등록 줄 하나. 읽은 키를 그대로 둔다: 예전 tags · kind: work도 고칠 때까지 그 모양으로 남는다 */
function entryOf(r: RegisteredResearch): RegisteredResearch {
  const tags = normalizeTags(r.tags, MAX_FIELD_LENGTH) ?? []
  const fields = Array.isArray(r.fields) ? normalizeTags(r.fields, MAX_FIELD_LENGTH) ?? [] : undefined
  return {
    id: r.id, path: r.path,
    ...((r.kind === 'work' || r.kind === 'research') && { kind: r.kind }),
    ...(fields && { fields }),
    ...(PROJECT_STATES.includes(r.state as ProjectState) && r.state !== 'active' && { state: r.state }),
    ...(r.rail === true && { rail: true }),
    ...(isColor(r.color) && { color: r.color }),
    ...(tags.length && { tags }),
    ...(typeof r.profileAt === 'string' && Number.isFinite(Date.parse(r.profileAt)) && { profileAt: r.profileAt }),
  }
}

/** 설정 파일의 뺀 줄 목록 (removedResearches). 모양이 틀린 줄은 버린다 */
function removedOf(raw: unknown): RemovedResearch[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((r: unknown): RemovedResearch[] => {
    if (!r || typeof r !== 'object' || !('entry' in r) || !isEntry(r.entry) || !('removedAt' in r) || typeof r.removedAt !== 'string') return []
    const at = 'at' in r && typeof r.at === 'number' && Number.isInteger(r.at) && r.at >= 0 ? r.at : Number.MAX_SAFE_INTEGER
    const title = 'title' in r && typeof r.title === 'string' && r.title ? r.title : path.basename(r.entry.path)
    return [{ entry: entryOf(r.entry), at, title, removedAt: r.removedAt }]
  }).slice(0, REMOVED_KEEP)
}

function pluginsOf(raw: unknown): { plugins?: PluginStates } {
  const plugins = normalizePluginStates(raw)
  return Object.keys(plugins).length ? { plugins } : {}
}

/** 앱 설정 파일(config.yaml)을 읽고 쓰는 것과 프로젝트가 아닌 설정 (registry.ts에서 나눔): 라이브러리 · 폴더 · 화면 · 에이전트 · 동기화 · 기능 · PDF 서식 · 저자 · 사람. 프로젝트 등록과 목록은 registry.ts에 있다 */
import fs from 'node:fs'
import path from 'node:path'
import { noteSettings } from './appActivity.js'
import { identityOf } from './meSync.js'
import { BUILTIN_TEMPLATES, charCount, DEFAULT_TEMPLATE_ID, newTemplateId, normalizeAuthors, normalizePeople, normalizeTemplate, normalizeTemplates, normalizeUi, normalizeAgentSettings, agentSettingsAtInstall, normalizeSyncSettings, normalizePluginStates, withInstallDefaults, type PluginStates, type AgentSettings, type SyncSettings, type Author, type LatexTemplate, type Person, type UiSettings } from '@rw/core'
import { readYaml, writeYaml } from './yamlFile.js'
import type { Engine } from './latex.js'
import { WorkbenchError } from './workbench.js'
import { t as tl } from './i18n.js'
import { normalizeEnvFolders, type EnvFolders } from './envFolderParts.js'
import { normalizeEnvNets, type EnvNets } from './envNet.js'
import { PROJECT_COLORS, PROJECT_KIND_NAME_MAX, PROJECT_KINDS_MAX, ProjectChatStart, type ProjectColor, type ProjectState } from '@rw/core/contract/research'
import { CONFIG_HEADER, CONFIG_KEYS, type AppConfig, normalizeTags, PROJECT_STATES, MAX_FIELD_LENGTH, type ProjectKindsSaved, type RegisteredResearch, type RemovedResearch, REMOVED_KEEP, tutorialOf, withLanguage } from './registryConfig.js'

export const isColor = (v: unknown): v is ProjectColor => PROJECT_COLORS.includes(v as ProjectColor)

const ENGINES: Engine[] = ['xelatex', 'lualatex', 'pdflatex']

/** 기본 서식 id: 있는 것만. 없으면 PRL, 그것도 없으면 첫 서식 */
function defaultOf(list: LatexTemplate[], id: unknown): string {
  if (typeof id === 'string' && list.some((t) => t.id === id)) return id
  return list.some((t) => t.id === DEFAULT_TEMPLATE_ID) ? DEFAULT_TEMPLATE_ID : (list[0] ?? BUILTIN_TEMPLATES[0]!).id
}

type TutorialSaved = NonNullable<AppConfig['tutorial']>

export abstract class RegistrySettings {
  private readonly file: string
  protected config: AppConfig
  private readonly saveListeners: (() => void)[] = []
  /** 마지막으로 읽거나 저장한 설정: 저장할 때 견주어 바뀐 칸을 앱 이력에 적는다 (appActivity.ts) */
  private saved: string

  constructor(readonly configDir: string) {
    this.file = path.join(configDir, 'config.yaml')
    this.config = this.load()
    this.saved = JSON.stringify(this.config)
  }

  get engine(): Engine { return this.config.engine }

  /** 라이브러리 폴더. 설정에 없거나 폴더가 없으면 undefined. LaTeX가 읽지 못하는 경로(공백 등)는 PDF를 만들 때만 알린다 (routes/library.ts) */
  get libraryPath(): string | undefined {
    const p = this.config.library
    if (!p || !fs.existsSync(p)) return undefined
    return fs.realpathSync(p)
  }

  /** 설정에 적힌 라이브러리 경로 그대로 (없어진 폴더도). 처음 켠 때인지 볼 때 (starter.ts) */
  get librarySet(): string | undefined { return this.config.library }

  setLibrary(p: string): void {
    if (!path.isAbsolute(p) || !fs.existsSync(p) || !fs.statSync(p).isDirectory()) throw new WorkbenchError(400, tl('라이브러리 폴더가 없습니다.', 'The library folder does not exist.'))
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
    // 이미 적힌 폴더는 지금 없어도 둔다: 클라우드의 연결이 끊긴 사이에 다른 폴더를 고쳐도 빠지지 않게 (명세 172)
    const out: string[] = [], had = this.config.pdfFolders ?? []
    for (const raw of list as string[]) {
      const p = raw.trim()
      if (!p) continue
      if (!path.isAbsolute(p)) throw new WorkbenchError(400, tl(`절대 경로가 아닙니다: ${p}`, `Not an absolute path: ${p}`))
      if (!(had.includes(p) && !fs.existsSync(p)) && !fs.statSync(p, { throwIfNoEntry: false })?.isDirectory()) throw new WorkbenchError(400, tl(`폴더가 없습니다: ${p}`, `Folder does not exist: ${p}`))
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

  /** 라이브러리를 맞추는 방식 (config.yaml `librarySync:`, 명세 91). 이 컴퓨터만의 값이다 */
  get librarySync(): 'github' | 'folder' | 'off' { return this.config.librarySync ?? 'github' }
  /** 설정 › 라이브러리의 「노트와 기록」 (명세 172): off = 이 컴퓨터만. 동기화 폴더(folder)로는 여기서 바꾸지 않는다 */
  setLibrarySync(v: 'github' | 'off'): void {
    if (v === 'off') this.config.librarySync = v
    else delete this.config.librarySync
    this.save()
  }

  /** 설정 › 고급 › 「여러 기기로 쓰기」에서 켜고 끈 값 (12/2). 적은 적이 없으면 undefined: 기본은 multiDevice.ts가 정한다 */
  get multiDeviceSaved(): boolean | undefined { return this.config.multiDevice }
  setMultiDevice(on: boolean): void {
    this.config.multiDevice = on
    this.save()
  }

  /** 「전원에 연결되어 있으면 잠자지 않기」 (12/29). 처음에는 켬. 켜면 키를 지운다 */
  get keepAwake(): boolean { return this.config.keepAwake !== false }
  setKeepAwake(on: boolean): void {
    if (on) delete this.config.keepAwake
    else this.config.keepAwake = false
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

  /** 환경마다 사용자가 더한 폴더 (명세 138): 적힌 그대로. 지금 쓸 수 있는지는 envFolders.ts가 볼 때마다 판정한다 */
  get envFolders(): EnvFolders { return this.config.envFolders ?? {} }
  setEnvFolders(v: EnvFolders): void {
    this.config.envFolders = normalizeEnvFolders(v)
    this.save()
  }
  /** 환경마다 정한 네트워크 (명세 138 PR 2) */
  get envNets(): EnvNets { return this.config.envNets ?? {} }
  setEnvNets(v: EnvNets): void {
    this.config.envNets = normalizeEnvNets(v)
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
    if (!t) throw new WorkbenchError(404, tl(`없는 PDF 서식: ${id}`, `No such PDF template: ${id}`))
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

  protected load(): AppConfig {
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
    return { engine, library, ...((raw.librarySync === 'folder' || raw.librarySync === 'off') && { librarySync: raw.librarySync }), ...(typeof raw.libraryCode === 'string' && { libraryCode: raw.libraryCode }), ...(study && { study }), ...(reviews && { reviews }), ...(pdfFolders.length && { pdfFolders }), ...(personalRepo && { personalRepo }), ...(gitIdentity && { gitIdentity }), ...(removedResearches.length && { removedResearches }), ...(meAt && { meAt }), ...(peopleAt && { peopleAt }), researches, ui: normalizeUi(withLanguage(raw.ui, researches.length > 0, !!firstRun)), agents: agentSettingsAtInstall(raw.agents, !!firstRun), sync: normalizeSyncSettings(raw.sync), ...pluginsOf(raw.plugins), ...(raw.openServer === true && { openServer: true }), ...(typeof raw.multiDevice === 'boolean' && { multiDevice: raw.multiDevice }), ...(raw.keepAwake === false && { keepAwake: false }), ...(typeof raw.workFolder === 'string' && path.isAbsolute(raw.workFolder) && { workFolder: raw.workFolder }), ...(raw.envFolders !== undefined && { envFolders: normalizeEnvFolders(raw.envFolders) }), ...(kindsOf(raw.projectKinds) && { projectKinds: kindsOf(raw.projectKinds)! }), ...(raw.envNets !== undefined && { envNets: normalizeEnvNets(raw.envNets) }), ...(firstRun && { firstRun }), ...tutorialOf(raw.tutorial), latexTemplates, latexDefault: defaultOf(latexTemplates, raw.latexDefault), latexBuiltins, authors: normalizeAuthors(raw.authors, []), people: normalizePeople(raw.people) }
  }

  protected save(): void {
    writeYaml(this.file, { ...this.unknownKeys(), ...this.config }, { header: CONFIG_HEADER })
    const now = JSON.stringify(this.config)
    if (now !== this.saved) noteSettings(JSON.parse(this.saved), JSON.parse(now))
    this.saved = now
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

  /** 설정이 바뀔 때마다 부른다 (구글 동기화가 저절로 올릴 때) */
  onSave(f: () => void): void { this.saveListeners.push(f) }
}

const isEntry = (r: unknown): r is RegisteredResearch => !!r && typeof (r as { id?: unknown }).id === 'string' && typeof (r as { path?: unknown }).path === 'string'

/** 유형 이름: 한 줄로 다듬고, 비었거나 길면 undefined */
export const kindNameOf = (v: unknown): string | undefined => {
  const name = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''
  return name && charCount(name) <= PROJECT_KIND_NAME_MAX ? name : undefined
}
function kindsOf(raw: unknown): ProjectKindsSaved | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const names: unknown = Reflect.get(raw, 'names'), extra: unknown = Reflect.get(raw, 'extra')
  const at = (k: string) => (names && typeof names === 'object' ? kindNameOf(Reflect.get(names, k)) : undefined)
  const research = at('research'), work = at('work')
  const list = Array.isArray(extra) ? [...new Set(extra.flatMap((x) => kindNameOf(x) ?? []))].slice(0, PROJECT_KINDS_MAX) : []
  if (!research && !work && !list.length) return undefined
  return { ...((research || work) && { names: { ...(research && { research }), ...(work && { work }) } }), ...(list.length && { extra: list }) }
}

/** 설정 파일의 등록 줄 하나. 읽은 키를 그대로 둔다: 예전 tags · kind: work도 고칠 때까지 그 모양으로 남는다 */
function entryOf(r: RegisteredResearch): RegisteredResearch {
  const tags = normalizeTags(r.tags, MAX_FIELD_LENGTH) ?? []
  const fields = Array.isArray(r.fields) ? normalizeTags(r.fields, MAX_FIELD_LENGTH) ?? [] : undefined
  return {
    id: r.id, path: r.path,
    ...((r.kind === 'work' || r.kind === 'research') && { kind: r.kind }),
    ...(kindNameOf(r.kindName) && { kindName: kindNameOf(r.kindName)! }),
    ...(ProjectChatStart.safeParse(r.chat).success && r.chat && { chat: r.chat }),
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

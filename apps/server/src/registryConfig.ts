/** 앱 설정의 모양 · 태그와 프로젝트 성격 값 · 이름 만들기 (registry.ts에서 나눔) */
import fs from 'node:fs'
import path from 'node:path'
import { writeYaml } from './yamlFile.js'
import type { AgentSettings, SyncSettings, Author, LatexTemplate, Person, PluginStates, UiSettings } from '@rw/core'
import type { TexDefinitions } from './library.js'
import type { Engine } from './latex.js'
import type { EnvFolders } from './envFolderParts.js'
import type { EnvNets } from './envNet.js'
import { PROJECT_FIELD_NAME_MAX, PROJECT_FIELDS_MAX, type ProjectChatStart, type ProjectColor, type ProjectKind, type ProjectState } from '@rw/core/contract/research'
import { TutorialSaved } from '@rw/core/contract/tutorial'

/**
 * 이 컴퓨터에만 있는 앱 설정 (~/.config/research-workspace/config.yaml).
 * 연구 저장소 경로는 기기마다 다르므로 git 저장소가 아니라 여기에 둔다.
 */
/** load()가 읽어 AppConfig로 옮기는 키. latex는 예전 서식 하나(latexTemplates로 옮김). 이 밖의 키는 저장할 때 그대로 둔다 */
export const CONFIG_KEYS = new Set(['engine', 'library', 'study', 'reviews', 'pdfFolders', 'personalRepo', 'researches', 'ui', 'latexTemplates', 'latexDefault', 'latexBuiltins', 'authors', 'people', 'latex', 'agents', 'sync', 'gitIdentity', 'meAt', 'peopleAt', 'plugins', 'openServer', 'workFolder', 'removedResearches', 'firstRun', 'multiDevice', 'keepAwake', 'tutorial', 'librarySync', 'libraryCode', 'envFolders', 'envNets', 'projectKinds'])

export interface AppConfig {
  engine: Engine
  /** 공유 라이브러리 폴더. 없으면 라이브러리 서식을 쓰지 않는다 */
  library?: string
  /** 라이브러리를 여러 컴퓨터에서 맞추는 방식 (명세 91). 'folder'면 iCloud Drive 같은 동기화 폴더가 맞추고 앱은 라이브러리를 GitHub로 올리거나 받지 않는다. 없으면 github */
  librarySync?: 'folder' | 'off'
  /** 라이브러리와 짝인 저장소(등록한 프로젝트의 id): 여러 연구가 함께 쓰는 검증 코드를 둔다 (명세 123) */
  libraryCode?: string
  /** Obsidian vault 폴더 (읽기만, 지식 화면). 없으면 보이지 않는다 */
  study?: string
  /** Topic Review 폴더 (읽기만, 지식 화면). 없으면 보이지 않는다 */
  reviews?: string
  /** 논문 PDF 폴더 (여러 개, iCloud·Google Drive 폴더 가능). 논문 라이브러리가 <bib 키>.pdf를 여기서 찾는다 */
  pdfFolders?: string[]
  /** 개인 저장소 주소 (personalRepo.ts가 이 파일에서 바로 읽는다). 저장할 때 잃지 않도록 함께 둔다 */
  personalRepo?: string
  /** 계정 › 커밋 이름: 앱이 하는 커밋에만 쓴다 (git.ts setAppIdentity, 11/19). 없으면 git 전체 설정 */
  gitIdentity?: { name: string; email: string }
  /** 내 정보(저자 · 커밋 이름)를 마지막으로 고친 때. 컴퓨터 사이에 더 늦게 고친 쪽을 따른다 (meSync.ts, 11/20) */
  meAt?: string
  researches: RegisteredResearch[]
  /** 최근에 목록에서 뺀 프로젝트 (12/2): 등록 줄 전체와 그 자리(at). 새것부터 REMOVED_KEEP개까지. 앱을 다시 켜도 되돌리기가 되게 */
  removedResearches?: RemovedResearch[]
  /** 설정 화면의 화면 설정 (테마, 글자 크기, 편집기 글꼴 등) */
  ui: UiSettings
  /** 설정 › 에이전트 (지시를 맥의 Claude가 언제 하는지) */
  agents: AgentSettings
  /** 설정 › 동기화에서 바꾼 칸 (10/19). 없는 칸은 앱을 켤 때 정한 값 */
  sync: Partial<SyncSettings>
  /** 설정 › 기능에서 설치 · 제거한 내장 플러그인 (11/27, 컴퓨터마다). 없는 id는 이름표의 기본값 */
  plugins?: PluginStates
  /**
   * 새 설치 표식 (12/2 공개 배포 준비): 이 컴퓨터에서 앱을 처음 켜 설정 파일을 만든 때(markFirstRun). 있으면 실험 기능(흐름 · 에이전트 제안 · 단체방 · 토론)이 처음에 꺼져 있다.
   * 없으면 그 전부터 쓰던 설치라 적지 않은 실험을 켜진 것으로 본다(@rw/core withInstallDefaults)
   */
  firstRun?: string
  /** 시작하기의 진행 (12/2 공개 배포 준비 PR C, tutorial.ts): 마침 · 건너뜀, 고른 프로젝트 · 노트, ③을 시작한 때. 없으면 아직 시작하지 않음 */
  tutorial?: TutorialSaved
  /**
   * 설정 › 고급 › 「여러 기기로 쓰기」 (12/2 공개 배포 준비): 사용자가 켜고 끈 값. 없으면 새 설치(firstRun)는 끔, 옛 설치는 켬.
   * 서버를 정해 두었거나 폰에서 보기가 켜져 있으면 이 값과 상관없이 켜져 있다 (multiDevice.ts)
   */
  multiDevice?: boolean
  /** 설정 › 여러 기기로 쓰기 「전원에 연결되어 있으면 잠자지 않기」 (12/29, keepAwake.ts). 끈 때만 적는다. 없으면 켬 */
  keepAwake?: false
  /** 유형 목록 (명세 171): names = 처음 둘의 고친 이름, extra = 더한 유형의 이름. 없으면 처음 둘 그대로 */
  projectKinds?: ProjectKindsSaved
  /** 설정 › 기기 관리 「닿으면 서버 화면으로 열기」 (1단계, 11/30, 이 컴퓨터의 역할). 없으면 끔 */
  openServer?: true
  /** 설정 › 앱 기본정보 「작업 폴더」 (12/1, 이슈 #880): 이 컴퓨터에서 앱 코드를 고치는 개발용 checkout. 앱 폴더(서버가 도는 clone)와 따로 두면 중앙 대화 · 앱 터미널이 여기서 시작한다 (workFolder.ts). 없으면 앱 폴더 */
  workFolder?: string
  /** 환경마다 사용자가 더한 폴더 (명세 138, envFolders.ts). 경로는 컴퓨터마다 달라 서버와 맞추지 않는다 */
  envFolders?: EnvFolders
  /** 환경마다 정한 네트워크 (명세 138, envNet.ts). 없으면 「모든 사이트」 */
  envNets?: EnvNets
  /** PDF 서식 모음 (article·PRL·beamer …). 서식마다 문서 종류 줄, 공통 줄, 패키지 */
  latexTemplates: LatexTemplate[]
  /** 내보낼 때 쓰는 서식의 id */
  latexDefault: string
  /** 이 설정이 이미 본 기본 서식 id. 새 기본 서식(예: PRB)을 예전 설정에 한 번만 더하는 데 쓴다 */
  latexBuiltins: string[]
  /** 저자와 소속. 내보낼 때 \author·\affiliation 줄로 넣는다 */
  authors: Author[]
  /** 네트워킹에 따로 더한 사람 (저자와 소속에 있는 사람은 저절로 들어간다). peopleAt은 마지막으로 고친 때: 컴퓨터 사이에 더 늦게 고친 쪽을 따른다 (meSync.ts, 11/20) */
  people: Person[]; peopleAt?: string
}

/** 목록에서 뺀 줄 하나: 뺄 때의 등록 줄 · 목록 자리 · 제목 · 뺀 때 */
export interface RemovedResearch { entry: RegisteredResearch; at: number; title: string; removedAt: string }
/** 기억하는 뺀 줄 수. 넘으면 오래된 것부터 버린다 */
export const REMOVED_KEEP = 10

export interface Inspection {
  path: string
  exists: boolean
  isDirectory: boolean
  isGitRepo: boolean
  hasWorkbench: boolean
  /** 저장소 안에서 찾은, 함께 쓸 만한 서식 파일 (저장소 기준 경로) */
  repoPreambles: string[]
  /** 저장소 서식마다 그 안에서 정의하는 기호와 환경 */
  repoPreambleDetails: Record<string, TexDefinitions>
  alreadyRegistered: string | null
  suggestedTitle: string
  /** 등록은 되지만 알아 둘 점 */
  warnings: string[]
  /** 등록할 수 없는 이유 */
  errors: string[]
}

/**
 * 프로젝트 태그 이름 규칙 (예전 tags와 분야가 함께 쓴다). 연구 저장소의 파일이 아니라 이 컴퓨터의 설정에만 둔다.
 */
export const MAX_TAGS = PROJECT_FIELDS_MAX
export const MAX_TAG_LENGTH = 20
export function normalizeTags(raw: unknown, maxLength = MAX_TAG_LENGTH): string[] | null {
  if (!Array.isArray(raw)) return null
  const out: string[] = []
  for (const t of raw) {
    if (typeof t !== 'string') return null
    const tag = t.replace(/\s+/g, ' ').trim().replace(/^#/, '')
    if (!tag) continue
    if (tag.length > maxLength) return null
    if (!out.includes(tag)) out.push(tag)
  }
  return out.length > MAX_TAGS ? null : out
}

/**
 * 프로젝트 성격 · 분야 · 진행 상태 (10/5 시안 "프로젝트 성격 · 분야", 홈 거르기).
 * - 성격(kind): 연구 research · 업무 work 중 하나. 업무 프로젝트만 노트 성격 "설계"를 고른다.
 * - 분야(fields): 개념노트 분류에서 고른 이름 여러 개 (사람의 주 연구 분야와 같은 목록). 보이기만 하고 거르지 않는다.
 * - 진행 상태(state): 진행 active(기본) · 멈춤 paused · 완료 done.
 * - 띠에 보이기(rail: true): 왼쪽 띠는 진행 중인 프로젝트만 보이고, 이것을 켜면 멈춤 · 완료여도 보인다 (10/10 12:59).
 * 예전 설정은 그대로 읽는다: tags의 "업무"(또는 더 예전의 kind: work)는 성격 업무, 나머지 태그는 분야.
 * 앱에서 고칠 때만 새 키(kind · fields · state)로 쓰고 tags를 뺀다.
 */
export const PROJECT_KINDS: ProjectKind[] = ['research', 'work']
export const PROJECT_STATES: ProjectState[] = ['active', 'paused', 'done']
/** 예전 태그 하나로 섞어 쓰던 때 성격 업무를 뜻하던 태그 */
export const LEGACY_WORK_TAG = '업무'
/** 분야 이름은 개념노트 분류 이름이라 태그보다 길 수 있다 */
export const MAX_FIELD_LENGTH = PROJECT_FIELD_NAME_MAX

/** profileAt: 성격 · 분야 · 진행 상태 · 띠 · 색을 마지막으로 고친 때(ISO). 컴퓨터 사이에서 더 늦게 고친 쪽을 따른다 (profileSync.ts) */
export interface RegisteredResearch { id: string; path: string; kind?: unknown; /** 사용자가 더한 유형의 이름 (명세 171). 옛 앱은 이 칸을 모르고 kind만 읽는다 */ kindName?: string; /** 이 프로젝트의 새 대화가 시작하는 값. 이 컴퓨터만 */ chat?: ProjectChatStart; fields?: string[]; state?: ProjectState; rail?: boolean; color?: string; tags?: string[]; profileAt?: string }

export interface ProjectKindsSaved { names?: Partial<Record<ProjectKind, string>>; extra?: string[] }

export interface ProjectProfile { kind: ProjectKind; kindName?: string; fields: string[]; state: ProjectState; rail: boolean; color?: ProjectColor }

/** 설정 한 줄에서 성격 · 분야 · 진행 상태를 읽는다 (예전 tags · kind: work 포함) */

export function slug(name: string): string {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return s || 'research'
}

export function uniqueId(base: string, taken: Set<string>): string {
  let id = base
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`
  return id
}

/**
 * Settings saved before the language option existed came from the Korean-only app:
 * keep those installs Korean. An older install without projects follows the browser.
 * A new install (firstRun mark) follows the system language (12/12 user decision 「시스템 언어 따르기」;
 * from 12/2 to 12/12 it started in English). It saves `system`, so adding a project later does not turn it Korean.
 * A language the user saved always wins.
 */
export function withLanguage(ui: unknown, existing: boolean, newInstall = false): unknown {
  const obj = ui && typeof ui === 'object' ? ui : undefined
  if (obj && 'language' in obj) return ui
  const language = newInstall ? 'system' : existing ? 'ko' : undefined
  return language ? { ...obj, language } : ui
}

/** config.yaml `tutorial:` 읽기: 모양이 맞지 않으면 없는 것으로 (손으로 고친 값 때문에 앱이 서지 않게) */
export function tutorialOf(raw: unknown): { tutorial?: TutorialSaved } {
  const r = TutorialSaved.safeParse(raw)
  return r.success && Object.keys(r.data).length ? { tutorial: r.data } : {}
}

export const CONFIG_HEADER = '# research-workspace 앱 설정 — 이 컴퓨터에만 해당한다.\n'

/**
 * 새 설치 표식을 적는다 (12/2 공개 배포 준비): 이 컴퓨터에 설정 파일도 에이전트 대화 폴더도 없으면(앱을 처음 켬) firstRun과 시작 권한의 표식(agents.start, 12/26: 격리되면 맡기기 · 아니면 묻기)만 적은 설정 파일을 만든다.
 * 하나라도 있으면 그 전부터 쓰던 설치라 아무것도 쓰지 않는다(실험 기능이 지금처럼 켜져 있다). 실사용 서버가 켤 때 한 번 부른다(server.ts, 예제 모드는 빼고). 만들었으면 true
 */
export function markFirstRun(configDir: string, now = new Date()): boolean {
  if (fs.existsSync(path.join(configDir, 'config.yaml')) || fs.existsSync(path.join(configDir, 'agent-chats'))) return false
  fs.mkdirSync(configDir, { recursive: true })
  writeYaml(path.join(configDir, 'config.yaml'), { firstRun: now.toISOString(), agents: { start: 'isolation' } }, { header: CONFIG_HEADER })
  return true
}

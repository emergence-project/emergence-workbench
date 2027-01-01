/**
 * 내장 플러그인의 이름표와 설치 상태 (2026-11-27 사용자 결정 "실험 기능을 플러그인으로 설치 · 제거, 컴퓨터마다").
 *
 * 플러그인 코드는 앱에 함께 들어 있고, 「제거」는 등록을 건너뛰는 것이다(파일 · 브랜치를 지우지 않는다).
 * 이름표는 서버와 화면이 함께 읽도록 여기(core)에 두고, 기능마다 `plugins/<id>/`에 모은다.
 * 등록부는 서버 `apps/server/src/plugins/index.ts`와 화면 `apps/web/src/plugins/index.ts` 둘이고, 본체는 그 둘만 부른다.
 * 설치 상태는 이 컴퓨터의 앱 설정(config.yaml)의 `plugins:`에 `{ <id>: { installed, at } }`로 적는다.
 *
 * 화면의 말은 「켜기 · 끄기」다(2026-11-28 사용자 결정: 플러그인이 모두 앱에 들어 있어 실제로 하는 일이 끄기). 코드와 설정 파일의 이름 `installed`는 그대로 둔다.
 * 이름표는 코드를 돌리지 않고 읽는 자료다: 설정 › 기능의 상세 화면을 이름표만으로 그린다(널리 쓰는 플러그인 규약을 따름, 같은 날 결정).
 */

/** 단계: 실험 · 베타 · 안정. 화면에는 태그로만 보인다(안정은 태그 없음). 날짜를 두지 않고, 사용자가 말로 판단하면 여기 `stage`를 고친다 (2026-11-29 사용자 결정) */
export const PLUGIN_STAGES = ['experiment', 'beta', 'stable'] as const
export type PluginStage = (typeof PLUGIN_STAGES)[number]

export interface PluginText { ko: string; en: string }

/** 플러그인이 나타나는 자리 (.agents/design/design-system.md 6절 「확장의 자리」) */
export const PLUGIN_PLACES = ['sidebar-row', 'rail-pane', 'block-bar', 'info-section', 'toolbar-action', 'turns'] as const
export type PluginPlaceKind = (typeof PLUGIN_PLACES)[number]
/** 자리의 범위: 프로젝트 안에서 연 것(노트)인지 개념노트인지 */
export const PLUGIN_SCOPES = ['project', 'concept'] as const
export type PluginScope = (typeof PLUGIN_SCOPES)[number]
export interface PluginPlace {
  where: PluginPlaceKind
  /** 정보의 절(info-section)은 반드시 적는다: 화면 등록부의 infoSections와 범위가 맞아야 한다 (plugins/infoSections.test.tsx) */
  scope?: PluginScope
  /** 사용자가 화면에서 찾는 이름 (예: 프로젝트 사이드바 › 흐름) */
  label: PluginText
}

/** 플러그인이 선언하는 설정 칸. 본체가 설정 › 기능의 상세에 그린다(그리기와 저장은 다음 단계). 비밀값 종류는 없다 */
export const PLUGIN_SETTING_KINDS = ['path', 'text', 'choice', 'switch'] as const
export interface PluginSettingField {
  /** config.yaml에서 `<id>.<key>`로 적는다 */
  key: string
  label: PluginText
  kind: (typeof PLUGIN_SETTING_KINDS)[number]
}

export interface PluginManifest {
  /** 설치 상태의 키. 소문자 · 숫자 · -. 설정 키와 파일 이름에 쓰이므로 바꾸지 않는다 */
  id: string
  name: PluginText
  /** 설정 › 기능의 상세 화면에 보이는 설명 (더 긴 설명은 소개의 그 기능 절) */
  summary: PluginText
  /**
   * 켜기 전에 사용자가 알아야 할 위험 (한 줄에 하나). summary에 다시 적지 않는다: 상세 화면은 summary 뒤에 이어 보이고,
   * 중앙이 켜자고 제안한 설정 카드는 경고 아이콘과 함께 보인다 (setting-list.ts)
   */
  risks?: PluginText[]
  /** 켜기 전에 설치할 것이 있어 설정 화면에서만 켠다 */
  setup?: true
  /** 이 플러그인의 판 (semver) */
  version: string
  /** 필요한 앱 버전 (없으면 아무 버전) */
  minApp?: string
  stage: PluginStage
  /** docs/rules/registry.json의 그 줄 id (소개 › 실험의 그 줄. 설정 › 기능은 읽지 않는다) */
  rule?: string
  /** 설치 상태를 적은 적이 없을 때 설치돼 있는지 */
  installedByDefault: boolean
  /** 이 플러그인이 쓰는 다른 플러그인 (토론은 단체방) */
  requires?: string[]
  /** 제거해도 남는 파일 (연구 저장소 안의 경로 무늬, 설정 › 기능에 보인다) */
  keeps?: string[]
  /** 읽는 것 (화면에 보일 뿐 강제하지 않는다) */
  reads?: PluginText[]
  /** 쓰는 것. 없으면 화면에 「쓰지 않음」 */
  writes?: PluginText[]
  /** 소개에서 이 기능을 설명하는 절 (쪽/절, 상세 화면의 「소개에서 자세히 보기」) */
  about?: { part: string; anchor?: string }
  /** 선언으로 적는 기여: 나타나는 곳과 설정 칸. 에이전트 도구는 적지 않는다(서버가 등록에서 읽는다) */
  contributes?: { places?: PluginPlace[]; settings?: PluginSettingField[] }
}

export interface PluginState {
  installed: boolean
  /** 마지막으로 바꾼 때. 나중에 두 맥의 상태를 맞출 때 더 늦게 바꾼 쪽을 따른다 */
  at: string
}
export type PluginStates = Record<string, PluginState>

export const PLUGIN_ID = /^[a-z0-9][a-z0-9-]*$/

/** config.yaml의 `plugins:`를 믿지 않고 읽는다. 모양이 틀린 줄은 버린다(그 플러그인은 기본값을 쓴다) */
export function normalizePluginStates(raw: unknown): PluginStates {
  if (!isRecord(raw)) return {}
  const out: PluginStates = {}
  for (const [id, v] of Object.entries(raw)) {
    if (!PLUGIN_ID.test(id) || !isRecord(v)) continue
    const { installed, at } = v
    if (typeof installed !== 'boolean' || typeof at !== 'string' || !Number.isFinite(Date.parse(at))) continue
    out[id] = { installed, at }
  }
  return out
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

export function pluginInstalled(m: PluginManifest, states: PluginStates): boolean {
  return states[m.id]?.installed ?? m.installedByDefault
}

export type PluginChange =
  | { ok: true; states: PluginStates; changed: string[] }
  | { ok: false; reason: 'unknown'; id: string }
  | { ok: false; reason: 'required'; id: string; by: string[] }

/**
 * 설치 · 제거를 계산한다(저장은 부르는 쪽). 설치하면 필요한 플러그인도 함께 설치하고,
 * 설치된 다른 플러그인이 필요로 하는 것은 제거하지 않는다(설정 › 기능은 그 버튼을 잠그고 이유를 적는다).
 */
export function changePlugin(list: readonly PluginManifest[], states: PluginStates, id: string, installed: boolean, now: string): PluginChange {
  const byId = new Map(list.map((m) => [m.id, m]))
  const target = byId.get(id)
  if (!target) return { ok: false, reason: 'unknown', id }
  if (!installed) {
    const by = requiredBy(list, states, id)
    if (by.length) return { ok: false, reason: 'required', id, by }
    return { ok: true, states: { ...states, [id]: { installed: false, at: now } }, changed: [id] }
  }
  const next = { ...states }
  const changed: string[] = []
  const visit = (m: PluginManifest, seen: Set<string>): void => {
    if (seen.has(m.id)) return
    seen.add(m.id)
    if (!pluginInstalled(m, next) || m.id === id) { next[m.id] = { installed: true, at: now }; changed.push(m.id) }
    for (const r of m.requires ?? []) { const dep = byId.get(r); if (dep) visit(dep, seen) }
  }
  visit(target, new Set())
  return { ok: true, states: next, changed }
}

/**
 * 단체방 · 토론 (실험, 중앙 대화): 아직 플러그인으로 떼지 않았다(12/5 토론 점검 뒤 계획). 켜짐 상태는 플러그인과 같은 config.yaml `plugins:`에
 * 이 id로 적는다: 뗀 뒤에도 그 상태가 그대로 이어진다. 설정 › 기능에는 아직 줄이 없고, 적은 것이 없으면 꺼짐이다(새 설치 표식이 없는 옛 설치는 아래로 켜짐)
 */
export const GROUP_ROOM = 'group-room'
export const groupRoomOn = (states: PluginStates): boolean => states[GROUP_ROOM]?.installed ?? false

/**
 * 새 설치에서 처음에 꺼 두는 실험 (2026-12-02 공개 배포 준비 Q3): 흐름 · 에이전트 제안 플러그인과 단체방 · 토론.
 * 그 전에 만든 설정(새 설치 표식 firstRun이 없는 config.yaml)은 이것들이 기본으로 켜져 있던 때의 것이라, 적지 않은 것을 켜진 것으로 본다.
 * 적은 것(설정 › 기능에서 켜고 끈 것)은 그대로 따른다. 파일에는 쓰지 않는다: 옛 설치의 설정 파일을 바꾸지 않는다
 */
export const ON_BEFORE_NEW_INSTALL = ['flow', 'proposals', GROUP_ROOM] as const
/**
 * 공개판에서 켤 수 없는 실험 (12/2 Q3 「추후 배포 예정」): 위와 같은 넷. 공개판(관리자 앱이 아닌 앱, admin이 아님)의 설정 › 기능은 이것을 흐린 줄로만 보이고 켜는 단추를 두지 않으며,
 * 서버도 켜기를 받지 않는다. 이미 켜져 있던 것(옛 설치)은 그대로 두고 끌 수만 있다
 */
export const LATER_IN_PUBLIC: readonly string[] = ON_BEFORE_NEW_INSTALL
/** 옛 설치에서 켜진 것으로 본 줄의 때 (설정 › 기능에는 보이지 않는다: 그 화면은 적은 것의 때만 보인다) */
export const OLD_INSTALL_AT = '2026-12-02T00:00:00.000Z'
export function withInstallDefaults(saved: PluginStates, newInstall: boolean): PluginStates {
  if (newInstall) return saved
  const old = Object.fromEntries(ON_BEFORE_NEW_INSTALL.filter((id) => !saved[id]).map((id) => [id, { installed: true, at: OLD_INSTALL_AT }]))
  return { ...old, ...saved }
}

/** 지금 설치된 플러그인 가운데 id를 필요로 하는 것 */
export function requiredBy(list: readonly PluginManifest[], states: PluginStates, id: string): string[] {
  return list.filter((m) => m.id !== id && (m.requires ?? []).includes(id) && pluginInstalled(m, states)).map((m) => m.id)
}

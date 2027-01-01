/**
 * 화면의 플러그인 등록부 (내장 플러그인, @rw/core plugins/manifest.ts, 2026-11-27 사용자 결정 "실험 기능을 플러그인으로 설치 · 제거").
 * 본체 화면은 플러그인 폴더를 직접 부르지 않고 이 파일만 부른다. 플러그인은 `plugins/<id>/`에 두고 아래 목록에 늘어놓는다.
 * 설치돼 있는지는 서버(GET /api/plugins)가 정한다. 받기 전에는 이름표의 기본값을 써서 깜박이지 않게 한다.
 * 꽂는 자리: 흐름이 쓰는 프로젝트 페이지 · 사이드바 줄 · 내 차례 · 첫 화면 위젯(12/5), 에이전트 제안이 쓰는 피드백 화면의 갈래(12/2),
 * 오른쪽 사이드바 「정보」의 절(info-section, 2026-11-29. 아직 쓰는 플러그인이 없다), 그리고 기계 검증이 쓰는 오른쪽 레일의 버튼과 칸(rail-pane, 12/22).
 */
import type { MarkedBlock } from '../BlockMarks'
import { Component, type ComponentType, type ErrorInfo, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { pluginInstalled, type PluginManifest, type PluginScope, type PluginStates, type PluginText } from '@rw/core'
import { reportScreenError } from '../api/appHistory'
import { pluginsCalls } from '../api/plugins'
import type { ProjectKind } from '../api'
import { qk } from '../queries'
import { go, href, type Route } from '../router'
import { flash } from '../flash'
import type { ExtMode } from '../noteScreen'
import { t } from '../i18n'
import { MoreMenu, type MoreItem } from '../parts/MoreMenu'
import { appViewWeb } from './app-view/index'
import { flowWeb } from './flow/index'
import { proposalsWeb } from './proposals/index'
import { dictationWeb } from './dictation/index'
export { DictationToggle, DictationSetupInfo } from './dictation/index'
import { verificationWeb } from './verification/index'
import { EmptyBox } from '../parts/Empty'
import { Button, TextButton } from '../parts/Button'

/** 내 차례에 오르는 것 하나 (흐름: 방향 보고가 결정을 기다리는 흐름) */
export interface PluginTurn { id: string; title: string }
export interface PluginPageProps { rid: string; route: Route; kind?: ProjectKind; onSaved: (msg: string) => void }

/** 정보의 절이 받는 것: 프로젝트에서 연 노트 */
export interface ProjectInfoContext { rid: string; file: string }
/** 정보의 절이 받는 것: 개념노트 (지식 화면에서 열었으면 rid가 없다) */
export interface ConceptInfoContext { id: string; rid?: string }
/**
 * 정보의 절 이름 옆 ⋯ 메뉴에 확장이 더하는 행동 하나 (2026-11-30 사용자 결정 「⋯은 메뉴로」).
 * 메뉴는 본체가 그리고(`MoreMenu`), 「설정에서 보기」는 본체가 늘 맨 아래에 둔다. 실패하면(throw · 거절된 Promise) 본체가 오류 알림을 띄운다.
 */
export interface PluginInfoAction { id: string; label: PluginText; danger?: boolean; disabled?: boolean; run: () => void | Promise<unknown> }
/**
 * 오른쪽 사이드바 「정보」의 절 하나 (자리 info-section, .agents/design/design-system.md 6절 「확장의 자리」).
 * 열린 것에 대한 사실만 보인다. 절의 틀(이름 · ⋯ 메뉴 · 오류 줄)은 본체가 그리고 확장은 내용과 메뉴의 행동만 낸다: 머리줄에 단추를 더하지 않는다.
 * render가 null을 돌려주면 그 절은 그리지 않는다. actions가 없거나 빈 목록이면 ⋯ 메뉴에는 「설정에서 보기」만 있다.
 */
export type PluginInfoSection =
  | { scope: 'project'; id: string; title: PluginText; render: (ctx: ProjectInfoContext) => ReactNode; actions?: (ctx: ProjectInfoContext) => readonly PluginInfoAction[] }
  | { scope: 'concept'; id: string; title: PluginText; render: (ctx: ConceptInfoContext) => ReactNode; actions?: (ctx: ConceptInfoContext) => readonly PluginInfoAction[] }
/** 지금 정보 칸이 보이는 것 */
export type PluginInfoTarget = ({ scope: 'project' } & ProjectInfoContext) | ({ scope: 'concept' } & ConceptInfoContext)

/** 프로젝트 첫 화면 「+ 위젯」에 오르는 위젯 하나 (12/5 격자 위젯). id는 @rw/core LAYOUT_WIDGETS.project에 있어야 배치에 남는다 */
export interface PluginHomeWidget { id: string; title: () => string; desc: () => string; size: { w: number; h: number }; min: { w: number; h: number }; render: (rid: string) => ReactNode }

/** 피드백 화면 가운데 갈래 하나 (12/2 에이전트 제안). useRaised = 사용자가 받을 것의 수(갈래 점 · 알림 종). enabled가 false면 서버에 묻지 않고 0 */
export interface PluginFeedbackBranch { useRaised: (enabled: boolean) => number; Page: ComponentType<{ branches: ReactNode; focus?: string }> }

/**
 * 오른쪽 레일의 버튼 하나와 그 버튼이 여는 칸 하나 (자리 rail-pane, 12/22 사용자 결정). 버튼의 이름은 확장의 이름이다.
 * useCount = 버튼에 붙는 사용자의 할 일 수. enabled가 false면 서버에 묻지 않고 0
 */
export interface PluginRailSlot { icon: ReactNode; useCount(rid: string, enabled: boolean): number; Pane: ComponentType<{ rid: string; /** 지금 연 노트의 본문 파일 */ file?: string }> }

export interface WebPlugin {
  manifest: PluginManifest
  /** 피드백 화면의 갈래 (피드백 화면 · 알림 종이 usePluginFeedbackBranch로 부른다) */
  feedbackBranch?: PluginFeedbackBranch
  /** 프로젝트 첫 화면의 위젯 (기본 배치에는 들지 않고 「+ 위젯」에서 더한다) */
  homeWidget?: PluginHomeWidget
  /** 프로젝트 안의 페이지 (router.ts의 page 이름) */
  page?: { name: Route['page']; render: (p: PluginPageProps) => ReactNode }
  /** 오른쪽 레일의 버튼과 칸 (프로젝트 화면) */
  rail?: PluginRailSlot
  /** 노트의 블록 ⋯ 메뉴에 「세부정보」를 낸다: 그 블록을 자기 칸에서 연다 */
  openBlock?: (rid: string, b: { doc: string; n: number; label?: string }) => void
  /** 노트의 블록 띠에 두는 표시 (자리 block-bar, 메뉴의 openBlock과 한 자리) */
  BlockMark?: ComponentType<{ rid: string; doc: string; at: MarkedBlock }>
  /** 사이드바 줄 (count = useTurns의 count) */
  SidebarRow?: ComponentType<{ rid: string; route: Route; kind?: ProjectKind; count: number }>
  /** 사용자 차례. enabled가 false면 서버에 묻지 않고 비어 있어야 한다 (훅: 목록이 고정이라 부르는 차례가 바뀌지 않는다) */
  useTurns?: (rid: string, enabled: boolean) => { count: number; waiting: PluginTurn[] }
  /** 화면 캐시에서 이 플러그인의 프로젝트 자료 키 셋째 칸 (['project', rid, 이것, …]) */
  projectQuery?: string
  /** 오른쪽 사이드바 「정보」의 절. 이름표 contributes.places의 info-section과 범위가 맞아야 한다 */
  infoSections?: readonly PluginInfoSection[]
}

/** 앱에 함께 들어 있는 플러그인 */
export const WEB_PLUGINS: readonly WebPlugin[] = [flowWeb, proposalsWeb, verificationWeb, dictationWeb, appViewWeb]

/** 설치된 플러그인의 첫 화면 위젯 */
export function usePluginHomeWidgets(): PluginHomeWidget[] {
  const on = usePluginOn()
  return WEB_PLUGINS.flatMap((p) => p.homeWidget && on(p.manifest.id) ? [p.homeWidget] : [])
}

/** 피드백 화면 갈래를 낸 플러그인(지금은 에이전트 제안 하나). 꺼져 있으면 on false · raised 0 · Page null */
export function usePluginFeedbackBranch(): { on: boolean; raised: number; Page: PluginFeedbackBranch['Page'] | null } {
  const isOn = usePluginOn()
  const plugin = WEB_PLUGINS.find((p) => p.feedbackBranch)
  const on = !!plugin && isOn(plugin.manifest.id)
  // 목록이 고정이라 부르는 훅이 바뀌지 않는다 (usePluginTurns와 같다)
  const raised = plugin?.feedbackBranch?.useRaised(on) ?? 0
  return { on, raised: on ? raised : 0, Page: on ? plugin!.feedbackBranch!.Page : null }
}

/** 이 컴퓨터의 설치 상태. 받기 전 · 받지 못하면 이름표의 기본값 */
export function usePluginOn(plugins: readonly WebPlugin[] = WEB_PLUGINS): (id: string) => boolean {
  const q = useQuery({ queryKey: qk.plugins, queryFn: pluginsCalls.plugins, staleTime: Infinity })
  const states: PluginStates = Object.fromEntries((q.data?.plugins ?? []).map((p) => [p.id, { installed: p.installed, at: p.at ?? '' }]))
  return (id) => {
    const m = plugins.find((p) => p.manifest.id === id)?.manifest
    if (!m) return false
    return id in states ? states[id]!.installed : pluginInstalled(m, {})
  }
}

/**
 * 플러그인 설치 · 제거 알림: 설치 상태 · 알림 종의 수 · 프로젝트 자료를 다시 받는다.
 * 플러그인 자기 자료는 낡음 표시만 한다: 다른 창에 열린 그 화면이 설치 상태보다 먼저 다시 받으면 제거된 API가 404이고,
 * 다시 설치하면 화면이 새로 열리며 받는다.
 */
export function invalidatePluginChange(client: QueryClient): void {
  const own = (key: readonly unknown[]) => key[0] === 'project' && WEB_PLUGINS.some((p) => p.projectQuery !== undefined && key[2] === p.projectQuery)
  void client.invalidateQueries({ queryKey: qk.plugins })
  void client.invalidateQueries({ queryKey: qk.researchIssues })
  void client.invalidateQueries({ queryKey: ['project'], predicate: (q) => !own(q.queryKey) })
  void client.invalidateQueries({ queryKey: ['project'], predicate: (q) => own(q.queryKey), refetchType: 'none' })
}

/** 설치된 플러그인의 사이드바 줄과 차례 수를 함께 */
export function usePluginTurns(rid: string): { plugin: WebPlugin; count: number; waiting: PluginTurn[] }[] {
  const on = usePluginOn()
  const out: { plugin: WebPlugin; count: number; waiting: PluginTurn[] }[] = []
  for (const plugin of WEB_PLUGINS) {
    const enabled = on(plugin.manifest.id)
    const turns = plugin.useTurns?.(rid, enabled) ?? { count: 0, waiting: [] }
    if (enabled) out.push({ plugin, ...turns })
  }
  return out
}

/** 플러그인 사이드바 줄들 */
export function PluginSidebarRows({ rid, route, kind, turns }: { rid: string; route: Route; kind?: ProjectKind; turns: ReturnType<typeof usePluginTurns> }) {
  return <>{turns.map(({ plugin, count }) => plugin.SidebarRow && <plugin.SidebarRow key={plugin.manifest.id} rid={rid} route={route} kind={kind} count={count} />)}</>
}

/** 프로젝트 페이지 name을 그리는 플러그인. 없으면 null. 꺼져 있으면 화면 가운데에 안내와 「켜기」 (11/28 사용자 결정 "안내는 중앙에서") */
export function PluginPage({ name, ...props }: PluginPageProps & { name: Route['page'] }) {
  const on = usePluginOn()
  const client = useQueryClient()
  const plugin = WEB_PLUGINS.find((p) => p.page?.name === name)
  const turnOn = useMutation({
    mutationFn: (id: string) => pluginsCalls.setPlugin(id, true),
    // 켜기는 되돌릴 수 있어 확인 창이 없다. 이 화면이 그대로 그 기능의 화면으로 바뀐다
    onSuccess: (view) => { client.setQueryData(qk.plugins, view); invalidatePluginChange(client) },
    onError: (e) => flash(e instanceof Error ? e.message : String(e), undefined, { error: true }),
  })
  if (!plugin?.page) return null
  const { id, name: label } = plugin.manifest
  if (!on(id)) {
    return (
      <div className="ws-doc">
        <section className="pane" data-ui="본문">
          <div className="scroll plugin-off">
            <EmptyBox center data-ui="제거된 기능">
              <p>{t(`${label.ko} 기능이 꺼져 있습니다. 연구 파일은 그대로 있습니다.`, `${label.en} is turned off. Its research files are kept.`)}</p>
              <div className="plugin-off-acts">
                <Button data-ui="기능 켜기 버튼" disabled={turnOn.isPending} onClick={() => turnOn.mutate(id)}>{t('켜기', 'Turn on')}</Button>
                <TextButton href={href({ page: 'settings', part: 'features', item: id })}>{t('설정 › 확장 기능에서 보기', 'See in Settings › Extensions')}</TextButton>
              </div>
            </EmptyBox>
          </div>
        </section>
      </div>
    )
  }
  return <>{plugin.page.render(props)}</>
}

// ---------- 오른쪽 레일의 버튼과 칸 (rail-pane) ----------

export const extMode = (id: string): ExtMode => `ext:${id}`
/** 켜진 확장이 낸 칸. here가 false면 이 화면에는 확장의 칸이 없다 */
export function usePluginRailModes(here: boolean): ExtMode[] {
  const on = usePluginOn()
  return here ? WEB_PLUGINS.flatMap((p) => (p.rail && on(p.manifest.id) ? [extMode(p.manifest.id)] : [])) : []
}
/** 오른쪽 레일이 그릴 확장의 버튼. rid가 null이면(프로젝트 밖의 화면) 없다 */
export function usePluginRail(rid: string | null): { mode: ExtMode; icon: ReactNode; name: string; count: number }[] {
  const on = usePluginOn()
  const out: ReturnType<typeof usePluginRail> = []
  // 목록이 고정이라 부르는 훅이 바뀌지 않는다 (usePluginTurns와 같다)
  for (const { manifest: m, rail } of WEB_PLUGINS) {
    if (!rail) continue
    const enabled = rid !== null && on(m.id), count = rail.useCount(rid ?? '', enabled)
    if (enabled) out.push({ mode: extMode(m.id), icon: rail.icon, name: t(m.name.ko, m.name.en), count })
  }
  return out
}
export function PluginRailPane({ mode, rid, file }: { mode: ExtMode; rid: string; file?: string }) {
  const Pane = WEB_PLUGINS.find((p) => extMode(p.manifest.id) === mode)?.rail?.Pane
  return Pane ? <PluginSlotBoundary key={`${mode}|${rid}`} name={mode} fallback={<EmptyBox>{t('이 칸을 그리지 못했습니다.', 'Could not draw this pane.')}</EmptyBox>}><Pane rid={rid} file={file} /></PluginSlotBoundary> : null
}
/** 블록의 ⋯ 메뉴 「세부정보」가 부를 것. 그런 확장이 없거나 꺼져 있으면 undefined */
export function usePluginOpenBlock(): WebPlugin['openBlock'] {
  const on = usePluginOn()
  return WEB_PLUGINS.find((p) => p.openBlock && on(p.manifest.id))?.openBlock
}
/** 켠 확장이 노트의 블록 띠에 두는 표시. 그런 확장이 없으면 undefined */
export function usePluginBlockMark(): WebPlugin['BlockMark'] {
  const on = usePluginOn()
  return WEB_PLUGINS.find((p) => p.BlockMark && on(p.manifest.id))?.BlockMark
}

// ---------- 오른쪽 사이드바 「정보」의 절 (info-section) ----------

export interface PluginInfoEntry { key: string; plugin: PluginManifest; section: PluginInfoSection }

/** 켜진 플러그인이 이 범위에 낸 정보의 절 (등록부의 차례, 플러그인 안에서는 적은 차례) */
export function infoSectionsOf(plugins: readonly WebPlugin[], scope: PluginScope, on: (id: string) => boolean): PluginInfoEntry[] {
  return plugins.flatMap((p) => (on(p.manifest.id)
    ? (p.infoSections ?? []).filter((s) => s.scope === scope).map((section) => ({ key: `${p.manifest.id}/${section.id}`, plugin: p.manifest, section }))
    : []))
}

/** 본체가 절의 틀을 그릴 때 받는 것: 절 이름, 이름 옆 ⋯ 메뉴(확장의 행동 · 설정 › 기능에서 보기), 내용 */
export interface PluginInfoFrame { key: string; title: string; more: ReactNode; body: ReactNode }

/** 확장의 자리 하나를 가둔다: 확장이 그리다 오류를 내도 그 자리만 fallback으로 바뀌고 본체의 칸은 남는다 */
export class PluginSlotBoundary extends Component<{ name: string; fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true } }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error(`plugin slot crashed: ${this.props.name}`, error, info.componentStack); reportScreenError(error, info.componentStack, this.props.name) }
  render() { return this.state.failed ? this.props.fallback : this.props.children }
}

const renderInfo = (s: PluginInfoSection, at: PluginInfoTarget): ReactNode =>
  s.scope === 'project' ? (at.scope === 'project' ? s.render(at) : null) : (at.scope === 'concept' ? s.render(at) : null)

const actionsOf = (s: PluginInfoSection, at: PluginInfoTarget): readonly PluginInfoAction[] =>
  (s.scope === 'project' ? (at.scope === 'project' ? s.actions?.(at) : undefined) : (at.scope === 'concept' ? s.actions?.(at) : undefined)) ?? []

/** 확장의 행동을 부른다. 실패는 오류 알림으로 (메뉴는 이미 닫혔다) */
function runAction(a: PluginInfoAction): void {
  const fail = (e: unknown) => flash(e instanceof Error ? e.message : String(e), undefined, { error: true })
  try { void Promise.resolve(a.run()).catch(fail) } catch (e) { fail(e) }
}

/** 절 이름 옆 ⋯ 메뉴의 항목: 확장의 행동이 먼저, 구분선 아래 맨 끝에 「설정에서 보기」(설정 › 기능의 그 기능) */
export function infoMenuItems(plugin: PluginManifest, actions: readonly PluginInfoAction[], open: (r: Route) => void = go): MoreItem[] {
  return [
    ...actions.map((a): MoreItem => ({ label: t(a.label.ko, a.label.en), danger: a.danger, disabled: a.disabled, onClick: () => runAction(a) })),
    { label: t('설정에서 보기', 'See in Settings'), divider: actions.length > 0, onClick: () => open({ page: 'settings', part: 'features', item: plugin.id }) },
  ]
}

/** 절 이름 옆 ⋯. 확장의 actions는 그리는 동안 부르므로, 거기서 난 오류도 그 절의 오류 경계가 받는다 */
function InfoSectionMore({ plugin, section, at }: { plugin: PluginManifest; section: PluginInfoSection | null; at: PluginInfoTarget }) {
  const name = t(plugin.name.ko, plugin.name.en)
  const items = infoMenuItems(plugin, section ? actionsOf(section, at) : [])
  return <MoreMenu small items={items} ui="확장 기능 보기" tip={t(`${name}: 더 보기`, `${name}: more`)} />
}

function InfoSectionBody({ section, at, show }: { section: PluginInfoSection; at: PluginInfoTarget; show: (body: ReactNode) => ReactNode }) {
  const body = renderInfo(section, at)
  return body === null || body === undefined || body === false ? null : <>{show(body)}</>
}

/** 절들을 본체의 틀(frame)에 담아 차례로 그린다. 절마다 오류 경계가 있고, 다른 것을 열면(at) 다시 그려 본다 */
export function PluginInfoSectionList({ entries, at, frame }: { entries: readonly PluginInfoEntry[]; at: PluginInfoTarget; frame: (f: PluginInfoFrame) => ReactNode }) {
  const where = at.scope === 'project' ? `${at.rid}|${at.file}` : at.id
  return (
    <>
      {entries.map(({ key, plugin, section }) => {
        const title = t(section.title.ko, section.title.en)
        // 오류 때의 틀에는 확장의 행동을 빼고 「설정에서 보기」만 둔다 (행동을 부르다 난 오류일 수 있다)
        const failed = frame({ key, title, more: <InfoSectionMore plugin={plugin} section={null} at={at} />, body: <span className="muted">{t('이 절을 그리지 못했습니다.', 'Could not draw this section.')}</span> })
        return (
          <PluginSlotBoundary key={`${key}|${where}`} name={key} fallback={failed}>
            <InfoSectionBody section={section} at={at} show={(body) => frame({ key, title, more: <InfoSectionMore plugin={plugin} section={section} at={at} />, body })} />
          </PluginSlotBoundary>
        )
      })}
    </>
  )
}

function PluginInfoSectionsOn({ at, frame, plugins }: { at: PluginInfoTarget; frame: (f: PluginInfoFrame) => ReactNode; plugins: readonly WebPlugin[] }) {
  const on = usePluginOn(plugins)
  return <PluginInfoSectionList entries={infoSectionsOf(plugins, at.scope, on)} at={at} frame={frame} />
}

/**
 * 정보 칸이 본체 절 아래에 부르는 자리. 본체는 절의 틀만 넘긴다(frame).
 * 이 범위에 절을 낸 플러그인이 없으면 아무것도 하지 않는다(켜짐 상태도 묻지 않는다): 확장이 없을 때 본체 화면은 그대로다.
 */
export function PluginInfoSections({ at, frame, plugins = WEB_PLUGINS }: { at: PluginInfoTarget; frame: (f: PluginInfoFrame) => ReactNode; plugins?: readonly WebPlugin[] }) {
  if (!plugins.some((p) => p.infoSections?.some((s) => s.scope === at.scope))) return null
  return <PluginInfoSectionsOn at={at} frame={frame} plugins={plugins} />
}

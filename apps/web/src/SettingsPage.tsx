import { UI_OPTIONS, DEFAULT_UI, type UiSettings } from '@rw/core'
import { Fragment, useEffect, useMemo, type ReactNode } from 'react'
import { AppInfo } from './AppInfo'
import { AppUpdate, useBundledApp } from './AppUpdate'
import { AGENT_SUB_NAME, AgentSettings } from './AgentSettings'
import { FeatureSettings } from './FeatureSettings'
import { AlertSettings } from './AlertSettings'
import { SyncSettings } from './SyncSettings'
import { AccountSync } from './AccountSyncRow'
import { InstallSection } from './InstallRow'
import { ElsewhereSection } from './ElsewhereProjects'
import { useReveal } from './reveal'
import { RepoSettings } from './ReposPage'
import { BackupSettings } from './BackupSettings'
import { StorageSettings } from './StorageSettings'
import { PhoneSettings } from './PhoneSettings'
import { MultiDeviceSettings } from './MultiDeviceSettings'
import { useMultiDevice } from './multiDevice'
import { CommonRulesSettings } from './CommonRulesSettings'
import { LibrarySettings, LIBRARY_SECTIONS } from './LibrarySettings'
import { OutputFormatSettings } from './OutputFormatSettings'
import { AGENT_SUBS, go, type AgentSub } from './router'
import { EnvironmentsPage } from './EnvFolders'
import { publishToc } from './noteScreen'
import { SideTabs } from './SectionToc'
import { LatexSetupPage } from './LatexSetupPage'
import { PaintDots } from './RecordMenus'
import { SetRow } from './parts/SetRow'
import { lang, t } from './i18n'
import { useQuery } from '@tanstack/react-query'
import { pluginsCalls } from './api'
import { qk } from './queries'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'
import { Button } from './parts/Button'
import { PartsSample } from './PartsSample'
import { AdminDevSettings } from './AdminDevSettings'
import { useAdmin } from './admin'
import { SecHead } from './parts/PageHead'
import { usePhone } from './phoneLayout'

/**
 * 설정: 화면 모양을 바꾼다. 바꾸면 바로 입혀지고 앱 설정 파일(config.yaml의 ui:)에 저장된다.
 * 연구 파일은 건드리지 않는다.
 */
const LABEL: { [K in keyof UiSettings]?: Record<string, string> } = {
  // Language names stay in their own language so anyone can find theirs
  language: { system: t('시스템 따름', 'System'), en: 'English', ko: '한국어' },
  theme: { system: t('시스템 따름', 'System'), light: t('라이트', 'Light'), dark: t('다크', 'Dark') },
  fontSize: { small: t('작게', 'Small'), normal: t('보통', 'Normal'), large: t('크게', 'Large') },
  density: { compact: t('촘촘하게', 'Compact'), normal: t('보통', 'Normal'), comfortable: t('넉넉하게', 'Comfortable') },
  accent: { mono: t('흑백', 'Mono'), indigo: t('남색', 'Indigo'), plum: t('자주', 'Plum') },
  editorFont: { menlo: 'Menlo', monaco: 'Monaco', 'noto-mono': 'Noto Sans Mono', courier: 'Courier' },
  editorLineHeight: { 1.5: t('좁게', 'Tight'), 1.65: t('조금 좁게', 'Snug'), 1.8: t('보통', 'Normal'), 2: t('넓게', 'Loose') },
  partRadius: { sharp: t('각지게', 'Sharp'), normal: t('보통', 'Normal'), round: t('둥글게', 'Round') },
  partHeight: { low: t('낮게', 'Low'), normal: t('보통', 'Normal'), high: t('높게', 'Tall') },
  partOn: { fill: t('바탕', 'Fill'), line: t('테두리', 'Outline'), accent: t('강조 색', 'Accent') },
  linkWeight: { normal: t('보통', 'Regular'), medium: t('중간', 'Medium'), bold: t('굵게', 'Bold') },
  linkUnderline: { hover: t('가리킬 때', 'On hover'), always: t('늘', 'Always') },
}

const SWATCH: Record<UiSettings['accent'], string> = { mono: 'var(--text)', indigo: 'var(--accent-indigo)', plum: 'var(--accent-plum)' }

/**
 * 설정의 부분 (왼쪽 사이드바, 10/4 피드백 "설정 페이지에 사이드바를 넣자")을 네 묶음으로 (명세 161): 일반 · 연구 · 저장과 기기 · 앱.
 * 항목 하나는 한 곳에만 둔다. 한 쪽에 함께 보이는 절의 주소는 아래 SECTION_AT이 그 쪽으로 잇는다.
 */
export const SETTINGS_GROUPS = [
  { key: 'general', label: t('일반', 'General'), parts: [
    { key: 'screen', label: t('화면', 'Display') },
    // 알림 (12/25): 에이전트 쪽에서 옮긴 대화 알림 · 피드백 알림 · 소리
    { key: 'alerts', label: t('알림', 'Notifications') },
    { key: 'agents', label: t('에이전트', 'Agents') },
  ] },
  { key: 'research', label: t('연구', 'Research'), parts: [
    // 확장 기능 (11/27 사용자 결정 "실험 기능을 플러그인으로 설치 · 제거, 컴퓨터마다"): 내장 플러그인 설치 · 제거
    { key: 'features', label: t('확장 기능', 'Extensions') },
    // 문서: TeX · 편집기 · 서식 · 명령어. LaTeX는 편집기와 서식을 한 화면의 절로 둔다 (10/4 19:29 "Latex 탭 두개 합치고, 서브섹션으로 만들어")
    { key: 'latex', label: t('문서', 'Documents') },
    // 작업물 (명세 163): 작업물이 열리는 곳을 형식마다
    { key: 'formats', label: t('작업물', 'Outputs') },
    { key: 'library', label: t('라이브러리', 'Library') },
  ] },
  { key: 'keep', label: t('저장과 기기', 'Storage and devices'), parts: [
    { key: 'sync', label: t('동기화', 'Sync') },
    { key: 'backup', label: t('백업', 'Backup') },
    // 저장 공간 (명세 93의 읽기 조각): 앱이 쌓은 것의 크기
    { key: 'storage', label: t('저장 공간', 'Storage') },
    // 여러 기기로 쓰기 (12/2 공개 배포 준비 「기본은 맥 한 대 혼자 쓰기」): 켜면 서버 · 기기 목록, 폰에서 보기, 다른 컴퓨터의 프로젝트가 같은 쪽에 이어진다
    { key: 'devices', label: t('여러 기기로 쓰기', 'Use on several devices') },
  ] },
  { key: 'app', label: t('앱', 'App'), parts: [
    { key: 'update', label: t('앱 기본정보', 'About this app') },
    // 관리자 · 개발자 (12/12 사용자 결정 「설정에 관리자/개발자 권한 탭을 두자」): 관리자 앱(admin.ts)에서만 보인다
    { key: 'admin', label: t('관리자 · 개발자', 'Admin and developer') },
  ] },
] as const

export const SETTINGS_PARTS = SETTINGS_GROUPS.flatMap((g) => [...g.parts])

/** 설정 묶음(에이전트는 하위 줄)의 이름: 폰의 머리줄 */
export const settingsName = (part: string, sub: AgentSub | undefined): string =>
  (part === 'agents' && sub ? AGENT_SUB_NAME[sub]() : undefined) ?? SETTINGS_PARTS.find((p) => p.key === partOf(part))?.label ?? t('설정', 'Settings')

/** 자기 줄이 없는 주소가 여는 쪽: 한 쪽 안의 절(repos · phone · elsewhere)과 옛 주소(editor · papers · advanced) */
const SECTION_AT: Record<string, string> = { repos: 'sync', phone: 'devices', elsewhere: 'devices', advanced: 'devices', editor: 'latex', papers: 'library' }

/** 주소의 부분이 여는 쪽. 모르는 이름과 빈 주소는 첫 쪽(화면) */
export const partOf = (part: string | undefined): string => {
  if (!part) return SETTINGS_PARTS[0]!.key
  if (LIBRARY_SECTIONS.some((s) => s.id === part)) return 'library'
  const at = SECTION_AT[part] ?? part
  return SETTINGS_PARTS.some((p) => p.key === at) ? at : SETTINGS_PARTS[0]!.key
}

/** 사이드바 목차를 내는 주인 이름 (noteScreen의 publishToc) */
const SET_TOC = 'settings-side'

/**
 * 설정의 왼쪽 사이드바 (11/29 사용자 결정 "머리줄을 두자, 탭 목차와 문서 목차를 나눌 거면 단추를 두자"):
 * 머리줄은 프로젝트 · 지식 사이드바와 같은 부품(SideTabs)이고, 보기 단추 둘이 설정 목록과 지금 연 쪽의 목차를 가른다.
 * 목차는 가운데 쪽의 절 제목(앱 기본정보 · 업데이트 · 업데이트 이력처럼, 다른 화면과 같은 pageToc.tsx가 읽는다, 11/30)이고, 기능 쪽만 기능 이름(누르면 그 기능)이다.
 * 「에이전트」 아래에는 하위 줄(계정 · 대화 기본 설정 · 권한과 자동화 범위 · 도구와 연결 · 공통 규칙, 끝에 앱 문서의 지침으로 가는 줄)을 들여 쓴다 (12/1 사용자 결정. 프로젝트 사이드바의 「프로젝트 정보 › 현황 · 변경사항 · 규칙」과 같은 부품 .tree-notes · .nav.tree-note).
 * 「에이전트」를 누르면 첫 하위 줄(계정)이 열린다. 줄은 네 묶음(일반 · 연구 · 저장과 기기 · 앱)의 이름 아래에 둔다 (명세 161).
 * 하위 줄은 지금 연 묶음만 펼치고, 다른 묶음은 › 로 접는다 (12/2 피드백 19:15 「지금 열리는 창이 아니면 기본은 접어두자」, 소개 목록 #978과 같은 규칙).
 */
export function SettingsSide({ part, item, sub }: { part?: string; item?: string; sub?: AgentSub }) {
  const admin = useAdmin()
  const phone = usePhone()
  const cur = partOf(part)
  const plugins = useQuery({ queryKey: qk.plugins, queryFn: pluginsCalls.plugins, staleTime: Infinity, enabled: cur === 'features' })
  const features = plugins.data?.plugins
  const rows = useMemo<{ title: string; open(): void; on?: boolean }[]>(() => cur !== 'features' ? []
    : (features ?? []).map((p) => ({ title: lang === 'ko' ? p.name.ko : p.name.en, on: p.id === item, open: () => go({ page: 'settings', part: 'features', item: p.id }) })), [cur, item, features])
  useEffect(() => {
    publishToc(rows.length ? { owner: SET_TOC, sections: rows.map((r) => ({ title: r.title, level: 2 })), current: rows.findIndex((r) => r.on), jump: (i) => rows[i]?.open() } : null, SET_TOC)
  }, [rows])
  useEffect(() => () => publishToc(null, SET_TOC), [])
  /**
   * 하위 줄을 가진 묶음: 고른 표시는 하위 줄에만 (프로젝트 정보 줄과 같게, 두 줄이 함께 켜지지 않는다). 묶음 이름을 누르면 첫 하위 줄.
   * 하위 줄은 지금 연 묶음일 때만 펼친다(접힌 묶음은 오른쪽 ›, 펼치면 아래로)
   */
  const group = (key: string, label: string, first: () => void, subs: { key: string; label: string; on: boolean; open(): void }[]) => {
    const open = subs.some((x) => x.on)
    return (
      <div key={key} className="set-side-group">
        <button className="nav" aria-expanded={open} data-ui="설정 줄" data-ui-item={label} onClick={first}>
          <span className="label">{label}</span><span className="tree-chev" aria-hidden><span>›</span></span>
        </button>
        {open && <div className="tree-notes side-sub">
          {subs.map((x) => (
            <button key={x.key} className={`nav tree-note${x.on ? ' on' : ''}`} aria-current={x.on ? 'page' : undefined} data-ui="설정 하위 줄" data-ui-item={x.label} onClick={x.open}>
              <span className="label">{x.label}</span>
            </button>
          ))}
        </div>}
      </div>
    )
  }
  return (
    <SideTabs label={t('설정', 'Settings')}>
      <div className="set-side" data-ui="설정 목록">
        {SETTINGS_GROUPS.map((g) => (
          <Fragment key={g.key}>
            <div className="side-sublabel">{g.label}</div>
            {g.parts.filter((p) => admin || p.key !== 'admin').map((p) => p.key === 'agents'
              ? group(p.key, p.label, () => go({ page: 'settings', part: p.key, ...(!phone && { sub: AGENT_SUBS[0] }) }),
                [...AGENT_SUBS.map((k) => ({ key: k, label: AGENT_SUB_NAME[k](), on: cur === p.key && (sub ?? AGENT_SUBS[0]) === k, open: () => go({ page: 'settings', part: p.key, sub: k }) })), { key: 'guides', label: t('지침은 앱 문서에서 ›', 'Guides are in App docs ›'), on: false, open: () => go({ page: 'docs', view: 'guides' }) }])
              : (
              <button key={p.key} className={`nav${cur === p.key ? ' on' : ''}`} data-ui="설정 줄" data-ui-item={p.label} onClick={() => go({ page: 'settings', part: p.key })}>
                <span className="label">{p.label}</span>
              </button>
            ))}
          </Fragment>
        ))}
      </div>
    </SideTabs>
  )
}

export function SettingsPage({ ui, onChange, part, pr, item, sub, onSaved }: { ui: UiSettings; onChange(patch: Partial<UiSettings>): void; part?: string; pr?: number; item?: string; sub?: AgentSub; onSaved(message: string): void }) {
  const multi = useMultiDevice()
  const cur = partOf(part)
  const agentSub = sub ?? AGENT_SUBS[0]
  const bundledApp = useBundledApp()
  const admin = useAdmin()
  const show = (key: string) => cur === key
  const reposAt = useReveal<HTMLElement>(part === 'repos')
  const phoneAt = useReveal<HTMLElement>(part === 'phone' && multi)
  const resetUi = (keys: readonly (keyof UiSettings)[]) => onChange(Object.fromEntries(keys.map((k) => [k, DEFAULT_UI[k]])) as Partial<UiSettings>)
  function choice<K extends keyof typeof UI_OPTIONS>(key: K, render?: (v: UiSettings[K]) => ReactNode) {
    const options = UI_OPTIONS[key] as unknown as readonly UiSettings[K][]
    // 선택지가 넷 이상이면 고르기 상자 (.agents/design/design-system.md 3절 「고르기 상자」: 버튼 묶음은 셋까지)
    // 글자로 된 이름일 때만: <option> 안에는 그림(색 견본 등)을 넣을 수 없다
    if (options.length >= 4 && options.every((v) => typeof (render ? render(v) : '') === 'string')) return (
      <Select className="set-pick" data-ui="고르기" value={String(ui[key])} onChange={(e) => { const v = options.find((x) => String(x) === e.target.value); if (v !== undefined) onChange({ [key]: v } as Partial<UiSettings>) }}>
        {options.map((v) => <option key={String(v)} value={String(v)}>{render ? render(v) : LABEL[key]?.[String(v)] ?? String(v)}</option>)}
      </Select>
    )
    return (
      <Segmented small role="radiogroup" data-ui="고르기">
        {options.map((v) => (
          <button key={String(v)} role="radio" aria-checked={ui[key] === v} className={ui[key] === v ? 'on' : ''} onClick={() => onChange({ [key]: v } as Partial<UiSettings>)}>
            {render ? render(v) : LABEL[key]?.[String(v)] ?? String(v)}
          </button>
        ))}
      </Segmented>
    )
  }
  const screenKeys = ['language', 'theme', 'fontSize', 'density', 'accent', 'highlightColor'] as const
  const screenChanged = screenKeys.some((k) => ui[k] !== DEFAULT_UI[k])
  const partKeys = ['partRadius', 'partHeight', 'partOn', 'linkWeight', 'linkUnderline'] as const
  const partsChanged = partKeys.some((k) => ui[k] !== DEFAULT_UI[k])
  if (cur === 'latex') {
    const editorKeys = ['editorFont', 'editorSize', 'editorLineHeight'] as const
    const editorChanged = editorKeys.some((k) => ui[k] !== DEFAULT_UI[k])
    return (
      <LatexSetupPage onSaved={onSaved} scrollTo={part === 'editor' ? 'latex-editor' : undefined} editor={
        <section id="latex-editor" data-ui="LaTeX 편집기">
          <SecHead>
            <h2>{t('편집기', 'Editor')}</h2><span className="sp" />
            <Button data-ui="기본값 버튼" disabled={!editorChanged} onClick={() => resetUi(editorKeys)}>{t('기본값으로 되돌리기', 'Reset to defaults')}</Button>
          </SecHead>
          <div className="set-rows">
            <Row name="글꼴" label={t('글꼴', 'Font')} desc={t('고정폭 글꼴. 한글은 시스템 글꼴로 보입니다.', 'Monospace font. Korean text uses the system font.')}>{choice('editorFont')}</Row>
            <Row name="글자 크기" label={t('글자 크기', 'Font size')} desc="">{choice('editorSize', (v) => `${v}`)}</Row>
            <Row name="줄 간격" label={t('줄 간격', 'Line spacing')} desc="">{choice('editorLineHeight')}</Row>
          </div>
          <pre className="editor-sample" data-ui="편집기 미리보기" aria-label={t('편집기 미리보기', 'Editor preview')}>
            <span className="c">{t('% 편집기 미리보기', '% Editor preview')}</span>{'\n'}
            <span className="k">\begin</span>{'{proof}\n'}
            {'  '}<span className="m">$V - E + F = 2$</span>{t(' 이므로\n', ', so\n')}
            {'  '}<span className="k">\deg</span>{t('(v) ≤ 5 인 꼭짓점을 고르면 …\n', '(v) ≤ 5 gives a vertex …\n')}
            <span className="k">\end</span>{'{proof}'}
          </pre>
        </section>
      } />
    )
  }

  return (
    <main className="stage full set-page" data-ui="설정">
      <section className="pane">
        <div className="scroll">
          <div className="page-body">
            {show('update') && <section data-ui="앱 업데이트 묶음">
              <SecHead><h2>{t('앱 기본정보', 'About this app')}</h2></SecHead>
              <AppInfo pr={pr} update={<>
                <SecHead><h2>{t('업데이트', 'Update')}</h2></SecHead>
                <AppUpdate />
                {!bundledApp && <p className="set-desc" title={t('이 컴퓨터에서 남긴 피드백은 함께 커밋해 올립니다. 앱 코드를 고쳐 두었다면 받지 않고 이유를 보여 줍니다. 연구 저장소는 바꾸지 않습니다.', 'Feedback left on this computer is committed and pushed with it. If the app code has local changes, the update is skipped and the reason is shown. Research repositories are not changed.')}>{t('새 버전을 받아 앱을 다시 시작합니다.', 'Downloads the new version and restarts the app.')}</p>}
                <InstallSection onSaved={onSaved} />
              </>} />
            </section>}

            {show('backup') && <section data-ui="백업 묶음">
              <SecHead><h2>{t('백업', 'Backup')}</h2></SecHead>
              <BackupSettings onUi={onChange} />
            </section>}

            {show('sync') && <section data-ui="동기화 묶음">
              <SecHead><h2>{t('동기화', 'Sync')}</h2></SecHead>
              <AccountSync onSaved={onSaved} />
              <SyncSettings />
            </section>}

            {/* 프로젝트 저장소 (12/23에 레일에서 옮김, 명세 161부터 동기화 쪽의 절): 모든 프로젝트의 표와 앱 저장소. 주소 #/settings/repos는 이 절로 */}
            {show('sync') && <section data-ui="모든 저장소" ref={reposAt}>
              <SecHead><h2>{t('프로젝트 저장소', 'Project repositories')}</h2></SecHead>
              <RepoSettings />
            </section>}

            {show('storage') && <section data-ui="저장 공간 묶음">
              <SecHead><h2>{t('저장 공간', 'Storage')}</h2></SecHead>
              <StorageSettings />
            </section>}

            {/* 여러 기기로 쓰기 (12/2): 예전 기기 관리 자리. 부위 이름(data-ui)은 옛 피드백과 맞게 그대로 */}
            {show('devices') && <section data-ui="기기 관리">
              <SecHead><h2>{t('여러 기기로 쓰기', 'Use on several devices')}</h2></SecHead>
              <MultiDeviceSettings />
            </section>}
            {show('devices') && multi && <section data-ui="폰에서 보기 묶음" ref={phoneAt}>
              <SecHead><h2>{t('폰에서 보기', 'On your phone')}</h2></SecHead>
              <PhoneSettings />
            </section>}
            {show('devices') && multi && <ElsewhereSection reveal={part === 'elsewhere'} />}

            {/* 쪽 제목은 하위 쪽 이름 (12/1): 어느 설정인지는 왼쪽 목록의 「에이전트」가 보인다 */}
            {show('agents') && agentSub === 'rules' && <CommonRulesSettings onSaved={onSaved} />}
            {show('agents') && agentSub === 'environments' && <EnvironmentsPage env={item} onSaved={onSaved} />}
            {show('agents') && agentSub !== 'rules' && agentSub !== 'environments' && <section data-ui="에이전트 묶음" data-sub={agentSub}>
              <SecHead><h2>{AGENT_SUB_NAME[agentSub]()}</h2></SecHead>
              <AgentSettings sub={agentSub} onSaved={onSaved} />
            </section>}

            {show('alerts') && <section data-ui="알림 묶음">
              <SecHead><h2>{t('알림', 'Notifications')}</h2></SecHead>
              <AlertSettings />
            </section>}

            {show('features') && <section data-ui="기능 묶음">
              <SecHead><h2>{t('확장 기능', 'Extensions')}</h2></SecHead>
              <FeatureSettings item={item} />
            </section>}

            {show('admin') && admin && <section data-ui="관리자 · 개발자 묶음">
              <SecHead><h2>{t('관리자 · 개발자', 'Admin and developer')}</h2></SecHead>
              <AdminDevSettings />
            </section>}

            {show('formats') && <OutputFormatSettings ui={ui} onChange={onChange} />}

            {show('library') && <LibrarySettings onSaved={onSaved} section={part === 'papers' ? 'library-papers' : part} />}

            {show('screen') && <section data-ui="화면">
              <SecHead>
                <h2>{t('화면', 'Display')}</h2><span className="sp" />
                <Button data-ui="기본값 버튼" disabled={!screenChanged} onClick={() => resetUi(screenKeys)}>{t('기본값으로 되돌리기', 'Reset to defaults')}</Button>
              </SecHead>
              <div className="set-rows">
                <Row name="언어" label={t('언어', 'Language')} desc={t('시스템 따름은 브라우저 언어. 바꾸면 다시 엽니다.', 'System follows the browser. Changing it reloads.')}>{choice('language')}</Row>
                <Row name="테마" label={t('테마', 'Theme')} desc={t('시스템 따름은 컴퓨터의 라이트 · 다크를 따릅니다.', 'System follows your computer\'s light or dark setting.')}>{choice('theme')}</Row>
                <Row name="글자 크기" label={t('글자 크기', 'Font size')} desc={t('메뉴·본문·표의 글자. 편집기 글자는 따로 정합니다.', 'Text in menus, notes and tables. The editor has its own size.')}>{choice('fontSize')}</Row>
                <Row name="화면 밀도" label={t('화면 밀도', 'Density')} desc={t('여백의 크기. 촘촘하게 하면 한 화면에 더 많이 보입니다.', 'Amount of spacing. Compact fits more on one screen.')}>{choice('density')}</Row>
                <Row name="강조 색" label={t('강조 색', 'Accent color')} desc={t('주 버튼과 선택 표시의 색. 상태 색과 겹치지 않는 것만.', 'Primary buttons and selection. Only colors unlike status colors.')}>
                  {choice('accent', (v) => <><span className="swatch" style={{ background: SWATCH[v] }} />{LABEL.accent![v]}</>)}
                </Row>
                <Row name="하이라이트 처음 색" label={t('하이라이트 처음 색', 'Default highlight color')} desc={t('고른 글 메뉴에서 처음 고르는 색입니다.', 'The color first picked in the selection menu.')}>
                  <PaintDots color={ui.highlightColor} onChange={(highlightColor) => onChange({ highlightColor })} />
                </Row>
              </div>
            </section>}

            {show('screen') && <section data-ui="부품 모양">
              <SecHead>
                <h2>{t('부품 모양', 'Component look')}</h2><span className="sp" />
                <Button data-ui="기본값 버튼" disabled={!partsChanged} onClick={() => resetUi(partKeys)}>{t('기본값으로 되돌리기', 'Reset to defaults')}</Button>
              </SecHead>
              <div className="set-rows">
                <Row name="모서리" label={t('모서리', 'Corners')} desc={t('버튼 · 고르기 상자 · 태그 · 카드의 둥글기.', 'Roundness of buttons, selects, tags and cards.')}>{choice('partRadius')}</Row>
                <Row name="버튼 높이" label={t('버튼 높이', 'Button height')} desc={t('버튼 · 아이콘 버튼 · 입력란 · 고르기 상자. 폰은 따로 큽니다.', 'Buttons, icon buttons, inputs and selects. The phone keeps its larger size.')}>{choice('partHeight')}</Row>
                <Row name="켜짐 표시" label={t('켜짐 표시', 'On state')} desc={t('열림 · 고름 상태의 버튼과 세그먼트.', 'Buttons and segments that are open or picked.')}>{choice('partOn')}</Row>
                <Row name="글자 버튼 굵기" label={t('글자 버튼 굵기', 'Text button weight')} desc={t('글 사이의 행동과 링크.', 'Actions and links within text.')}>{choice('linkWeight')}</Row>
                <Row name="글자 버튼 밑줄" label={t('글자 버튼 밑줄', 'Text button underline')} desc={t('늘 그으면 링크인 줄 알아보기 쉽습니다.', 'Always underlined makes links easier to spot.')}>{choice('linkUnderline')}</Row>
              </div>
              <PartsSample />
            </section>}

          </div>
        </div>
      </section>
    </main>
  )
}

/** `name` is the feedback part name (data-ui, kept Korean); `label` is what the screen shows. 모양은 설정 절의 기준 줄 (SetRow.tsx) */
function Row({ name, label = name, desc, children }: { name: string; label?: string; desc: string; children: ReactNode }) {
  return <SetRow ui={name} name={label} desc={desc || undefined}>{children}</SetRow>
}

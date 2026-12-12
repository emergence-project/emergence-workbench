// 받는 지침 (12/4 D1): 대화 종류마다 다른 글을 만들고, 프롬프트에 그 글이 들어가는지
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { agentGuide, devReportOn, GUIDE_KINDS, guideSkills } from './agentGuide.js'
import { appBriefFor, briefFor, GUIDE_AT_END } from './agentPrompts.js'
import { appFile } from './agentPaths.js'

let tmp: string, configDir: string, repo: string
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-guide-'))
  configDir = path.join(tmp, 'config')
  repo = path.join(tmp, 'repo')
  const rules = path.join(configDir, 'personal', 'rules')
  fs.mkdirSync(rules, { recursive: true })
  fs.mkdirSync(repo)
  fs.writeFileSync(path.join(rules, 'all.md'), '---\ntitle: 모든 에이전트\n---\n# 모든 에이전트 원칙\n\n- 두괄식 ALL\n')
  fs.writeFileSync(path.join(rules, 'app-dev.md'), '# 앱 개발 원칙\n\n- 버그는 바로 APPDEV\n')
  fs.writeFileSync(path.join(rules, 'research.md'), '# 연구 원칙\n\n- 물리 검토는 사람 RESEARCH\n')
  fs.writeFileSync(path.join(repo, 'AGENTS.md'), '# 이 저장소\n\n- 계획 먼저 REPO\n')
  delete process.env.RW_COMMON_RULES
})
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

const g = (kind: (typeof GUIDE_KINDS)[number]) => agentGuide({ kind, configDir, repo })

describe('대화 종류마다 받는 지침 (agentGuide)', () => {
  it('앱 고치기 · 피드백: 작업 · 개발 원칙과 관리 방침, 사용자 원칙 「모든 에이전트」만. 앱의 AGENTS.md. 저장소 규칙 층은 없다', () => {
    for (const kind of ['app', 'feedback'] as const) {
      const t = g(kind)
      for (const x of ['### 기본 원칙', '### 개발 원칙', '### 관리 방침', '### rules/all.md', 'ALL']) expect(t, `${kind} ${x}`).toContain(x)
      expect(t, '앱 개발 원칙 파일은 12/7에 지웠다: 남아 있어도 받지 않는다').not.toContain('APPDEV')
      expect(t).not.toContain('RESEARCH')
      expect(t).not.toContain('## 저장소 규칙')
      expect(t).not.toContain('title: 모든 에이전트')
    }
  })

  it('12/9 떼어 두기: 앱 안 대화는 고정 사본 app-guide/를, 앱 밖 개발은 로컬 .agents/를 받는다', () => {
    for (const kind of ['app', 'feedback', 'central', 'project'] as const) {
      const t = g(kind)
      expect(t, kind).toContain('(app-guide/rules/working.md)')
      expect(t, kind).not.toContain('(.agents/rules/')
    }
    const out = g('outside')
    expect(out).toContain('(.agents/rules/working.md)')
    expect(out).toContain('앱 지침(.agents/)')
    expect(out).not.toContain('(app-guide/rules/')
  })

  it('12/9 떼어 두기: 로컬 지침을 고쳐도 앱 안 대화가 받는 글과 스킬은 사본 그대로다 (12/9 독립 검토)', () => {
    const root = path.join(tmp, 'app')
    const put = (f: string, t: string) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t) }
    put('AGENTS.md', '# AGENTS.md\n\n- LOCAL-AGENTS\n')
    put('.agents/rules/working.md', '# 기본 원칙\n\n- LOCAL-WORKING\n')
    put('.agents/skills/local-only/SKILL.md', '---\nname: local-only\ndescription: L\n---\n')
    put('app-guide/AGENTS.md', '# AGENTS.md\n\n- FROZEN-AGENTS\n')
    put('app-guide/rules/working.md', '# 기본 원칙\n\n- FROZEN-WORKING\n')
    put('app-guide/skills/frozen-only/SKILL.md', '---\nname: frozen-only\ndescription: F\n---\n')
    for (const kind of ['app', 'feedback', 'central', 'project'] as const) {
      const t = agentGuide({ kind, configDir, repo, root })
      expect(t, kind).toContain('FROZEN-WORKING')
      expect(t, kind).not.toContain('LOCAL-')
      expect(t, kind).not.toContain('local-only')
    }
    expect(agentGuide({ kind: 'app', configDir, repo, root })).toContain('frozen-only')
    const out = agentGuide({ kind: 'outside', configDir, repo, root })
    expect(out).toContain('LOCAL-AGENTS')
    expect(out).toContain('local-only')
    expect(out).not.toContain('FROZEN-')
  })
  it('12/12 개발 기간 규칙: 관리자 앱의 앱 안 대화만 app-guide/rules/dev-period.md를 받는다', () => {
    for (const kind of ['app', 'feedback', 'central', 'project'] as const) {
      expect(agentGuide({ kind, configDir, repo, devReport: true }), kind).toContain('(app-guide/rules/dev-period.md)')
      expect(agentGuide({ kind, configDir, repo, devReport: false }), kind).not.toContain('dev-period.md')
      expect(agentGuide({ kind, configDir, repo }), kind).not.toContain('dev-period.md')
    }
    expect(agentGuide({ kind: 'outside', configDir, repo, devReport: true })).not.toContain('dev-period.md')
  })
  it('12/12 설정 › 관리자 · 개발자: 관리자 앱에서 끄지 않았을 때만 받는다 (처음은 켬)', () => {
    expect(devReportOn(false, {})).toBe(true)
    expect(devReportOn(false, { devReport: 'off' })).toBe(false)
    expect(devReportOn(true, {})).toBe(false)
    expect(devReportOn(true, { devReport: 'off' })).toBe(false)
  })

  it('프로젝트: 기본 원칙만(개발 원칙 없음), 「모든 에이전트」 · 「연구」, 그 저장소의 AGENTS.md', () => {
    const t = g('project')
    for (const x of ['### 기본 원칙', 'ALL', 'RESEARCH', '## 저장소 규칙', '### 이 저장소 (AGENTS.md)', 'REPO']) expect(t, x).toContain(x)
    expect(t).not.toContain('### 개발 원칙')
    expect(t).not.toContain('APPDEV')
  })

  it('중앙: 저장소 규칙 층이 없다', () => {
    const t = g('central')
    expect(t).toContain('RESEARCH')
    expect(t).not.toContain('## 저장소 규칙')
    expect(t).not.toContain('REPO')
  })

  it('앱 밖 개발: 저장소에서 읽는 AGENTS.md와 .agents/rules/, 사용자 원칙 「모든 에이전트」', () => {
    const t = g('outside')
    for (const x of ['### AGENTS.md', '### Core principles (.agents/rules/working.md)', '### Development principles (.agents/rules/development.md)', '스킬 `rw-pr`']) expect(t, x).toContain(x)
    expect(t).toContain(fs.readFileSync(appFile('.agents/rules/management.md'), 'utf8').split('\n').slice(2).join('\n').trim())
    expect(t).not.toContain('APPDEV')
    expect(t).not.toContain('RESEARCH')
  })

  it('다섯 종류가 서로 다른 글이다. 피드백 대화만 피드백 처리 규칙을 받는다 (12/4 D2)', () => {
    expect(new Set(GUIDE_KINDS.map(g)).size).toBe(5)
    expect(g('feedback')).toContain('### 피드백 처리 규칙')
    for (const k of ['app', 'central', 'project', 'outside'] as const) expect(g(k), k).not.toContain('### 피드백 처리 규칙')
  })

  it('사용자 원칙이 없으면 그렇다고 적는다', () => {
    expect(agentGuide({ kind: 'central', configDir: path.join(tmp, 'none') })).toContain('(아직 없다: 설정 › 공통 규칙)')
  })
})

describe('안내 끝에 받는 지침을 붙인다', () => {
  it('앱 고치기: AGENTS.md를 읽으라고 하지 않고, 끝에 그 글을 붙인다. 말은 설정을 따른다', () => {
    const guide = g('app')
    const b = appBriefFor({ branch: 'claude/x', write: 'notes', guide, lang: 'en' })
    expect(b).toContain(GUIDE_AT_END)
    expect(b).not.toContain('Read AGENTS.md once')
    expect(b.endsWith(guide.trim())).toBe(true)
    expect(b).toContain('Write to the user in English')
    expect(appBriefFor({ branch: 'claude/x', write: 'notes' })).toContain('Read AGENTS.md once')
  })

  it('프로젝트 · 중앙: rules부터 시작하라고 하지 않고, 끝에 그 글을 붙인다', () => {
    const guide = g('project')
    const o = { rid: 'p1', title: 'P', scope: { kind: 'project' as const }, write: 'notes' as const, others: [] }
    const b = briefFor({ ...o, guide })
    expect(b).toContain(GUIDE_AT_END)
    expect(b).not.toContain('Start with the workbench MCP tools: rules')
    expect(b.endsWith(guide.trim())).toBe(true)
    expect(b).toContain('Write to the user in Korean')
    expect(briefFor(o)).toContain('Start with the workbench MCP tools: rules (project p1)')
  })
})

describe('대화 종류마다 받는 스킬 (guideSkills)', () => {
  const skill = (root: string, name: string) => { const d = path.join(root, '.claude', 'skills', name); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'SKILL.md'), `---\nname: ${name}\n---\n`) }
  afterEach(() => { delete process.env.RW_CLAUDE_HOME })
  it('중앙은 사용자 스킬만, 프로젝트는 그 저장소의 것도. 이름이 같으면 사용자 스킬만 든다. 앱 저장소의 스킬에는 정본 절이 붙는다', () => {
    process.env.RW_CLAUDE_HOME = tmp
    skill(tmp, 'mine'); skill(repo, 'mine'); skill(repo, 'fit')
    expect(guideSkills('central', repo)).toEqual({ user: ['mine'], repo: [] })
    expect(guideSkills('project', repo)).toEqual({ user: ['mine'], repo: [{ name: 'fit' }] })
    expect(guideSkills('app').repo).toContainEqual({ name: 'rw-pr', section: 'building/pull-requests' })
  })
})

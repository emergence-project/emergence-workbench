// 받는 지침 (12/4 D1): 대화 종류마다 다른 글을 만들고, 프롬프트에 그 글이 들어가는지
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { agentGuide, devReportOn, GUIDE_KINDS } from './agentGuide.js'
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
  // 예전의 「모든 에이전트」 파일: 남아 있어도 읽지 않는다 (명세 133 PR 6b)
  fs.writeFileSync(path.join(rules, 'all.md'), '---\ntitle: 모든 에이전트\n---\n# 모든 에이전트 원칙\n\n- 두괄식 OLDALL\n')
  fs.writeFileSync(path.join(rules, 'app-dev.md'), '# 앱 개발 원칙\n\n- 버그는 바로 APPDEV\n')
  fs.writeFileSync(path.join(rules, 'research.md'), '# 연구 원칙\n\n- 물리 검토는 사람 RESEARCH\n')
  fs.writeFileSync(path.join(repo, 'AGENTS.md'), '# 이 저장소\n\n- 계획 먼저 REPO\n')
  delete process.env.RW_COMMON_RULES
})
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

const g = (kind: (typeof GUIDE_KINDS)[number]) => agentGuide({ kind, configDir, repo })

describe('대화 종류마다 받는 지침 (agentGuide)', () => {
  it('앱 고치기 · 피드백: 작업 · 개발 원칙과 관리 방침, 앱의 AGENTS.md. 사용자 원칙과 저장소 규칙 층은 없다', () => {
    for (const kind of ['app', 'feedback'] as const) {
      const t = g(kind)
      for (const x of ['### Core principles', '### Development principles', '### Management policy', '(없다: 앱을 개발하는 에이전트의 원칙은 앱 지침에 모두 있다)']) expect(t, `${kind} ${x}`).toContain(x)
      expect(t, '앱 개발 원칙 파일은 12/7에 지웠다: 남아 있어도 받지 않는다').not.toContain('APPDEV')
      expect(t).not.toContain('RESEARCH')
      expect(t).not.toContain('## 저장소 규칙')
      expect(t).not.toContain('OLDALL')
    }
  })

  it('명세 133 C11: 모든 대화가 AGENTS.md와 .agents/의 글을 받는다', () => {
    for (const kind of GUIDE_KINDS) {
      expect(g(kind), kind).toContain(kind === 'project' || kind === 'library' ? '(.agents/rules/research-use.md)' : '(.agents/rules/working.md)') // 연구 대화는 명세 136
      expect(g(kind), kind).toContain('앱 지침(.agents/)')
      expect(g(kind), kind).not.toContain('app-guide')
    }
    // 앱을 개발하는 에이전트는 앱 안과 앱 밖이 같은 앱 지침을 받는다
    const layer = (t: string) => t.slice(t.indexOf('## 앱 지침'), t.indexOf('## 사용자 원칙'))
    expect(layer(g('app'))).toBe(layer(g('outside')))
  })
  it('앱 개발에만 걸리는 말은 연구 대화가 받는 지침에 없다 (명세 133)', () => {
    for (const x of ['.agents/specs/', '.agents/notes/', '.agents/decisions.md', 'rw-pr', 'claude/*', 'high-risk']) {
      expect(g('project'), x).not.toContain(x)
      expect(g('app'), x).toContain(x)
    }
  })
  it('Codex는 스스로 읽는 글을 받지 않는다: 앱 개발은 앱이 넣는 글만, 프로젝트는 저장소의 AGENTS.md를 뺀다 (명세 133 C6)', () => {
    const c = (kind: (typeof GUIDE_KINDS)[number], r = repo) => agentGuide({ kind, configDir, repo: r, devReport: true, agent: 'codex' })
    for (const kind of ['app', 'feedback'] as const) {
      const t = c(kind)
      for (const x of ['### Core principles', '### Development principles', '### Management policy', '스킬 `rw-pr`']) expect(t, `${kind} ${x}`).not.toContain(x)
      for (const x of ['`AGENTS.md` · `.agents/rules/working.md` · `.agents/rules/development.md` · `.agents/rules/management.md`', '(.agents/rules/dev-period.md)']) expect(t, `${kind} ${x}`).toContain(x)
      expect(t.includes('### 피드백 처리 규칙'), kind).toBe(kind === 'feedback')
    }
    // 중앙은 작업 폴더가 앱 저장소여도 스스로 읽지 않으므로 그대로 받는다
    expect(c('central')).toBe(agentGuide({ kind: 'central', configDir, repo, devReport: true }))
    expect(c('project')).not.toContain('REPO')
    expect(c('project')).toContain('스스로 읽는 글이라 여기에 넣지 않았다: `AGENTS.md`')
    expect(c('project')).toContain('### Rules for research')
    // 따로 쓴 CLAUDE.md는 Codex가 읽지 않으므로 넣는다. 스스로 다 읽지 못하는 AGENTS.md도 넣는다
    fs.writeFileSync(path.join(repo, 'CLAUDE.md'), '# C\n\n- ONLY-CLAUDE\n')
    expect(c('project')).toContain('ONLY-CLAUDE')
    fs.appendFileSync(path.join(repo, 'AGENTS.md'), 'x'.repeat(33 * 1024))
    expect(c('project')).toContain('REPO')
    fs.rmSync(path.join(repo, 'AGENTS.md'))
    expect(c('project')).not.toContain('스스로 읽는 글')
  })

  it('12/12 개발 기간 규칙: 관리자 앱의 앱 안 대화만 .agents/rules/dev-period.md를 받는다', () => {
    for (const kind of ['app', 'feedback', 'central', 'project'] as const) {
      expect(agentGuide({ kind, configDir, repo, devReport: true }), kind).toContain('(.agents/rules/dev-period.md)')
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

  it('프로젝트: 연구 규칙만(기본 원칙 · 개발 원칙 없음, 명세 136), 설정 › 공통 규칙, 그 저장소의 AGENTS.md', () => {
    const t = g('project')
    expect(t).not.toContain('### Core principles')
    for (const x of ['### Rules for research', 'RESEARCH', '## 저장소 규칙', '### 이 저장소 (AGENTS.md)', 'REPO']) expect(t, x).toContain(x)
    expect(t).not.toContain('### Development principles')
    expect(t).not.toContain('APPDEV')
    // Working principles는 연구 지침에 이미 있어 따로 받지 않는다 (명세 133의 고침 줄)
    expect(t).not.toContain('### Working principles (AGENTS.md)'); expect(t).not.toContain('OLDALL')
  })

  it('중앙: 저장소 규칙 층이 없다. AGENTS.md에서는 「Working principles」 절만 한 번 받는다 (명세 133 C35)', () => {
    const t = g('central')
    expect(t).toContain('RESEARCH')
    expect(t.match(/Goal-Driven Execution/g)).toHaveLength(1)
    expect(t).toContain('### Working principles (AGENTS.md)\n\n1. Goal-Driven Execution')
    expect(t).toContain('Write Concisely'); expect(t).not.toContain('When developing the app'); expect(t).not.toContain('agent:dev-status'); expect(t).not.toContain('OLDALL')
    expect(t.indexOf('### Working principles')).toBeLessThan(t.indexOf('### Core principles'))
    expect(t).not.toContain('## 저장소 규칙')
    expect(t).not.toContain('REPO')
  })

  it('앱 밖 개발: 저장소에서 읽는 AGENTS.md와 .agents/rules/', () => {
    const t = g('outside')
    for (const x of ['### AGENTS.md', '### Core principles (.agents/rules/working.md)', '### Development principles (.agents/rules/development.md)', '스킬 `rw-pr`']) expect(t, x).toContain(x)
    expect(t).toContain(fs.readFileSync(appFile('.agents/rules/management.md'), 'utf8').split('\n').slice(2).join('\n').trim())
    expect(t).not.toContain('APPDEV')
    expect(t).not.toContain('RESEARCH')
    // 앱을 개발하는 대화는 AGENTS.md를 통째로 받아 그 절을 한 번만 받는다
    for (const k of ['outside', 'app', 'feedback'] as const) expect(g(k).match(/Goal-Driven Execution/g), k).toHaveLength(1)
  })

  it('다섯 종류가 서로 다른 글이다. 피드백 대화만 피드백 처리 규칙을 받는다 (12/4 D2)', () => {
    expect(new Set(GUIDE_KINDS.map(g)).size).toBe(5)
    expect(g('feedback')).toContain('### 피드백 처리 규칙')
    for (const k of ['app', 'central', 'project', 'outside'] as const) expect(g(k), k).not.toContain('### 피드백 처리 규칙')
  })

  it('사용자 원칙이 없으면 그렇다고 적는다', () => {
    expect(agentGuide({ kind: 'central', configDir: path.join(tmp, 'none') })).toContain('(아직 없다: 설정 › 공통 규칙)')
    expect(agentGuide({ kind: 'project', configDir: path.join(tmp, 'none'), repo })).toContain('(아직 없다: 설정 › 공통 규칙)')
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
    expect(briefFor({ ...o, rid: '_central', guide: g('central') })).toContain(GUIDE_AT_END)
    expect(b).toContain('Follow the standing guidance at the end.')
    expect(b).not.toContain('Start with the workbench MCP tools: rules')
    expect(b.endsWith(guide.trim())).toBe(true)
    expect(b).toContain('Write to the user in Korean')
    expect(briefFor(o)).toContain('Start with the workbench MCP tools: rules (project p1)')
  })
})

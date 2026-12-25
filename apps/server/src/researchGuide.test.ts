// 프로젝트 · 라이브러리 대화가 받는 앱의 글 (명세 136 C2 · C3 · C4 · C9). 대화를 열 때 쓰는 함수가 만든 글을 그대로 잰다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LIBRARY_RID } from '@rw/core'
import { CENTRAL_RID, DEBATE_RID } from '@rw/core/contract/agentChats'
import { agentEnvironment, received } from './agentEnvironments.js'
import { agentGuide } from './agentGuide.js'
import { noteToolsOn } from './agentNoteTools.js'
import { briefFor } from './agentPrompts.js'
import { createMcpServer } from './mcp.js'
import { SAFETY, SAFETY_APP } from './mcpInstructions.js'
import { registeredTools } from './mcpResearchWrites.js'

const RULES = '.agents/rules/research-use.md'
const IDS = [['trial'], [LIBRARY_RID]] as const
let tmp: string, configDir: string, repo: string
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-research-guide-'))
  configDir = path.join(tmp, 'config'); repo = path.join(tmp, 'repo')
  fs.mkdirSync(repo)
})
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

const got = (id: string) => received('project', { configDir, boxed: true, appBoxed: false, devReport: false, project: { id, title: 'Trial project', repo } }).system
/** 그 대화에 여는 앱 MCP (routes/agentChats.ts mcpFor와 같은 값) */
const server = (id: string, noteTools?: boolean) => createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', chat: 'c', notesOff: !noteToolsOn({ rid: id, scope: { kind: 'project' }, noteTools }) })
const instructions = (s: ReturnType<typeof createMcpServer>): string => String(Reflect.get(s.server, '_instructions'))
const names = (s: ReturnType<typeof createMcpServer>, on = true) => registeredTools(s).filter((t) => !on || t.on).map((t) => t.name)
/** 어느 대화든 받을 수 있는 도구의 이름 (밑줄이 있는 것만: rules · about은 보통 낱말이기도 하다) */
const everyTool = () => new Set([{ chat: 'c', main: true, naming: true, converts: true }, { central: true, groupRoom: true }, { appChat: 'c', chat: 'c', screen: true }, { outside: true }]
  .flatMap((o) => names(createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', ...o }), false)).filter((n) => n.includes('_')))
const named = (text: string) => { const all = everyTool(); return [...new Set(text.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? [])].filter((w) => all.has(w)) }

describe('연구 대화가 받는 앱의 글 (명세 136)', () => {
  it.each(IDS)('C2 5,000자를 넘지 않는다: %s', (id) => {
    expect(got(id)).toContain('##### 물음') // 답 · 물음 양식도 넣어서 잰다
    expect([...got(id)].length).toBeLessThanOrEqual(5000)
  })

  it.each(IDS)('C3 앱이 정하는 넷이 있고, 앱 개발의 PR 규칙은 없다: %s', (id) => {
    const text = got(id)
    expect(text).toContain(`(${RULES})`)
    for (const x of ['Every claim has evidence', 'Only the user confirms', 'Manuscripts and raw data are protected', 'Stop and ask']) expect(text, x).toContain(x)
    // 멈추고 묻는 넷과 git으로 되돌릴 수 없는 일의 목록이 빠지지 않는다
    for (const x of ['the goal or the done conditions', 'work git cannot undo', 'work outside the request', 'did not finish as agreed', 'format of stored data', 'git history', 'not in git', 'a public repository', 'even if no permission card appears']) expect(text, x).toContain(x)
    expect(text).not.toMatch(/working\.md|pull request|CI is green|high-risk|\bmerg|「?사용자는 <대상>/i)
  })

  it.each([['trial', false], ['trial', true], [LIBRARY_RID, false]] as const)('C3 켜지지 않은 도구를 말하지 않는다: %s, 노트 쓰기 %s', (id, on) => {
    const s = server(id, on), have = names(s)
    expect(named(got(id)).filter((n) => !have.includes(n)), '받는 글').toEqual([])
    expect(named(instructions(s)).filter((n) => !have.includes(n)), '도구 안내').toEqual([])
    // 노트를 쓰는 순서는 그 도구를 받는 대화에만 적는다
    expect(instructions(s).includes('edit_note with baseHash')).toBe(have.includes('edit_note'))
  })

  it('C3 노트 쓰기가 꺼진 대화는 무엇이 꺼졌고 어떻게 켜는지 안다. 라이브러리에는 그 스위치가 없다', () => {
    expect(got('trial')).toContain('노트 쓰기 허용')
    expect(instructions(server('trial'))).toContain('Allow note writing')
    expect(got(LIBRARY_RID)).not.toContain('노트 쓰기 허용')
    expect(instructions(server(LIBRARY_RID))).not.toContain('Allow note writing')
  })

  it('C4 프로젝트의 AGENTS.md와 저장소 스킬이 들어가고, 프로젝트가 앞선다는 줄과 느슨해지지 않는 것의 줄이 함께 있다', async () => {
    fs.writeFileSync(path.join(repo, 'AGENTS.md'), '# This repository\n\n- REPO-RULE\n')
    fs.mkdirSync(path.join(repo, '.claude/skills/theirs'), { recursive: true })
    fs.writeFileSync(path.join(repo, '.claude/skills/theirs/SKILL.md'), '---\nname: theirs\ndescription: d\n---\nbody\n')
    const e = await agentEnvironment('project', { configDir, boxed: true, appBoxed: false, project: { id: 'trial', title: 'T', repo } })
    const text = e.texts[0]!.text
    expect(text).toContain('REPO-RULE')
    expect(e.skills.repo.map((s) => s.name)).toEqual(['theirs'])
    expect(text).toContain("The project's guidance comes first")
    expect(text).toContain('It never loosens the four rules below, the sandbox or the permission checks')
  })

  it('C9 중앙 · 토론 · 앱 개발은 기본 원칙을 그대로 받는다', () => {
    for (const kind of ['central', 'app', 'feedback', 'outside'] as const) {
      expect(agentGuide({ kind, configDir }), kind).toContain('(.agents/rules/working.md)')
      expect(agentGuide({ kind, configDir }), kind).not.toContain('research-use.md')
    }
    for (const rid of [CENTRAL_RID, DEBATE_RID]) expect(briefFor({ rid, title: 'T', scope: { kind: 'all' }, write: 'read', others: [], guide: 'G' })).toContain('app principles from About')
    for (const o of [{ central: true }, { appChat: 'c', chat: 'c' }]) expect(instructions(createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', ...o }))).toContain('edit_note with baseHash')
  })

  it('안전 규칙은 모든 연구에 맞는 말로 적는다. 중앙과 앱 개발 대화는 전의 글을 받는다', () => {
    expect(SAFETY).toContain('Only the user approves research results')
    expect(SAFETY).toContain('Edit manuscripts only when the user asks')
    expect(SAFETY).not.toMatch(/LaTeX|physics/)
    expect(SAFETY_APP).toContain('Only the user approves physics and mathematics')
    expect(SAFETY_APP).toContain('Edit manuscripts (LaTeX manuscripts) only when the user asks')
  })
})

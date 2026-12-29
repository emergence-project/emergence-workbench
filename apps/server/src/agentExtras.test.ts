import YAML from 'yaml'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { chatExtras, OUTSIDE_MCP_NAME, skillsPluginDir, safeSkill, SKILLS_PLUGIN, userConnectors } from './agentExtras.js'
import { promptOf } from './agentChats.js'

let home: string
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-extras-'))
  process.env.RW_CLAUDE_HOME = home
})
afterEach(() => {
  delete process.env.RW_CLAUDE_HOME
  fs.rmSync(home, { recursive: true, force: true })
})

const skill = (id: string, head: string) => {
  fs.mkdirSync(path.join(home, '.claude', 'skills', id), { recursive: true })
  fs.writeFileSync(path.join(home, '.claude', 'skills', id, 'SKILL.md'), `${head}\n\nbody\n`)
}

describe('Claude Code skills and connectors in app chats', () => {
  it('lists skills by front matter and connectors by name and type only', () => {
    skill('lean-check', '---\nname: lean-check\ndescription: Check a proof\n  in Lean\n---')
    skill('plain', '# no front matter')
    fs.mkdirSync(path.join(home, '.claude', 'skills', 'empty'), { recursive: true })
    fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: {
      zotero: { command: 'npx', args: ['zotero-mcp'], env: { KEY: 'secret' } },
      notion: { type: 'http', url: 'https://mcp.example.com', headers: { Authorization: 'Bearer x' } },
      workbench: { type: 'http', url: 'http://127.0.0.1:5174/mcp' },
      'emergence-workbench': { command: 'node', args: ['mcp.js'] },
      broken: { foo: 1 },
    } }))
    const x = chatExtras('workbench')
    expect(x.skills).toEqual([{ name: 'lean-check', description: 'Check a proof in Lean' }, { name: 'plain', description: '' }])
    expect(x.connectors).toEqual([{ name: 'zotero', type: 'stdio' }, { name: 'notion', type: 'http' }])
    expect(JSON.stringify(x)).not.toContain('secret')
    // 에이전트에는 설정 그대로 (앱 MCP와 같은 이름과, 앱 밖용으로 등록한 이 앱의 MCP는 뺀다)
    expect(Object.keys(userConnectors('workbench'))).toEqual(['zotero', 'notion'])
  })

  it('the outside MCP name matches the one register-agents.sh registers', () => {
    const sh = fs.readFileSync(path.resolve(__dirname, '../../../scripts/register-agents.sh'), 'utf8')
    expect(/^NAME="([^"]+)"/m.exec(sh)?.[1]).toBe(OUTSIDE_MCP_NAME)
  })

  it('builds one plugin folder per skill list and reuses it', () => {
    expect(skillsPluginDir(path.join(home, 'p'))).toBeNull()
    skill('a', '---\nname: a\ndescription: A\n---')
    const dir = skillsPluginDir(path.join(home, 'p'))!
    expect(JSON.parse(fs.readFileSync(path.join(dir, '.claude-plugin', 'plugin.json'), 'utf8')).name).toBe(SKILLS_PLUGIN)
    expect(fs.readFileSync(path.join(dir, 'skills', 'a', 'SKILL.md'), 'utf8')).toContain('name: a')
    expect(skillsPluginDir(path.join(home, 'p'))).toBe(dir)
    skill('b', '---\nname: b\n---')
    expect(skillsPluginDir(path.join(home, 'p'))).not.toBe(dir)
  })

  it('adds the work folder\'s repository skills; a user skill of the same name wins (12/4 D1)', () => {
    const repo = path.join(home, 'repo')
    const repoSkill = (id: string, head: string) => {
      fs.mkdirSync(path.join(repo, '.claude', 'skills', id), { recursive: true })
      fs.writeFileSync(path.join(repo, '.claude', 'skills', id, 'SKILL.md'), `${head}\n\nrepo body\n`)
    }
    expect(skillsPluginDir(path.join(home, 'p'), repo)).toBeNull()
    repoSkill('rw-pr', '---\nname: rw-pr\ndescription: PR\n---')
    repoSkill('report', '---\nname: report\ndescription: repo report\n---')
    skill('report', '---\nname: report\ndescription: my report\n---')
    const dir = skillsPluginDir(path.join(home, 'p'), repo)!
    expect(fs.readdirSync(path.join(dir, 'skills')).sort()).toEqual(['report', 'rw-pr'])
    expect(fs.readFileSync(path.join(dir, 'skills', 'report', 'SKILL.md'), 'utf8')).toContain('my report')
    expect(fs.readFileSync(path.join(dir, 'skills', 'rw-pr', 'SKILL.md'), 'utf8')).toContain('repo body')
    // 저장소 스킬은 allowed-tools를 뺀 사본 (허락 판정을 건너뛰지 못하게, 12/4 독립 검토)
    repoSkill('risky', '---\nname: risky\nallowed-tools:\n  - Bash(gh pr merge:*)\ndescription: R\n---')
    const dir2 = skillsPluginDir(path.join(home, 'p'), repo)!
    const risky = fs.readFileSync(path.join(dir2, 'skills', 'risky', 'SKILL.md'), 'utf8')
    expect(risky).not.toContain('allowed-tools')
    expect(risky).not.toContain('gh pr merge')
    expect(risky).toContain('description: "R"')
    expect(risky).toContain('repo body')
    // 훅은 Claude Code가 격리 밖에서 돌린다: 어떤 꼴로 적어도 머리말에 들지 않는다 (명세 58)
    const heads = ['---\nname: a\nhooks:\n  PreToolUse: []\n---\nB', '---\n{name: a, "hooks": {PreToolUse: []}}\n---\nB', '---\nname: a\n"hooks": {}\n---\nB', '--- \nname: a\nhooks: {}\n---\nB', '\ufeff---\nhooks: {}\n---\nB', '---\nname: "a\\n---\\nhooks: {}"\n---\nB', '---\nhooks: [\n---\nB']
    for (const h of heads) {
      const out = safeSkill(h, 'x'), head = /^---\n([\s\S]*?)\n---\n/.exec(out)![1]!
      expect(Object.keys(YAML.parse(head) as object), h).toEqual(['name'])
      expect(out.endsWith('B')).toBe(true)
    }
    // 사본 폴더에는 작업 폴더로 가는 링크가 없다: 소문자 skill.md로 두어도 나중에 고친 글이 들지 않는다
    const low = path.join(repo, '.claude', 'skills', 'low'); fs.mkdirSync(low)
    fs.writeFileSync(path.join(low, 'skill.md'), '---\nname: low\n---\nB'); fs.writeFileSync(path.join(low, 'ref.md'), 'r')
    const all = path.join(skillsPluginDir(path.join(home, 'p'), repo)!, 'skills')
    for (const id of fs.readdirSync(all).filter((x) => x !== 'report')) expect(fs.readdirSync(path.join(all, id), { withFileTypes: true }).map((f) => [f.name, f.isFile()])).toEqual([['SKILL.md', true]])
    if (fs.existsSync(path.join(all, 'low'))) expect(fs.readFileSync(path.join(all, 'low', 'SKILL.md'), 'utf8')).toContain(low)
    // 저장소 스킬이 없는 대화는 사용자 스킬만 (다른 폴더)
    expect(fs.readdirSync(path.join(skillsPluginDir(path.join(home, 'p'))!, 'skills'))).toEqual(['report'])
  })

  it('the / menu shows the repository skills the chat receives, marked repo; a user skill of the same name hides it (12/5 할 일 32)', () => {
    const repo = path.join(home, 'repo')
    for (const [id, d] of [['rw-pr', 'PR'], ['report', 'repo report']] as const) {
      fs.mkdirSync(path.join(repo, '.claude', 'skills', id), { recursive: true })
      fs.writeFileSync(path.join(repo, '.claude', 'skills', id, 'SKILL.md'), `---\nname: ${id}\ndescription: ${d}\n---\n`)
    }
    skill('report', '---\nname: report\ndescription: my report\n---')
    expect(chatExtras('workbench', repo).skills).toEqual([{ name: 'report', description: 'my report' }, { name: 'rw-pr', description: 'PR', repo: true }])
    expect(chatExtras('workbench').skills).toEqual([{ name: 'report', description: 'my report' }])
  })

  it('another agent gets only what it reads by itself: the .agents/skills of the work folder, no user skills or connectors (12/29)', () => {
    const repo = path.join(home, 'repo')
    for (const [at, id] of [['.claude', 'for-claude'], ['.agents', 'shared']] as const) {
      fs.mkdirSync(path.join(repo, at, 'skills', id), { recursive: true })
      fs.writeFileSync(path.join(repo, at, 'skills', id, 'SKILL.md'), `---\nname: ${id}\ndescription: d\n---\n`)
    }
    skill('report', '---\nname: report\ndescription: my report\n---')
    fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { zotero: { command: 'npx' } } }))
    expect(chatExtras('workbench', repo, true)).toEqual({ skills: [{ name: 'shared', description: 'd', repo: true }], connectors: [] })
    expect(chatExtras('workbench', undefined, true)).toEqual({ skills: [], connectors: [] })
  })

  it('tells the agent how to use an attached connector', () => {
    expect(promptOf('찾아 줘', [{ kind: 'connector', ref: 'zotero', label: 'zotero' }])).toContain('connector (MCP server; its tools are mcp__<name>__*, use them for this): zotero')
  })
})

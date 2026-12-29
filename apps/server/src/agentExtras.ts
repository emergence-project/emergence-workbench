/**
 * 앱 대화에 맥의 Claude Code 스킬 · 커넥터를 붙인다 (10/21 22:40 피드백, 10/27 사용자 「진행」).
 * 사용자 설정(settingSources)은 계속 읽지 않는다: 그러면 훅 · 허락 규칙도 함께 들어와 "허락은 앱이 정한다"가 깨진다.
 * - 스킬: ~/.claude/skills/<이름>/SKILL.md. 그 폴더들을 잇는 작은 플러그인 폴더를 만들어 SDK의 plugins로 넘긴다.
 * - 커넥터: ~/.claude.json의 mcpServers(사용자 범위로 등록한 MCP 서버). 설정을 그대로 SDK의 mcpServers에 더한다.
 *   커넥터 도구를 쓰는 것은 다른 도구처럼 허락 카드를 거친다(judge). claude.ai에서 붙인 커넥터는 이 파일에 없어 들지 않는다.
 * 화면에는 이름과 설명만 보낸다(커넥터의 명령 · 주소 · 키는 보내지 않는다).
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import YAML from 'yaml'
import type { ChatExtras } from '@rw/core/contract/agentChats'
import { appFile } from './agentPaths.js'
import { inGitBox, readIn } from './gitBox.js'

/** 플러그인 이름: 스킬은 에이전트 안에서 `${SKILLS_PLUGIN}:<이름>`이 된다 */
export const SKILLS_PLUGIN = 'my-skills'

type McpConfig = Record<string, unknown> & { type?: string; command?: string; url?: string }

const home = () => process.env.RW_CLAUDE_HOME ?? os.homedir()

/** SKILL.md 머리말의 name · description (없으면 폴더 이름 · 빈 설명) */
function skillOf(dir: string, id: string, cwd?: string): { name: string; description: string } | null {
  const text = readSkill(dir, cwd)
  if (text === undefined) return null
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  let head: Record<string, unknown> = {}
  try { head = m ? (YAML.parse(m[1]!) ?? {}) as Record<string, unknown> : {} } catch { /* 머리말이 깨졌으면 폴더 이름만 */ }
  const name = typeof head.name === 'string' && head.name.trim() ? head.name.trim() : id
  const description = typeof head.description === 'string' ? head.description.trim().replace(/\s+/g, ' ').slice(0, 300) : ''
  return { name, description }
}

/** 사용자 스킬 폴더들 (이름 순) */
export function userSkills(): { id: string; dir: string; name: string; description: string }[] {
  return skillsIn(path.join(home(), '.claude', 'skills'))
}

/** SKILL.md의 글. 격리에 든 작업 폴더(cwd)의 것은 링크를 따라가지 않는다: 읽은 글을 에이전트에게 주므로, 읽지 못하는 파일을 가리켜 두면 그 글이 나간다 */
const readSkill = (dir: string, cwd?: string): string | undefined => {
  if (cwd && inGitBox(cwd)) return readIn(cwd, path.relative(cwd, path.join(dir, 'SKILL.md')))?.toString('utf8')
  try { return fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8') } catch { return undefined }
}

/** 저장소 스킬의 머리말에서 남기는 항목: 모두 글이나 켜고 끄는 값이다 */
const SKILL_TEXT = ['name', 'description', 'when_to_use', 'argument-hint'], SKILL_FLAG = ['disable-model-invocation', 'user-invocable']
/**
 * 저장소 스킬의 머리말을 안전한 항목만으로 새로 쓴다: 작업 폴더의 스킬은 에이전트나 다른 사람이 고칠 수 있다. 사용자 스킬은 그대로 둔다.
 * allowed-tools는 앱의 허락 판정을 건너뛰고(12/4 D1 독립 검토), hooks의 명령은 Claude Code가 격리 밖에서 돌린다(12/22, 명세 58 시험으로 확인).
 * 빼는 목록이 아니라 남기는 목록이라 새 항목이 생겨도 들지 않는다. 늘 새 머리말을 맨 앞에 두므로, 앱과 Claude Code가 머리말을 다르게 읽어도 본문이 된다
 */
export function safeSkill(text: string, id: string): string {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  let head = new Map<string, unknown>()
  try { const v: unknown = m ? YAML.parse(m[1]!) : {}; if (v && typeof v === 'object') head = new Map(Object.entries(v)) } catch { /* 깨진 머리말은 싣지 않는다 */ }
  const keep: Record<string, string | boolean> = { name: id }
  for (const k of SKILL_TEXT) { const v = head.get(k); if (typeof v === 'string' && v.trim()) keep[k] = v.replace(/\s+/g, ' ').trim() }
  for (const k of SKILL_FLAG) { const v = head.get(k); if (typeof v === 'boolean') keep[k] = v }
  // JSON 글은 YAML로도 같은 글이다: 값 안의 줄바꿈 · ---가 머리말을 끝내지 못한다
  return `---\n${Object.entries(keep).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n')}\n---\n${m ? text.slice(m[0].length).replace(/^\r?\n/, '') : text}`
}

/** 저장소 스킬 폴더들 (작업 폴더의 .claude/skills, 12/4 D1): 앱 고치기 대화가 rw-pr · rw-contained를, 연구 대화가 그 저장소의 스킬을 받게 */
export function repoSkills(cwd: string): { id: string; dir: string; name: string; description: string }[] {
  return skillsIn(path.join(cwd, '.claude', 'skills'), cwd)
}

export function skillsIn(root: string, cwd?: string): { id: string; dir: string; name: string; description: string }[] {
  let names: string[]
  try { names = fs.readdirSync(root) } catch { return [] }
  return names.filter((n) => !n.startsWith('.')).sort().flatMap((id) => {
    const dir = path.join(root, id)
    const s = skillOf(dir, id, cwd)
    return s ? [{ id, dir, ...s }] : []
  })
}

/**
 * 앱 밖 에이전트에게 등록하는 이 앱의 MCP 이름 (scripts/register-agents.sh NAME, agentExtras.test.ts가 견준다).
 * 앱 안 대화는 같은 서버를 앱 MCP로 이미 받는다. 사용자 범위에 등록된 이 서버까지 붙이면 종류별 도구 목록(12/5 ④)을 건너 연구 쓰기 도구가 다시 보이고,
 * 그 호출은 앱 도구의 판정이 아니라 모르는 도구의 카드로 간다 (12/5 시험: 앱 고치기 대화가 journal_add · note_edit를 이 서버에서 받았다)
 */
export const OUTSIDE_MCP_NAME = 'emergence-workbench'

/** 사용자 범위 MCP 서버 (~/.claude.json mcpServers). 앱 MCP와 이름이 겹치는 것과 앱 밖용으로 등록한 이 앱의 MCP는 뺀다 */
export function userConnectors(reserved: string): Record<string, McpConfig> {
  let raw: unknown
  try { raw = JSON.parse(fs.readFileSync(path.join(home(), '.claude.json'), 'utf8')) } catch { return {} }
  const servers = (raw as { mcpServers?: unknown })?.mcpServers
  if (!servers || typeof servers !== 'object') return {}
  const out: Record<string, McpConfig> = {}
  for (const [name, c] of Object.entries(servers as Record<string, unknown>)) {
    if (name === reserved || name === OUTSIDE_MCP_NAME || !c || typeof c !== 'object') continue
    const cfg = c as McpConfig
    if (typeof cfg.command === 'string' || typeof cfg.url === 'string') out[name] = cfg
  }
  return out
}

/**
 * 화면의 / 메뉴 · @ 메뉴에 보일 것. repo = 그 대화가 받는 저장소 스킬의 저장소 (12/5 할 일 32):
 * 에이전트가 받는 것과 같게 이름이 같으면 사용자 스킬만 둔다 (skillsPluginDir).
 * other = Claude가 아닌 에이전트: 위의 스킬과 커넥터를 앱이 넘기지 않는다. 작업 폴더의 .agents/skills만 스스로 읽는다 (12/29, Codex 0.180 · Antigravity 1.6.4로 확인).
 * 그 에이전트의 사용자 설정에 든 것은 보이지 않는다: 격리된 대화에서는 꺼지거나 읽지 못한다
 */
export function chatExtras(reserved: string, repo?: string, other = false): ChatExtras {
  if (other) return { skills: repo ? skillsIn(path.join(repo, '.agents', 'skills'), repo).map(({ name, description }) => ({ name, description, repo: true })) : [], connectors: [] }
  const mine = userSkills()
  const theirs = repo ? repoSkills(repo).filter((r) => !mine.some((u) => u.id.toLowerCase() === r.id.toLowerCase())) : []
  return {
    skills: [...mine.map(({ name, description }) => ({ name, description })), ...theirs.map(({ name, description }) => ({ name, description, repo: true }))],
    connectors: Object.entries(userConnectors(reserved)).map(([name, c]) => ({ name, type: c.type === 'http' || c.type === 'sse' ? c.type : c.url ? 'http' : 'stdio' })),
  }
}

/** 대화에 붙이는 스킬 폴더들이 있는 곳 */
export const SKILLS_DIR = path.join(os.tmpdir(), `rw-agent-skills-${process.getuid?.() ?? 'u'}`)
/**
 * 사용자 스킬과 작업 폴더(cwd)의 저장소 스킬을 담은 플러그인 폴더: <base>/<지문>/.claude-plugin/plugin.json과 skills/<이름> → 원래 스킬 폴더(링크).
 * 이름이 같으면 사용자 스킬을 넣는다 (Claude Code: 사용자 범위가 저장소 범위보다 앞선다, code.claude.com/docs/en/skills).
 * 폴더 이름이 스킬 목록의 지문이라, 목록이 같으면 있는 폴더를 그대로 쓴다(도는 대화가 읽는 폴더를 지우지 않는다). 스킬이 없으면 null
 */
export function skillsPluginDir(base = SKILLS_DIR, cwd?: string): string | null {
  const mine = userSkills()
  const repo = cwd ? repoSkills(cwd).filter((r) => !mine.some((u) => u.id.toLowerCase() === r.id.toLowerCase())).map((r) => ({ ...r, text: readSkill(r.dir, cwd) ?? '' })) : []
  const skills: { id: string; dir: string; text?: string }[] = [...mine, ...repo]
  if (!skills.length) return null
  // 저장소 스킬은 본문을 고쳐 넣으므로 본문까지 지문에 넣는다 (본문이 바뀌면 새 폴더)
  const sig = createHash('sha256').update(skills.map((s) => `${s.id}\0${s.dir}\0${s.text ?? ''}`).join('\n')).digest('hex').slice(0, 12)
  const dir = path.join(base, sig)
  if (fs.existsSync(path.join(dir, '.claude-plugin', 'plugin.json'))) return dir
  const tmp = `${dir}.${process.pid}.tmp`
  fs.rmSync(tmp, { recursive: true, force: true })
  fs.mkdirSync(path.join(tmp, '.claude-plugin'), { recursive: true })
  fs.mkdirSync(path.join(tmp, 'skills'))
  fs.writeFileSync(path.join(tmp, '.claude-plugin', 'plugin.json'), `${JSON.stringify({ name: SKILLS_PLUGIN, description: 'Skills from ~/.claude/skills and the work folder\'s .claude/skills, passed in by the workbench app' }, null, 2)}\n`)
  for (const s of skills) {
    if (s.text === undefined) { fs.symlinkSync(s.dir, path.join(tmp, 'skills', s.id), 'dir'); continue }
    // 저장소 스킬: 머리말을 새로 쓴 SKILL.md 하나만 (safeSkill). 작업 폴더로 가는 링크는 두지 않는다: 맥은 대소문자를 가리지 않아 skill.md로 건 링크가
    // SKILL.md가 되고, 에이전트가 훅을 다시 적을 수 있었다 (12/22 검토). 딸린 파일은 자리를 글로 알린다
    const to = path.join(tmp, 'skills', s.id), more = fs.readdirSync(s.dir).some((f) => f.toLowerCase() !== 'skill.md' && !f.startsWith('.'))
    fs.mkdirSync(to)
    fs.writeFileSync(path.join(to, 'SKILL.md'), `${safeSkill(s.text, s.id)}${more ? `\n\nThe other files of this skill are in ${s.dir}\n` : ''}`, { flag: 'wx' })
  }
  try { fs.renameSync(tmp, dir) } catch { fs.rmSync(tmp, { recursive: true, force: true }) /* 다른 차례가 먼저 만들었다 */ }
  return dir
}

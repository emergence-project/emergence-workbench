// pnpm agent:guide [--check | --print <outside|inside|use> | --user] [--root <앱 저장소>] — 앱 소개(정본)에서 에이전트가 늘 읽는 지침 파일을 만든다.
// 기본: 머리말 guide:에 outside를 적은 절로 저장소 맨 위 AGENTS.md를, skill:을 적은 절마다 .claude/skills/<이름>/SKILL.md(Claude Code)와 .agents/skills/<이름>/SKILL.md(Codex)를 쓴다.
//   보호 목록(소개 › 개발 원칙, scripts/ci/protected.mjs)으로 .claude/settings.json의 permissions.ask(Claude Code 묻기 규칙)를 쓴다. 그 파일의 다른 키는 그대로 둔다.
// --check: 아무것도 쓰지 않고, 만들 글과 다른 파일을 적고 1로 끝난다 (CI용).
// --print: 그 갈래(outside 앱 밖 개발 · inside 앱 안 개발 · use 앱 사용)의 글을 보인다.
// --user: 사용자 원칙(설정 폴더 personal/rules/all.md · app-dev.md)을 ~/.claude/CLAUDE.md · ~/.codex/AGENTS.md의 관리 구역에 쓴다. 구역 밖은 건드리지 않는다.
//   머리말에 skill:을 적은 personal/rules/*.md는 ~/.claude/skills/<이름>/SKILL.md · ~/.codex/skills/<이름>/SKILL.md로 쓴다.
// 계산은 packages/core/src/guide.ts. 앱 · 서버 없이 돈다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { askRules, LIST_FILE, protectedPaths } from './ci/protected.mjs'
import { tsxApi } from './ci/tsx-api.mjs'

const args = process.argv.slice(2)
const val = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined }
const usage = () => { console.error('사용법: pnpm agent:guide [--check | --print <outside|inside|use> | --user] [--root <앱 저장소>]'); process.exit(1) }
const modes = ['--check', '--print', '--user'].filter((m) => args.includes(m))
if (modes.length > 1 || args.includes('--help')) usage()

const { tsImport } = await tsxApi()
const opts = { parentURL: import.meta.url, tsconfig: false }
const guide = await tsImport('../packages/core/src/guide.ts', opts)

/** 쓸 파일: 바뀐 것만 쓰고, 썼는지 돌려준다 */
const writeIfChanged = (file, text) => {
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined
  if (old === text) return false
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
  return true
}

if (args.includes('--user')) {
  // 사용자 파일은 HOME 아래의 것만 (테스트는 HOME을 임시 폴더로 돌린다). 설정 폴더는 서버와 같은 차례(appKey.ts defaultConfigDir)
  const home = process.env.HOME || os.homedir()
  const configDir = process.env.RW_CONFIG_DIR ?? path.join(home, '.config/research-workspace')
  const { stripFrontMatter } = await tsImport('../packages/core/src/front-matter.ts', opts)
  const names = ['rules/all.md', 'rules/app-dev.md']
  const found = names.filter((n) => fs.existsSync(path.join(configDir, 'personal', n)))
  const missing = names.filter((n) => !found.includes(n))
  if (missing.length) console.log(`없는 사용자 원칙 파일: ${missing.map((n) => path.join(configDir, 'personal', n)).join(', ')}`)
  if (!found.length) { console.error('사용자 원칙 파일이 하나도 없어 아무것도 쓰지 않았습니다 (개인 저장소 사본을 받았는지 보세요).'); process.exit(1) }
  const text = [
    '<!-- 이 구역은 pnpm agent:guide --user가 사용자 원칙(설정 › 공통 규칙)에서 만든다. 여기를 고치지 말고 앱에서 고친다. -->',
    ...found.map((n) => stripFrontMatter(fs.readFileSync(path.join(configDir, 'personal', n), 'utf8')).trim()),
  ].join('\n\n')
  const block = guide.userBlock(text)
  for (const file of [path.join(home, '.claude/CLAUDE.md'), path.join(home, '.codex/AGENTS.md')]) {
    const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
    console.log(`${writeIfChanged(file, guide.replaceBlock(old, block)) ? '썼다' : '그대로'}: ${file}`)
  }
  // 머리말에 skill:을 적은 사용자 원칙 파일은 사용자 스킬이 된다. 손으로 만든 같은 이름 스킬(알림 줄 없음)은 덮어쓰지 않는다
  const rulesDir = path.join(configDir, 'personal/rules')
  for (const f of fs.readdirSync(rulesDir).filter((n) => n.endsWith('.md')).sort()) {
    const skill = guide.userSkillFile(fs.readFileSync(path.join(rulesDir, f), 'utf8'))
    if (!skill) continue
    for (const dir of [path.join(home, '.claude/skills'), path.join(home, '.codex/skills')]) {
      const file = path.join(dir, skill.name, 'SKILL.md')
      if (fs.existsSync(file) && !fs.readFileSync(file, 'utf8').includes(guide.USER_SKILL_NOTICE)) {
        console.log(`손으로 만든 스킬이라 쓰지 않았다: ${file}`)
        continue
      }
      console.log(`${writeIfChanged(file, skill.text) ? '썼다' : '그대로'}: ${file}`)
    }
  }
  process.exit(0)
}

const root = path.resolve(val('--root') ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..'))
// 절 파일 읽기: 서버 aboutGuide.ts(실험 about-hook의 파일)를 부르지 않고 같은 자리(about/<쪽>/<절>.md)를 직접 읽는다
const { aboutEntries } = await tsImport('../packages/core/src/about-guide.ts', opts)
const ABOUT_DIR = 'apps/web/src/about'
const aboutDir = path.join(root, ABOUT_DIR)
if (!fs.existsSync(aboutDir)) { console.error(`소개 폴더가 없습니다: ${aboutDir}`); process.exit(1) }
const files = fs.readdirSync(aboutDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== 'prs')
  .flatMap((d) => fs.readdirSync(path.join(aboutDir, d.name)).filter((f) => f.endsWith('.md'))
    .map((f) => ({ key: `${d.name}/${f.slice(0, -3)}`, text: fs.readFileSync(path.join(aboutDir, d.name, f), 'utf8') })))
const { entries, errors } = aboutEntries(files)
if (errors.length) {
  for (const e of errors) console.error(`읽지 못한 절: ${e}`)
  console.error('절을 고친 뒤 다시 부르세요 (빠진 절로 지침을 만들지 않습니다).')
  process.exit(1)
}
// 소개의 차례: 쪽 차례(aboutContent.tsx)와 쪽 파일의 sections
const contentFile = path.join(root, 'apps/web/src/aboutContent.tsx')
const pages = Object.fromEntries(fs.readdirSync(aboutDir).filter((f) => f.endsWith('.tsx')).map((f) => [f.slice(0, -4), fs.readFileSync(path.join(aboutDir, f), 'utf8')]))
const sections = guide.inAboutOrder(entries, guide.aboutOrder(fs.existsSync(contentFile) ? fs.readFileSync(contentFile, 'utf8') : '', pages))

const skills = sections.filter((e) => e.md.skill)
const dup = skills.find((e, i) => skills.findIndex((x) => x.md.skill === e.md.skill) !== i)
if (dup) { console.error(`같은 스킬 이름을 두 절이 씁니다: ${dup.md.skill}`); process.exit(1) }
const SKILL_DIRS = ['.claude/skills', '.agents/skills']
// Claude Code 묻기 규칙: permissions.ask만 이 목록이 정하고, 손으로 더한 다른 설정은 남긴다
const settingsFile = path.join(root, '.claude/settings.json')
const settings = fs.existsSync(settingsFile) ? JSON.parse(fs.readFileSync(settingsFile, 'utf8')) : {}
settings.permissions = { ...settings.permissions, ask: askRules(protectedPaths(fs.readFileSync(path.join(root, LIST_FILE), 'utf8'))) }
const outputs = [
  { file: 'AGENTS.md', text: guide.assembleGuide({ sections, branch: 'outside' }) },
  // Claude Code는 .claude/skills/, Codex는 .agents/skills/를 읽는다 (12/4 시험: Codex는 .claude/skills/의 스킬을 보지 못했다)
  ...SKILL_DIRS.flatMap((dir) => skills.map((e) => ({ file: `${dir}/${e.md.skill}/SKILL.md`, text: guide.skillFile(e) }))),
  { file: '.claude/settings.json', text: `${JSON.stringify(settings, null, 2)}\n` },
]
// 정본 절이 없어진 생성 스킬: 저절로 지우지 않고 알린다
const stale = SKILL_DIRS.flatMap((dir) => fs.existsSync(path.join(root, dir)) ? fs.readdirSync(path.join(root, dir)).map((d) => `${dir}/${d}/SKILL.md`) : [])
  .filter((f) => !outputs.some((o) => o.file === f) && fs.existsSync(path.join(root, f)) && fs.readFileSync(path.join(root, f), 'utf8').includes(guide.GUIDE_NOTICE))

if (args.includes('--print')) {
  const branch = val('--print')
  if (!['outside', 'inside', 'use'].includes(branch ?? '')) usage()
  // process.exit를 부르지 않는다: 맥의 파이프는 비동기라 긴 글이 잘릴 수 있다
  process.stdout.write(guide.assembleGuide({ sections, branch }))
} else if (args.includes('--check')) {
  const differ = outputs.filter((o) => { const f = path.join(root, o.file); return !fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== o.text })
  for (const o of differ) console.log(`소개와 다름: ${o.file}`)
  for (const f of stale) console.log(`정본 절이 없는 생성 파일: ${f}`)
  if (differ.length || stale.length) {
    console.log('pnpm agent:guide로 다시 만드세요 (정본 절이 없는 파일은 손으로 지웁니다).')
    process.exitCode = 1
  } else console.log(`지침 파일 ${outputs.length}개가 소개와 같습니다.`)
} else {
  for (const o of outputs) console.log(`${writeIfChanged(path.join(root, o.file), o.text) ? '썼다' : '그대로'}: ${o.file}`)
  for (const f of stale) console.log(`정본 절이 없는 생성 파일 (손으로 지우세요): ${f}`)
  console.log(`AGENTS.md: ${Buffer.byteLength(outputs[0].text)} 바이트`)
}

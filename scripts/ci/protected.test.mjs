// node --test scripts/ci/ — 보호 목록(.agents/rules/development.md)을 읽고, 보호 경로를 고친 PR에 허락 줄이 있는지 보는 검사
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { askRules, isProtected, judge, LIST_FILE, protectedPaths } from './protected.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const md = fs.readFileSync(path.join(root, LIST_FILE), 'utf8')

test('보호 목록에서 경로만 읽는다 (영어 부분과 경로가 아닌 백틱은 빼고)', () => {
  const paths = protectedPaths(md)
  for (const p of ['.agents/rules/', '.agents/skills/', 'app-guide/', 'apps/web/src/about/principles/', '.agents/goals/', '.agents/reference/', '.agents/README.md', '.agents/specs/README.md', '.agents/decisions.md', 'AGENTS.md', 'CLAUDE.md', '.github/', 'scripts/ci/', '~/.config/research-workspace/']) assert.ok(paths.includes(p), p)
  assert.ok(!paths.includes('baseHash'))
  assert.equal(new Set(paths).size, paths.length)
  assert.throws(() => protectedPaths('- **다른 항목.** 글\n'))
  assert.throws(() => protectedPaths('- **허락 없이 고치지 않는 것.** 글\n  - 경로 없는 줄\n'))
  // 목록은 다음 항목(들여 쓰지 않은 줄)에서 끝난다: 다음 항목의 백틱은 보호 경로가 아니다
  assert.deepEqual(protectedPaths('- **허락 없이 고치지 않는 것.** 글\n  - `goals/`\n- **다음.** `scripts/x.mjs`\n'), ['goals/'])
  // 정본은 12/12부터 영어 머리줄이다. 머리줄이 둘이면 멈춘다
  assert.throws(() => protectedPaths('- **Never changed without permission.**\n  - `x/`\n- **허락 없이 고치지 않는 것.**\n  - `x/` · `y/`\n'), /둘 이상/)
  assert.deepEqual(protectedPaths('- **Never changed without permission.** text\n  - `goals/`\n- **Next.** `scripts/x.mjs`\n'), ['goals/'])
  // 빈 줄 · 더 깊이 들여 쓴 줄에서 끝나지 않는다 (뒤 경로가 조용히 빠지지 않게)
  assert.deepEqual(protectedPaths('- **허락 없이 고치지 않는 것.** 글\n  - `goals/`\n\n  - 묶음\n    - `AGENTS.md`\n'), ['goals/', 'AGENTS.md'])
  // 경로처럼 보이는데 꼴이 틀리면 멈춘다
  assert.throws(() => protectedPaths('- **허락 없이 고치지 않는 것.** 글\n  - `.github/CODEOWNERS`\n'), /CODEOWNERS/)
  assert.throws(() => protectedPaths('- **허락 없이 고치지 않는 것.** 글\n  - `~/.config/x`\n'), /~\/\.config\/x/)
})

test('폴더 경로는 그 아래 모두, 파일 경로는 그 파일만, ~ 경로는 저장소 파일에 걸리지 않는다', () => {
  const paths = ['goals/', 'AGENTS.md', '~/.config/x/']
  assert.ok(isProtected('goals/2026-12-04-a.md', paths))
  assert.ok(isProtected('AGENTS.md', paths))
  assert.ok(!isProtected('docs/AGENTS.md', paths))
  assert.ok(!isProtected('goalsX/a.md', paths))
  assert.ok(!isProtected('.config/x/a', paths))
})

test('손으로 고치는 묻기 규칙(.claude/settings.json)이 보호 목록과 같다 (12/7 생성기를 없앤 뒤)', () => {
  const settings = JSON.parse(fs.readFileSync(path.join(root, '.claude/settings.json'), 'utf8'))
  assert.deepEqual(settings.permissions?.ask, askRules(protectedPaths(md)), '.claude/settings.json의 permissions.ask를 보호 목록 차례대로 고치세요')
})

// 소개 › 개발 원칙은 한국어를 고정 사본 app-guide/에서 읽는다(source:). 영어 보호 줄은 그 한국어와 같은 경로여야 한다 (12/7 독립 검토, 12/10 할 일 47로 되살림).
// 로컬 정본(.agents/rules/development.md)과는 견주지 않는다: 앱 안 지침은 사용자가 고른 것만 옮기기 때문이다 (목표 2026-12-10-guide-harness).
test('소개 › 개발 원칙의 영어 보호 목록이 그 한국어(app-guide/rules/development.md)와 같은 경로다', () => {
  const about = fs.readFileSync(path.join(root, 'apps/web/src/about/principles/development-principles.md'), 'utf8')
  assert.match(about, /^source: app-guide\/rules\/development\.md$/m)
  // 영어 항목을 한국어 머리줄로 바꿔 정본 파서(protectedPaths)로 읽는다: 항목이 없거나 경로 꼴이 틀리면 거기서 멈춘다
  const en = about.split('<!-- en -->')[1] ?? ''
  assert.ok(en.includes('- **Never changed without permission.**'), '영어 「Never changed without permission」 항목이 없습니다')
  const paths = protectedPaths(en.replace('- **Never changed without permission.**', '- **허락 없이 고치지 않는 것.**'))
  assert.deepEqual(paths, protectedPaths(fs.readFileSync(path.join(root, 'app-guide/rules/development.md'), 'utf8')))
})

test('.agents/ 바로 아래의 파일 · 폴더는 모두 폴더 표(.agents/README.md)에 있다 (표에 없으면 수준이 정해지지 않는다, 명세 49)', () => {
  const table = fs.readFileSync(path.join(root, '.agents/README.md'), 'utf8')
  const listed = new Set([...table.matchAll(/^\| `([^`]+)` \|/gm)].map((m) => m[1]))
  const entries = fs.readdirSync(path.join(root, '.agents'), { withFileTypes: true })
    .filter((e) => e.name !== '.DS_Store' && e.name !== 'README.md')
    .map((e) => (e.isDirectory() ? `${e.name}/` : e.name))
  const missing = entries.filter((n) => !listed.has(n))
  assert.deepEqual(missing, [], `.agents/README.md의 표에 줄을 더하고 수준을 정하세요: ${missing.join(', ')}`)
})

test('.claude/skills는 .agents/skills를 가리키는 링크다 (지침 정본은 하나)', () => {
  assert.equal(fs.readlinkSync(path.join(root, '.claude/skills')), '../.agents/skills')
})

test('묻기 규칙: 저장소 경로는 / 로, 이 맥의 경로는 ~/ 로 묶고 폴더는 ** 를 붙인다', () => {
  assert.deepEqual(askRules(['goals/', 'AGENTS.md', '~/.config/x/']), ['Edit(/goals/**)', 'Edit(/AGENTS.md)', 'Edit(~/.config/x/**)'])
})

test('보호 경로를 고친 PR은 허락: 줄이 있어야 통과한다', () => {
  const paths = ['goals/', '.github/']
  assert.deepEqual(judge({ files: ['src/a.ts'], body: '', paths }), { touched: [], ok: true })
  assert.equal(judge({ files: ['goals/a.md'], body: '', paths }).ok, false)
  assert.equal(judge({ files: ['goals/a.md'], body: null, paths }).ok, false)
  assert.equal(judge({ files: ['goals/a.md'], body: '설명\n허락: 12/4 「승인」\n', paths }).ok, true)
  assert.equal(judge({ files: ['goals/a.md'], body: '설명 허락: 12/4', paths }).ok, false, '줄 처음이어야 한다')
  assert.equal(judge({ files: ['goals/a.md'], body: '허락:\n', paths }).ok, false, '허락 뒤에 글이 있어야 한다')
  assert.deepEqual(judge({ files: ['.github/x.yml', 'goals/a.md', 'goals/a.md'], body: '', paths }).touched, ['.github/x.yml', 'goals/a.md'])
  // 주석과 코드 블록 안의 줄은 허락이 아니다
  assert.equal(judge({ files: ['goals/a.md'], body: '<!--\n허락: 예시\n-->\n', paths }).ok, false)
  assert.equal(judge({ files: ['goals/a.md'], body: '```\n허락: 예시\n```\n', paths }).ok, false)
  assert.equal(judge({ files: ['goals/a.md'], body: '```\n코드\n```\n허락: 12/4 「진행」\n', paths }).ok, true)
  assert.equal(judge({ files: ['goals/a.md'], body: '  ```\n허락: 예시\n  ```\n', paths }).ok, false, '들여 쓴 코드 블록')
})

test('check 명령: 바뀐 파일 목록 파일과 PR_BODY로 판정하고 종료 코드로 알린다', () => {
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-protected-'))
  try {
    const list = path.join(tmp, 'files.txt')
    const run = (files, body) => {
      fs.writeFileSync(list, files.join('\n'))
      return spawnSync('node', ['scripts/ci/protected.mjs', 'check', list], { cwd: root, encoding: 'utf8', env: { ...process.env, PR_BODY: body } })
    }
    assert.equal(run(['README.md'], '').status, 0)
    const no = run(['.agents/goals/a.md', 'README.md'], '설명만')
    assert.equal(no.status, 1)
    assert.match(no.stdout, /- \.agents\/goals\/a\.md/)
    assert.match(no.stdout, /허락:/)
    assert.equal(run(['.agents/goals/a.md'], '허락: 12/4 「진행」').status, 0)
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
})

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
  for (const p of ['.agents/rules/', '.agents/skills/', 'apps/web/src/about/principles/', '.agents/goals/', '.agents/reference/', '.agents/README.md', '.agents/specs/README.md', '.agents/decisions.md', 'AGENTS.md', 'CLAUDE.md', '.github/', 'scripts/ci/', '~/.config/research-workspace/']) assert.ok(paths.includes(p), p)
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

// 소개 › 개발 원칙은 영어를 정본에서 읽고(source:) 한국어 번역만 가진다. 번역은 경로를 옮겨 적지 않는다: 앱의 「잠긴 글 목록」이 정본만 고치므로, 옮겨 적으면 어긋난다 (명세 133)
test('소개 › 개발 원칙은 보호 목록을 정본에서 보이고, 번역에 경로 목록을 따로 두지 않는다', () => {
  const about = fs.readFileSync(path.join(root, 'apps/web/src/about/principles/development-principles.md'), 'utf8')
  assert.ok(about.includes(`\nsource: ${LIST_FILE}\n`))
  assert.ok(about.includes('- **허락 없이 고치지 않는 것.**'), '번역에 「허락 없이 고치지 않는 것」 항목이 없습니다')
  assert.throws(() => protectedPaths(about), /경로가 하나도 없습니다/)
})

test('앱 안 지침의 고정 사본이 없다: 모든 대화가 AGENTS.md와 .agents/를 받는다 (명세 133 C11)', () => {
  assert.ok(!fs.existsSync(path.join(root, 'app-guide')))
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

// 목록은 저장소의 것 그대로 쓴다 (명세 133 C9). 옮긴 파일은 워크플로가 옛 이름도 넣는다 (.github/workflows/protected.yml의 previous_filename)
test('잠긴 글을 고치거나 지우거나 옮기거나 목록에서 빼는 PR은 허락: 줄이 없으면 떨어진다', () => {
  const paths = protectedPaths(md), touched = (files, body = '') => judge({ files, body, paths })
  // 여기에는 앱의 「잠금」 스위치로 풀 수 없는 글만 적는다. 스위치로 바꾸는 글은 아래 시험의 예시 목록으로 본다 (12/25 사용자)
  const locked = ['.agents/goals/2026-12-13-product-identity.md', '.agents/decisions.md', '.agents/rules/working.md', '.agents/skills/rw-pr/SKILL.md', '.agents/specs/README.md', 'AGENTS.md']
  for (const f of locked) {
    assert.ok(fs.existsSync(path.join(root, f)), `${f}이 없습니다. 옮겼으면 목록도 고치세요`)
    assert.deepEqual(touched([f]), { touched: [f], ok: false }, f)
    assert.equal(touched([f], '허락: 2026-12-25 사용자가 앱에서 「승인」 단추를 누름').ok, true, f)
  }
  assert.equal(touched(['docs/new-name.md', '.agents/decisions.md']).ok, false, '옛 이름이 잠긴 글이면 옮긴 것도 걸린다')
  assert.match(fs.readFileSync(path.join(root, '.github/workflows/protected.yml'), 'utf8'), /previous_filename/)
  assert.equal(touched([LIST_FILE]).ok, false, '목록에서 빼는 것도 목록 파일을 고치는 것이다')
})

test('하나씩 잠근 글은 그 글만 걸리고, 목록에 없는 글과 이름이 비슷한 글은 통과한다', () => {
  const paths = protectedPaths('- **Never changed without permission.** text\n  - Folders: `.agents/goals/`\n  - Texts: `docs/about/rules/review.md`, `.agents/specs/README.md`\n- **Next.** text\n')
  const touched = (files, body = '') => judge({ files, body, paths })
  for (const f of ['docs/about/rules/review.md', '.agents/specs/README.md', '.agents/goals/a.md']) {
    assert.deepEqual(touched([f]), { touched: [f], ok: false }, f)
    assert.equal(touched([f], '허락: 2026-12-25 사용자가 앱에서 「승인」 단추를 누름').ok, true, f)
  }
  assert.equal(touched(['docs/new-name.md', 'docs/about/rules/review.md']).ok, false, '옛 이름이 잠긴 글이면 옮긴 것도 걸린다')
  for (const f of ['docs/about/rules/other.md', 'docs/about/rules/review.md.bak', '.agents/specs/133-dev-docs-screen.md', '.agents/todo.md', '.agents/notes/a.md']) assert.deepEqual(touched([f]), { touched: [], ok: true }, f)
})

// 12/28 피드백: 커밋 올리기와 설명 고치기로 겹쳐 돈 실행이 서로 취소하면, 다른 쪽이 통과해도 필수 검사가 채워지지 않아 합치기가 막힐 수 있다
test('워크플로: 겹쳐 돈 실행을 취소하지 않고, PR 설명은 검사할 때 읽으며, 읽지 못하면 떨어진다', () => {
  const yml = fs.readFileSync(path.join(root, '.github/workflows/protected.yml'), 'utf8').replace(/^\s*#.*\n/gm, '')
  assert.doesNotMatch(yml, /concurrency:|cancel-in-progress/)
  assert.doesNotMatch(yml, /pull_request\.body/)
  // 마지막 단계의 명령을 가짜 gh로 그대로 돌린다 (Actions의 기본 셸은 bash -e)
  const script = yml.slice(yml.lastIndexOf('run: |\n') + 'run: |\n'.length).replace(/^ {10}/gm, '')
  assert.match(script, /protected\.mjs check/)
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-protected-'))
  try {
    fs.writeFileSync(path.join(tmp, 'files.txt'), 'AGENTS.md\n')
    const run = (gh) => {
      fs.writeFileSync(path.join(tmp, 'gh'), `#!/bin/sh\n${gh}\n`, { mode: 0o755 })
      return spawnSync('bash', ['-e', '-c', script], { cwd: root, encoding: 'utf8', env: { ...process.env, PATH: `${tmp}${path.delimiter}${process.env.PATH}`, RUNNER_TEMP: tmp, REPO: 'o/r', PR: '1', PR_BODY: '' } })
    }
    assert.equal(run("echo '허락: 12/4 「진행」'").status, 0)
    assert.equal(run("echo '설명만'").status, 1)
    const broken = run("echo '허락: 12/4 「진행」'; exit 7")
    assert.equal(broken.status, 7, '설명을 읽지 못하면 판정하지 않고 떨어진다')
    assert.equal(broken.stdout, '')
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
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

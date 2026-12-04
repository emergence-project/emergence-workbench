// node --test scripts/ci/ — pnpm agent:guide가 소개 절로 지침 파일을 만들고(--check는 쓰지 않음), --user는 사용자 파일의 관리 구역만 고치는지
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const run = (args, env = {}) => spawnSync('node', ['scripts/agent-guide.mjs', ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, ...env } })
const tmpDir = () => fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-guide-cli-'))
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }

/** 소개 쪽 하나(p)와 절 둘을 가진 작은 앱 저장소 */
function fakeApp(dir) {
  put(path.join(dir, 'apps/web/src/aboutContent.tsx'), "import * as p from './about/p'\nconst PARTS = [p]\n")
  put(path.join(dir, 'apps/web/src/about/p.tsx'), "const b = mdSection('p/b')\nconst a = mdSection('p/a')\nexport const ko = { sections: [b.ko, a.ko] }\n")
  put(path.join(dir, 'apps/web/src/about/p/a.md'), '---\ntitle: { ko: 둘째 절, en: Second }\nguide: [outside]\n---\n- 둘째 [링크](#/about/p)\n### 결정\n- 2026-12-01 결정 줄\n<!-- en -->\n- Second\n')
  put(path.join(dir, 'apps/web/src/about/p/b.md'), '---\ntitle: { ko: 첫 절, en: First }\nguide: [outside, use]\nskill: rw-first\nsummary: { ko: 첫 절 요약, en: First summary }\n---\n- 첫 항목\n<!-- en -->\n- First\n')
}

test('기본은 AGENTS.md와 스킬을 쓰고, --check는 쓰지 않고 다른 파일을 알린다', () => {
  const tmp = tmpDir()
  try {
    fakeApp(tmp)
    const before = run(['--check', '--root', tmp])
    assert.equal(before.status, 1)
    assert.match(before.stdout, /소개와 다름: AGENTS\.md/)
    assert.match(before.stdout, /소개와 다름: \.claude\/skills\/rw-first\/SKILL\.md/)
    assert.equal(fs.existsSync(path.join(tmp, 'AGENTS.md')), false)

    const w = run(['--root', tmp])
    assert.equal(w.status, 0, w.stderr)
    assert.match(w.stdout, /썼다: AGENTS\.md/)
    assert.match(w.stdout, /AGENTS\.md: \d+ 바이트/)
    const agents = fs.readFileSync(path.join(tmp, 'AGENTS.md'), 'utf8')
    assert.ok(agents.indexOf('## 첫 절') < agents.indexOf('## 둘째 절'), '소개의 절 차례')
    assert.doesNotMatch(agents, /결정|#\/about/)
    assert.match(agents, /- 스킬 `rw-first`: 첫 절 요약/)
    assert.match(fs.readFileSync(path.join(tmp, '.claude/skills/rw-first/SKILL.md'), 'utf8'), /^---\nname: rw-first\n/)

    assert.equal(run(['--check', '--root', tmp]).status, 0)
    assert.match(run(['--root', tmp]).stdout, /그대로: AGENTS\.md/)
    assert.match(run(['--print', 'use', '--root', tmp]).stdout, /## 첫 절/)
    assert.doesNotMatch(run(['--print', 'use', '--root', tmp]).stdout, /## 둘째 절/)

    // 손으로 고친 AGENTS.md와 정본 절이 없어진 생성 스킬은 --check가 잡는다 (지우지 않는다)
    fs.appendFileSync(path.join(tmp, 'AGENTS.md'), '손으로 더한 줄\n')
    const old = path.join(tmp, '.claude/skills/rw-gone/SKILL.md')
    put(old, fs.readFileSync(path.join(tmp, '.claude/skills/rw-first/SKILL.md'), 'utf8'))
    const after = run(['--check', '--root', tmp])
    assert.equal(after.status, 1)
    assert.match(after.stdout, /소개와 다름: AGENTS\.md/)
    assert.match(after.stdout, /정본 절이 없는 생성 파일: \.claude\/skills\/rw-gone\/SKILL\.md/)
    assert.doesNotMatch(after.stdout, /rw-first/)
    run(['--root', tmp])
    assert.ok(fs.existsSync(old))
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
})

test('--user는 사용자 원칙을 두 사용자 파일의 관리 구역에만 쓰고, 두 번 불러도 같다', () => {
  const tmp = tmpDir()
  try {
    const home = path.join(tmp, 'home')
    const config = path.join(tmp, 'config')
    const env = { HOME: home, RW_CONFIG_DIR: config }
    // 원칙 파일이 하나도 없으면 아무것도 쓰지 않는다
    const none = run(['--user'], env)
    assert.equal(none.status, 1)
    assert.equal(fs.existsSync(home), false)

    put(path.join(config, 'personal/rules/all.md'), '---\ntitle: 모든 에이전트\n---\n- 두괄식으로 쓴다\n')
    const mine = '# 내 설정\n\n손으로 쓴 줄 (끝 줄바꿈 없음)'
    put(path.join(home, '.claude/CLAUDE.md'), mine)
    const r = run(['--user'], env)
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /없는 사용자 원칙 파일: .*rules\/app-dev\.md/)
    const claude = fs.readFileSync(path.join(home, '.claude/CLAUDE.md'), 'utf8')
    assert.ok(claude.startsWith(`${mine}\n\n<!-- emergence-workbench:guide begin -->\n`))
    assert.match(claude, /- 두괄식으로 쓴다\n<!-- emergence-workbench:guide end -->\n$/)
    assert.doesNotMatch(claude, /title: 모든 에이전트/)
    const codex = fs.readFileSync(path.join(home, '.codex/AGENTS.md'), 'utf8')
    assert.ok(codex.startsWith('<!-- emergence-workbench:guide begin -->'))

    // 원칙이 바뀌면 구역만 바뀌고, 구역 뒤에 사용자가 더한 글도 그대로
    fs.appendFileSync(path.join(home, '.claude/CLAUDE.md'), '\n뒤에 더한 줄\n')
    put(path.join(config, 'personal/rules/app-dev.md'), '- PR 전에 검사한다\n')
    assert.equal(run(['--user'], env).status, 0)
    const next = fs.readFileSync(path.join(home, '.claude/CLAUDE.md'), 'utf8')
    assert.ok(next.startsWith(`${mine}\n\n<!-- emergence-workbench:guide begin -->\n`))
    assert.match(next, /- 두괄식으로 쓴다\n\n- PR 전에 검사한다\n<!-- emergence-workbench:guide end -->\n\n뒤에 더한 줄\n$/)
    const again = run(['--user'], env)
    assert.match(again.stdout, /그대로: .*CLAUDE\.md/)
    assert.equal(fs.readFileSync(path.join(home, '.claude/CLAUDE.md'), 'utf8'), next)
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
})

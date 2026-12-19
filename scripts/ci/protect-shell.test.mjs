// node --test scripts/ci/ — 셸 명령이 보호 경로를 고칠 수 있으면 묻는 Claude Code 훅(.claude/hooks/protect-shell.mjs)
// 묻기 규칙(Edit)은 고치는 도구에만 걸려, sed -i · > · cp 같은 셸 쓰기는 묻지 않았다 (12/11 하네스 점검).
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import os from 'node:os'
import { decide, judgeCommand, leavesSandbox, makeMatcher, parse, protectedFromAsk, sandboxOn } from '../../.claude/hooks/protect-shell.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const HOOK = '.claude/hooks/protect-shell.mjs'
const settings = JSON.parse(fs.readFileSync(path.join(root, '.claude/settings.json'), 'utf8'))
const paths = protectedFromAsk(settings.permissions.ask)
const HOME = '/Users/me'
const matches = makeMatcher(paths, { home: HOME, root: '/repo', fsRoot: root })
const asks = (cmd, o) => judgeCommand(cmd, matches, o) !== null

test('보호 경로는 묻기 규칙에서 읽는다 (목록은 하나)', () => {
  assert.ok(paths.includes('.agents/rules'))
  assert.ok(paths.includes('AGENTS.md'))
  assert.ok(paths.includes('~/.config/research-workspace'))
  assert.equal(paths.length, settings.permissions.ask.length)
})

test('샌드박스의 쓰기 금지 목록은 묻기 규칙의 보호 경로와 같다 (명세 117)', () => {
  // 정본은 묻기 규칙이다. 셸 샌드박스는 묻기 규칙을 읽지 않아(문서에 없다) denyWrite에 따라 적는다. 둘이 어긋나면 셸만 지나가는 보호 경로가 생긴다
  const sandbox = settings.sandbox
  assert.equal(sandbox?.enabled, true, 'sandbox.enabled가 true여야 합니다')
  const deny = sandbox.filesystem?.denyWrite ?? []
  assert.equal(new Set(deny).size, deny.length, 'denyWrite에 겹친 경로가 있습니다')
  assert.deepEqual([...deny].sort(), [...paths].sort())
  // 보호 경로를 쓰기 허용에 넣으면 안 된다 (denyWrite가 이기지만, 목록이 어긋난 표시다)
  for (const p of sandbox.filesystem?.allowWrite ?? []) assert.ok(!paths.some((q) => p === q || p.startsWith(`${q}/`)), `allowWrite의 ${p}는 보호 경로입니다`)
  // 샌드박스 밖으로 나가는 명령은 정한 것뿐이다 (명세 117 빈칸 1 · 2, 12/19 고침). 더하려면 이 줄과 명세를 함께 고친다
  // pnpm shots · pnpm test:browser: 헤드리스 크롬이 샌드박스 안에서 뜨지 못한다 (SIGTRAP)
  assert.deepEqual([...(sandbox.excludedCommands ?? [])].sort(), ['gh *', 'pnpm install', 'pnpm install *', 'pnpm shots', 'pnpm shots *', 'pnpm test:browser'])
})

test('settings.json이 Bash 앞에 이 훅을 돌린다', () => {
  const pre = settings.hooks?.PreToolUse ?? []
  const entry = pre.find((h) => h.matcher === 'Bash')
  assert.ok(entry, 'PreToolUse에 matcher "Bash"가 있어야 합니다')
  assert.ok(entry.hooks.some((h) => h.type === 'command' && h.command.includes(HOOK)))
})

test('셸로 보호 경로를 고치면 묻는다', () => {
  for (const cmd of [
    "sed -i '' 's/a/b/' .agents/rules/working.md",
    "sed -i '' -e 's/a/b/' AGENTS.md",
    'sed -i.bak s/a/b/ AGENTS.md',
    'perl -pi -e s/a/b/ .agents/decisions.md',
    'echo x >> .agents/decisions.md',
    'echo x > ./CLAUDE.md',
    'cat a.yml > .github/workflows/ci.yml',
    'printf x 2>/dev/null > scripts/ci/x.mjs',
    'cp /tmp/x .agents/skills/rw-pr/SKILL.md',
    'mv .agents/rules/working.md /tmp/x',
    'rm -rf .agents',
    'rm .agents/rules/*.md',
    'git checkout -- .agents/rules/working.md',
    'git restore .github',
    'tee .claude/settings.json < /tmp/x',
    'cd .agents/rules && sed -i s/a/b/ working.md',
    'ls .agents/rules/*.md | xargs sed -i s/a/b/',
    "node -e \"require('fs').writeFileSync('.agents/README.md','x')\"",
    "python3 -c \"open('app-guide/AGENTS.md','w')\"",
    "python3 - <<'EOF'\nopen('.agents/rules/working.md', 'w').write('x')\nEOF",
    'cat <<EOF > .agents/decisions.md\nx\nEOF',
    'touch ~/.config/research-workspace/principles.md',
    'echo x > $HOME/.config/research-workspace/a.md',
    'echo x > /Users/me/.local/share/research-workspace/app/a',
    'npx prettier --write .',
    'sed -i s/a/b/ .agents/{rules,skills}/x.md',
    'FOO=1 sudo sed -i s/a/b/ apps/web/src/about/principles/a.md',
    // 12/11 독립 검토가 찾은 빠지는 길
    'echo x >& AGENTS.md',
    'echo x &> AGENTS.md',
    'echo "$(sed -i s/a/b/ AGENTS.md)"',
    'echo `sed -i s/a/b/ AGENTS.md`',
    'F=.agents/rules/working.md && sed -i s/a/b/ "$F"',
    'for f in .agents/rules/*.md; do sed -i s/a/b/ "$f"; done',
    'git grep -l foo | xargs sed -i s/foo/bar/',
    'sed -i s/a/b/ $(git ls-files "*.md")',
    'sed -i s/a/b/ *.md',
    'sed -i s/a/b/ .agents/r*/working.md',
    'rm .agent*/rules/x.md',
    'sed -i s/a/b/ .agents/./rules/x.md',
    'sed -i s/a/b/ agents.md',
    'cd .agents && sed -i s/a/b/ rules/x.md',
    'cd apps && sed -i s/a/b/ ../AGENTS.md',
    'git apply /tmp/p.diff',
    'patch -p1 < /tmp/p.diff',
    'dd if=/tmp/x of=AGENTS.md',
    // 12/11 2차 독립 검토가 찾은 빠지던 것
    "sed -i 's/a/b/' $(git ls-files)",
    'sed -i s/a/b/ `git grep -l foo`',
    'FILES=$(git ls-files); sed -i s/a/b/ $FILES',
    'git ls-files | while read f; do sed -i s/a/b/ "$f"; done',
    'cd apps/web && sed -i s/a/b/ $(rg -l foo)',
    'cd "$(git rev-parse --show-toplevel)" && echo x > AGENTS.md',
    'cd "$CLAUDE_PROJECT_DIR" && rm -rf .agents',
    'cd - && echo x > AGENTS.md',
    'sed -i s/a/b/ "$CLAUDE_PROJECT_DIR/AGENTS.md"',
    'sed -i s/a/b/ $(pwd)/AGENTS.md',
    'rm -rf ~/.config',
    'cd ~/.config && rm -rf research-workspace',
    'rm -rf /repo/apps/../AGENTS.md',
    'unzip -o x.zip',
    'fd -e md -x sed -i s/a/b/',
    'git ls-files | parallel sed -i s/a/b/',
    'cp -r /tmp/bk/. .',
    // 12/11 3차 독립 검토
    'git diff --name-only origin/main | xargs prettier --write',
    "git grep -l 'scripts/old.mjs' | xargs sed -i 's#scripts/old.mjs#scripts/new.mjs#g'",
    'git ls-files | grep -v node_modules/ | xargs sed -i s/a/b/',
    "sed -i s/a/b/ $(git ls-files ':!:apps/web/*')",
    'cp /tmp/CLAUDE.md .',
    'cp /tmp/decisions.md .agents/',
    "bash -c 'rm -rf .agents'",
    // 12/11 4차 독립 검토: 검색어가 폴더 이름과 같아도 좁히기가 아니다
    "git grep -l docs | xargs sed -i 's/docs/doc/g'",
    "rg -l 'apps/server' | xargs sed -i s/a/b/",
    "sed -i 's/desktop/app/g' $(rg -l desktop)",
    // 12/11 5차 독립 검토: 괄호 안 · pushd 의 cd 는 밖으로 새지 않는다
    '(cd apps/web && pnpm test) && echo x >> AGENTS.md',
    'pushd apps/web && pnpm build && popd && echo x >> AGENTS.md',
    '(cd .agents/rules && echo x > working.md)',
    'prettier --write "$PWD"',
    'cp <(echo x) AGENTS.md',
    'sed -i -f <(echo s/a/b/) AGENTS.md',
  ]) assert.ok(asks(cmd), cmd)
})

test('읽기와 보통 일은 묻지 않는다', () => {
  for (const cmd of [
    'cat .agents/rules/working.md',
    'grep -n "결정; 기록" .agents/rules/*.md AGENTS.md',
    "sed -n '1,40p' .agents/rules/development.md",
    'git diff -- .agents/rules && git add .agents/rules/working.md && git commit -m "x .agents/rules"',
    'git log --oneline -- .github/workflows/ci.yml',
    'node scripts/ci/check-decisions.mjs',
    'node --test scripts/ci/protected.test.mjs scripts/ci/protect-shell.test.mjs',
    'pnpm test',
    'pnpm agent:about .agents/rules/working.md',
    'cp .agents/rules/working.md /tmp/working.md',
    'cat AGENTS.md > /tmp/a.md 2>&1',
    'sed -i s/a/b/ apps/web/src/App.tsx',
    "sed -i '' -e 's/a/b/' README.md",
    "sed -i '' 's/a/b/' apps/web/src/App.tsx",
    'sed -i "" s/a/b/ README.md',
    'echo hi > out.txt',
    'rm -rf apps/web/dist',
    'gh api repos/o/r/pulls -f body="허락: 12/11 .agents/rules/working.md"',
    'find .agents -name "*.md"',
    'head -5 STATUS.md | wc -l',
    "cat > /tmp/body.md <<'EOF'\n허락: .agents/rules/working.md를 고쳐\n- AGENTS.md; CLAUDE.md > x\nEOF\ngh pr create --body-file /tmp/body.md",
    'git commit -m "$(cat <<\'EOF\'\nfix .agents/rules wording\nEOF\n)"',
    // 12/11 독립 검토가 찾은 잘못 묻던 것
    'cd /repo && pnpm test',
    'cd /repo && echo hi > out.txt',
    'cd apps/web && pnpm test && npx tsc --noEmit',
    'git -C /repo pull',
    'git rev-list -1 HEAD -- .agents/rules',
    'node --test scripts/ci/',
    'pnpm vitest run scripts/ci/a.test.mjs',
    'npx prettier --check . && npx eslint .',
    'find . -name "*.md" -exec grep -l foo {} +',
    'grep -rl foo .agents | xargs wc -l',
    'grep -rn foo . | sort | uniq -c',
    'if grep -q x AGENTS.md; then echo y; fi',
    '! grep -q x AGENTS.md',
    'cat AGENTS.md | tee /tmp/a.md',
    'pnpm test # covers .agents/rules',
    'tar czf /tmp/a.tgz .agents',
    'sed -i s/a/b/ packages/x/AGENTS.md',
    'cd /tmp && sed -i s/a/b/ AGENTS.md',
    // 12/11 2차 독립 검토가 찾은 잘못 묻던 것
    "grep -n 'items\\[' apps/web/src/foo.ts",
    "cut -d'[' -f2 x",
    "awk -F'[' '{print $2}' x",
    'pnpm -C apps/web test',
    'pnpm --filter ./apps/web test',
    'npm --prefix apps/web run build',
    'make -C apps/web',
    'cp /tmp/x.ts apps/web/',
    'mv foo.mjs scripts/',
    'mkdir -p apps/web/src/about',
    'sed -i s/a/b/ $(git ls-files apps/web/src/api)',
    'cd /tmp && rm -rf *',
    'cat $(git ls-files)',
    // 12/11 3차 독립 검토: 파일 목록이 아닌 치환
    'kill $(lsof -ti:3000)',
    'PID=$(pgrep -f vite); kill $PID',
    "node -e 'console.log(`v ${process.version}`)'",
    'TMP=$(mktemp); echo x > $TMP',
    'git checkout -b fix/$(date +%m%d)',
    'lsof -ti:3000 | xargs kill -9',
    'git diff --name-only origin/main -- apps/web/src/api | xargs prettier --write',
    'rg -l foo apps/web/src/api | xargs sed -i s/a/b/',
    'git restore --staged AGENTS.md',
    'zip -r /tmp/a.zip .agents',
    '(cd apps/web && pnpm test)',
    'git reset HEAD AGENTS.md',
    'f() { echo hi; }; f',
  ]) assert.ok(!asks(cmd), cmd)
})

test('셸이 이미 보호 폴더 안에 있으면 상대 경로 쓰기도 묻는다', () => {
  assert.ok(asks('sed -i s/a/b/ working.md', { cwdProtected: true }))
  assert.ok(asks('echo x > working.md', { cwdProtected: true }))
  assert.ok(!asks('cat working.md', { cwdProtected: true }))
  assert.ok(!asks('cd /tmp && echo x > a.txt', { cwdProtected: true }))
})

test('저장소 밖에서 cd로 들어오면 그 자리에서 잰다', () => {
  const at = (cmd, cwd) => decide({ tool_name: 'Bash', tool_input: { command: cmd }, cwd }, { root, home: HOME, sandbox: false })
  assert.ok(at(`cd ${path.basename(root)} && sed -i s/a/b/ AGENTS.md`, path.dirname(root)))
  assert.equal(at('cd /tmp && echo x > out.txt', path.dirname(root)), null)
})

test('나누기: 따옴표 안의 ; | > 는 명령을 가르지 않는다', () => {
  const cmd = parse('grep "a;b|c>d" f')[0]?.[0]
  assert.deepEqual(cmd?.words, ['grep', 'a;b|c>d', 'f'])
  assert.deepEqual(cmd?.redirects, [])
  assert.deepEqual(parse('a 2>&1 | b > c').map((p) => p.map((x) => x.redirects)), [[[], ['c']]])
})

test('훅으로 돌리면 묻기(ask)를 JSON으로 내고, 다른 도구 · 보통 명령은 아무것도 내지 않는다', () => {
  const run = (input) => spawnSync(process.execPath, [path.join(root, HOOK)], { input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: root } })
  // 샌드박스 밖으로 낸 명령으로 돌린다 (저장소 설정은 샌드박스를 켜 두었다. 안에서 도는 명령은 아래 시험)
  const r = run({ tool_name: 'Bash', tool_input: { command: 'sed -i s/a/b/ .agents/rules/working.md', dangerouslyDisableSandbox: true }, cwd: root })
  assert.equal(r.status, 0)
  const out = JSON.parse(r.stdout)
  assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse')
  assert.equal(out.hookSpecificOutput.permissionDecision, 'ask')
  assert.equal(run({ tool_name: 'Bash', tool_input: { command: 'cat .agents/rules/working.md' }, cwd: root }).stdout, '')
  assert.equal(run({ tool_name: 'Read', tool_input: { file_path: 'AGENTS.md' } }).stdout, '')
  // 보호 폴더 안에서 상대 경로로 고친다
  assert.ok(decide({ tool_name: 'Bash', tool_input: { command: 'sed -i s/a/b/ working.md' }, cwd: path.join(root, '.agents/rules') }, { root, home: HOME, sandbox: false }))
})

test('샌드박스 안에서 도는 명령은 묻지 않고, 밖에서 도는 명령은 그대로 판정한다 (명세 117)', () => {
  const wt = path.join(root, '.claude/worktrees/some-session')
  const D = (command, extra = {}, o = {}) => decide({ tool_name: 'Bash', tool_input: { command, ...extra }, cwd: o.cwd ?? wt }, { root, home: HOME, sandbox: o.sandbox ?? true })
  // 안: 운영체제가 막는다. 보통 일도, 보호 경로를 겨눈 명령도 묻지 않는다 (막히면 실패하고, 밖에서 다시 낼 때 묻는다)
  for (const c of [
    'echo hi > notes.txt', 'pnpm test > $TMPDIR/x.log 2>&1', 'git add -A && git commit -m x',
    "python3 - <<'EOF'\nopen('a.txt','w').write('x')\nEOF", 'sed -i s/a/b/ AGENTS.md', 'rm -rf .agents/rules',
    'pnpm --dir apps/web install', 'echo github', 'pnpm installer', 'ssh x', 'pnpm test',
  ]) assert.equal(D(c), null, c)
  // 밖으로 낸 재시도: 꺼진 때와 똑같이 판정한다
  const out = { dangerouslyDisableSandbox: true }
  for (const c of ['sed -i s/a/b/ AGENTS.md', 'rm -rf .agents/rules', 'echo hi > notes.txt', 'cat AGENTS.md', 'ls'])
    assert.deepEqual(D(c, out), D(c, {}, { sandbox: false }), c)
  assert.ok(D('sed -i s/a/b/ AGENTS.md', out))
  assert.ok(D('sed -i s/a/b/ AGENTS.md', { dangerouslyDisableSandbox: 'true' }), '참이 아닌 다른 값도 밖으로 본다')
  assert.equal(D('cat AGENTS.md', out, { cwd: root }), null)
  // 제외한 명령: 표시 없이 밖에서 돈다. 글에 보이면 꺼진 때와 똑같이 판정한다
  for (const c of [
    'gh pr create --body-file AGENTS.md', 'gh api -X PUT x > .github/workflows/ci.yml', 'pnpm install', 'pnpm install --dir ../..',
    'pnpm shots', 'pnpm shots --lang en', 'pnpm test:browser', 'cd apps && gh pr list > ../AGENTS.md', 'FOO=1 gh pr list > AGENTS.md',
    'env gh pr list > AGENTS.md', '/opt/homebrew/bin/gh pr view > AGENTS.md', 'g"h" pr view > AGENTS.md', 'pn\\pm install > AGENTS.md',
    'echo x > AGENTS.md; gh pr list', 'pnpm   install > AGENTS.md', 'x=$(gh pr view) && echo "$x" > AGENTS.md', 'eval "gh pr view > AGENTS.md"',
  ]) assert.deepEqual(D(c), D(c, {}, { sandbox: false }), c)
  assert.ok(D('gh pr view > AGENTS.md', {}, { cwd: root }))
  assert.ok(D('pnpm install > AGENTS.md', {}, { cwd: root }))
  // 꺼진 세션: 그대로다
  assert.ok(D('sed -i s/a/b/ AGENTS.md', {}, { sandbox: false, cwd: root }))
})

test('leavesSandbox: 제외 목록의 낱말 차례를 글에서 찾는다', () => {
  const ex = settings.sandbox.excludedCommands
  const L = (command, extra = {}) => leavesSandbox({ command, ...extra }, ex)
  for (const c of ['gh', 'gh pr list', 'a; gh x', 'a && gh x', '(gh x)', '$(gh x)', '`gh x`', 'a | gh x', 'pnpm install', 'pnpm install foo', 'pnpm\tinstall', 'pnpm shots', 'pnpm test:browser', 'time gh x', 'xargs gh'])
    assert.equal(L(c), true, c)
  for (const c of ['ls', 'pnpm test', 'pnpm test:unit', 'pnpm installer', 'pnpm --filter x install', 'git push', 'echo high', 'ghx', 'x-gh y', 'my.gh', 'pnpm shotsx', 'pnpm test:browser:x'])
    assert.equal(L(c), false, c)
  // 줄 잇기로 이름을 가른 꼴 (12/19 독립 검토)
  for (const c of ['g\\\nh run download 1', 'pn\\\npm install', 'pnpm \\\n  install', 'pnpm inst\\\r\nall']) assert.equal(L(c), true, JSON.stringify(c))
  assert.equal(L('ls', { dangerouslyDisableSandbox: true }), true)
  assert.equal(L('ls', { dangerouslyDisableSandbox: false }), false)
  assert.equal(leavesSandbox({ command: 'ls' }, undefined), false)
  assert.equal(leavesSandbox({ command: 'anything' }, ['']), true, '빈 무늬는 모두 밖으로 본다')
})

test('sandboxOn: 저장소 설정이 켜고, 다른 설정 파일이 끄지 않았을 때만 참이다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-sbx-'))
  try {
    const repo = path.join(dir, 'repo')
    const home = path.join(dir, 'home')
    const wt = path.join(repo, '.claude/worktrees/w1')
    for (const d of [path.join(repo, '.claude'), path.join(home, '.claude'), path.join(wt, '.claude')]) fs.mkdirSync(d, { recursive: true })
    const on = { sandbox: { enabled: true } }
    const o = { root: repo, cwd: wt, home, platform: 'darwin', managed: path.join(dir, 'managed.json') }
    assert.equal(sandboxOn(on, o), true)
    assert.equal(sandboxOn(on, { ...o, cwd: repo }), true)
    assert.equal(sandboxOn({}, o), false)
    assert.equal(sandboxOn({ sandbox: { enabled: 'true' } }, o), false)
    assert.equal(sandboxOn(on, { ...o, platform: 'linux' }), false)
    const off = JSON.stringify({ sandbox: { enabled: false } })
    for (const file of [
      path.join(repo, '.claude/settings.local.json'), path.join(home, '.claude/settings.json'), path.join(home, '.claude/settings.local.json'),
      path.join(wt, '.claude/settings.json'), path.join(wt, '.claude/settings.local.json'), o.managed,
    ]) {
      fs.writeFileSync(file, off)
      assert.equal(sandboxOn(on, o), false, file)
      fs.writeFileSync(file, '{ 깨진 글')
      assert.equal(sandboxOn(on, o), false, `${file} (읽지 못하면 꺼진 것으로 본다)`)
      fs.writeFileSync(file, JSON.stringify({ sandbox: { enabled: true }, other: 1 }))
      assert.equal(sandboxOn(on, o), true, file)
      fs.rmSync(file)
    }
    // decide는 sandbox를 주지 않으면 이 함수로 정한다: 로컬 설정이 끄면 전처럼 묻고, 다른 설정 파일의 제외 목록도 합쳐 본다 (12/19 독립 검토)
    fs.writeFileSync(path.join(repo, '.claude/settings.json'), JSON.stringify({ permissions: { ask: ['Edit(/AGENTS.md)'] }, sandbox: { enabled: true, excludedCommands: [] } }))
    const dec = (command) => decide({ tool_name: 'Bash', tool_input: { command }, cwd: repo }, { root: repo, home })
    if (process.platform === 'darwin') assert.equal(dec('sed -i s/a/b/ AGENTS.md'), null)
    fs.writeFileSync(path.join(home, '.claude/settings.json'), JSON.stringify({ sandbox: { excludedCommands: ['sed *'] } }))
    assert.ok(dec('sed -i s/a/b/ AGENTS.md'), '사용자 설정의 제외 목록')
    fs.rmSync(path.join(home, '.claude/settings.json'))
    fs.writeFileSync(path.join(repo, '.claude/settings.local.json'), off)
    assert.ok(dec('sed -i s/a/b/ AGENTS.md'), '로컬 설정이 샌드박스를 끔')
    fs.rmSync(path.join(repo, '.claude/settings.local.json'))
    // 다른 워크트리의 설정은 보지 않는다
    fs.mkdirSync(path.join(repo, '.claude/worktrees/w2/.claude'), { recursive: true })
    fs.writeFileSync(path.join(repo, '.claude/worktrees/w2/.claude/settings.local.json'), off)
    assert.equal(sandboxOn(on, o), true)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

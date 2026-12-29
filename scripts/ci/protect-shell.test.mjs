// node --test scripts/ci/ — 셸 명령이 보호 경로를 고칠 수 있으면 묻는 Claude Code 훅(.claude/hooks/protect-shell.mjs)
// 묻기 규칙(Edit)은 고치는 도구에만 걸려, sed -i · > · cp 같은 셸 쓰기는 묻지 않았다 (12/11 하네스 점검).
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import os from 'node:os'
import { cloudSandbox, decide, judgeCommand, leavesSandbox, makeMatcher, parse, protectedFromAsk, sandboxOn, worktreeOf } from '../../.claude/hooks/protect-shell.mjs'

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
    "python3 -c \"open('.agents/rules/working.md','w')\"",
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

test('워크트리 세션은 그 워크트리를 맨 위로 보고 판정한다 (할 일 117의 고칠 명세)', () => {
  const wt = path.join(root, '.claude/worktrees/some-session')
  const out = { dangerouslyDisableSandbox: true }
  const D = (command, extra = {}, o = {}) => decide({ tool_name: 'Bash', tool_input: { command, ...extra }, cwd: o.cwd ?? wt }, { root, home: HOME, sandbox: o.sandbox ?? true })
  // 샌드박스가 켜진 세션과 꺼진 세션에서 같은 판정이다 (밖으로 나가는 명령)
  const both = (command, extra = out, o = {}) => {
    const a = D(command, extra, o)
    assert.deepEqual(a, D(command, {}, { ...o, sandbox: false }), command)
    return a
  }
  assert.equal(worktreeOf(root, wt), '.claude/worktrees/some-session')
  assert.equal(worktreeOf(root, path.join(wt, 'apps/web')), '.claude/worktrees/some-session')
  assert.equal(worktreeOf(root, root), null)
  assert.equal(worktreeOf(root, path.join(root, '.claude/worktrees')), null)
  assert.equal(worktreeOf(root, path.join(root, '.claude/hooks')), null)
  assert.equal(worktreeOf(root, path.join(root, 'apps/.claude/worktrees/x')), null)
  // C1. 보호 경로를 건드리지 않는 명령은 묻지 않는다 (셸이 .claude/ 아래에 섰다는 것만으로 묻지 않는다)
  const line = [
    `cd ${wt}`,
    'H=$(gh pr view 1367 --json headRefName -q .headRefName); git fetch -q origin "$H"; O=$(git rev-parse FETCH_HEAD); echo "$H ${O:0:8}"',
    'T=$(git merge-tree --write-tree --messages claude/x $O); echo "$T" | grep -E "CONFLICT|Auto-merging"',
    'TREE=$(echo "$T" | head -1)',
    `for f in $(echo "$T" | grep "CONFLICT (content)" | sed 's/.* in //'); do echo "=== $f"; git show $TREE:$f | awk '/^<<<<<<< /{p=1} p{print substr($0,1,420)} /^>>>>>>> /{p=0}'; done`,
  ].join('\n')
  for (const c of [line, 'H=$(gh pr view 1 --json headRefName -q .headRefName)', 'git merge-tree --write-tree a b', 'pnpm install', 'pnpm shots',
    'gh pr create --body-file $TMPDIR/x.md', 'echo hi > notes.txt', 'sed -i s/a/b/ apps/web/src/main.tsx', `echo hi > ${wt}/notes.txt`,
    'cd apps/web && pnpm install', 'git checkout -- apps/web/src/main.tsx', 'rm -rf apps/web/dist'])
    assert.equal(both(c), null, c)
  for (const c of ['pnpm install', 'pnpm shots', 'H=$(gh pr view 1 --json state -q .state); echo "$H"']) assert.equal(D(c), null, `제외한 명령: ${c}`)
  assert.equal(both('pnpm install', out, { cwd: path.join(wt, 'apps/web') }), null)
  // C2. 워크트리의 보호 경로는 묻는다
  for (const c of ['sed -i s/a/b/ AGENTS.md', 'rm -rf .agents/rules', 'echo x > .claude/settings.local.json', 'cd .agents/rules && sed -i s/a/b/ working.md',
    'gh api x > .github/workflows/ci.yml', `sed -i s/a/b/ ${wt}/AGENTS.md`, `echo x > ${wt}/.claude/hooks/protect-shell.mjs`, 'rm -rf .claude',
    'cp /tmp/x.md .agents/rules/working.md', 'git checkout -- .agents/rules', 'git checkout -- .'])
    assert.ok(both(c), c)
  assert.ok(D('gh api x > .github/workflows/ci.yml'), '제외한 명령도 보호 경로에 쓰면 묻는다')
  assert.ok(D('pnpm install > AGENTS.md'))
  // 워크트리의 보호 폴더 안에 선 셸: 상대 경로 쓰기도 묻는다
  assert.ok(both('sed -i s/a/b/ working.md', out, { cwd: path.join(wt, '.agents/rules') }))
  assert.ok(both('echo x > settings.local.json', out, { cwd: path.join(wt, '.claude') }))
  assert.equal(both('cat working.md', out, { cwd: path.join(wt, '.agents/rules') }), null)
  // C2. 본 저장소의 보호 경로는 묻는다 (절대 경로 · 위로 올라간 경로 · cd로 나간 뒤)
  for (const c of [`sed -i s/a/b/ ${root}/AGENTS.md`, 'cd ../../.. && rm -rf .agents', 'sed -i s/a/b/ ../../../AGENTS.md', `rm -rf ${root}/.claude/hooks`,
    `echo x > ${root}/.claude/settings.json`, `cd ${root} && sed -i s/a/b/ AGENTS.md`, 'echo x > ../../settings.json', 'rm -rf ../..', 'rm -rf ../../..'])
    assert.ok(both(c), c)
  // C2. 다른 워크트리와 워크트리 폴더 자체는 본 저장소의 .claude 아래다
  for (const c of ['rm -rf ../other-session', 'echo x > ../other-session/notes.txt', `sed -i s/a/b/ ${root}/.claude/worktrees/other-session/apps/a.ts`, 'rm -rf ../some-session-2', 'rm -rf ..'])
    assert.ok(both(c), c)
  // C2. 워크트리를 통째로 고치는 명령은 본 저장소 맨 위에서와 같이 묻는다
  for (const c of ['git apply x.patch', 'prettier --write .', 'sed -i s/a/b/ $(git ls-files)', 'git ls-files | xargs sed -i s/a/b/', 'rm -rf .', 'git checkout -- .'])
    assert.deepEqual(!!both(c), !!D(c, out, { cwd: root }), c)
  // 갈 곳을 모르는 cd 뒤에는 맨 위로 본다
  assert.ok(both('cd "$X" && sed -i s/a/b/ AGENTS.md'))
  // 읽기는 그대로 묻지 않는다
  for (const c of ['cat AGENTS.md', `cat ${root}/AGENTS.md`, 'ls ../..', 'git status']) assert.equal(both(c), null, c)
  // 독립 검토(12/21)가 찾은 것 1. 따옴표 안에 빈칸이 든 낱말로 워크트리 밖에 쓴다
  for (const c of [`mkdir -p '../../skills/x y' && echo hi > '../../skills/x y/SKILL.md'`, `echo hi > '../../commands/x y.md'`, `cp /tmp/x '../../hooks/a b'`, `touch '../other-session/a b'`])
    assert.ok(both(c), c)
  assert.ok(both(`echo hi > '../../../skills/x y/SKILL.md'`, out, { cwd: path.join(wt, 'docs') }))
  for (const c of [`echo hi > 'docs/a b.md'`, `cat '../other-session/a b'`]) assert.equal(both(c), null, c)
  // 찾은 것 2. 다른 폴더에서 돌게 하는 깃발이 워크트리 밖을 가리킨다
  const docs = { cwd: path.join(wt, 'docs') }
  for (const c of [`git -C ${root} checkout -- AGENTS.md`, 'git -C ../../../.. checkout -- .', `git -C ${root} reset --hard`, `git --work-tree=${root} checkout -- .`,
    `pnpm -C ${root} exec prettier --write .`, `make -C ${root}`, `make -C${root}`, `npm --prefix ${root} run fmt`, 'pnpm install --dir ../../../..', 'git -C "$X" reset --hard',
    `git -C ${root}/.claude/worktrees/other-session checkout -- apps`])
    assert.ok(both(c, out, docs), c)
  for (const c of [`git -C ${root} log -1`, `git -C ${root} status`, 'pnpm -C ../apps/web install', 'git -C .. checkout -- docs/x.md', `git -C ${wt} checkout -- docs/x.md`])
    assert.equal(both(c, out, docs), null, c)
  // 찾은 것 3. 홈 폴더의 대소문자가 다르거나 /System/Volumes/Data 로 시작하는 절대 경로 (홈 아래에 있는 저장소)
  {
    const home = path.dirname(root)
    const W = (command, cwd = wt) => decide({ tool_name: 'Bash', tool_input: { command }, cwd }, { root, home, sandbox: false })
    const up = root.toUpperCase()
    for (const c of [`rm -rf ${up}/AGENTS.md`, `rm -rf ${up}/.claude/hooks`, `rm -rf /System/Volumes/Data${root}/AGENTS.md`, `rm -rf ${up}/.claude/worktrees/some-session/AGENTS.md`,
      `rm -rf ${up}/.claude/worktrees/other-session`, `sed -i s/a/b/ ${root}/AGENTS.md`])
      assert.ok(W(c), c)
    for (const c of [`echo x > ${up}/.claude/worktrees/some-session/notes.txt`, `echo x > /System/Volumes/Data${wt}/notes.txt`, 'pnpm install']) assert.equal(W(c), null, c)
  }
  // 워크트리의 하위 폴더에서 밖으로 나간다
  for (const c of ['sed -i s/a/b/ ../../../../../AGENTS.md', 'rm -rf ../../../../other-session', 'cd ../../../../.. && rm -rf .agents', 'echo x > ../../../../settings.json'])
    assert.ok(both(c, out, { cwd: path.join(wt, 'apps/web') }), c)
  assert.equal(both('echo x > ../../notes.txt', out, { cwd: path.join(wt, 'apps/web') }), null)
  // 워크트리 안의 .claude/worktrees/<이름>: 워크트리의 보호 폴더 .claude 아래다
  assert.ok(both('echo x > notes.txt', out, { cwd: path.join(wt, '.claude/worktrees/inner') }))
})

test('워크트리 세션: 폴더가 실제로 있을 때 파일 목록을 폴더로 좁힌 고치기는 묻지 않는다', () => {
  const R = fs.mkdtempSync(path.join(os.tmpdir(), 'protect-shell-wt-'))
  try {
    const wt = path.join(R, '.claude/worktrees/some-session')
    fs.mkdirSync(path.join(wt, 'apps/web/src/lib'), { recursive: true })
    fs.mkdirSync(path.join(wt, '.agents/rules'), { recursive: true })
    fs.mkdirSync(path.join(R, 'apps/web/src/lib'), { recursive: true })
    fs.copyFileSync(path.join(root, '.claude/settings.json'), path.join(R, '.claude/settings.json'))
    const D = (command, cwd = wt) => decide({ tool_name: 'Bash', tool_input: { command }, cwd }, { root: R, home: HOME, sandbox: false })
    for (const c of ['sed -i s/a/b/ $(git ls-files apps/web/src/lib)', 'git ls-files apps/web/src/lib | xargs sed -i s/a/b/', 'find apps/web/src/lib -name "*.ts" -exec sed -i s/a/b/ {} +'])
      assert.deepEqual(D(c), D(c, R), c)
    assert.equal(D('sed -i s/a/b/ $(git ls-files apps/web/src/lib)'), null)
    // 본 저장소 맨 위에서도 같은 명령은 묻지 않는다 (같은 판정)
    assert.equal(D('sed -i s/a/b/ $(git ls-files apps/web/src/lib)', R), null)
    assert.equal(D('git ls-files apps/web/src/lib | xargs sed -i s/a/b/'), null)
    // 보호 폴더의 위 폴더로 좁힌 것은 좁힌 것이 아니다
    assert.ok(D('sed -i s/a/b/ $(git ls-files apps/web/src)'))
    for (const c of ['sed -i s/a/b/ $(git ls-files)', 'sed -i s/a/b/ $(git ls-files .agents/rules)', 'git ls-files | xargs sed -i s/a/b/', `sed -i s/a/b/ $(git -C ${R} ls-files apps/web/src/lib)`])
      assert.ok(D(c), c)
  } finally {
    fs.rmSync(R, { recursive: true, force: true })
  }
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

test('cloudSandbox: 클라우드에서 두 프로그램이 Claude Code보다 먼저 있었을 때만 참이다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-cloud-'))
  try {
    const proc = path.join(dir, 'proc'), bin = path.join(dir, 'bin')
    fs.mkdirSync(bin)
    const boot = Math.floor(Date.now() / 1000) - 1000
    /** 가짜 프로세스. began: 부팅 뒤 몇 초에 시작했는가 */
    const add = (pid, name, ppid, began) => {
      fs.mkdirSync(path.join(proc, String(pid)), { recursive: true })
      fs.writeFileSync(path.join(proc, String(pid), 'stat'), `${pid} (${name}) S ${ppid} ${'0 '.repeat(17)}${began * 100} 0 0\n`)
    }
    add(1, 'init', 0, 0); add(30, 'sh (x) y', 20, 2100)
    fs.writeFileSync(path.join(proc, 'stat'), `cpu 1 2 3\nbtime ${boot}\n`)
    const o = { env: { CLAUDE_CODE_REMOTE: 'true', PATH: `/none:${bin}` }, proc, pid: 30 }
    add(20, 'claude', 1, 2000) // 지금보다 뒤에 시작한 것으로 둔다: 지금 만드는 파일이 먼저다
    assert.equal(cloudSandbox(o), false, '프로그램이 없음')
    fs.writeFileSync(path.join(bin, 'bwrap'), '', { mode: 0o755 })
    assert.equal(cloudSandbox(o), false, 'socat이 없음')
    fs.writeFileSync(path.join(bin, 'socat'), '')
    assert.equal(cloudSandbox(o), false, '실행 권한이 없으면 Claude Code가 샌드박스를 켜지 않는다')
    fs.chmodSync(path.join(bin, 'socat'), 0o755)
    assert.equal(cloudSandbox(o), true)
    assert.equal(cloudSandbox({ ...o, env: { PATH: bin } }), false, '클라우드가 아님')
    add(20, 'claude', 1, 10)
    assert.equal(cloudSandbox(o), false, '도는 중에 설치함: 다시 시작할 때까지 샌드박스가 꺼져 있다')
    // 전부터 있던 프로그램을 도는 중에 링크로 놓아도, 링크를 만든 때로 본다 (12/29 독립 검토)
    const old = (name) => fs.realpathSync(['/bin', '/usr/bin'].map((d) => path.join(d, name)).find((f) => fs.existsSync(f)) ?? process.execPath)
    const linked = path.join(dir, 'linked')
    fs.mkdirSync(linked)
    for (const name of ['bwrap', 'socat']) fs.symlinkSync(old('sh'), path.join(linked, name))
    const target = fs.statSync(old('sh')).ctimeMs
    const between = Math.floor((target + Date.now()) / 2000) - boot
    add(20, 'claude', 1, between)
    assert.equal(cloudSandbox({ ...o, env: { ...o.env, PATH: linked } }), false, '도는 중에 링크를 만듦')
    // 가운데 링크나 폴더를 도는 중에 바꾸어도 같다 (12/30 독립 검토). 시작한 때는 옛 프로그램과 링크 · 폴더가 바뀐 때의 사이다
    const chain = path.join(dir, 'chain')
    fs.mkdirSync(chain)
    for (const name of ['bwrap', 'socat']) fs.symlinkSync(path.join(linked, name), path.join(chain, name))
    assert.equal(cloudSandbox({ ...o, env: { ...o.env, PATH: chain } }), false, '가운데 링크가 새것')
    fs.symlinkSync(path.dirname(old('sh')), path.join(dir, 'dirlink'))
    assert.equal(cloudSandbox({ ...o, env: { ...o.env, PATH: path.join(dir, 'dirlink') } }), false, '폴더 링크')
    fs.symlinkSync('loop', path.join(dir, 'loop'))
    assert.equal(cloudSandbox({ ...o, env: { ...o.env, PATH: path.join(dir, 'loop') } }), false, '끝나지 않는 링크')
    fs.writeFileSync(path.join(proc, 'stat'), 'cpu 1 2 3\n')
    add(20, 'claude', 1, 2000)
    assert.equal(cloudSandbox(o), false, '부팅한 때를 모름')
    fs.writeFileSync(path.join(proc, 'stat'), `btime ${boot}\n`)
    add(20, 'node', 1, 2000)
    assert.equal(cloudSandbox(o), false, 'Claude Code를 찾지 못함')
    assert.equal(cloudSandbox({ ...o, proc: path.join(dir, 'none') }), false, '읽지 못함')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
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
    // macOS가 아니면 클라우드에서 샌드박스가 켜진 것을 확인했을 때만 믿는다 (12/29)
    assert.equal(sandboxOn(on, { ...o, platform: 'linux', cloud: () => false }), false)
    assert.equal(sandboxOn(on, { ...o, platform: 'linux', cloud: () => true }), true)
    assert.equal(sandboxOn({}, { ...o, platform: 'linux', cloud: () => true }), false)
    assert.equal(sandboxOn(on, { ...o, platform: 'win32', cloud: () => true }), false)
    fs.writeFileSync(path.join(home, '.claude/launcher-settings.json'), JSON.stringify({ sandbox: { enabled: false } }))
    assert.equal(sandboxOn(on, { ...o, platform: 'linux', cloud: () => true }), false, '클라우드가 넣는 설정이 끔')
    fs.rmSync(path.join(home, '.claude/launcher-settings.json'))
    const off = JSON.stringify({ sandbox: { enabled: false } })
    fs.mkdirSync(path.join(dir, 'managed.d'))
    for (const file of [
      path.join(dir, 'managed.d/10-a.json'),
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

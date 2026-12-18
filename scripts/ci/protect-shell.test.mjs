// node --test scripts/ci/ — 셸 명령이 보호 경로를 고칠 수 있으면 묻는 Claude Code 훅(.claude/hooks/protect-shell.mjs)
// 묻기 규칙(Edit)은 고치는 도구에만 걸려, sed -i · > · cp 같은 셸 쓰기는 묻지 않았다 (12/11 하네스 점검).
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { decide, judgeCommand, makeMatcher, parse, protectedFromAsk, worktreeRoot } from '../../.claude/hooks/protect-shell.mjs'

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
  const at = (cmd, cwd) => decide({ tool_name: 'Bash', tool_input: { command: cmd }, cwd }, { root, home: HOME })
  assert.ok(at(`cd ${path.basename(root)} && sed -i s/a/b/ AGENTS.md`, path.dirname(root)))
  assert.equal(at('cd /tmp && echo x > out.txt', path.dirname(root)), null)
})

test('세션 워크트리(.claude/worktrees/<이름>) 안에서는 보통 일을 묻지 않고, 두 저장소의 보호 경로는 묻는다', () => {
  const wt = path.join(root, '.claude/worktrees/some-session')
  const at = (cmd, cwd = wt) => decide({ tool_name: 'Bash', tool_input: { command: cmd }, cwd }, { root, home: HOME })
  assert.equal(worktreeRoot(root, path.join(wt, 'apps/server')), wt)
  assert.equal(worktreeRoot(root, root), null)
  assert.equal(worktreeRoot(root, path.join(root, '.claude/worktrees')), null)
  // 워크트리 안의 보통 일은 묻지 않는다 (그 전에는 모든 쓰기가 `.claude/**`에 걸려 물었다)
  assert.equal(at('touch apps/server/src/x.ts'), null)
  assert.equal(at('git add -A && git commit -m x', path.join(wt, 'apps/server')), null)
  assert.equal(at(`touch ${wt}/apps/x.ts`), null)
  // 워크트리 안의 보호 경로는 묻는다
  assert.ok(at('touch .agents/rules/x.md'))
  assert.ok(at('echo x > .claude/settings.json'))
  assert.ok(at('sed -i s/a/b/ AGENTS.md'))
  // 워크트리에서 본 저장소의 보호 경로를 고쳐도 묻는다 (절대 경로 · ../ · cd)
  assert.ok(at(`echo x > ${root}/.claude/settings.json`))
  assert.ok(at(`rm ${root}/.claude/hooks/protect-shell.mjs`))
  assert.ok(at('echo x > ../../../AGENTS.md'))
  assert.ok(at(`cd ${root} && echo x > AGENTS.md`))
  assert.ok(at(`rm -rf ${root}/.claude`))
  // 본 저장소 `.claude` 아래는 이름을 가리지 않고 묻는다 (보호할 이름을 적어 두면 새 이름이 빠진다)
  assert.ok(at(`echo x > ${root}/.claude/CLAUDE.md`))
  assert.ok(at(`mkdir -p ${root}/.claude/rules && echo x > ${root}/.claude/rules/x.md`))
  assert.ok(at(`cd ${root}/.claude && echo x > CLAUDE.md`))
  assert.ok(at('dd if=/tmp/x of=../../settings.json'))
  // 다른 세션의 워크트리와 워크트리들을 담은 폴더도 묻는다
  assert.ok(at('echo x > ../other/AGENTS.md'))
  assert.ok(at("sed -i '' s/a/b/ ../*/AGENTS.md"))
  assert.ok(at('rm -rf ..'))
  assert.ok(at(`rm -rf ${root}/.claude/worktrees`))
  assert.equal(at('rm apps/web/*.tmp'), null)
  // 워크트리들을 담은 폴더 자체는 여전히 보호 폴더다
  assert.ok(at('touch x', path.join(root, '.claude/worktrees')))
})

test('나누기: 따옴표 안의 ; | > 는 명령을 가르지 않는다', () => {
  const cmd = parse('grep "a;b|c>d" f')[0]?.[0]
  assert.deepEqual(cmd?.words, ['grep', 'a;b|c>d', 'f'])
  assert.deepEqual(cmd?.redirects, [])
  assert.deepEqual(parse('a 2>&1 | b > c').map((p) => p.map((x) => x.redirects)), [[[], ['c']]])
})

test('훅으로 돌리면 묻기(ask)를 JSON으로 내고, 다른 도구 · 보통 명령은 아무것도 내지 않는다', () => {
  const run = (input) => spawnSync(process.execPath, [path.join(root, HOOK)], { input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: root } })
  const r = run({ tool_name: 'Bash', tool_input: { command: 'sed -i s/a/b/ .agents/rules/working.md' }, cwd: root })
  assert.equal(r.status, 0)
  const out = JSON.parse(r.stdout)
  assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse')
  assert.equal(out.hookSpecificOutput.permissionDecision, 'ask')
  assert.equal(run({ tool_name: 'Bash', tool_input: { command: 'cat .agents/rules/working.md' }, cwd: root }).stdout, '')
  assert.equal(run({ tool_name: 'Read', tool_input: { file_path: 'AGENTS.md' } }).stdout, '')
  // 보호 폴더 안에서 상대 경로로 고친다
  assert.ok(decide({ tool_name: 'Bash', tool_input: { command: 'sed -i s/a/b/ working.md' }, cwd: path.join(root, '.agents/rules') }, { root, home: HOME }))
})

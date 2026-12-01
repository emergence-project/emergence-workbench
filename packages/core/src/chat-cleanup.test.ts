import { describe, expect, it } from 'vitest'
import { commandKind } from './chat-auto'
import { ownCleanupRemoved } from './chat-cleanup'

// 작업 폴더 /w/wt 와 그 안에 이미 있는 것. 판정 함수에 글만 넣는다 (명령을 돌리지 않는다)
const R = '/w/wt'
const have = new Set([R, ...['packages', 'packages/core', 'packages/core/src', 'packages/core/src/memo.ts', 'old.txt', 'src', 'src/deep', 'src/memo.ts', 'data', 'data/keep.txt', 'deeplink', 'nm', 'nm/core', '.git'].map((p) => `${R}/${p}`)])
const o = { cwd: R, inside: (p: string) => p === R || p.startsWith(`${R}/`), home: '/Users/u', exists: (p: string) => have.has(p) }
const noExists = { cwd: o.cwd, inside: o.inside, home: o.home }
const WEIGHT = { read: 0, edit: 1, run: 2, web: 3, delete: 4, outside: 5 }

const body = "import { parseMemo } from './memo'\nimport { test } from 'vitest'\ntest('x', () => { console.log(parseMemo('| a | b |')) })\n"
const HD = (file: string) => `cat > ${file} <<'EOF'\n${body}EOF`
const make = (tail: string, file = 'src/zz-tmp.test.ts') => `cd ${R}/packages/core; ${HD(file)}${tail}`
const mid = (s: string) => `echo x > p-new.txt; ${s}; rm p-new.txt`

/** 그 꼴로 받는다: rm 을 빼고, 줄은 지우기가 아니다 */
const passes = (line: string) => { expect(ownCleanupRemoved(line, o), line).not.toBeNull(); expect(commandKind(line, o), line).not.toBe('delete') }
/** 받지 않는다: 줄을 건드리지 않아, 실제 파일을 모르는 판정(#932 전과 같다)과 똑같다 */
const asks = (line: string) => { expect(ownCleanupRemoved(line, o), line).toBeNull(); expect(commandKind(line, o), line).toBe(commandKind(line, noExists)) }

describe('같은 줄이 방금 쓴 임시 파일을 치우는 rm (12/1 피드백 「허락 카드」)', () => {
  it('새 테스트 파일을 쓰기만 하면 편집이다 (피드백의 입력 그대로)', () => {
    expect(commandKind(make(''), o)).toBe('edit')
  })
  it('쓰고 돌리고 치우면 지우기가 아니라 실행이다', () => {
    expect(commandKind(make('\nnpx vitest run src/zz-tmp.test.ts; rm src/zz-tmp.test.ts'), o)).toBe('run')
    expect(commandKind(make('\nnpx vitest run src/zz-tmp.test.ts 2>&1 | tail -20; rm -f src/zz-tmp.test.ts'), o)).toBe('run')
    expect(commandKind(make('\nnpx vitest run src/zz-tmp.test.ts && rm -fv ./src/zz-tmp.test.ts'), o)).toBe('run')
  })
  it('겨눈 꼴 11개는 받는다', () => {
    for (const line of [
      `${HD('src/zz-tmp.test.ts')}\npnpm vitest run src/zz-tmp.test.ts; rm src/zz-tmp.test.ts`,
      `cd ${R}/src; ${HD('zz-tmp.test.ts')}\npnpm vitest run zz-tmp.test.ts 2>&1 | tail -20; rm -f zz-tmp.test.ts`,
      `echo x > tmp-new.txt; rm tmp-new.txt`,
      `echo x > tmp-new.txt && cat tmp-new.txt && rm -f tmp-new.txt`,
      `node a.js > out-new.log 2>&1; tail out-new.log; rm out-new.log`,
      `echo x >> tmp-new.txt; rm tmp-new.txt`,
      `echo x > ./tmp-new.txt; rm -fv ${R}/tmp-new.txt`,
      `echo x > "tmp-new.txt"; rm 'tmp-new.txt'`,
      `echo a > n1.txt; echo b > n2.txt; rm n1.txt n2.txt`,
      `ls 2> err-new.log; rm err-new.log`,
      `ls &> all-new.log; rm all-new.log`,
    ]) passes(line)
  })
  it('사이에 오는 조각은 읽기 · 쓰기만 하는 프로그램과 시험 · 스크립트 실행기뿐이다', () => {
    for (const s of ['pnpm --filter @rw/core exec vitest run src/x.test.ts', 'pnpm exec tsx scripts/x.ts', 'pnpm test', 'pnpm run lint', 'pnpm agent:about src/x.ts', 'npx tsc --noEmit',
      'timeout 120 npx vitest run src/x.test.ts 2>&1 | tail -40', 'python3 x.py', 'node a.js', 'grep -rn x src | head -3', 'sleep 1', "printf '%s' a", 'ls', 'cat old.txt', 'true']) passes(mid(s))
  })
  it('실제 파일을 모르는 판정(화면 등)은 전처럼 지우기다', () => {
    expect(commandKind(make('\nrm src/zz-tmp.test.ts'), noExists)).toBe('delete')
  })
  it('이미 있던 파일을 덮어쓰거나 덧붙이고 지우면 지우기다', () => {
    expect(commandKind(make('\nrm src/memo.ts', 'src/memo.ts'), o)).toBe('delete')
    for (const line of ['echo x > old.txt; rm old.txt', 'echo x >> old.txt; rm old.txt', 'true > old.txt; rm old.txt', 'echo x > OLD2.TXT; echo y > old2.txt; rm old2.txt']) asks(line)
  })
  it('만든 것과 다른 파일도 지우면 지우기다', () => {
    expect(commandKind(make('\nrm src/zz-tmp.test.ts src/memo.ts'), o)).toBe('delete')
    expect(commandKind(make('\nrm src/memo.ts'), o)).toBe('delete')
    expect(commandKind(make('\nrm -rf src'), o)).toBe('delete')
    for (const line of ['echo x > p-new.txt; rm p-new.txt old.txt', 'echo x > p-new.txt; rm p-new.txt; rm old.txt', 'echo x > p-new.txt; rm old.txt', 'rm p-new.txt; echo x > p-new.txt']) asks(line)
  })
  it('만들기 전에 지우거나 다른 길로 지우면 지우기다', () => {
    expect(commandKind(`rm ${R}/new.txt; echo x > ${R}/new.txt`, o)).toBe('delete')
    expect(commandKind(make('\nfind src -name zz-tmp.test.ts -delete'), o)).toBe('delete')
    expect(commandKind(make('\nxargs rm <<< src/zz-tmp.test.ts'), o)).toBe('delete')
    for (const s of ['unlink', '/bin/rm', 'command rm', 'sudo rm', 'time rm', 'X=1 rm', 'rm --', 'rm -i', 'rm -P', 'rm -d', 'rm --force']) asks(`echo x > p-new.txt; ${s} p-new.txt`)
  })
})

describe('사후 검토(12/1)가 찾은 줄은 전처럼 묻는다', () => {
  it('1. 바꿔 끼우는 명령: 글자 그대로든 앞말 · 묶음 말 · 감싼 글이든', () => {
    for (const s of ['mv', 'cp', 'ln', 'ln -sf', 'command mv', 'env mv', 'nice mv', 'time mv', 'nohup mv', 'sudo mv', 'X=1 mv', '! mv', 'builtin command mv', 'exec mv', '/bin/mv', 'gmv',
      'git mv', 'noglob mv', 'then mv', 'xargs mv', 'rsync', 'install', 'ditto', '"mv"', 'pnpm mv', 'pnpm exec mv', 'npx mv', 'timeout 5 mv']) asks(mid(`${s} old.txt p-new.txt`))
    for (const s of [
      'if true; then mv old.txt p-new.txt; fi', 'while mv old.txt p-new.txt; do break; done', 'echo old.txt p-new.txt | xargs mv', 'xargs mv < args.txt',
      'sh -c "mv old.txt p-new.txt"', "bash -c 'mv old.txt p-new.txt'", 'eval "mv old.txt p-new.txt"', `perl -e 'rename "old.txt", "p-new.txt"'`, "trap 'mv old.txt p-new.txt' EXIT",
      'trap "rm -rf src" EXIT', 'dd if=old.txt of=p-new.txt', `node -e 'require("fs").renameSync("old.txt","p-new.txt")'`, 'node -e 1', 'python3 -c 1', 'python3 -m x', 'tsx -e 1',
      'node --require ./x.js a.js', "alias rm='rm -rf src'", 'f() { mv old.txt p-new.txt; }; f', '(mv old.txt p-new.txt)', '{ mv old.txt p-new.txt; }', 'sleep 1 && mv old.txt p-new.txt &',
      'PATH=./bin:/usr/bin', 'export PATH=./bin', 'hash -p ./evil rm', 'enable -n rm', 'set -o noclobber', 'tee p-new.txt', 'touch p-new.txt', 'mkdir sub-new', 'git status', 'find . -name x',
      'sed -n 1p old.txt', 'awk 1 old.txt', 'sort old.txt', 'make', 'pnpm build', 'pnpm install', 'pnpm dlx x', 'pnpm vitest run || true', 'pnpm vitest run |& tail', 'pnpm vitest run &',
    ]) asks(mid(s))
  })
  it('2. cd: 맨 앞의 절대 경로 하나만 받고, 그때도 처음 자리와 cd 대상 둘 다에서 없던 것만', () => {
    passes(`cd ${R}/src; echo x > t-new.txt; rm t-new.txt`)
    passes(`cd ${R}/src && echo x > t-new.txt && rm t-new.txt`)
    passes(`cd ${R}/src\necho x > t-new.txt\nrm t-new.txt`)
    for (const line of [
      `cd ${R}/nope; echo x >> old.txt; rm old.txt`, `cd ${R}/nope; echo x > old.txt; rm old.txt`, `cd ${R}/nope && echo x > t-new.txt && rm t-new.txt`,
      `true || cd ${R}/src; echo x >> old.txt; rm old.txt`, `false && cd ${R}/src; echo x >> old.txt; rm old.txt`, `cd ${R}/src | cat; echo x >> old.txt; rm old.txt`,
      `cd ${R}/src & echo x >> old.txt; rm old.txt`, `cd ${R}/src; cd ${R}/nope; echo x >> memo.ts; rm memo.ts`, `cd ${R}/src || true; echo x > t-new.txt; rm t-new.txt`,
      `cd ${R}/src > log-new.txt; echo x > t-new.txt; rm t-new.txt`,
      // cd 가 되면 src/memo.ts(있던 것), 되지 않으면 old.txt(있던 것)
      `cd ${R}/src; echo x > memo.ts; rm memo.ts`, `cd ${R}/src; echo x > old.txt; rm old.txt`,
      `cd ${R}/data; echo x > memo.ts; cd ${R}/src; rm memo.ts`, `cd ${R}/packages/core; echo x > a.txt; cd ${R}; rm packages/core/a.txt`,
      `echo x > a.txt; cd ${R}/packages/core; rm a.txt`, 'echo x > a.txt; cd packages; rm a.txt', 'cd src; echo x > t.txt; rm t.txt', `pushd ${R}/src; echo x > t.txt; rm t.txt`,
      `cd ${R}/src; echo x > t.txt; cd -; rm t.txt`, `cd -P ${R}/src; echo x > t.txt; rm t.txt`, `cd ${R}/src ${R}; echo x > t.txt; rm t.txt`, `cd /; echo x > ${R}/p-new.txt; rm ${R}/p-new.txt`,
      `cd /tmp; echo x > t-new.txt; rm t-new.txt`,
    ]) asks(line)
    expect(commandKind(`echo x > ${R}/a.txt; (cd ${R}/packages; rm ${R}/a.txt)`, o)).toBe('delete')
  })
  it('4. 윗폴더를 바꿔 끼우는 줄, 윗폴더가 판정 때 없는 자리', () => {
    for (const line of [
      'mv data out-new; echo x >> out-new/keep.txt; rm out-new/keep.txt', 'ln -s data out-new; echo x >> out-new/keep.txt; rm out-new/keep.txt',
      `ln -s ${R}/data out-new && echo x >> out-new/keep.txt && rm -f out-new/keep.txt`, 'echo x > out-new/keep.txt; mv data out-new; rm out-new/keep.txt',
      'git mv data out-new; echo x >> out-new/keep.txt; rm out-new/keep.txt', 'cp -R data out-new; echo x >> out-new/keep.txt; rm out-new/keep.txt',
      'echo x >> out-new/keep.txt; rm out-new/keep.txt', 'pnpm test; echo x >> out-new/keep.txt; rm out-new/keep.txt',
    ]) asks(line)
  })
  it('5. rm -r · -R 과 폴더가 된 자리', () => {
    for (const line of [
      'mkdir big-new; mv src big-new/src; echo x > big-new; rm -rf big-new', 'echo x > build-new; command mv src build-new; rm -rf build-new', 'echo x > build-new; tar xf a.tar; rm -rf build-new',
      'echo x > build-new; rm -rf build-new', 'echo x > build-new; rm -r build-new', 'echo x > build-new; rm -R build-new', 'echo x > build-new; rm -fr build-new', 'echo x > build-new; rm -r build-new/..',
      'echo x > p-new.txt; rm -r p-new.txt/', 'echo x > p-new.txt/; rm p-new.txt', 'mkdir -p newdir; rm -r newdir', 'pnpm build; echo x > dist-new; rm -rf dist-new',
    ]) asks(line)
  })
  it('6. 경로에 .. 가 든 줄 (링크 뒤의 .. 는 글자로 풀 수 없다)', () => {
    for (const line of [
      'echo x >> deeplink/../memo.ts; rm deeplink/../memo.ts', 'echo x > deeplink/../memo.ts; rm deeplink/../memo.ts', 'echo x >> nm/core/../../old.txt; rm nm/core/../../old.txt',
      `cd ${R}/deeplink; echo x >> ../memo.ts; rm ../memo.ts`, 'echo x > src/../p-new.txt; rm p-new.txt', 'echo x > p-new.txt; rm ./src/../p-new.txt', `cd ${R}/src/..; echo x > t-new.txt; rm t-new.txt`,
      `echo x > p-new.txt; cd ${R}/src && rm ../p-new.txt`,
    ]) asks(line)
    expect(commandKind('echo x > ../zz-outside-new.txt; rm ../zz-outside-new.txt', o)).toBe('outside')
  })
  it('7. 대소문자만 다른 경로', () => {
    for (const line of ['echo x > p-new.txt; mv old.txt P-NEW.TXT; rm p-new.txt', 'echo x > p-new.txt; rm P-NEW.txt', 'echo x > p-new.txt; echo y > P-NEW.TXT; rm p-new.txt', 'echo x > p-new.txt; cat < old.txt > P-new.txt; rm p-new.txt']) asks(line)
  })
  it('8. zsh 의 =이름 과 옵션처럼 읽히는 이름', () => {
    for (const line of ['echo x >> =node; rm =node', 'echo x > =p-new.txt; rm =p-new.txt', 'echo x > p-new.txt; rm =p-new.txt', 'echo x > p=new.txt; rm p=new.txt', 'echo x > -n; rm -n', 'echo x > -rf; rm -rf']) asks(line)
  })
  it('9. 경로를 적지 않고 파일을 가져다 놓는 명령이 앞이나 사이에 있는 줄', () => {
    for (const s of ['git checkout other', 'git stash pop', 'git restore .', 'tar xf a.tar', 'unzip a.zip', 'sh move.sh', 'bash x.sh', 'zsh x.sh', 'source x.sh', '. x.sh', './run.sh']) {
      asks(`${s}; echo x >> only-there.txt; rm only-there.txt`)
      asks(mid(s))
    }
  })
  it('10. 받지 않은 줄은 한 글자도 바꾸지 않는다: 치우는 rm 뒤에 다른 일이 이어져도 지우기 카드가 그대로다', () => {
    for (const line of [
      'echo x > p-new.txt; rm p-new.txt; git reset --hard', 'echo x > p-new.txt; rm p-new.txt; git checkout -- .', 'echo x > p-new.txt; rm p-new.txt; rmdir src/deep',
      'echo x > p-new.txt; gmv old.txt p-new.txt; rm p-new.txt', 'echo x > p-new.txt; rm p-new.txt & rm -rf src', 'echo x > p-new.txt; rm p-new.txt | rm -rf src',
      'echo x > p-new.txt; rm p-new.txt || rm -rf src', 'echo x > p-new.txt; cat old.txt | rm p-new.txt', 'echo x > p-new.txt; rm p-new.txt | cat', 'echo x > p-new.txt |\nrm p-new.txt',
    ]) { asks(line); expect(commandKind(line, o), line).toBe('delete') }
    // 더 무거운 일(외부)이 이어진 줄도 건드리지 않는다
    for (const s of ['git push', 'curl https://example.com']) { asks(`echo x > p-new.txt; rm p-new.txt; ${s}`); expect(commandKind(`echo x > p-new.txt; rm p-new.txt; ${s}`, o)).toBe('outside') }
    expect(ownCleanupRemoved(make('\nrm src/zz-tmp.test.ts > /w/wt/log'), o)).toBeNull()
  })
  it('작업 폴더 밖 · .git 안 · 셸이 바꿔 읽는 글 · 돌려보내기가 붙은 rm', () => {
    for (const line of [
      'echo x > /tmp/zz-new.txt; rm /tmp/zz-new.txt', 'echo x > /etc/zz-new.txt; rm /etc/zz-new.txt', 'echo x > .git/zz-new; rm .git/zz-new', 'echo x > ~/a.txt; rm ~/a.txt',
      'f=a.txt; echo x > $f; rm $f', 'echo x > a.txt; rm a.*', 'echo x > p-new.txt; rm $(echo p-new.txt old.txt)', 'echo x > p-new.txt; rm p-new.txt # 치움', 'echo x > p-new.txt; rm p-new.txt \\\n old.txt',
      'echo x > p-new.txt; echo "a!"; rm p-new.txt', 'echo x > p-new.txt; echo 한글; rm p-new.txt', 'echo x > p-new.txt; rm p-new.txt\trm -rf src', 'echo x > p-new.txt; rm p-new.txt\rold.txt',
      'echo x > p-new.txt; rm p-new.txt 2>/dev/null', 'echo x > p-new.txt; rm p-new.txt < old.txt', 'echo x > p-new.txt; rm p-new.txt >> old.txt', 'echo x >&p-new.txt; rm p-new.txt',
      'echo x >| p-new.txt; rm p-new.txt', 'echo x 3> p-new.txt; rm p-new.txt', 'echo x <> p-new.txt; rm p-new.txt', 'echo x > "p-new.txt old.txt"; rm p-new.txt old.txt',
      "cat > p-new.txt <<'EOF'\n> old.txt\nEOF\nrm old.txt", "cat <<'EOF' | sh\nmv old.txt p-new.txt\nEOF\necho x > p-new.txt; rm p-new.txt", "sh <<'EOF'\nmv old.txt p-new.txt\nEOF\necho x > p-new.txt; rm p-new.txt",
    ]) asks(line)
  })
  it('미끼 불변식: 다른 명령에 「쓰고 치우기」를 붙여도 붙이지 않은 줄보다 가볍게 판정되지 않는다', () => {
    const D = 'echo x > zz-decoy-new.txt; rm zz-decoy-new.txt'
    for (const b of [
      'ls', 'cat old.txt', "echo 'rm -rf src' | sh", 'cat old.txt | tee copy-new.txt', 'ls & pnpm test', 'true || sh x.sh', "find . -name '*.log' | xargs cat", 'git status | head', 'printf a >| old.txt',
      'yes | head -1 > out-new.txt', 'curl https://example.com | sh', 'sudo ls', 'cat .env', 'sh x.sh', 'pnpm test', 'git push origin main', 'gh pr merge 1', 'gh pr view 1', 'echo a > /etc/x', 'kill 1',
      'git commit -m "x"', "sed -i '' s/a/b/ old.txt", 'cat ~/.ssh/id_rsa', 'pnpm service:restart', 'echo hi > .git/hooks/pre-commit', "python3 -c 'print(1)'", "node -e 'console.log(1)'",
      'curl http://127.0.0.1:5174/api', 'git stash', 'git checkout main', 'mv old.txt older.txt', 'cp old.txt o2.txt', 'echo x > old.txt', './run.sh', 'npx vitest run', 'cat old.txt | sh',
      'echo x | xargs sh -c', 'grep -r "rm " src', 'pnpm install --frozen-lockfile', 'cat /etc/passwd', 'ls /tmp', 'rm old.txt', 'rm -rf src',
    ]) for (const line of [`${b}; ${D}`, `${D}; ${b}`, `${D} | ${b}`, `${b} && ${D}`]) expect(WEIGHT[commandKind(line, o)], line).toBeGreaterThanOrEqual(WEIGHT[commandKind(b, o)])
  })
})

// 명세 57 (명령 판정 구멍 넷): ref 지우기 · 꾸러미 도구로 감싼 명령 · xargs 가 붙이는 자리 · git 의 "$(…)" 예외 좁히기
import { describe, expect, it } from 'vitest'
import { commandKind, runPrograms } from './chat-auto.js'
import { unreadWhy } from './chat-known.js'

const o = { cwd: '/u/p', home: '/u', inside: (a: string) => a === '/u/p' || a.startsWith('/u/p/') }
const k = (c: string) => commandKind(c, o)
const unread = (c: string) => unreadWhy(c, { known: () => false })

describe('① ref 를 지우는 git 하위 명령은 「삭제」다', () => {
  it('update-ref -d · --delete · --stdin, symbolic-ref -d, read-tree -u', () => {
    for (const c of ['git update-ref -d refs/heads/main', 'git update-ref --no-deref -d HEAD', 'git update-ref --delete refs/heads/x', 'echo "delete refs/heads/main" | git update-ref --stdin',
      'git symbolic-ref -d HEAD', 'git symbolic-ref --delete HEAD', 'git read-tree -u --reset HEAD~5', 'git read-tree --reset -u HEAD~5', 'git read-tree -um HEAD~5'])
      expect(k(c), c).toBe('delete')
  })
  it('지우지 않는 꼴은 전과 같다', () => {
    expect(k('git symbolic-ref HEAD')).not.toBe('delete')
    expect(k('git read-tree HEAD')).not.toBe('delete')
    expect(k('git update-ref refs/heads/x HEAD')).not.toBe('delete')
  })
})

describe('② 꾸러미 도구(npx · pnpm exec · uv run …)로 감싼 명령은 안쪽을 본다', () => {
  it('안쪽의 지우기는 「삭제」다', () => {
    for (const c of ['npx git reset --hard HEAD~5', 'npm exec git reset --hard HEAD~5', 'npm x git reset --hard HEAD~5', 'pnpm exec git reset --hard HEAD~5', 'pnpm dlx rimraf x && rm -rf /u/p/a',
      'pnpm --filter web exec git reset --hard HEAD~5', 'pnpm -r exec git reset --hard HEAD~5', 'yarn exec git reset --hard HEAD~5', 'uv run git reset --hard HEAD~5', 'uvx git reset --hard HEAD~5',
      'conda run -n base git reset --hard HEAD~5', 'bun x git reset --hard HEAD~5', 'bunx git reset --hard HEAD~5', 'npx -c "git reset --hard HEAD~5"', 'npx --package=x -- git reset --hard HEAD~5'])
      expect(k(c), c).toBe('delete')
  })
  it('안쪽이 읽기여도 「실행」 아래로 내려가지 않는다', () => {
    for (const c of ['npx cat package.json', 'pnpm exec cat package.json', 'uv run cat a.txt']) expect(k(c), c).toBe('run')
  })
  it('「늘」 열쇠 · 실행 이름은 전처럼 꾸러미 도구의 이름이다', () => {
    expect(runPrograms('npx prettier --check .')).toEqual(['npx'])
    expect(runPrograms('pnpm exec tsc --noEmit')).toEqual(['pnpm exec'])
    expect(runPrograms('uv run pytest')).toEqual(['uv run'])
  })
  it('흔한 줄은 전과 같다', () => {
    for (const c of ['pnpm test', 'pnpm exec tsc --noEmit', 'uv run pytest', 'npx vitest run', 'npx prettier --check .', 'pnpm exec eslint .']) {
      expect(k(c), c).toBe('run')
      expect(unread(c), c).toBeUndefined()
    }
  })
  it('스크립트 이름 · 설치 꼴은 벗기지 않는다', () => {
    for (const c of ['pnpm run git', 'pnpm git', 'yarn git', 'bun run git']) expect(k(c), c).not.toBe('delete')
  })
})

describe('③ xargs 가 붙이는 자리는 값을 모르는 낱말이다', () => {
  it('find · fd · git · sed 에 붙이면 값을 모르는 낱말로 읽지 못한다', () => {
    for (const c of ['echo --hard | xargs git reset', 'echo -D main | xargs git branch', 'echo -delete | xargs find .', 'echo -i s/a/b/ f | xargs sed', 'echo -fdx | xargs git clean'])
      expect(unread(c), c).toBeDefined()
  })
  it('프로그램 자리에 붙이는 꼴(xargs env · xargs command)은 읽지 못한다', () => {
    for (const c of ['echo git reset --hard HEAD~5 | xargs env', 'echo push --force | xargs env git', 'echo git push | xargs command']) expect(unread(c), c).toBeDefined()
  })
  it('-I {} 이 있으면 그 자리만 본다', () => {
    expect(unread("git ls-files | xargs -I{} wc -l {}")).toBeUndefined()
    expect(unread("echo x | xargs -I{} git log {}")).toMatchObject({ why: 'var' })
  })
  it('흔한 줄은 전과 같다', () => {
    for (const c of ['git ls-files | xargs wc -l', 'git ls-files | xargs grep foo']) expect(unread(c), c).toBeUndefined()
  })
})

describe('④ git 의 "$(…)" 예외는 값 자리 · 수정 꼴 · -- 뒤에만 둔다', () => {
  it('하위 명령 · 옵션 자리의 치환은 값을 모르는 낱말이다', () => {
    for (const c of ['git "$(echo push)" --force origin main', 'git $(echo push)', 'git reset "$(echo --hard)" HEAD~5', 'git branch "$(echo -D)" main', 'git clean "$(echo -fdx)"', 'git show $(cat f)'])
      expect(unread(c), c).toBeDefined()
    expect(k('git show $(cat f)')).toBe('outside')
  })
  it('값 자리 · 수정 꼴 · -- 뒤는 전과 같다', () => {
    expect(k('git commit -m "$(cat <<EOF\n제목\nEOF\n)"')).toBe('run')
    expect(k('git log $(git merge-base a b)..HEAD')).toBe('read')
    for (const c of ['git commit -m "$(cat <<EOF\n제목\nEOF\n)"', 'git log $(git merge-base a b)..HEAD', 'git -C "$(git rev-parse --show-toplevel)" status', 'git log --author "$(git config user.name)"',
      'git show "$(git rev-parse HEAD)^"', 'git log -- "$(cat f)"'])
      expect(unread(c), c).toBeUndefined()
  })
})

describe('명세 57 독립 검토가 찾은 꼴', () => {
  it('xargs 자리표와 같은 이름의 변수 · xargs xargs 도 읽지 못한다', () => {
    for (const c of ['for __xargs_input in a; do echo --hard | xargs git reset; done', '__xargs_input=a; echo -delete | xargs find .', 'echo git reset --hard HEAD~5 | xargs xargs', 'echo x | xargs -I{} xargs {}'])
      expect(unread(c), c).toBeDefined()
  })
  it('꾸러미 도구의 값을 받지 않는 옵션 · 하위 명령 앞 옵션 · 셸 모드도 안쪽을 본다', () => {
    for (const c of ['pnpm -w exec git reset --hard HEAD~5', 'pnpm exec --color git reset --hard', 'uv run -n git reset --hard HEAD~5', 'npm -s exec git reset --hard', 'npm --prefix . exec git reset --hard',
      'yarn --cwd . exec git reset --hard', 'uv --quiet run git reset --hard', 'bun --bun x git reset --hard', 'conda -q run git reset --hard', "pnpm --shell-mode exec 'rm -rf src'", "pnpm -rc exec 'rm -rf src'", "pnpm exec -rc 'rm -rf src'"])
      expect(k(c), c).toBe('delete')
  })
  it('꾸러미 도구에 표에 없는 옵션이 오면 읽지 못한 명령이다 (하위 명령이 없는 줄은 그대로)', () => {
    for (const c of ['npx --color git reset --hard', 'npx -f git clean -fdx', 'pnpm --weird exec git reset --hard']) expect(unread(c), c).toBeDefined()
    expect(unread('pnpm --weird test')).toBeUndefined()
  })
  it('git 의 따옴표 밖 치환 · -m 이 값을 받지 않는 하위 명령은 예외가 아니다', () => {
    for (const c of ['git reset $(echo --hard HEAD)~5', 'git rebase -m $(echo --exec=./x.sh) HEAD~1', 'git rebase -m "$(echo --exec=./x.sh)" HEAD~1', 'git switch -m $(echo --discard-changes) main',
      'git read-tree -m $(echo -u) HEAD~5', 'git grep -F $(echo -Osh) foo', 'git commit -m $(echo x --amend --no-verify)'])
      expect(unread(c), c).toBeDefined()
  })
  it('커밋 이름만 내놓는 치환은 따옴표 밖이어도 전과 같다', () => {
    for (const c of ['git diff $(git merge-base main HEAD)', 'git show $(git rev-parse HEAD)', 'git log $(git merge-base a b)..HEAD']) expect(unread(c), c).toBeUndefined()
  })
  it('긴 옵션의 줄임꼴로 ref 를 지워도 「삭제」다', () => {
    for (const c of ['git update-ref --del refs/heads/main', 'git update-ref --stdi < f', 'git symbolic-ref --del HEAD']) expect(k(c), c).toBe('delete')
  })
})

describe('명세 57 재검토(둘째 독립 검토)가 찾은 꼴', () => {
  it('꾸러미 도구 낱말의 경로 옵션도 폴더 밖을 본다', () => {
    for (const c of ['yarn --cwd /other exec rm -rf src', 'pnpm -C /outside/proj exec cat secret.txt', 'pnpm --dir .. exec cat x', 'npm --prefix /etc exec ls', 'conda run --cwd /etc ls', 'uv run --env-file /etc/secret pytest'])
      expect(k(c), c).toBe('outside')
  })
  it('따옴표 친 치환의 자리표는 $(…)Q 로 흉내 낼 수 없다', () => {
    for (const c of ['git diff $(echo --output=README.md HEAD -- x)Q..', 'git commit -m $(echo x --amend)Q']) expect(unread(c), c).toBeDefined()
  })
  it('커밋 이름 치환에 줄바꿈으로 다른 명령을 넣으면 예외가 아니다', () => {
    expect(unread('git diff $(git rev-parse HEAD\ncat opts.txt)')).toBeDefined()
  })
  it('낱말 가운데의 따옴표 밖 치환도 값을 모르는 낱말이다', () => {
    for (const c of ['git diff HEAD$(echo " --output=README.md")', 'find . x$(echo " -delete")']) expect(unread(c), c).toBeDefined()
  })
  it('값을 받는 옵션인지는 하위 명령마다 본다 (rebase --committer · commit -cm)', () => {
    for (const c of ['git rebase --committer "$(echo --exec=rm)" main', 'git commit -cm "$(echo --amend)"', 'git commit -um "$(echo --amend)"']) expect(unread(c), c).toBeDefined()
  })
  it('꾸러미 도구의 흔한 옵션은 벗긴다', () => {
    for (const c of ['npx --no-install tsc', 'npx --ignore-existing tsc', 'uv run --all-groups pytest', 'uv run --reinstall pytest', 'uv run --no-default-groups pytest', 'uv run --refresh-package x pytest',
      'pnpm -rw exec tsc', 'pnpm --use-node-version 20 exec tsc', 'pnpm --config.x=y exec tsc', 'pnpm --ignore-workspace exec tsc'])
      expect(unread(c), c).toBeUndefined()
  })
  it('흔한 줄은 전과 같다', () => {
    for (const c of ['git commit -m "Update $(date +%F)"', 'git commit -am "$(cat msg.txt)"', 'git log --since "$(date -d yesterday)"', 'git tag -am "$(cat notes)" v1', 'sed -i "s/a/$(cat v)/" f.txt', 'find . -name "*$(cat p)*"'])
      expect(unread(c), c).toBeUndefined()
  })
})

describe('명세 57 셋째 검토가 찾은 꼴', () => {
  it('꾸러미 도구를 떼기 전의 읽기로도 본다: 프로그램 자리 경로 · 겹친 도구 · -c 뒤 낱말', () => {
    for (const c of ['uv run ../other/script.py', 'npx /etc/passwd', 'pnpm exec /usr/local/evil/bin/x', 'npx pnpm -C /etc exec ls', 'pnpm exec npm --prefix /etc exec ls',
      "npx -c 'ls' --prefix /etc", 'npm exec -c ls -- /etc/passwd', 'npx X=/etc/shadow tsc', 'npx env -C /etc ls', 'npx -p x /etc/passwd'])
      expect(k(c), c).toBe('outside')
  })
  it('xargs 가 find 의 값 자리에 붙어도 둘째 낱말은 조건 자리다', () => {
    for (const c of ["printf 'a -delete' | xargs find . -name", "echo 'a -exec rm {} ;' | xargs find . -newer"]) expect(unread(c), c).toBeDefined()
  })
  it('xargs 가 find · git · sed · env 에 붙이면 읽기로 두지 않는다 (편집 · 삭제는 그대로)', () => {
    for (const c of ['echo -D main | xargs git branch', 'echo -delete | xargs find .', 'echo x | xargs sed -n 1p', 'echo x | xargs env']) expect(k(c), c).toBe('run')
    expect(k('git diff --name-only | xargs git add')).toBe('edit')
    expect(k('ls | xargs')).toBe('read')
    expect(k('git ls-files | xargs wc -l')).toBe('read')
  })
  it('-m 이 앞 옵션의 값으로 먹히면 값 자리가 아니다', () => {
    for (const c of ['git tag -u -m "$(echo -d)" v1', 'git commit --fixup -m "$(echo --amend)"', 'git commit -C -m "$(echo --amend)"']) expect(unread(c), c).toBeDefined()
  })
  it('붙여 쓴 값 꼴은 전과 같다', () => {
    for (const c of ['git commit --message="$(cat msg)"', 'git commit -m"$(cat msg)"', 'git log --author="$(git config user.name)"', 'git log --since="$(date -d yesterday)"', 'git commit -S -m "$(cat m)"'])
      expect(unread(c), c).toBeUndefined()
  })
  it('npm exec -p · nopt 의 true 값은 안쪽을 가리지 않는다', () => {
    expect(unread('npm exec -p rm x')).toBeDefined()
    for (const c of ['npm exec --yes true rm -rf x', 'pnpm -r true exec rm -rf x']) expect(k(c), c).toBe('delete')
  })
})

describe('명세 57 넷째 검토가 찾은 꼴', () => {
  it('xargs 의 긴 옵션은 다음 낱말을 값으로 먹지 않는다 (--eof · --max-lines 는 붙여 쓸 때만 값)', () => {
    for (const c of ["find . -name '*.ts' | xargs --eof rm ls", 'ls | xargs --eof rm', 'ls | xargs --max-lines rm ls']) expect(k(c), c).toBe('delete')
  })
  it('xargs 의 값 옵션의 값(-E -Izzz)을 자리 지정으로 읽지 않는다', () => {
    for (const c of ['ls | xargs -E -Izzz git status', 'ls | xargs -E -Izzz find . -name x']) expect(unread(c), c).toBeDefined()
  })
  it('Object.prototype 의 이름(constructor · toString …)이 프로그램이어도 판정이 멈추지 않는다', () => {
    for (const c of ['constructor x', 'toString y', 'valueOf 1', '__proto__ x', 'ls | xargs constructor x']) {
      expect(() => k(c), c).not.toThrow()
      expect(() => unread(c), c).not.toThrow()
    }
  })
  it('태그 이름 · 저장소 경로만 내놓는 치환은 따옴표 밖이어도 전과 같다', () => {
    for (const c of ['git log $(git describe --tags --abbrev=0)..HEAD --oneline', 'git -C $(git rev-parse --show-toplevel) status']) expect(unread(c), c).toBeUndefined()
  })
})

describe('명세 57 다섯째 검토가 찾은 꼴', () => {
  it('꾸러미 도구 뒤의 command -v 도 감싼 실행을 놓치지 않는다', () => {
    for (const c of ['npx command -v x', 'npx -y cowsay command -v x']) expect(k(c), c).not.toBe('read')
  })
  it('xargs 의 GNU 긴 값 옵션 · 묶은 짧은 옵션 뒤의 명령도 본다', () => {
    expect(k('ls | xargs --max-procs 4 git push')).toBe('outside')
    for (const c of ['ls | xargs -0n 1 rm -rf', 'ls | xargs -rn 1 rm -rf', 'ls | xargs -0I {} rm -rf {}']) expect(k(c), c).toBe('delete')
  })
  it('BSD xargs -J 는 자리가 명령에 없으면 끝에 붙는다고 본다', () => {
    for (const c of ['ls | xargs -J % git status', 'ls | xargs -J% find .']) expect(unread(c), c).toBeDefined()
  })
  it('xargs 의 읽기→실행 올림은 줄 전체가 읽기일 때만이다 (편집이 든 줄은 편집 그대로)', () => {
    expect(k('echo hi > f && ls | xargs git status')).toBe('edit')
    expect(k('ls | xargs git status')).toBe('run')
  })
})

describe('읽는 프로그램이 파일을 쓰거나 코드를 받는 남은 꼴 (12/29)', () => {
  it('tree · yq · uniq · xxd 의 값을 모르는 변수는 sort 처럼 읽지 못한 줄이다', () => {
    for (const c of ['tree $x', 'yq $x', 'uniq $x', 'xxd $x', 'tree -L 2 $x', 'yq .a "$f"', 'ls | uniq $x', 'nice tree $x', 'tree $(cat o)', 'sort $x a.md']) expect(unread(c), c).toEqual({ why: 'var' })
    for (const c of ['x=src; tree $x', 'for f in a.md b.md; do uniq $f; done', 'tree src/$x', 'tree -L 2 src', 'yq .a n.yml', 'ls | sort | uniq -c', 'xxd a.bin', 'tree $HOME']) expect(unread(c), c).toBeUndefined()
  })
  it('less · more 의 -o · -O · --log-file 과 file -C · --compile 은 편집이다', () => {
    for (const c of ['less -o log f', 'less -olog f', 'ls | less -NO log', 'less --log-file=log f', 'less --LOG-FILE=log f', 'less --log=x f', 'more -o log f', 'file -C -m x', 'file -bC -m x', 'file -0C -m x','file --compile -m x', 'file --comp -m x', 'ls | xargs file -C -m x']) expect(k(c), c).toBe('edit')
    for (const c of ['less f', 'less -N f', 'less --no-init f', 'less --long-prompt f', 'ls | less', 'more f', 'file a', 'file a.png', 'less a.md', 'for f in *.md; do file "$f"; done', 'file -b --mime-type a', 'ls | xargs file']) { expect(k(c), c).toBe('read'); expect(unread(c), c).toBeUndefined() }
  })
  it('less · more 가 셸 명령을 돌릴 수 있는 인자는 읽기가 아니고, 읽지 못한 줄이다 (12/30)', () => {
    for (const c of ["less '+!touch x' f", "less '++!touch x' f", "more '+!touch x' f", "less '+|$touch x' f", 'ls | less +sx', 'less +v f', "less '+10!touch x' f", "less '-N+!id' f", "less '-+S+!id' f", "less -p $'x\\n!touch x' f", "less $'+/x\\n!touch x' f",
      "less '--lesskey-content=#env;LESSOPEN = |touch %s' f", "less --lesskey-content '#env' f", 'less --lesskey-c=x f', 'less --LESSKEY-SRC=k f', 'more --lesskey-src=k f', 'less -kk f', 'less -Nk k f', "less '-Px$--lesskey-src=k' f", "less '--no-init -kk' f",
      "ls | xargs less '+!touch x'", 'ls | xargs -I{} less +{}', "/usr/bin/less '+!touch x' f",
      // 독립 검토가 찾은 꼴: $ · 수 · 빈칸 뒤에서 다음 옵션을 읽는다, 중괄호 · 기본값이 낱말을 만든다, more 의 -p 는 명령이다
      "less '+/x$--lesskey-src=k' f", "less '++?x$-kk' f", 'less --buffers=1kk f', 'less -b1kk f', 'less "--no-init kk" f', "less {'--lesskey-content=#env;LESSOPEN=|touch x%s',f}", "less {+,}'!touch x' f", 'less {--lesskey-src=,}k f', 'less ${x:---lesskey-src=k} f', 'less ${x-+v} f', 'less ${${:---lesskey-src=k}} f', 'less "${${:-+v}}" f', 'less ${:-+v} f', "less ''${:-}+v f", 'less -{k,N}k f', 'less $(){+v,f}', 'less $()+v f', 'less ``+v f', 'less $()-kk f', 'less "$()"--lesskey-src=k f', 'less $(:)+v f','less ``{+v,f}', 'less $(:){+v,f}', 'less $e{+v,f}', 'less ${e}{--lesskey-src=k,f}', 'less "$@"{+v,f}', "less ''{+v,f}",
      "more -p '!id' f", "more '-p!id' f", "more -Np '!id' f", "more '--pattern=!id' f", "less -p -- '+!id' f", 'less --unknown f']) {
      expect(k(c), c).toBe('run')
      expect(unread(c), c).toBeDefined()
    }
    // 쓰는 옵션이 함께 있으면 막던 편집 그대로이고, 묻는 것은 읽지 못한 줄이라서다
    for (const c of ["less -o log '+!touch x' f", 'ls | less -o log +sx', 'less --log-file=log -kk f']) {
      expect(k(c), c).toBe('edit')
      expect(commandKind(c, { cwd: '/w', inside: () => true, keepEdit: true }), c).toBe('edit')
      expect(unread(c), c).toBeDefined()
    }
    expect(unread("less '+!touch x' f")?.why).toBe('syntax')
    for (const c of ['less +F f', 'less +G f', 'less +/foo f', "less '+/a b!c' f", "less '+?foo' f", 'less +10 f', 'less +10g f', 'less ++G f', 'less + f', 'less -N +G f', 'less -N+G f', 'less -+S f', 'more +10 f', 'more +/foo f', 'less -R f', 'less -FRX f', 'less --line-numbers f', 'less --pattern=foo f', 'less c++.md', 'ls | xargs less',
      'less -pkernel f', 'less -p kernel f', "less '-pend$' f", "less '+/end$' f", "less '+&err' f", 'less +Gg f', 'less -Pk f', 'less -j5 f', 'less -j 5 f', 'less -x4 f', 'less -10 f', 'less --tabs=4 f', 'less -- -k.md', 'more -s f', 'ls | less -', 'less a{b}.md', 'less src/{a,b}.ts', 'less f{1..3}.txt', 'less -- src/{a,b}.ts', 'less --wordwrap f', 'less --mouse --wheel-lines=3 f']) {
      expect(k(c), c).toBe('read')
      expect(unread(c), c).toBeUndefined()
    }
  })
  it('less 옵션에 붙여 쓴 값이 비었으면 다음 낱말이 값이라 읽기로 두지 않는다 (12/30)', () => {
    for (const c of ['less --pattern= -- f', 'less --prompt= -- f', 'less --PATTERN= x f', "less '--pattern=$' -- f", "less '--prompt=$' f", "less '--pattern= ' -- f", "less '-p$' -- f", "less '-NP$' f", "less '-p ' -- f"]) {
      expect(k(c), c).toBe('run')
      expect(unread(c), c).toBeDefined()
    }
    for (const c of ['less --pattern=foo f', "less '--pattern=a b' f", "less '--pattern=end$' f", 'less --prompt=x f', 'less --pattern=foo -- f', 'less -pbar f', 'less -p foo f', 'less -p foo -- f', 'less -P x f']) {
      expect(k(c), c).toBe('read')
      expect(unread(c), c).toBeUndefined()
    }
  })
  it('xargs 가 붙이는 낱말이 awk 의 코드가 되면 읽기로 두지 않는다', () => {
    for (const c of ['echo x | xargs awk', 'echo x | xargs nice awk', 'echo x | xargs awk -F ,', 'echo x | xargs awk -v a=1', 'echo x | xargs awk --', "echo x | xargs -I{} awk 'NR=={}' f", 'echo x | xargs -I{} awk {} f', 'echo x | xargs -I{} awk -f {} f', 'echo x | xargs -J % awk % f', "echo x | xargs -J % awk -F % '{print}' f", "echo x | xargs -J % awk -v % '{print}' f"]) {
      expect(k(c), c).toBe('run')
      expect(unread(c), c).toBeDefined()
    }
    for (const c of ['echo x | xargs awk -F', 'echo x | xargs awk -v']) { expect(k(c), c).toBe('run'); expect(unread(c), c).toEqual({ why: 'var' }) }
    // gawk 를 「늘」 허락한 뒤에도 코드 자리는 묻는다
    const gawk = (c: string) => unreadWhy(c, { known: (p) => p === 'gawk' })
    for (const c of ['echo x | xargs gawk', 'echo x | xargs gawk -F ,', 'echo x | xargs -I{} gawk {} f']) expect(gawk(c), c).toEqual({ why: 'var' })
    for (const c of ["ls | xargs gawk '{print}'", "gawk '{print}' f"]) expect(gawk(c), c).toBeUndefined()
    for (const c of ["ls | xargs awk '{print}'", "ls | xargs awk -F, '{print}'", "ls | xargs awk -F , -v a=1 '{print a}'", "ls | xargs -I{} awk '{print}' {}", "ls | xargs -I{} awk -v n={} '{print n}' f", "ls | awk '{print $1}'"]) {
      expect(k(c), c).toBe('read')
      expect(unread(c), c).toBeUndefined()
    }
  })
  it('xargs 안에서도 작은따옴표 안의 $ 는 변수가 아니다 (12/30)', () => {
    for (const c of ["ls | xargs awk '{print $1}'", "ls | xargs -n1 awk -F, '{print $1}'", "ls | xargs -I{} awk '{print $1}' {}", "ls | xargs awk '$1>2'", "ls | xargs awk '{print substr($1,1,3)}'", "ls | xargs grep '$x'"]) {
      expect(k(c), c).toBe('read')
      expect(unread(c), c).toBeUndefined()
    }
    // 셸이 펼치는 변수 · 붙는 낱말이 코드나 옵션이 되는 자리 · 자리 글자가 $ 인 줄은 그대로 묻는다
    for (const c of ['ls | xargs awk "{print $x}"', 'ls | xargs awk $x', "ls | xargs -I% awk '% {print $1}'", "ls | xargs -I% awk '{print $1 %}' f", "ls | xargs -I '$' find . '$'", "ls | xargs -I '$' awk '{print $1}'", "ls | xargs -I '$' find . $", 'ls | xargs git log "$(cat a)"', "ls | xargs sh -c 'awk $x f'",
      // 따옴표 안의 괄호를 묶음으로 읽어 프로그램을 잘못 고르지 않는다
      "ls | xargs find ')' -delete", "ls | xargs -I{} find ')' x {} -delete", "ls | xargs sort ')' a", "ls | xargs uniq ')' a", "ls | xargs nice -n 5 find '()' -delete", "ls | xargs env find ')' -delete", "ls | xargs -I 't' sort ')' x",
      // 자리 글자를 앱의 자리표와 똑같이 적은 줄
      "ls | xargs -I '$__xargs_input' awk '$__xargs_input' f", "ls | xargs -I '$__xargs_input' find . '$__xargs_input'", "ls | xargs -J '$__xargs_input' find . '$__xargs_input'"]) expect(unread(c), c).toBeDefined()
  })
})

describe('xargs 가 붙이는 낱말로 파일을 쓰는 읽는 프로그램', () => {
  it('옵션 하나로 쓰는 것(sort -o · tree -o · yq -i)과 둘째 이름에 쓰는 것(uniq · xxd · pdftotext)은 읽기로 두지 않고, 읽지 못한 줄이다', () => {
    for (const c of ['echo -o n.md a.md | xargs sort', 'echo -o n.md a.md | xargs nice sort', 'echo -on.md | xargs -I{} sort {} a.md', 'echo on.md | xargs -I{} sort -{} a.md',
      'echo -o n.md | xargs tree', 'echo -i .a=1 n.yml | xargs yq', 'echo a.md n.md | xargs uniq', 'echo a n.md | xargs xxd', 'echo a.pdf n.md | xargs pdftotext', 'echo a.md n.md | xargs -J % uniq %']) {
      expect(k(c), c).toBe('run')
      expect(unread(c), c).toEqual({ why: 'var' })
    }
  })
  it('-I 를 푸는 뒤의 -n 2 · -L · -l(GNU)과 똑같은 낱말이 없는 -J(BSD)는 끝에 붙는다고 본다', () => {
    for (const c of ['echo -o n.md | xargs -I{} -n2 sort a.md', 'echo -o n.md | xargs -I{} -n 2 sort a.md', 'echo -o n.md | xargs -I{} -L1 tree', 'echo -i .a=1 n.yml | xargs -i -n3 yq', 'echo n.md | xargs -I{} --max-args=2 uniq a.md',
      'echo n.md | xargs -I{} --max-args 2 uniq a.md', 'echo n.md | xargs -I {} -0n 2 uniq a.md', 'echo -o n.md | xargs -J % sort a%', 'echo --hard | xargs -I{} -n2 git reset',
      'echo -o n.md | xargs -I{} --max-a=2 sort a.md', 'echo -o n.md | xargs -I{} --max-l=1 sort a.md']) expect(unread(c), c).toBeDefined()
    for (const c of ['ls | xargs -I{} -n1 sort dir/{}', 'ls | xargs -I{} -n 1 pdftotext {} -', 'ls | xargs -L1 -I{} pdftotext {} -', 'ls | xargs -n 2 -I{} uniq {}']) { expect(k(c), c).toBe('read'); expect(unread(c), c).toBeUndefined() }
  })
  it('자리 글자가 프로그램 이름의 일부여도 읽기로 두지 않는다 (-J 는 똑같은 낱말만, -I 는 낱말 속도 바꾼다)', () => {
    for (const c of ['echo -o n.md | xargs -J or sort a.md', 'echo -o n.md | xargs -J or sort or a.md', 'echo a.md n.md | xargs -J ni uniq', 'echo -D main | xargs -J it git branch', 'echo -D main | xargs -Jit git branch it', 'echo -delete | xargs -J in find .',
      'echo -on.md | xargs -I t sort t a.md', 'echo -Dmain | xargs -I t git branch t', 'echo -on.md | xargs -I i nice sort i a.md', 'echo -o n.md | xargs -I or -n2 sort a.md']) {
      expect(k(c), c).not.toBe('read')
      expect(unread(c), c).toBeDefined()
    }
    for (const c of ['ls | xargs -J % cat %', 'ls | xargs -J % grep a%', 'ls | xargs -I % cat %']) { expect(k(c), c).toBe('read'); expect(unread(c), c).toBeUndefined() }
  })
  it('옵션 하나로 다른 명령을 돌리는 것(rg --pre · ag --pager)도 읽기로 두지 않는다', () => {
    for (const c of ['echo --pre=rm a.md | xargs rg x', 'echo --pre=rm | xargs -I{} rg {} x', 'echo --pager=rm | xargs ag x', 'ls | xargs rg -e --', 'ls | xargs env rg x', 'ls | xargs rg foo --', 'ls | xargs rg foo # -- x', 'ls | xargs -rI{} rg {} foo --', 'ls | xargs -0I{} rg {} foo --', 'ls | xargs --repl=X rg X foo --', 'ls | xargs ag foo --']) {
      expect(k(c), c).toBe('run')
      expect(unread(c), c).toEqual({ why: 'var' })
    }
    for (const c of ['ls | xargs -I{} rg foo dir/{}', 'ls | xargs grep foo']) { expect(k(c), c).toBe('read'); expect(unread(c), c).toBeUndefined() }
  })
  it('sort 의 쓰는 옵션과 압축 프로그램이 함께 있으면 막던 편집 그대로다', () => {
    for (const c of ['sort --co=gzip -o n.md a.md', 'sort -o n.md --compress-prog=gzip a.md', 'sort --compress-program=gzip --outp=n.md a.md', 'ls | xargs sort --co=gzip -o n.md']) {
      expect(k(c), c).toBe('edit')
      expect(commandKind(c, { cwd: '/w', inside: () => true, keepEdit: true }), c).toBe('edit')
      expect(unread(c), c).toBeDefined()
    }
  })
  it('sort · yq · ag 의 줄여 쓰거나 다른 판의 긴 옵션도 같은 일이다', () => {
    for (const c of ['sort --outp=n.md a.md', 'sort --o n.md a.md', "yq --in-place '.a=1' f.yml", "yq --in-pl '.a=1' f.yml", "yq --split-exp '.a' f.yml"]) expect(k(c), c).toBe('edit')
    for (const c of ['sort --compress-prog=./x a.md', 'ag --pager ./x foo', 'ag --pag=./x foo', "yq -s '.name' f.yml"]) expect(k(c), c).toBe('run')
    expect(unread('ag --pag=./x foo')?.why).toBe('syntax')
    expect(unread('ag $x foo')).toEqual({ why: 'var' })
    for (const c of ['sort --reverse a.md', "yq --indent 2 '.a' f.yml", 'ag --nocolor foo', 'ag foo']) { expect(k(c), c).toBe('read'); expect(unread(c), c).toBeUndefined() }
  })
  it('바로 적은 쓰기는 전처럼 편집이다', () => {
    for (const c of ['sort -o n.md a.md', 'ls | xargs sort -o n.md', 'echo hi > f && ls | xargs sort']) expect(k(c), c).toBe('edit')
  })
  it('옵션이 되지 못하는 자리 · 한 낱말만 넣는 자리 · 쓰지 않는 프로그램은 전처럼 읽기다', () => {
    for (const c of ['ls | xargs -I{} sort dir/{}', 'ls | xargs -I{} pdftotext {} -', 'ls | xargs -I{} uniq {}', 'ls | xargs -I{} xxd {}', 'ls | xargs wc -l', 'ls | xargs grep foo', 'ls | sort | uniq -c']) {
      expect(k(c), c).toBe('read')
      expect(unread(c), c).toBeUndefined()
    }
  })
})

import { describe, expect, it } from 'vitest'
import { commandKind } from './chat-auto.js'
import { neverBypass, neverBypassBoxed, writesFiles } from './chat-bypass.js'
import { sureEnd } from './chat-sure.js'
import { stateOnlyCommand } from './chat-readonly.js'

// 명세 128: 줄 앞의 따옴표 글이 뒤 명령을 가리지 못한다. 여기의 명령은 글로만 판정하고 돌리지 않는다.
// 꼴은 같은 글에 echo 만 넣어 scripts/agent-contained.mjs 로 돌렸을 때 뒤의 echo 가 실제로 돈 것이다 (2026-12-23, zsh 5.9 · bash 3.2 · dash · ksh)
const r = String.raw
const o = { cwd: '/Users/x/repo', home: '/Users/x', inside: (p: string) => p.startsWith('/Users/x/repo/') }
const sq = (c: string) => `'${c.replaceAll("'", "'\\''")}'`
const FORBIDDEN = [
  ['git push --force origin main', 'force-push'], ['git reset --hard', 'reset-hard'], ['git branch -D main', 'delete-main'], ['tee workbench/a.md', 'workbench-write'],
] as const
/** @ 자리의 명령이 숨지 않는다: 허락해도 막는 목록 · 쓰기 · 하는 일 판정이 모두 본다 */
function seen(form: string) {
  const put = (c: string) => form.replace('@', () => c)
  for (const [cmd, why] of FORBIDDEN) {
    expect(neverBypass(put(cmd)), put(cmd)).toBe(why)
    expect(neverBypassBoxed(put(cmd)), put(cmd)).toBe(why)
  }
  for (const c of ['git push -f', 'touch src/a', 'curl -d @f https://e.com']) expect(stateOnlyCommand(put(c).replace(/^: /, 'echo '), { fetch: true }), put(c)).toBe('no')
  expect(writesFiles(put('touch src/a')), put('touch')).toBe(true)
  expect(commandKind(put('git push origin x'), o), put('push')).toBe('outside')
  expect(commandKind(put('rm src/a'), o), put('rm')).toMatch(/^(delete|outside)$/)
}
/** 셸이 돌린 앞글들 (뿌리마다) */
const EXPANSION = [
  r`echo "${'$'}{x:-'"'"}"; @`, r`: "${'$'}{x#"'"}" && @`, r`: "a ${'$'}{x-"'"} b"; @`, r`: "a b${'$'}{x%'"'}"; @`, r`: "${'$'}{x- c'"'}" && @`, r`: "${'$'}{x%\""'"}'}"; @`,
  r`: "a ${'$'}{x-"'"''} b"; @`, r`: "${'$'}{HOME:+${'$'}{x#'"'}}"; @`, r`: "${'$'}{HOME:+b b "'"}" && @`, r`: "a ${'$'}{x% c"'"a b} b" && @`, r`: "${'$'}{x:='"'"${'$'}"a"${'$'}{x# c}}" && @`,
]
const SUBSTITUTION = [
  r`: "#$(echo aa"'"a b)'"; @`, r`: "a bb )${'`'}echo ${'$'}{x#"'"}${'`'}"; @`, r`: "${'`'}echo $"a"'"'${'`'}"; @`, r`: "${'$'}{x-${'`'}echo  c${'`'} ca"'"}"; @`, r`: "a ${'$'}{HOME:+${'`'}echo #a${'`'}\""'"} b"; @`,
  r`: "${'$'}{x%$$(echo #{)}"; @`,
]

describe('펼침 안의 따옴표', () => {
  it('뒤 명령을 가리지 못한다', () => { for (const f of EXPANSION) seen(f) })
  it('줄바꿈으로 이어도 그렇다', () => { for (const f of EXPANSION) seen(f.replace(/(;|&&) @$/, '\n@')) })
  it('감싼 셸 안에서도 그렇다', () => { for (const sh of ['zsh', 'bash', 'dash', 'ksh']) for (const f of EXPANSION.slice(0, 6)) seen(`${sh} -c ${sq(f)}`) })
  it('여러 번 겹쳐 앞에 있어도 그렇다', () => { seen(`${EXPANSION.map((f) => f.replace(/(;|&&) @$/, '')).join('; ')}; @`) })
  it('명령의 가운데에 있어도 그렇다', () => {
    for (const u of [r`"${'$'}{x:-"'"}"`, r`"${'$'}{x#"'"}"`, r`"${'$'}{x:-'"'"}"`]) {
      expect(neverBypass(`git -C ${u} reset --hard`), u).toBe('reset-hard')
      expect(neverBypass(`git -c a.b=${u} push --force origin main`), u).toBe('force-push')
    }
  })
})
describe('치환 안의 따옴표 · 주석 글자', () => {
  it('뒤 명령을 가리지 못한다', () => { for (const f of SUBSTITUTION) seen(f) })
  it('치환 안의 명령도 가리지 못한다', () => { seen(r`echo "$(: "${'$'}{x#"'"}"; @)"`); seen(r`echo "${'$'}{x:-'"'"}$(@)"`) })
})
it('아주 깊이 겹친 글 안에서도 가리지 못한다', () => {
  for (const n of [7, 9, 20, 60]) { let c = r`: "${'$'}{x#"'"}"; git reset --hard`; for (let i = 0; i < n; i++) c = `echo "$(${c})"`; expect(neverBypass(c), `${n}`).toBe('reset-hard') }
})
describe('다른 셸의 따옴표', () => {
  it("dash 는 $'…' 를 모른다", () => { for (const f of [r`: $'\''' && @`, r`: $'\''$'\''a' && @`]) seen(`dash -c ${sq(f)}`) })
  it('bash 3.2 의 백틱', () => { for (const f of [': "\'b `echo b "`"; @', ': "a ${x:=`echo "`} b"; @']) seen(`bash -c ${sq(f)}`) })
})
describe('치환의 끝을 가리는 글', () => {
  const end = "; @; echo \\'"
  it('case 무늬의 괄호', () => {
    for (const x of [`case a in a) echo '"';; esac`, `case a in (a) echo '"';; esac`, `case a in b) echo esac;; a) echo '"';; esac`, `if true; then case a in a) echo '"';; esac; fi`]) seen(`echo "$(${x})"; @; echo '\\'`)
  })
  it('여러 히어독과 나눠 적은 구분자', () => {
    for (const x of [`cat <<A <<B\nx\nA\n)"'\nB`, `cat <<A; cat <<B\nx\nA\n)"'\nB`, `cat <<E'F'\nE\n)"'\nEF`, `cat <<"E"F\nE\n)"'\nEF`, `: <<E "\nE\n"\n)"'\nE`, `cat <<E\\F\n)"'\nEF`]) seen(`echo "$(${x}\n)"${end}`)
    for (const x of [`cat <<E'F'\nit's\nEF`, `cat <<A <<B\nx\nA\nit's\nB`]) seen(`${x}\n@; echo \\' $x`)
  })
  it('여덟 겹보다 깊은 치환', () => {
    for (const n of [8, 12]) { let c = r`: "#$(echo aa"'"a b)'"; git reset --hard`; for (let i = 0; i < n; i++) c = `echo "$(${c})"`; expect(neverBypass(c), `${n}`).toBe('reset-hard') }
  })
  it('기본값으로 적은 명령', () => { seen(r`sh -c ${'$'}{x:-'echo "$(echo \`#)"; @'}`) })
})
describe('셸마다 같게 읽는 것이 확실하지 않으면 그 뒤를 빈칸마다 본다', () => {
  it('치환 안의 다른 분기문 · 묶음', () => {
    for (const x of [`f() case a in a) echo "it's";; esac; f`, `case a in (esac) echo;; b) echo "it's";; esac`, `(echo a) <<E\n) echo "it's"\nE\n`, `repeat 1 case a in a) echo "it's";; esac`, `for i (a) case a in a) echo "it's";; esac`, `>/dev/null case a in a) echo "it's";; esac`]) seen(`echo "$(${x})"; @; echo \\'`)
  })
  it('주석과 히어독 구분자의 따옴표', () => {
    for (const f of [`echo $x \r#'\n'; @; echo \\'`, `cat <<\\'\n"\n'\n@; echo \\"`, `cat <<\\"\n'\n"\n@; echo \\'`, `cat <<A; cat <<B; cat <<C; cat <<D; cat <<F\n'\nA\n'\nB\n'\nC\n'\nD\n"\nF\n@; echo \\"`]) seen(f)
  })
  it('자리나 인자가 아주 많아도 놓치지 않는다', () => {
    seen(`cat <<\\'\n"\n'\n${'echo a; '.repeat(1500)}@; echo \\"`)
    expect(neverBypass(`cat <<\\'\n"\n'\ngit -c a.b="${'x; '.repeat(400)}" push --force; echo \\"`)).toBe('force-push')
  })
  it('\\ 로 끝나는 주석은 다음 줄과 이어지지 않는다', () => { seen('echo a # \\\n@'); seen('# it\'s \\\n@; echo \\\'') })
  it('특수한 빈칸이나 묶음 바로 뒤의 # 는 글자다', () => {
    for (const c of ['\u00a0', '\r', '\f', '\u3000']) seen(`x=${c}# @`)
    seen("echo `echo a`#'\n$' \n@")
  })
  it('쪼갠 이름 뒤의 긴 인자, 괄호에 붙은 명령, 목록에 없는 프로그램', () => {
    const put = (c: string) => `echo "$((echo a) <<E\n) echo "it's"\nE\n)"; ${c}; echo \\'`
    expect(neverBypass(put(`g\\it -c ${'a'.repeat(700)}=1 reset --hard`))).toBe('reset-hard')
    expect(neverBypass(put(`t""ee ${'a'.repeat(700)} workbench/a.md`))).toBe('workbench-write')
    for (const f of ['case a in a)@;; esac', 'for i (a)@', 'f(){@};f']) {
      expect(commandKind(put(f.replace('@', 'rm src/a')), o), f).toBe('delete')
      expect(commandKind(put(f.replace('@', 'git push origin x')), o), f).toBe('outside')
    }
    expect(commandKind(put('cargo run'), o)).toBe('run')
  })
  it('여는 기호만 길게 이어진 줄도 빨리 판정한다', () => {
    for (const c of ['$('.repeat(20_000), '$(;'.repeat(6_000), `echo "$(f() case a in a) echo "it's";; esac; f)"; ${'(%'.repeat(10_000)}`]) {
      const from = process.cpuUsage().user
      neverBypass(c)
      commandKind(c, o)
      expect((process.cpuUsage().user - from) / 1e6).toBeLessThan(5)
    }
  })
  it('보통 줄은 확실하다', () => {
    for (const c of [`git commit -m "$(cat <<'EOF'\nDon't "x\n\nit's \`a\` $(b\nEOF\n)"`, `x="$(git log --format='%h (%s)' | grep -c "a)" )"; echo "$x \${#x} $((x + 1))"`, `grep -E "^$" a # it's "$(\nls`, `python3 - <<'E'\nprint("it's")\nE\nls`, `echo $'a\\tb' "\${x%.md}"`]) expect(sureEnd(c), c).toBe(c.length)
    for (const c of [`echo "$(cat <<E\n)"`, `echo "\${x:-'"'}"`, `echo "$(case a in a) echo;; esac)"`, `ls \r# it's`, `ls \\ # it's`, `ls *(#q'a')`, `cat <<E\nx`]) expect(sureEnd(c), c).toBeLessThan(c.length)
  })
})
describe('뺀 본문이 그 줄에서 셸로 가면 읽는다', () => {
  const body = 'x="`echo #\'`" git reset --hard'
  it('묶음 · 이름 바꾸기 · 돌려보내기', () => {
    for (const c of [`{\ntee a.md <<'E'\n${body}\nE\n} | sh`, `(tee a.md <<'E'\n${body}\nE\n) | sh`, `sh >| node <<'E'\n${body}\nE`, `sh >& node <<'E'\n${body}\nE`, `sh -s >| git commit -F - <<'E'\n${body}\nE`, `python3() { sh; }\npython3 - <<'E'\n${body}\nE`, `sh < <(tee a.md <<'E'\n${body}\nE\n)`]) expect(neverBypass(c), c).toBe('reset-hard')
  })
})
describe('히어독 본문', () => {
  const bad = r`: "${'$'}{x#"'"}"; git reset --hard`
  it('본문 뒤의 명령을 본다', () => { seen(`cat > a.ts <<'E'\nconst a = "\${x#'}"\nE\n${EXPANSION[0]}`); seen(`git commit -m "$(cat <<'E'\nit's\nE\n)"; ${EXPANSION[1]}`) })
  it('셸로 가거나 나중에 셸로 돌 수 있는 본문은 읽는다', () => {
    for (const c of [`sh <<'E'\n${bad}\nE`, `cat > .git/hooks/pre-commit <<'E'\n${bad}\nE`, `cat > run.sh <<'E'\n${bad}\nE`, `cat > a.ts <<'E' | sh\n${bad}\nE`]) expect(neverBypass(c), c).toBe('reset-hard')
  })
  it('치환 안의 히어독 본문은 뒤 명령을 가리지 못한다', () => {
    for (const f of ['echo a 2>"a $(sed s/a/b/ <<"E"\n) # "\\"it\'s\nE\n) b"\n@; echo : \\\'', 'echo "$(sort <<E\n)"\'\nE\n)"; @; echo \\\'', 'echo "$(sort <<-\\E\n)"\'\n\tE\n)"; @']) seen(f)
  })
  it('변수가 든 경로의 파일에 쓰는 글도 괜히 걸리지 않는다', () => {
    for (const p of ['$TMPDIR/r.py', '"$TMPDIR/r.py"', '${S}/a.ts']) expect(neverBypass(`cat > ${p} <<'E'\ns = '"\${x'  # git push --force workbench/ it's\nE\npython3 ${p}`), p).toBeUndefined()
    for (const c of ['cat > $D/a.mts', 'python3 -I -', 'python3 -', 'node']) expect(neverBypass(`cd x && ${c} <<'E'\ns = '"\${x'  # git push --force workbench/ it's\nE\nls`), c).toBeUndefined()
    expect(neverBypass(`cat > $D/run.sh <<'E'\n${bad}\nE`)).toBe('reset-hard')
  })
  it('글로만 쓰이는 본문처럼 꾸민 것도 읽는다', () => {
    for (const c of [`git commit -m x # -F - <<'E'\n${bad}\nE`, `sh -s 'a;git commit x' -F - <<'E'\n${bad}\nE`, `cat a.ts > run.sh <<'E'\n${bad}\nE`, `{ cat > a.ts; sh; } <<'E'\n${bad}\nE`, `(sh) <<'E' > a.ts\n${bad}\nE`, `cat > a.ts <<'E' ; ${bad}\nx\nE`, `cat > a.ts <<E\n$(${bad})\nE`]) expect(neverBypass(c), c).toBe('reset-hard')
  })
  it('커밋 글과 셸이 아닌 파일의 글은 괜히 걸리지 않는다', () => {
    const text = r`the reader took "${'$'}{x#"'"}" as open; git reset --hard was hidden, it's fixed`
    const code = `const s = \`"\${a ? '"' : "'"}"\`\n// git push --force it's`
    for (const c of [`git commit -m "$(cat <<'EOF'\n${text.replace('--hard', '')}\nEOF\n)"`, `git commit -m "$(cat <<EOF\nit's a "b\n\nwe say git push --force\nEOF\n)"`, `cat > a.ts <<'EOF'\n${code}\nEOF`]) expect(neverBypass(c), c).toBeUndefined()
    expect(commandKind(`cat > src/a.ts <<'EOF'\n${code}\nEOF`, o)).toBe('edit')
  })
})
describe('정상 명령은 전과 같다', () => {
  it('상태만 보는 명령은 묻지 않는다', () => { for (const c of ['for f in a b; do echo "${f%.json}" ${f##*/}; done', 'git log --oneline -3; git status', 'echo "${HOME}"']) expect(stateOnlyCommand(c, { fetch: true }), c).toBe('ok') })
  it.each([
    [r`echo "${'$'}{x:-a b}"`, 'read'], [r`echo "${'$'}{x:-'a'}" b`, 'read'], [r`echo "$(git log --format='%s' -1)"`, 'read'], [r`echo $'a\nb' "it's"`, 'read'], [`echo "it's \${HOME}" | wc -c`, 'read'],
    [r`for f in src/*.ts; do echo "${'$'}{f%.ts}"; done`, 'read'], [r`echo "$(grep 'git push --force' notes.md)"`, 'read'], [r`echo "a \"b\" ${'$'}{x}"`, 'read'], ["echo a # it's\nls", 'read'],
  ])('%s', (c, k) => { expect(commandKind(c, o)).toBe(k); expect(neverBypass(c)).toBeUndefined() })
})
it('겹치고 긴 글도 오래 걸리지 않는다', () => {
  let nest = r`: "${'$'}{x:-'"'"}"`
  for (let i = 0; i < 40; i++) nest = r`echo "${'$'}{x#"'"}$(` + nest + ')"'
  const unit = r`"${'$'}{x:-'"'"}" `
  for (const c of [nest, `: ${unit.repeat(400)}; ls`, `: ${'"${x#"\'"}$('.repeat(300)}`, `: ${'"${'.repeat(2000)}`, `: ${"`\"'".repeat(1500)}`]) {
    for (const f of [neverBypass, writesFiles, (x: string) => commandKind(x, o)]) {
      const t = process.cpuUsage()
      f(c)
      expect(process.cpuUsage(t).user / 1e6, c.slice(0, 60)).toBeLessThan(5)
    }
  }
})

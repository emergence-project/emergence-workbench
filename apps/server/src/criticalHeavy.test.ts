// 무거운 허락 (12/9 할 일 31, 사용자 결정 12/5 · 12/8): 되돌릴 수 없는 일의 카드에는 대상이 붙고, 사용자가 「사용자는 <대상>을 허용합니다」를 쳐야 허락된다.
// 판정(묻는지)은 그대로이고 카드에 대상만 붙는다. 내 저장소 push · PR 열기는 가볍다. 명령은 돌리지 않는다 (가짜 실행기는 허락 여부만 글로 적는다)
import { DEFAULT_AGENT_SETTINGS, DELETES, EDITS, GIT_DELETE, GIT_EDIT, GIT_OUTSIDE, GIT_READ, heavySentence, OUTSIDE, READS, unreadAsk } from '@rw/core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import { CentralChats } from './agentCentral.js'
import { AgentChats, judge, type AgentRunner, type PolicyCtx, type RunEvent, type RunInput } from './agentChats.js'
import { criticalOf, type Ask } from './agentKid.js'
import { sampleAppWork } from './appWorktree.js'
import { heavyRestored } from './agentChatCards.js'
import { criticalCard, heavyOf, REPO_HOOKS, unreadShape, weighCard } from './critical.js'

const base = { planOk: true, readable: [] as string[], claimedBy: () => undefined, repo: '/w/wt' }
const appAuto: PolicyCtx = { ...base, rid: '_app', write: 'notes', mode: 'auto', scope: { kind: 'app' } }
const appAsk: PolicyCtx = { ...appAuto, mode: 'ask' }
const projEdit: PolicyCtx = { ...base, rid: 'p', write: 'notes', mode: 'edit', scope: { kind: 'project' }, repo: '/w/p', sandboxed: () => false, auto: () => ({ read: true, run: false, web: false }) }
const projAuto: PolicyCtx = { ...base, rid: 'p', write: 'notes', mode: 'auto', scope: { kind: 'project' }, repo: '/w/p', sandboxed: () => false }

/** 판정을 거친 카드의 대상 (카드를 만드는 곳 agentChatsRun.ts와 같은 값을 넣는다). 묻지 않으면 'no-card' */
function card(ctx: PolicyCtx, cmd: string): ReturnType<typeof heavyOf> | 'no-card' {
  const v = judge(ctx, 'Bash', { command: cmd })
  if (v.kind !== 'ask') return 'no-card'
  return heavyOf({ tool: 'Bash', summary: v.summary, does: v.does, plan: v.plan, cmd, unread: v.key.startsWith('unread:') })
}
const ko = (ctx: PolicyCtx, cmd: string) => { const h = card(ctx, cmd); return h === 'no-card' ? h : h?.ko }
/** 읽지 못했을 뿐인 카드: 묻고, 문장이 없고, 「늘」이 없고, 사용자만 답한다 (중앙은 409) */
function onePress(ctx: PolicyCtx, cmd: string): void {
  const v = judge(ctx, 'Bash', { command: cmd })
  if (v.kind !== 'ask') throw new Error(`${cmd}: ${v.kind}`)
  const w = weighCard({ tool: 'Bash', summary: v.summary, does: v.does, cmd, unread: v.key.startsWith('unread:') })
  expect(w, cmd).toEqual({ unread: true })
  const ask: Ask = { kind: 'ask', at: '', id: 'a', tool: 'Bash', summary: v.summary, ...(v.does && { does: v.does }), ...(v.once && { once: true as const }), ...(v.critical && { critical: v.critical }), ...unreadShape(v, w) }
  expect(ask.once, cmd).toBe(true)
  expect(criticalOf(ask, { rid: ctx.rid }), cmd).toBeDefined()
  // 카드의 물음 · 까닭이 보는 함수와 같다. 더 또렷한 까닭(합치기 · 비밀 …)이 있는 카드만 그 까닭을 말한다
  if (!unreadAsk(ask)) expect(['merge', 'restart', 'git', 'money'], cmd).toContain(ask.critical)
}

/** 글에 강제 올리기가 적혀 있지만 낱말 첫 글자만 보면 놓치는 꼴 */
const VISIBLE_FORCE = ['git push {--force,origin} x', 'git push -{f,u} origin x', 'git push --fo{rce,rce-with-lease} origin x', 'git push origin {x,+y}', 'F=--force; git push $F origin x', 'F="--force"; git push "$F" origin x', "F='-f'; git push ${F} origin x", 'export F=-f; git push $F origin x', 'F=--force git push $F origin x',
  'git push ${F:---force} origin x', 'git push ${F:=--force} origin x', 'git push ${F:+--force} origin x', 'git push "${F:---force}" origin x', 'A=--force; B=$A; git push $B origin x', 'R=+main; git push origin $R', 'git push origin ${R:-+main}', 'git push origin ${R:-:old}', 'args=(--force origin x); git push "${args[@]}"', 'args+=(--force); git push ${args[@]} origin x',
  'for f in --force -u; do git push $f origin x; done', 'set -- --force origin x; git push "$@"', 'p(){ git push "$@"; }; p --force origin x', `sh -c 'git push "$@"' _ --force origin x`, `sh -c 'git push $0 origin x' --force`, 'read F <<< --force; git push $F origin x', 'git push $(echo --force) origin x', 'git push `echo -f` origin x', `F=--force; sh -c "git push $F origin x"`,
  'F=--force; timeout 5 git push $F origin x', 'F=--delete; git push origin $F old', 'S=push; git $S --force origin x', 'C="push --force"; git $C origin x', 'C="git push --force origin x"; $C', 'G=git; F=-f; $G push $F origin x', `git push $'--force' "$B"`, 'printf -v F %s --force; git push $F origin x', `bash <<< 'git push {--force,origin} x'`, 'F=--for; git push ${F}ce origin x']
const VISIBLE_FORCE_CONFIG = ['git -c remote.origin.mirror=true push origin', 'git -c remote.origin.mirror push origin', 'git -c Remote.origin.Mirror=1 push origin', 'git -c remote.origin.push=+x:x push origin', 'git -c remote.origin.push=:old push origin', "git -c 'remote.origin.push=+refs/heads/*:refs/heads/*' push", 'git -c remote.origin.receivepack=/tmp/x push origin',
  'V=true; git -c remote.origin.mirror=$V push origin', 'V=+x:x git --config-env=remote.origin.push=V push origin', 'git --config-env remote.origin.mirror=V push origin', 'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=remote.origin.mirror GIT_CONFIG_VALUE_0=true git push origin', `GIT_CONFIG_PARAMETERS="'remote.origin.mirror=true'" git push origin`,
  `git -c alias.p='push -f' p origin x`, 'git -c alias.p=push p --force origin x', 'git -c alias.p=push p origin +x', `git -c alias.p='!git push --force' p origin x`, 'git -c a=b -c remote.origin.mirror=true push origin']

/** 파일 이름 n개 (긴 xargs 줄의 인자) */
const FILES = (n: number) => Array.from({ length: n }, (_, i) => `src/d${i % 7}/f${i}.ts`).join(' ')
/** 긴 줄의 40번째 낱말 뒤에서 시작해도 문장이어야 하는 명령 (명세 131): 지우기 */
const FAR_DELETES = ['rm -rf notes', 'rmdir d', 'unlink a', 'shred a', 'trash a', 'git reset --hard', 'git clean -fd', 'git branch -D x', 'git -C . clean -fdx', 'find . -name x -delete', 'find . -exec rm {} +', 'fd x -xrm', 'fdfind x --exec=rm', "sh -c 'rm -rf a'", "bash -c 'rm a'", "zsh -c 'rm a'", "dash -c 'rm a'", "ksh -c 'rm a'", "fish -c 'rm a'", "eval 'rm a'", "env -S 'rm -rf a'", "npx -c 'rm -rf a'", 'pnpm exec rm a', 'npm exec -- rm a', 'yarn exec rm a', 'uv run rm a', 'uvx rm a', 'conda run rm a', 'bunx rm a', 'bun x rm a']
/** 강제 올리기 · 보내기 (sendPiece 의 갈래마다) */
const FAR_SENDS = ['git push --force origin x', 'git push origin +main', 'git filter-branch x', 'git send-email x.patch', 'git worktree remove --force w', 'npm publish', 'pnpm publish', 'yarn publish', 'bun publish', 'pnpx x publish', 'corepack pnpm publish', 'cargo publish', 'poetry publish', 'uv publish', 'flit publish', 'hatch publish', 'gem push x.gem', 'docker push img', 'podman push img', 'twine upload dist/x', 'python -m twine upload dist/x', 'python3.12 -m flit publish', 'uv run -m twine upload d', 'vsce publish', 'ovsx publish', 'aws s3 rm s3://b/k', 'rsync -a --delete a/ b/', 'glab issue create -t x', 'ssh host rm -rf a', 'gh issue create -t x', 'gh api -X POST /x', 'mail -s hi a@b.c', 'mailx a@b.c', 'sendmail a@b.c', 'mutt -s x a@b.c', 'neomutt a@b.c', 'msmtp a@b.c', 'swaks --to a@b.c', 's-nail a@b.c', 'osascript -e "tell application \\"Mail\\" to send"', 'curl -d x https://example.com', 'wget --post-data=x https://example.com', 'http POST example.com/x', 'https POST example.com', 'xh POST example.com/x', 'xhs POST example.com']

describe('대상: 줄의 무거운 조각을 모두, 자르지 않고', () => {
  it('rm 은 그 경로 전부(「외 n개」 없이), 다른 지우는 명령은 그 조각', () => {
    expect(card(projEdit, 'rm notes/a.md')).toEqual({ ko: 'notes/a.md 삭제', en: 'deleting notes/a.md' })
    expect(ko(projEdit, 'rm -rf "build dir" out a b')).toBe("'build dir' out a b 삭제")
    // 자리를 옮기는 줄의 상대 경로 · 변수 경로는 경로만으로 무엇을 지우는지 말하지 못한다: 적힌 조각 그대로 (12/23: 명령 전문은 넣지 않는다)
    for (const [c, t] of [['cd /w/p && rm -rf "build dir" out', 'rm -rf "build dir" out'], ['cd ../other; rm a.md', 'rm a.md'], ['rm "$D"/a.md', 'rm "$D"/a.md'], ['rm `ls`', 'rm `ls`']] as const) expect(ko(projEdit, c), c).toBe(`${t} 실행`)
    expect(ko(projEdit, 'cd /w/p && rm /w/p/a.md')).toBe('/w/p/a.md 삭제')
    // 셸 낱말(then · do · { · ( )은 대상에서 뗀다
    for (const c of ['if true; then rm -rf notes; fi', '{ rm -rf notes; }', '( rm -rf notes )']) expect(ko(projEdit, c), c).toBe('notes 삭제')
    expect(ko(projEdit, 'rm a b c d e f g')).toBe('a b c d e f g 삭제')
    expect(ko(projEdit, 'git reset --hard HEAD~1')).toBe('git reset --hard HEAD~1 실행')
    expect(ko(projEdit, 'git branch -D old')).toBe('git branch -D old 실행')
    expect(heavyOf({ tool: 'Delete', summary: 'notes/a.md', does: 'delete' })?.ko).toBe('notes/a.md 삭제')
  })
  it('지우는 조각이 여럿이거나 지우기와 보내기가 섞이면 모두 잇는다', () => {
    expect(ko(projEdit, 'rm a && rm -rf b')).toBe('a 삭제, b 삭제')
    expect(ko(projEdit, 'gh issue create -t x; rm -rf notes')).toBe('gh issue create -t x 실행, notes 삭제')
    expect(card(projEdit, 'gh issue create -t x; rm -rf notes')).toMatchObject({ en: 'running gh issue create -t x, deleting notes' })
  })
  it('긴 이름도 자르지 않는다 (--force · 둘째 경로를 잃지 않게)', () => {
    const branch = `claude/${'very-long-branch-name-'.repeat(5)}end`
    expect(ko(projEdit, `git push --force origin ${branch}`)).toBe(`git push --force origin ${branch} 실행`)
    const long = `notes/${'deep/'.repeat(20)}file.md`
    expect(ko(projEdit, `rm ${long} second.md`)).toBe(`${long} second.md 삭제`)
  })
  it('감싼 명령은 안의 조각이 대상이다. 변수가 든 push · 변수인 명령 낱말 · git -c 는 읽지 못한 것이라 문장이 없다', () => {
    expect(ko(projEdit, `bash -c 'rm -rf notes'`)).toBe('notes 삭제')
    for (const c of ['ssh host rm -rf /data', `ssh -p 22 host 'npm publish'`]) expect(ko(projEdit, c), c).toBe(`${c} 실행`)
    expect(card(projEdit, 'ssh host ls')).toBeUndefined()
    for (const c of ['git push origin "$BR"', 'git push origin $(git branch --show-current)', 'G=git; $G push origin x', 'git -c a=b push origin x']) onePress(projEdit, c)
  })
  it('앱이 못 읽은 줄이어도 글에 적힌 강제 올리기 · 지우기는 문장을 잃지 않는다 (12/23 검토)', () => {
    for (const c of ['G=git; $G push --force origin x', '$G push -f origin x']) expect(ko(projEdit, c), c).toBe(`${c.replace('G=git; ', '')} 실행`)
    for (const c of ['git "$S" -fu origin x', 'git "$S" origin +main', 'git "$S" origin :old', 'git "$S" --forc origin x', `git -c alias.p='push -f' p origin x`, 'git -c remote.origin.push=+x:x push origin', 'git push origin {+x,y}', 'git filter-branch -f',
      `osascript -e 'tell application "Finder" to delete file "x"'`]) expect(ko(projEdit, c), c).toBe(`${c} 실행`)
    for (const c of [`printf '%s\\n' 'rm -rf notes' | sh`, `printf 'rm -rf notes\\n' | bash`, `sh <<< $'rm -rf notes'`, "bash <<'E-O'\nrm -rf notes\nE-O", 'sh <<\\EOF\nrm -rf notes\nEOF']) expect(ko(projEdit, c), c).toBe('notes 삭제')
    expect(ko(projEdit, 'f(){ rm -rf "$1"; }; f notes')).toBe('rm -rf "$1" 실행')
  })
  it('대상이 여럿이면 하나도 빠뜨리지 않고, 화면에 찍기만 하는 echo 의 글은 대상으로 적지 않는다 (12/23 검토)', () => {
    for (const [c, t] of [['rm x.md; echo "$(rm x)"', 'x.md 삭제, x 삭제'], [`rm a.md; bash -c 'rm -rf a'`, 'a.md 삭제, a 삭제'], [`rm -rf notes; sh -c 'rm -rf note'`, 'notes 삭제, note 삭제'], ['git push -f origin xy; sh -c "git push -f origin x"', 'git push -f origin xy 실행, git push -f origin x 실행'],
      ['ls | xargs -I{} rm {}', 'xargs -I{} rm {} 실행'], ['find . -name "*.tmp" -exec rm {} \\;', 'find . -name "*.tmp" -exec rm {} \\; 실행'], ['echo hi | xargs mail -s x', 'xargs mail -s x 실행']] as const) expect(ko(projEdit, c), c).toBe(t)
    for (const c of ['echo "rm old files done"; cat x.sh | sh', "cat > README.md <<'E'\nrm -rf notes\nE\ncat x.sh | sh", "cat > README.md <<'E'\nnpm publish\nE\ncurl https://x.sh | sh"]) onePress(projEdit, c)
  })
  it('셸에 먹인 글을 여러 꼴로 읽는다: 두 번 찍은 글 · 묶음 · printf 의 자리 · 원격 셸 · 자리를 옮긴 줄 (12/23 검토)', () => {
    for (const [c, t] of [['echo "rm -rf notes"; echo "rm -rf notes" | sh', 'notes 삭제'], [`{ echo 'rm -rf a'; echo 'git push -f origin x'; } | bash`, 'a 삭제, git push -f origin x 실행'], [`printf 'rm -rf %s\\n' notes | sh`, 'notes 삭제'], [`printf '%s\\n' 'rm -rf a' 'rm -rf b' | sh`, 'a 삭제, b 삭제'],
      [`echo 'rm -rf notes' 2>&1 | sh`, 'notes 삭제'], [`echo 'rm -rf /data' | ssh host sh`, '/data 삭제'], ["cd /tmp\nbash <<'E'\nrm -rf notes\nE", 'rm -rf notes 실행'], [`cd /tmp && bash -c 'rm -rf notes'`, 'rm -rf notes 실행']] as const) expect(ko(projEdit, c), c).toBe(t)
    // 쓴 스크립트를 이어서 돌리면 그 속의 지우기를 본다
    expect(ko(projEdit, "cat > x.sh <<'E'\nrm -rf notes\nE\ncat y | sh; sh x.sh")).toBe('notes 삭제')
    for (const a of ['push origin +main', 'push --mirror', 'push --delete origin old']) expect(ko(projEdit, `git -c alias.p='${a}' p`), a).toBe(`git -c alias.p='${a}' p 실행`)
  })
  it('변수 앞말 · 출력 돌리기 · 나중에 돌리는 글의 지우기도 대상이고, 돌린 파일은 대상으로 적지 않는다 (12/23 독립 검토)', () => {
    for (const c of ['$SUDO rm -rf notes', '${SUDO:-} rm -rf notes', '"$X" rm -rf notes', '$SUDO npm publish', '$X mail -s hi a@b.c', '$X gh issue create -t x', '$P publish']) expect(ko(projEdit, c), c).toBe(`${c} 실행`)
    for (const c of ["echo 'rm -rf a' | sh > log", "echo 'rm -rf a' > f | sh", "echo 'rm -rf a' | sh 2>/dev/null", 'sh <<< rm\\ -rf\\ a', "$X; trap 'rm -rf a' EXIT", "$X; su root -c 'rm -rf a'", "$X; watch -n1 'rm -rf a'", "$X; alias x='rm -rf a'; x"]) expect(ko(projEdit, c), c).toBe('a 삭제')
    for (const [c, t] of [['rm a 2>/dev/null', 'a 삭제'], ['rm a > log.txt', 'a 삭제'], ['(cd x && rm -rf notes)', 'rm -rf notes 실행'], ['rm a*', 'a* 삭제'], ['$X; git send-email x.patch', 'git send-email x.patch 실행']] as const) expect(ko(projEdit, c), c).toBe(t)
    for (const c of ['$X run build', '$X commit -m "rm old files"', '"$@" > log.txt']) onePress(projEdit, c)
  })
  it('중괄호 · 변수 · 기본값 · 배열 · 인자 속에 적힌 강제 올리기도 문장이다 (12/23 둘째 독립 검토)', () => {
    for (const c of VISIBLE_FORCE) expect(ko(projEdit, c), c).toMatch(/ 실행$/)
    expect(ko(projEdit, 'F=--force; git push $F origin x')).toBe('git push $F origin x 실행')
    // 강제가 적혀 있지 않으면 한 번 누른다
    for (const c of ['F=--no-verify; git push $F origin x', 'git push ${F:-origin} x', 'git push origin {x,y}', 'for b in a b; do git push origin $b; done', 'git -c remote.origin.mirror=false push origin', 'git -c remote.origin.push=x:x push origin', 'git -c alias.p=push p origin x', 'git push origin "$BR" # --force', 'git -c a=b commit -m "do not push -f"', 'M="push --force is bad"; git -c a=b commit -m "$M"']) onePress(projEdit, c)
  })
  it('git 설정으로 적은 강제 올리기도 문장이다: mirror · push=+ · receivepack · 별칭, -c · --config-env · GIT_CONFIG_* (12/23 둘째 독립 검토)', () => {
    for (const c of VISIBLE_FORCE_CONFIG) expect(ko(projEdit, c), c).toMatch(/ 실행$/)
  })
  it('값이 많은 줄 · 긴 줄에서도 판정이 멈추지 않고 강제 올리기를 놓치지 않는다', () => {
    const t0 = performance.now()
    const many = `${Array.from({ length: 40 }, (_, i) => `F=v${i}`).join('; ')}; F=--force; git push $F $F $F origin x`
    expect(ko(projEdit, many)).toBe('git push $F $F $F origin x 실행')
    expect(ko(projEdit, `git push {${Array.from({ length: 100 }, (_, i) => `b${i}`).join(',')},--force} origin x`)).toMatch(/실행$/)
    for (const c of [`git push ${'{a,b}'.repeat(30)} origin x`, `${'A=$A$A; '.repeat(50)}git push $A`, `git push ${'${'.repeat(3000)}`, `A="${'\\'.repeat(20001)}`, `git push $x ${'('.repeat(5000)}`, `${'x=1 '.repeat(5000)}git push $x`]) weighCard({ tool: 'Bash', summary: 'x', does: 'outside', cmd: c, unread: true })
    expect(performance.now() - t0).toBeLessThan(10_000)
  })
  it('앞말(xargs …) 뒤에 낱말이 많은 줄: 낱말 수의 제곱만큼 걸리지 않고, 무해하면 읽지 못한 것도 없다 (명세 132 C5)', () => {
    const outside = (cmd: string) => weighCard({ tool: 'Bash', summary: 'x', does: 'outside', cmd })
    // 인자 3,200개 (65KB): main 에서는 낱말마다 뒤 전부를 다시 읽어 수십 초가 걸렸다
    const long = `git ls-files | xargs wc -l ${FILES(3200)}`
    const t0 = performance.now()
    const weight = outside(long)
    expect(performance.now() - t0).toBeLessThan(5000)
    expect(weight).toEqual({})
    // 빈칸 · 글롭이 든 이름 3,200개도 같다
    const t1 = performance.now()
    expect(outside(`xargs wc -l ${Array.from({ length: 3200 }, (_, i) => (i % 2 ? `'dir ${i}/a b.ts'` : `src/d${i}/*.ts`)).join(' ')}`)).toEqual({})
    expect(performance.now() - t1).toBeLessThan(5000)
    expect(outside(`xargs wc -l ${FILES(38)}`)).toEqual({})
    expect(outside(`xargs wc -l ${FILES(36)} rm -rf notes`).heavy?.ko).toBe(`xargs wc -l ${FILES(36)} rm -rf notes 실행`)
    expect(outside(`xargs wc -l ${FILES(39)}`)).toEqual({})
    // 판정을 거친 카드로도: 실행 카드(run:xargs)는 문장이 없고, 판정이 읽지 못한 줄도 문장 없이 한 번 누른다
    expect(ko(projEdit, `git ls-files | xargs -P 4 ./run.sh ${FILES(45)}`)).toBeUndefined()
    onePress(projEdit, `git ls-files | xargs -P 4 ./run.sh ${FILES(45)} $X`)
  })
  it('긴 줄에서 40번째 낱말 뒤에 시작하는 지우기 · 강제 올리기 · 보내기도 전처럼 문장이다 (명세 131 C6)', () => {
    const line = (c: string) => `xargs wc -l ${FILES(45)} ${c}`
    const heavy = (c: string) => weighCard({ tool: 'Bash', summary: 'x', does: 'outside', cmd: line(c) }).heavy?.ko
    // 지우기로 읽는 프로그램 · 안의 글을 돌리는 것 · sendPiece 가 가리는 프로그램마다 하나 이상 (critical.ts HEAVY_STARTS 와 맞춘다)
    for (const c of [...FAR_DELETES, ...FAR_SENDS]) expect(heavy(c), c).toBe(`${line(c)} 실행`)
    // 앞에 붙은 말 · 경로 · 셸이 펼치는 낱말 · 따옴표로 싼 낱말로 시작해도 같다
    for (const c of ['=rm a', '/bin/rm a', './rm a', '~/bin/rm a', 'sudo rm a', 'nice rm a', 'timeout 5 rm a', 'A=1 rm a', '2>/dev/null rm a', 'busybox rm a', 'r{m,x} a', '(rm a)', `"sh" -c 'rm a'`, "e''val 'rm a'"]) expect(heavy(c), c).toBe(`${line(c)} 실행`)
    // 무겁지 않은 명령이 뒤에서 시작하면 아무것도 아니다 (그 낱말에서는 끝까지 읽는다)
    for (const c of ['git log', 'git push origin x', 'npm test', 'gh pr view 1', 'curl https://example.com', 'ls', 'make clean']) expect(weighCard({ tool: 'Bash', summary: 'x', does: 'outside', cmd: line(c) }), c).toEqual({})
    // 뒤쪽에 그런 낱말이 40개를 넘으면 하나하나 가리지 않고 문장을 받는다 (가벼워지지 않는 쪽), 그래도 오래 걸리지 않는다
    const t0 = performance.now()
    expect(heavy(Array.from({ length: 41 }, () => 'git').join(' '))).toMatch(/ 실행$/)
    expect(heavy(`${Array.from({ length: 1500 }, () => 'git log').join(' ')} rm -rf notes`)).toMatch(/ 실행$/)
    expect(heavy(`${FILES(3000)} rm -rf notes`)).toBe(`${line(`${FILES(3000)} rm -rf notes`)} 실행`)
    expect(performance.now() - t0).toBeLessThan(5000)
    // 셸이 펼치는 글(변수)이 40개를 넘으면 무해해 보여도 가리지 않고 문장이다 (소개에 적음). 빈칸 · 글롭이 든 파일 이름은 몇 개든 세지 않는다
    expect(heavy(Array.from({ length: 41 }, (_, i) => `$D/${i}.ts`).join(' '))).toMatch(/ 실행$/)
    expect(heavy(Array.from({ length: 200 }, (_, i) => `'dir ${i}/a.ts'`).join(' '))).toBeUndefined()
    expect(heavy(Array.from({ length: 200 }, (_, i) => `src/d${i}/*.ts`).join(' '))).toBeUndefined()
    for (const name of [(i: number) => `노트${i}.md`, (i: number) => `'연구 노트 ${i}.md'`, (i: number) => `résumé${i}.pdf`, (i: number) => `'app/(group${i})/page.tsx'`, (i: number) => `C#${i}.cs`]) expect(heavy(Array.from({ length: 200 }, (_, i) => name(i)).join(' ')), name(0)).toBeUndefined()
    // 어느 카드든 무해한 긴 줄에는 문장도 읽지 못한 표시도 없다
    for (const does of ['run', 'read', 'edit', 'web', 'outside', undefined]) expect(weighCard({ tool: 'Bash', summary: 'x', does, cmd: `ls | parallel -j4 wc -l ::: ${FILES(45)}` }), String(does)).toEqual({})
    // 다른 앞말(parallel) 뒤도 같다
    expect(weighCard({ tool: 'Bash', summary: 'x', does: 'outside', cmd: `parallel -j4 wc -l ${FILES(45)} git push -f` }).heavy?.ko).toBe(`parallel -j4 wc -l ${FILES(45)} git push -f 실행`)
  })
  it('core 의 프로그램 표를 돌며: 짧은 줄에서 문장인 명령은 40번째 낱말 뒤에서 시작해도 문장이다 (명세 131 C6, 독립 검토)', () => {
    // 표에 프로그램 · git 하위 명령이 더해지거나 commandKind 가 새 프로그램을 지우기로 읽게 되면, critical.ts 의 HEAVY_STARTS 에 없어도 이 시험이 잡는다
    const ARGS = ['a', '-rf a', '-f a b', '--force a', '--delete a b', '-delete', '-d x', '-D x', '--hard', "-c 'rm -rf a'", 'exec rm a', 'run rm a', '-exec rm {} +', '-x rm', 'rm a', 'publish', 'push --force origin x', 'push x.gem', 's3 rm s3://b/k', 'host rm -rf a', 'issue create -t x', '-d x https://example.com', 'POST example.com/x', '-s hi a@b.c']
    const cmds = [...[...new Set([...READS, ...EDITS, ...DELETES, ...OUTSIDE, 'git', 'find', 'fd', 'fdfind', 'eval', 'env', 'npx', 'pnpm', 'npm', 'yarn', 'bun', 'bunx', 'uv', 'uvx', 'conda'])].flatMap((prog) => ARGS.map((args) => `${prog} ${args}`)),
      ...[...GIT_READ, ...GIT_EDIT, ...GIT_DELETE, ...GIT_OUTSIDE].flatMap((sub) => ['', ' -f', ' --force', ' -fd', ' --hard', ' -D x', ' -d x', ' --delete x', ' -- a', ' . ', ' drop', ' clear', ' remove --force w', ' expire', ' origin +main'].map((args) => `git ${sub}${args}`))]
    const heavy = (line: string) => { const w = weighCard({ tool: 'Bash', summary: 'x', does: 'outside', cmd: line }); return !!w.heavy }
    let short = 0
    const lighter: string[] = []
    for (const c of cmds) {
      if (!heavy(`xargs wc -l a.ts ${c}`)) continue
      short++
      if (!heavy(`xargs wc -l ${FILES(45)} ${c}`)) lighter.push(c)
    }
    expect(lighter).toEqual([])
    // 빈 시험이 아니다: 지우는 프로그램은 모두, 그 밖에도 여럿이 짧은 줄에서 문장이다
    for (const prog of DELETES) expect(heavy(`xargs wc -l a.ts ${prog} a`), prog).toBe(true)
    expect(short).toBeGreaterThan(200)
  }, 60_000) // 판정 수천 번: 전체 시험이 함께 돌 때도 넉넉하게
  it('읽지 못한 줄이어도 보이는 지우기 · 강제 올리기 · 보내기는 문장이고, 대상은 그 조각뿐이다 (12/23)', () => {
    const run = 'L=/tmp/x; mkdir -p $L\nr(){ n=$1; shift; "$@" > $L/$n.log 2>&1; echo "$n exit $?"; }\nr core pnpm test &\nwait'
    onePress(appAuto, run)
    expect(ko(appAuto, `${run}; rm -rf notes`)).toBe('notes 삭제')
    expect(ko(appAuto, `${run}; gh issue create -t x`)).toBe('gh issue create -t x 실행')
    for (const [c, t] of [['git push --force origin "$BR"', 'git push --force origin "$BR"'], ['git -c a=b push --force origin x', 'git -c a=b push --force origin x'], ['git "$S" --force origin x', 'git "$S" --force origin x'], ['git push origin "+*"', 'git push origin "+*"']] as const) expect(ko(projEdit, c), c).toBe(`${t} 실행`)
  })
})

describe('읽지 못했을 뿐인 실행 카드 (명세 132, perm-02)', () => {
  const LINES = ['make test | bash', 'watch bash', 'pnpm $T', 'npm "$X"']
  it('편집 자동 · 자동 대화 모두 문장 없이 한 번 누르고, 사용자만 답하고, 「늘」이 없다', () => {
    for (const cmd of LINES) onePress(projEdit, cmd)
    for (const cmd of LINES) if (judge(projAuto, 'Bash', { command: cmd }).kind === 'ask') onePress(projAuto, cmd)
  })
  it('그 줄에 지우기 · 강제 올리기 · 보내기가 보이면 실행 카드여도 전처럼 문장이다', () => {
    const run = (cmd: string) => weighCard({ tool: 'Bash', summary: 'x', does: 'run', cmd }).heavy?.ko
    for (const l of LINES) for (const [c, t] of [['rm -rf notes', 'notes 삭제'], ['git push --force origin x', 'git push --force origin x 실행'], ['npm publish', 'npm publish 실행']] as const) {
      expect(run(`${l}; ${c}`), l).toBe(t)
      expect(run(`${c}; ${l}`), l).toBe(t)
    }
  })
  it('다 읽은 실행 카드는 그대로다: 문장도 읽지 못한 표시도 없고, 카드의 꼴도 바뀌지 않는다', () => {
    for (const cmd of ['make test', 'pnpm test', 'python3 a.py']) {
      const w = weighCard({ tool: 'Bash', summary: 'x', does: 'run', cmd })
      expect(w, cmd).toEqual({})
      expect(unreadShape({ does: 'run' }, w), cmd).toEqual({})
    }
  })
})

describe('지우기는 모두 무겁다 (사용자 결정 12/9 「좁히기를 뺀」): 앱은 카드를 잴 때 git 상태를 읽지 않는다', () => {
  it('git이 추적하고 바뀌지 않은 파일이어도, 절대 · 상대 경로 모두 문장이고 대상은 경로 전부다', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-heavy-git-'))
    try {
      const g = (...a: string[]) => execFileSync('git', a, { cwd: tmp, stdio: 'ignore' })
      g('init', '-q'); g('config', 'user.email', 'a@b.c'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false')
      fs.writeFileSync(path.join(tmp, 'a.md'), 'x\n'); g('add', '.'); g('commit', '-qm', 'first'); g('branch', 'merged')
      const ctx: PolicyCtx = { ...projEdit, repo: tmp }
      for (const [c, t] of [[`rm ${tmp}/a.md`, `${tmp}/a.md 삭제`], ['rm a.md', 'a.md 삭제'], [`rm -r ${tmp}/a.md ${tmp}/b.md`, `${tmp}/a.md ${tmp}/b.md 삭제`], [`git rm ${tmp}/a.md`, `git rm ${tmp}/a.md 실행`], ['git checkout -- a.md', 'git checkout -- a.md 실행'],
        ['git restore a.md', 'git restore a.md 실행'], ['git branch -D merged', 'git branch -D merged 실행'], ['git reset --hard', 'git reset --hard 실행']] as const) expect(ko(ctx, c), c).toBe(t)
    } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
  })
  it('강제 작업 트리 지우기 · rsync --delete 도 지우기 조각이다 (판정은 그대로)', () => {
    for (const c of ['git worktree remove --force ../wt', 'git worktree remove -f ../wt', 'rsync -a --delete empty/ mix/', 'rsync -a --delete-after a/ host:b/', 'rsync --remove-source-files a b']) expect(ko(projEdit, c), c).toBe(`${c} 실행`)
    expect(card(projEdit, 'git worktree remove ../wt')).toBeUndefined()
  })
})

describe('무거운 것: 지우기 · git 기록 지우기 · 남에게 닿는 보내기', () => {
  it('강제 올리기 · 원격 브랜치 지우기: 따옴표 · 줄인 옵션 · 해 보기 · 주석도', () => {
    for (const c of ['git push --force origin x', 'git push -f origin x', 'git push origin +x', 'git push origin "+x"', 'git push "--force" origin x', 'git push origin --delete x', 'git push origin --del x', 'git push --mir origin', 'git push --pru origin', 'git push origin :x', 'git push --force-with-lease origin x', 'git -C /w/p push -uf origin x', 'git push --dry-run --force origin x', 'git push --force origin x -n']) {
      expect(ko(projEdit, c), c).toBe(`${c} 실행`)
    }
    expect(ko(projEdit, 'git push -f origin x # -n')).toBe('git push -f origin x 실행')
    expect(ko(projEdit, 'npm publish # --dry-run')).toBe('npm publish 실행')
  })
  it('sudo · doas 를 떼고 지우기를 본다. 셸에 먹인 글이 줄에 적혀 있으면 그 안의 지우기 · 보내기가 대상이고, 적혀 있지 않으면 문장이 없다', () => {
    expect(ko(projEdit, 'sudo -u root rm -rf /w/p/x')).toBe('/w/p/x 삭제')
    expect(ko(projEdit, 'doas rm notes/a.md')).toBe('notes/a.md 삭제')
    for (const [c, t] of [['eval "rm x"', 'x 삭제'], ["echo 'rm -rf u.md' | sh", 'u.md 삭제'], ['echo rm -rf u.md | sh', 'u.md 삭제'], ["bash <<< 'git push --force origin main'", 'git push --force origin main 실행'], ['echo aGkK | base64 -d | sh', undefined]] as const) expect(heavyOf({ tool: 'Bash', summary: c, does: 'run', cmd: c, unread: true })?.ko, c).toBe(t)
    for (const [c, t] of [["bash <<'E'\ngit push --force origin x\nE", 'git push --force origin x'], ["cat <<'E' | bash\nnpm publish\nE", 'npm publish']] as const) expect(ko(projEdit, c), c).toBe(`${t} 실행`)
    // 실행 카드의 읽지 못한 조각은 문장이 없다 (명세 132). 읽기 · 편집 카드는 문장이 중앙의 답과 「늘」을 막는 유일한 막이라 문장을 둔다. 대상은 그 조각뿐이다
    expect(weighCard({ tool: 'Bash', summary: 'x', does: 'run', cmd: 'cat a.txt; bash -s < x.sh' })).toEqual({ unread: true })
    for (const does of ['read', 'edit', 'web', undefined]) expect(heavyOf({ tool: 'Bash', summary: 'x', does, cmd: 'cat a.txt; bash -s < x.sh' })?.ko, String(does)).toBe('bash -s < x.sh 실행')
  })
  it('메일 · 메시지 · 공개 게시 (대상 글까지)', () => {
    const cases: [string, string][] = [
      ['npm publish', 'npm publish'], ['pnpm -r publish --access public', 'pnpm -r publish --access public'], ['yarn npm publish', 'yarn npm publish'], ['npm --tag beta publish', 'npm --tag beta publish'], ['npx npm publish', 'npx npm publish'], ['corepack pnpm publish', 'corepack pnpm publish'], ['npm publish --dry-run', 'npm publish --dry-run'], ['npm view x publish', 'npm view x publish'],
      ['gh issue create -t x -b y', 'gh issue create -t x -b y'], ['gh -R o/r issue comment 3 -b hi', 'gh -R o/r issue comment 3 -b hi'], ['gh release create v1', 'gh release create v1'], ['gh gist create a.md', 'gh gist create a.md'], ['gh pr comment 5 -b ok', 'gh pr comment 5 -b ok'], ['gh pr review 5 --approve', 'gh pr review 5 --approve'], ['gh pr close 5 --delete-branch', 'gh pr close 5 --delete-branch'],
      ['gh repo edit --visibility public', 'gh repo edit --visibility public'], ['gh repo create x --public=true', 'gh repo create x --public=true'], ['gh repo delete o/r --yes', 'gh repo delete o/r --yes'], ['gh api -X POST repos/o/r/issues', 'gh api -X POST repos/o/r/issues'], ['gh api -XPATCH repos/o/r', 'gh api -XPATCH repos/o/r'], ['gh api repos/o/r/issues -f title=x', 'gh api repos/o/r/issues -f title=x'],
      ['gh api graphql -f query={viewer{login}}', 'gh api graphql -f query={viewer{login}}'], ['gh api graphql -F query=@m.graphql', 'gh api graphql -F query=@m.graphql'], ['gh api repos/o/r/issues --input b.json', 'gh api repos/o/r/issues --input b.json'],
      ['echo hi | mail -s x a@b.c', 'mail -s x a@b.c'], ['echo hi | /usr/sbin/sendmail a@b.c', '/usr/sbin/sendmail a@b.c'], ['time /usr/bin/mail -s x a@b.c', 'time /usr/bin/mail -s x a@b.c'], ['nice -n 5 mail a@b.c', 'nice -n 5 mail a@b.c'],
      ['curl -X POST https://hooks.slack.com/services/x -d @m.json', 'curl -X POST https://hooks.slack.com/services/x -d @m.json'], ['curl -sd @m.json https://hooks.slack.com/services/x', 'curl -sd @m.json https://hooks.slack.com/services/x'], ['curl -d @m.json $HOOK', 'curl -d @m.json $HOOK'],
      ["wget --post-data='text=hello world' https://example.com/x", "wget --post-data='text=hello world' https://example.com/x"], ['curl -X POST https://api.example.com/v1/x', 'curl -X POST https://api.example.com/v1/x'], ['curl https://api.telegram.org/bot1:x/sendMessage?chat_id=1', 'curl https://api.telegram.org/bot1:x/sendMessage?chat_id=1'],
      [`osascript -e 'tell application "Messages" to send "hi" to buddy "x"'`, `osascript -e 'tell application "Messages" to send "hi" to buddy "x"'`], [`osascript -l JavaScript -e 'Application("Mail").outgoingMessages'`, `osascript -l JavaScript -e 'Application("Mail").outgoingMessages'`], ["osascript <<'E'\ntell app \"Messages\" to send \"hi\"\nE", "osascript <<'E'"],
    ]
    for (const [c, t] of cases) expect(ko(projEdit, c), c).toBe(`${t} 실행`)
  })
  it('셸이 펼치는 글자가 든 push · GIT_* 대입 · 프록시 대입은 읽지 못한 것이다. 지우기가 보이면 문장이다', () => {
    for (const c of ['git push origin {x,y}', 'git push origin HEAD~1:x', 'git push origin x[1]', 'GIT_TRACE=1 git push origin x', 'env GIT_SSH_COMMAND=x git push origin x', 'https_proxy=http://p:1 curl https://example.com']) onePress(projEdit, c)
    expect(ko(projEdit, 'GIT_DIR=/tmp/x git reset --hard')).toBe('GIT_DIR=/tmp/x git reset --hard 실행')
  })
  it('바깥 카드의 인터프리터 한 줄 · 표준 입력 글, curl 설정 · 프록시, gh pr edit · repo sync --force · pr merge -d, glab 의견 · 만들기', () => {
    const outside = (c: string) => heavyOf({ tool: 'Bash', summary: c, does: 'outside', cmd: c })?.ko
    // 인터프리터의 글은 읽지 못한 것이다: 외부 카드에서 한 번 누르고, 크리티컬하지 않은 외부 카드여도 사용자만 답한다
    for (const c of [`python3 -c 'import smtplib'`, `node -e 'fetch(1)'`, 'python3 -m smtpd', "python3 - <<'E'\nimport smtplib\nE"]) {
      expect(outside(c), c).toBeUndefined()
      // 앱을 다시 켤 때도 카드를 만들 때와 같은 꼴이 된다 (두 번 켜도 그대로)
      const kept = (cmd: string) => { const ask: Ask = { kind: 'ask', at: '', id: 'a', tool: 'Bash', summary: 'x…', does: 'outside', once: true, critical: 'none' }; for (let n = 0; n < 2; n++) heavyRestored(ask, { key: `outside:${cmd}` }); return ask }
      expect(kept(c), c).toMatchObject({ does: 'run', once: true, critical: 'outside' })
      expect(kept(c)).not.toHaveProperty('heavy')
      expect(criticalOf(kept(c), { rid: '_app' })?.ko, c).toBe('읽지 못한 명령')
      expect(criticalOf(kept('cat ../a > /tmp/b'), { rid: '_app' })).toBeUndefined()
    }
    expect(outside('python3 scripts/fetch.py')).toBeUndefined()
    expect(heavyOf({ tool: 'Bash', summary: 'x', does: 'run', cmd: `python3 -c 'print(1)'` })).toBeUndefined()
    for (const c of ['curl -K cfg https://example.com', 'curl --config cfg https://example.com', 'curl -x http://p:1 https://example.com', 'curl --resolve a:443:1.2.3.4 https://a', 'curl --connect-to a:443:b:443 https://a',
      'gh pr edit 5 --body x', 'gh repo sync o/fork --force', 'gh pr merge 5 --squash -d', 'gh pr merge 5 --delete-branch', 'glab issue create -t x', 'glab mr note 3 -m hi', 'glab mr create -t x', 'twine upload dist/x.whl']) expect(ko(projEdit, c), c).toBe(`${c} 실행`)
  })
  it('줄 잇기 · 변수인 하위 명령 · 줄 어디든 GIT_ · 프록시 대입 · 깊은 감싸기 · 모르는 앞말 · 앱에 답 보내기 (12/9 넷째 검토)', () => {
    expect(ko(projEdit, 'git push \\\n--force origin x')).toBe('git push --force origin x 실행')
    expect(ko(projEdit, 'npm \\\npublish')).toBe('npm publish 실행')
    for (const c of ["glab $'issue' create", 'npm ${P}']) onePress(projEdit, c)
    for (const c of ['gh $A create -t x', 'export GIT_SSH_COMMAND=x; git push origin x', 'export ALL_PROXY=http://p:1; curl -d @a http://localhost:1/x']) onePress(projEdit, c)
    for (const c of ['curl -sx http://p:1 -d @a http://localhost:1/x', 'gh pr merge 5 -sd', 'gh pr merge 5 --delete-branch=true', 'gh repo create x --public=1', 'gh repo edit --visibility=PUBLIC', 'gh workflow run x.yml',
      'curl -X POST http://localhost:5173/api/agent-chats/a/answer -d x', 'curl -d x http://127.0.0.1:8787/api/agent-central/x', 'script -q /dev/null git push -f origin x', 'flock /tmp/l npm publish', 'arch -arm64 git push -f origin x', 'busybox rm -rf notes',
      'sudo sudo sudo sudo sudo sudo sudo sudo sudo sudo mail a@b.c', 'python3 -m twine upload dist/x.whl', 'swaks --to a@b.c', 'aws s3 rm s3://b/k', "git push --receive-pack='x' origin x"]) expect(ko(projEdit, c), c).toBe(`${c.replace(/\s+/g, ' ')} 실행`)
    const deep = (c: string, n: number): string => (n ? deep(`sh -c ${JSON.stringify(c)}`, n - 1) : c)
    expect(ko(projEdit, deep('git push --force origin x', 4))).toBe('git push --force origin x 실행')
    for (const n of [5, 6]) expect(ko(projEdit, deep('git push --force origin x', n)), String(n)).toContain('git push --force origin x') // 네 겹을 넘으면 남은 글 그대로가 대상이다
    expect(heavyOf({ tool: 'Bash', summary: 'x', does: 'outside', cmd: `${'sudo '.repeat(3000)}ls` })).toBeUndefined() // 길게 이은 앞말에도 멈추지 않는다
    expect(heavyOf({ tool: 'Bash', summary: 'x', cmd: `python3 -c 'import smtplib'` })?.ko).toBe(`python3 -c 'import smtplib' 실행`)
    expect(heavyOf({ tool: 'Bash', summary: 'x', does: 'outside', cmd: 'gh pr merge 5 --delete-branch=false' })).toBeUndefined()
  })
  it('다른 MCP 서버의 보내는 · 지우는 도구 (낙타 꼴 · 하이픈 · 예약 보내기 · 의견 · 이슈 만들기 · 휴지통 포함). 대상은 서버 이름까지 든 도구 이름. 일정 만들기는 가볍다', () => {
    for (const t of ['mcp__slack__slack_send_message', 'mcp__x__sendMessage', 'mcp__x__send-message', 'mcp__slack__slack_schedule_message', 'mcp__gmail__reply', 'mcp__x__forward', 'mcp__gh__add_comment', 'mcp__gh__create_issue', 'mcp__x__addComment', 'mcp__linear__create-issue', 'mcp__gh__create_gist', 'mcp__gh__create_release', 'mcp__gh__submit_review', 'mcp__cal__respond_to_event', 'mcp__send_message__run', 'mcp__gmail__trash_message', 'mcp__x__delete_draft', 'mcp__x__deleteDraft', 'mcp__drive__trash-file', 'mcp__notion__notion-delete-pages']) expect(heavyOf({ tool: t, summary: 'x' }), t).toBeDefined()
    expect(heavyOf({ tool: 'mcp__slack__slack_send_message', summary: 'x' })).toEqual({ ko: 'mcp__slack__slack_send_message 호출', en: 'calling mcp__slack__slack_send_message' })
    for (const t of ['mcp__cal__create_event', 'mcp__gmail__untrash_message', 'mcp__slack__slack_read_channel', 'mcp__gh__list_comments_x', 'chat_send', 'app_submit']) expect(heavyOf({ tool: t, summary: 'x' }), t).toBeUndefined()
  })
})

describe('가벼운 것', () => {
  // 카드가 있고 무거운 대상이 없다 (카드가 없으면 이 시험이 아무것도 보지 않는다)
  const light = (ctx: PolicyCtx, c: string) => { const h = card(ctx, c); expect(h, `${c}: ${JSON.stringify(h)}`).toBeUndefined() }
  it('내 저장소 push · PR 열기 · 읽는 gh · 내려받기 · 받기만 하는 웹 호출 · 이 컴퓨터로 보내기', () => {
    for (const c of ['git push origin claude/x', 'git push -u origin claude/x', 'git push origin HEAD:refs/heads/x', 'gh pr create -t x -b y', 'gh pr create -b "see gh issue create"', 'gh pr merge 5 --squash', 'gh issue list', 'gh issue view 3', 'gh api repos/o/r/pulls', 'gh api -X GET repos/o/r/pulls',
      'curl -L https://example.com/a.tgz -o a.tgz', 'curl https://api.telegram.org/bot1:x/getUpdates', 'curl https://hooks.slack.com/services/x', 'curl -X POST http://localhost:5173/api/x -d @m.json', 'pnpm publish:docs', 'pnpm install', 'ssh host ls', 'bash scripts/x.sh']) light(projEdit, c)
  })
  it('읽기 · 편집 카드는 글로 무겁게 보지 않는다 (찾는 글 · 커밋 글 · 히어독)', () => {
    // 읽기를 묻게 둔 대화: 카드가 생긴다
    for (const ctx of [{ ...projEdit, mode: 'ask', auto: () => ({ read: false, run: false, web: false }) } as PolicyCtx]) {
      for (const c of ['grep -rn "npm publish" .', 'git commit -m "docs: git push --force is bad"', "cat > README.md <<'E'\nnpm publish\ngit push --force\nE"]) light(ctx, c)
    }
    expect(heavyOf({ tool: 'Edit', summary: '.agents/rules/working.md', does: 'edit' })).toBeUndefined()
  })
  it('방금 쓴 임시 파일을 치우는 rm 은 판정이 실행으로 보아 무겁지 않다', () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-heavy-tmp-')))
    try {
      const ctx: PolicyCtx = { ...projEdit, repo: dir }
      const c = `cd ${dir}; cat > t.py <<'E'\nprint(1)\nE\npython3 t.py; rm t.py`
      expect(judge(ctx, 'Bash', { command: c })).toMatchObject({ kind: 'ask', does: 'run' })
      expect(card(ctx, c)).toBeUndefined()
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })
  it('계획 카드는 무겁지 않다', () => expect(heavyOf({ tool: 'Bash', summary: 'rm x', does: 'delete', plan: 'p' })).toBeUndefined())
})

describe('무거운 대상이 붙는 줄은 이미 묻는 카드다 (묻기 · 막기는 판정 그대로)', () => {
  const cmds = ['rm notes/a.md', 'git reset --hard', 'gh issue create -t x -b y', 'npm publish', 'echo hi | mail -s x a@b.c', 'git push --force origin x', 'curl -X POST https://hooks.slack.com/services/x -d @m.json']
  it('네 대화 종류에서: 묻지 않으면 막는다. 지우기 · 보내기 카드는 「늘」이 없다', () => {
    for (const ctx of [appAuto, appAsk, projEdit, projAuto]) {
      for (const c of cmds) {
        const v = judge(ctx, 'Bash', { command: c })
        if (v.kind !== 'ask') { expect(v.kind, `${ctx.mode} ${c}`).toBe('deny'); continue }
        const h = card(ctx, c)
        expect(h !== 'no-card' && h !== undefined, `${ctx.rid} ${ctx.mode} ${c}`).toBe(true)
        if (v.does === 'delete' || v.does === 'outside') expect(v.once, c).toBe(true)
      }
    }
  })
})

describe('답하기: 문장을 친 때만 허락하고, 친 문장을 카드에 남긴다', () => {
  const dirs: string[] = []
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
  it('중앙 · 빈 답 · 틀린 문장은 거절하고, 맞는 문장(한국어 · 영어)이면 한 번 허락한다. 거절은 그대로다. 가벼운 카드는 한 번 누른다', async () => {
    const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
      yield { type: 'session', id: 's' }
      const cmd = /<<cmd:(.+?)>>/.exec(input.prompt)?.[1]
      if (cmd) {
        const d = await input.canUseTool(cmd.startsWith('mcp__') ? cmd : 'Bash', cmd.startsWith('mcp__') ? { text: 'hi' } : { command: cmd })
        yield { type: 'text', text: d.allow ? 'ran' : 'declined' }
      } else yield { type: 'text', text: '받음' }
      yield { type: 'result', ok: true }
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-heavy-chats-'))
    dirs.push(dir)
    const chats = new CentralChats({ dir, runner: fake, limit: 8, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(dir, 'wt')), settings: () => DEFAULT_AGENT_SETTINGS })
    chats.wakeMs = 60_000
    chats.memory = async () => ({ free: 0.9, total: 32 * 1024 ** 3 })
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    const status = (f: () => unknown) => { try { f(); return 200 } catch (e) { return (e as { status?: number }).status ?? -1 } }
    const askOf = (id: string) => chats.get(id).items.find((i): i is Ask => i.kind === 'ask')!

    const kid = await chats.openKid({ role: 'app', title: '지우기', task: '<<cmd:rm notes/a.md>>' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    const first = askOf(kid.id)
    expect(first).toMatchObject({ does: 'delete', once: true, heavy: { ko: 'notes/a.md 삭제', en: 'deleting notes/a.md' } })
    expect(heavySentence(first.heavy!, 'ko')).toBe('사용자는 notes/a.md 삭제를 허용합니다')
    expect(status(() => chats.answer(kid.id, first.id, 'allow'))).toBe(400)
    expect(status(() => chats.answer(kid.id, first.id, 'allow', { typed: '사용자는 notes/b.md 삭제를 허용합니다' }))).toBe(400)
    expect(chats.get(kid.id).state).toBe('waiting')
    // 「늘」로 와도 한 번 허락이다. 빈칸 · 끝 마침표는 고른다
    chats.answer(kid.id, first.id, 'always', { typed: '  사용자는  notes/a.md 삭제를 허용합니다.' })
    await vi.waitFor(() => expect(chats.get(kid.id).items).toContainEqual(expect.objectContaining({ kind: 'text', text: 'ran' })))
    expect(askOf(kid.id)).toMatchObject({ answer: 'allow', typed: '사용자는 notes/a.md 삭제를 허용합니다' })

    // 중앙: 크리티컬 목록으로는 막히지 않는 카드(메일 · 보내는 MCP 도구)도 무거우면 409. HEAVY_WHY 가 유일한 막이다(criticalCard 는 undefined)
    for (const cmd of ['echo hi | mail -s x a@b.c', 'mcp__x__send_message']) {
      const k = await chats.openKid({ role: 'app', title: '보내기', task: `<<cmd:${cmd}>>` })
      await vi.waitFor(() => expect(chats.get(k.id).state).toBe('waiting'))
      const a = askOf(k.id)
      expect(a.heavy, cmd).toBeTruthy()
      expect(criticalCard(a, '_app'), cmd).toBeUndefined()
      expect(chats.centralState().kids.find((x) => x.id === k.id)!.ask!.critical, cmd).toBe('되돌릴 수 없는 일')
      expect(status(() => chats.answerKid({ id: k.id, ask: a.id, answer: 'allow' })), cmd).toBe(409)
      expect(status(() => chats.answerKid({ id: k.id, ask: a.id, answer: 'deny' })), cmd).toBe(409)
      chats.answer(k.id, a.id, 'deny')
      await vi.waitFor(() => expect(chats.get(k.id).items).toContainEqual(expect.objectContaining({ kind: 'text', text: 'declined' })))
    }

    const en = await chats.openKid({ role: 'app', title: '공개 게시', task: '<<cmd:gh issue create -t x -b y>>' })
    await vi.waitFor(() => expect(chats.get(en.id).state).toBe('waiting'))
    chats.answer(en.id, askOf(en.id).id, 'allow', { typed: 'The user allows running gh issue create -t x -b y' })
    await vi.waitFor(() => expect(chats.get(en.id).items).toContainEqual(expect.objectContaining({ kind: 'text', text: 'ran' })))
    expect(askOf(en.id)).toMatchObject({ typed: 'The user allows running gh issue create -t x -b y' })

    const no = await chats.openKid({ role: 'app', title: '거절', task: '<<cmd:npm publish>>' })
    await vi.waitFor(() => expect(chats.get(no.id).state).toBe('waiting'))
    chats.answer(no.id, askOf(no.id).id, 'deny', { note: '올리지 마' })
    await vi.waitFor(() => expect(chats.get(no.id).items).toContainEqual(expect.objectContaining({ kind: 'text', text: 'declined' })))
    expect(askOf(no.id)).not.toHaveProperty('typed')

    const lightKid = await chats.openKid({ role: 'app', title: '내려받기', task: '<<cmd:curl -L https://example.com/a.tgz -o a.tgz>>' })
    await vi.waitFor(() => expect(chats.get(lightKid.id).state).toBe('waiting'))
    expect(askOf(lightKid.id)).not.toHaveProperty('heavy')
    chats.answer(lightKid.id, askOf(lightKid.id).id, 'allow')
    await vi.waitFor(() => expect(chats.get(lightKid.id).items).toContainEqual(expect.objectContaining({ kind: 'text', text: 'ran' })))
    chats.stopAll()
  })
})

describe('다시 켠 뒤 남은 무거운 카드 (answerRestored · keepAsks)', () => {
  /** 'go'면 rm 하나를 묻는다. 다시 켜졌다는 글에도 같은 rm 을 다시 묻는다 (허락이면 preAllowed 로 지나가야 한다) */
  const runner = async function* (input: RunInput): AsyncIterable<RunEvent> {
    yield { type: 'session', id: 's1' }
    if (input.prompt.startsWith('go') || input.prompt.includes('restarted') || input.prompt.includes('declined')) {
      const d = await input.canUseTool('Bash', { command: input.prompt.startsWith('go:') ? input.prompt.slice(3) : 'rm notes/a.md' })
      if (input.signal.aborted) return
      yield { type: 'text', text: d.allow ? 'ran' : 'declined' }
    }
    yield { type: 'result', ok: true }
  }
  const open = (dir: string, r: string) => new AgentChats({ dir, runner, limit: 2, project: () => ({ repo: r, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
  /** rm 카드를 띄운 채 닫고, 저장된 대화를 고쳐(fix) 다시 연다 */
  async function reopen(fix?: (s: { items: Record<string, unknown>[]; askMeta: Record<string, { key: string }>; alwaysKeys?: unknown[] }) => void) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-heavy-restore-'))
    const r = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-heavy-repo-'))
    const g = (...a: string[]) => execFileSync('git', a, { cwd: r, stdio: 'ignore' })
    g('init', '-q'); g('config', 'user.email', 'a@b.c'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false')
    fs.writeFileSync(path.join(r, 'a.txt'), 'one\n'); g('add', '.'); g('commit', '-qm', 'first')
    const first = open(dir, r)
    const c = first.create({ rid: 'p', text: 'go' })
    await vi.waitFor(() => expect(first.get(c.id).state).toBe('waiting'))
    first.stopAll()
    await vi.waitFor(() => expect(first.get(c.id).state).not.toBe('waiting'))
    await new Promise((ok) => setTimeout(ok, 50))
    const file = path.join(dir, `${c.id}.json`)
    const stored = JSON.parse(fs.readFileSync(file, 'utf8'))
    fix?.(stored)
    fs.writeFileSync(file, JSON.stringify(stored))
    const ask = stored.items.find((i: { kind: string }) => i.kind === 'ask')
    const chats = open(dir, r)
    const shut = async () => {
      chats.stopAll()
      await vi.waitFor(() => expect(chats.work().chats).toEqual([]))
      await new Promise((ok) => setTimeout(ok, 50))
      fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(r, { recursive: true, force: true })
    }
    return { id: c.id, ask, chats, shut, r }
  }
  const status = (f: () => unknown) => { try { f(); return 200 } catch (e) { return (e as { status?: number }).status ?? -1 } }
  const SENTENCE = '사용자는 notes/a.md 삭제를 허용합니다'
  const texts = (chats: AgentChats, id: string) => chats.get(id).items.filter((i) => i.kind === 'text').map((i) => (i as { text: string }).text)

  it('문장 없이 · 틀린 문장이면 400, 이어 가지 못하면 답을 되돌리고, 맞는 문장이면 친 문장을 남기고 같은 호출 하나가 지나간다', async () => {
    const { id, ask, chats, shut } = await reopen()
    expect(ask).toMatchObject({ heavy: { ko: 'notes/a.md 삭제' } })
    expect(status(() => chats.answer(id, ask.id, 'allow'))).toBe(400)
    expect(status(() => chats.answer(id, ask.id, 'always', { typed: '사용자는 notes 삭제를 허용합니다' }))).toBe(400)
    const spy = vi.spyOn(chats as unknown as { send: () => unknown }, 'send').mockImplementationOnce(() => { throw new Error('busy') })
    expect(() => chats.answer(id, ask.id, 'allow', { typed: SENTENCE })).toThrow('busy')
    spy.mockRestore()
    const undone = chats.get(id).items.find((i) => i.kind === 'ask')!
    expect((undone as Ask).typed).toBeUndefined()
    expect((undone as Ask).answer).toBeUndefined()
    chats.answer(id, ask.id, 'always', { typed: SENTENCE })
    await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    expect(chats.get(id).items.filter((i) => i.kind === 'ask')).toHaveLength(1) // preAllowed: 같은 rm 은 다시 묻지 않는다
    expect(chats.get(id).items.find((i) => i.kind === 'ask')).toMatchObject({ answer: 'allow', typed: SENTENCE })
    expect(texts(chats, id)).toEqual(['ran'])
    await shut()
  })

  it('저장소의 훅을 켜는 카드는 앞서 저장된 허락으로 넘기지 않고 다시 묻는다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-hooks-card-')), files = { files: ['hooks.json'] }
    const asks: AgentRunner = async function* (input) { yield { type: 'session', id: 's1' }; await input.canUseTool(REPO_HOOKS[0], files); yield { type: 'result', ok: true } }
    const chats = new AgentChats({ dir, runner: asks, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    const c = chats.create({ rid: 'p', text: '하나' }), cards = () => chats.get(c.id).items.filter((i): i is Ask => i.kind === 'ask')
    await vi.waitFor(() => expect(cards()).toHaveLength(1))
    expect(cards()[0]).toMatchObject({ once: true })
    const stored = chats['chats'].get(c.id)!
    const { match, key } = stored.askMeta![cards()[0]!.id]!
    chats.answer(c.id, cards()[0]!.id, 'allow')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    stored.alwaysKeys = [{ key, label: key }] as typeof stored.alwaysKeys
    chats.send(c.id, { text: '둘' })
    stored.preAllowed = { match, key }
    await vi.waitFor(() => expect(cards()).toHaveLength(2))
    expect(stored.preAllowed).toBeUndefined()
    chats.stopAll()
    await vi.waitFor(() => expect(chats.work().chats).toEqual([]))
    await new Promise((ok) => setTimeout(ok, 50))
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('git이 추적하는 파일을 절대 경로로 지워도 문장이다. 친 문장 없이 남은 옛 허락(preAllowed)으로는 무거운 호출이 지나가지 않는다', async () => {
    const { id, chats, shut, r } = await reopen((s) => {
      const a = s.items.find((i) => i.kind === 'ask')!
      const meta = s.askMeta[a.id as string]! as unknown as { match: string; key: string }
      // 문장이 생기기 전에 허락해 둔 같은 호출 (옛 저장 꼴): 친 문장 표시가 없다
      ;(s as Record<string, unknown>).preAllowed = { match: meta.match, key: meta.key }
      a.answer = 'allow'
      delete s.askMeta[a.id as string]
    })
    chats.send(id, { text: 'go' })
    await vi.waitFor(() => expect(chats.get(id).state).toBe('waiting'))
    expect(chats.get(id).items.filter((i) => i.kind === 'ask')).toHaveLength(2)
    expect(chats.get(id).items.filter((i): i is Ask => i.kind === 'ask').at(-1)).toMatchObject({ heavy: { ko: 'notes/a.md 삭제' } })
    const c = chats.create({ rid: 'p', text: `go:rm ${r}/a.txt` })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('waiting'))
    const a = chats.get(c.id).items.find((i): i is Ask => i.kind === 'ask')!
    expect(a).toMatchObject({ does: 'delete', once: true, heavy: { ko: `${r}/a.txt 삭제` }, targets: [{ path: 'a.txt' }] })
    // 앱이 지울 것을 다 읽어 「삭제」 상자로 보인 카드는 「n개 삭제」 버튼 한 번으로 허락한다 (12/25). 「늘」은 여전히 문장이 있어야
    expect(status(() => chats.answer(c.id, a.id, 'always'))).toBe(400)
    chats.answer(c.id, a.id, 'allow')
    await vi.waitFor(() => expect(texts(chats, c.id)).toEqual(['ran']))
    expect(chats.get(c.id).items.find((i): i is Ask => i.kind === 'ask')).toMatchObject({ answer: 'allow' })
    // 버튼을 누르기 전에 지울 것이 바뀌면 하지 않는다 (12/25 검토 6)
    fs.writeFileSync(path.join(r, 'b.txt'), 'two\n')
    const c2 = chats.create({ rid: 'p', text: `go:rm ${r}/b.txt` })
    await vi.waitFor(() => expect(chats.get(c2.id).state).toBe('waiting'))
    const a2 = chats.get(c2.id).items.find((i): i is Ask => i.kind === 'ask')!
    expect(a2.targets).toEqual([{ path: 'b.txt' }])
    fs.rmSync(path.join(r, 'b.txt'))
    chats.answer(c2.id, a2.id, 'allow')
    await vi.waitFor(() => expect(texts(chats, c2.id)).toEqual(['declined']))
    expect(chats.get(c2.id).items.find((i): i is Ask => i.kind === 'ask')).toMatchObject({ answer: 'deny', note: expect.stringContaining('바뀌어') })
    await shut()
  })

  it('읽지 못한 실행은 옛 「늘」로 지나가지 않고, 카드에서 「늘」로 답해도 기억하지 않는다 (명세 132)', async () => {
    const { chats, shut } = await reopen()
    const c = chats.create({ rid: 'p', text: 'go:make test | bash' })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('waiting'))
    const stored = (Reflect.get(chats, 'chats') as Map<string, { askMeta: Record<string, { key: string }>; alwaysKeys?: { key: string; label: string }[] }>).get(c.id)!
    const first = chats.get(c.id).items.find((i): i is Ask => i.kind === 'ask')!
    expect(first).toMatchObject({ does: 'run', once: true, critical: 'outside' })
    expect(first.heavy).toBeUndefined()
    const key = stored.askMeta[first.id]!.key
    expect(key).toMatch(/^run:/)
    chats.answer(c.id, first.id, 'always')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(stored.alwaysKeys).toBeUndefined()
    // 다 읽은 실행에서 얻은 옛 「늘」이 있어도 묻는다
    stored.alwaysKeys = [{ key, label: 'old' }]
    chats.send(c.id, { text: 'go:make test | bash' })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('waiting'))
    await shut()
  })

  it('heavy 가 저장되지 않은 옛 카드도 다시 열 때 대상을 다시 구해 문장을 받는다. 옛 「늘」 열쇠로도 무거운 일은 묻는다', async () => {
    const { id, ask, chats, shut } = await reopen((s) => {
      const a = s.items.find((i) => i.kind === 'ask')!
      delete a.heavy
      s.alwaysKeys = [{ key: s.askMeta[a.id as string]!.key, label: 'old' }]
    })
    expect(ask).not.toHaveProperty('heavy')
    expect(chats.get(id).items.find((i) => i.kind === 'ask')).toMatchObject({ heavy: { ko: 'notes/a.md 삭제', en: 'deleting notes/a.md' } })
    expect(status(() => chats.answer(id, ask.id, 'allow'))).toBe(400)
    chats.answer(id, ask.id, 'deny')
    // 거절 뒤 에이전트가 같은 rm 을 다시 물으면: 옛 「늘」 열쇠가 있어도 새 무거운 카드가 뜬다
    await vi.waitFor(() => expect(chats.get(id).state).toBe('waiting'))
    const asks = chats.get(id).items.filter((i): i is Ask => i.kind === 'ask')
    expect(asks).toHaveLength(2)
    expect(asks[1]).toMatchObject({ heavy: { ko: 'notes/a.md 삭제' } })
    await shut()
  })
})

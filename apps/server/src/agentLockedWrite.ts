// 격리가 없는 대화의 명령이 잠긴 지침(guideLocks.ts)을 쓰는지 본다. 판정(agentPolicy.ts)의 한 조각이다: 거절만 더하고, 허락은 내지 않는다
import fs from 'node:fs'
import path from 'node:path'
import { expandWords, heredocBodiesRemoved, neverBypassBoxed, shellRedirects, shellSegments, shellWords } from '@rw/core'
import { realPlace } from './agentPlaces.js'
import { shutAt } from './agentResearchWrite.js'
import { isInside } from './fsutil.js'
import { lockedDenied, lockedGuides } from './guideLocks.js'

const LOCKED = 'workbench/locked'
const quoted = (w: string) => (/^[\w./:@%+~*?[\]=,-]+$/.test(w) ? w : `'${w.replace(/'/g, `'\\''`)}'`)
/** 줄의 조각들을 셸이 읽은 낱말로 다시 적는다 (받는 곳은 끝에). 펼쳐 만드는 낱말은 more로 따로 */
const read = (cmd: string) => shellSegments(cmd).map((seg) => {
  const { out, rest } = shellRedirects(seg), all = shellWords(rest)
  const line = (w: string[], to: string[]): string[] => [...w.map(quoted), ...to.map((x) => `> ${quoted(x)}`)]
  return { words: all, line: line(all, out), more: line(expandWords(all), expandWords(out)) }
})
/**
 * 격리가 없는 대화의 명령이 잠긴 지침을 쓰는가: 쓰면 거절 (명세 126 C6). 흔한 꼴만 막는다. 확실히 막는 것은 격리다 (agentSandbox.ts).
 * 쓰는 줄을 새로 읽지 않는다. 지켜 온 자리(workbench/)에 쓰는 줄을 알아보는 판정(neverBypassBoxed)에, 잠긴 파일을 가리키는 낱말만 그 자리로 바꿔 넘긴다.
 * 폴더째 가리키는 낱말은 지우거나 옮기거나 권한을 바꿀 때만 본다: 그 폴더에 새 규칙을 만드는 것은 막지 않는다
 */
export function lockedWrite(repo: string, cmd0: string): ReturnType<typeof lockedDenied> | undefined {
  const locked = lockedGuides(repo)
  if (!locked.length) return undefined
  let hit: string | undefined
  let cmd = heredocBodiesRemoved(cmd0).replace(/\$(?:PWD\b|\{PWD\})/g, '.')
  // 빈칸이 든 절대 경로는 낱말로 나누기 전에 본다
  for (const f of locked) if (cmd.includes(f)) { hit ??= f; cmd = cmd.split(f).join(LOCKED) }
  const segs = read(cmd)
  // 셸이 지금 어느 폴더에 있는지는 모른다: 저장소와 이 줄이 옮겨 가는 폴더에서 푼다. 맨 이름은 잠긴 파일의 폴더에서도.
  // `cd 폴더 && …` 하나로 이어진 줄은 그 폴더에서만 푼다 (임시 폴더의 사본을 고치는 줄이 막히지 않게)
  const to = segs.flatMap(({ words: w }) => (/^[({]*(?:cd|pushd)$/.test(w[0] ?? '') ? [w.slice(1).find((x) => !x.startsWith('-')) ?? ''] : [])).slice(0, 8)
  // 셸이 이미 다른 폴더에 가 있을 수 있어, 저장소에서 풀어 실제로 있는 폴더일 때만 그렇게 본다
  const sure = to.length === 1 && !to[0]!.includes('..') && /^\s*cd\s/.test(cmd) && !/;|\|\||\n|\bpushd\b|&&[^]*\bcd\s/.test(cmd) && fs.existsSync(path.resolve(repo, to[0]!))
  let here = repo
  const moved = to.flatMap((d) => { here = path.resolve(here, d); return [path.resolve(repo, d), here] })
  const dirs = sure ? moved : [...new Set([repo, ...moved])]
  const near = sure ? dirs : [...new Set([...dirs, ...locked.map((f) => path.dirname(f))])], seen = new Map<string, [exact?: string, holds?: string]>()
  const find = (word: string): [exact?: string, holds?: string] => {
    const had = seen.get(word); if (had) return had
    const at = [...new Set((/[/*?[]/.test(word) ? dirs : near).map((d) => path.resolve(d, word)).flatMap((p) => [p, seen.size < 2000 ? realPlace(p) ?? p : p]))]
    const under = (f: string) => (word.match(/\*/g)?.length ?? 0) > 4 || shutAt(at, f), all = locked.filter(under)
    // 규칙 폴더를 읽지 못하면 그 폴더가 통째로 잠겨 있다: 그 안도 본다
    const got: [exact?: string, holds?: string] = [locked.find((f) => at.some((p) => p !== f && isInside(f, p))) ?? all.find((f) => !under(path.dirname(f))), all[0]]
    seen.set(word, got); return got
  }
  const mask = (text: string) => text.replace(/[^\s'"`;&|<>(){}=,]+/g, (word, i: number) => {
    if (word.endsWith(LOCKED)) return word
    const [exact, holds] = find(word), before = exact || !holds ? '' : text.slice(Math.max(0, i - 500), i).match(/[^;&|\n]*$/)![0]
    // find가 이름 하나로 고르고 그 이름이 잠긴 파일과 그 위 폴더에 맞지 않으면 지나간다 (`find . -name "*.pyc" -delete`)
    const after = before ? text.slice(i + word.length).match(/^[^;&|\n]*/)![0] : '', name = after.match(/^\s+(?:-type\s+[fd]\s+)?-i?name\s+(["']?)([\w.*-]+)\1(?=\s)/)?.[2]
    const other = !!name && /^\s*find\s*$/.test(before) && !/[!,$`]|\s-(?:o|or|not)\b/.test(after) && !locked.some((l) => path.relative(repo, l).split(path.sep).some((n) => shutAt([`/${name}`], `/${n}`)))
    const f = exact ?? ((/\b(rm|find|chmod|chown)\b/.test(before) && !other) || (/\bmv\b/.test(before) && /^['"]?[ \t]+[^\s;&|]/.test(text.slice(i + word.length, i + word.length + 50))) ? holds : undefined)
    if (f) hit ??= f
    return f ? `${text[i - 1] === '=' ? './' : ''}${LOCKED}` : word.replace(/workbench/gi, 'w')
  })
  // 빈칸이 든 이름은 낱말 하나로 먼저 본다
  const line = (w: string[]) => mask(w.map((x) => { const f = /^'.*\s/.test(x) ? find(x.slice(1, -1))[0] : undefined; if (f) hit ??= f; return f ? LOCKED : x }).join(' '))
  const raw = mask(cmd)
  // 앞에서 다른 까닭으로 멈춘 줄도 조각마다 다시 본다
  const all = new Set([raw, ...shellSegments(raw), ...segs.flatMap((s) => [line(s.line), line(s.more)])])
  return hit && [...all].some((c) => neverBypassBoxed(c) === 'workbench-write') ? lockedDenied(repo, hit) : undefined
}

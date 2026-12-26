// 격리가 없는 대화의 명령이 잠긴 지침(guideLocks.ts)을 쓰는지 본다. 판정(agentPolicy.ts)의 한 조각이다: 거절만 더하고, 허락은 내지 않는다
import fs from 'node:fs'
import path from 'node:path'
import { heredocBodiesRemoved, neverBypassBoxed, shellSegments } from '@rw/core'
import { realPlace } from './agentPlaces.js'
import { shutAt } from './agentResearchWrite.js'
import { lockedDenied, lockedGuides } from './guideLocks.js'

const LOCKED = 'workbench/locked'
/**
 * 격리가 없는 대화의 명령이 잠긴 지침을 쓰는가: 쓰면 거절 (명세 126 C6). 격리가 걸린 대화의 벽은 OS 격리다 (agentSandbox.ts).
 * 쓰는 줄을 새로 읽지 않는다. 지켜 온 자리(workbench/)에 쓰는 줄을 알아보는 판정(neverBypassBoxed)에, 잠긴 파일을 가리키는 낱말만 그 자리로 바꿔 넘긴다.
 * 폴더째 가리키는 낱말은 지우거나 옮길 때만 본다: 그 폴더에 새 규칙을 만드는 것은 막지 않는다
 */
export function lockedWrite(repo: string, cmd0: string): ReturnType<typeof lockedDenied> | undefined {
  const locked = lockedGuides(repo)
  if (!locked.length) return undefined
  let hit: string | undefined
  let cmd = heredocBodiesRemoved(cmd0).replace(/\$(?:PWD\b|\{PWD\})/g, '.')
  // 빈칸이 든 절대 경로는 낱말로 나누기 전에 본다
  for (const f of locked) if (cmd.includes(f)) { hit ??= f; cmd = cmd.split(f).join(LOCKED) }
  // 셸이 지금 어느 폴더에 있는지는 모른다: 저장소와 이 줄이 옮겨 가는 폴더에서 푼다. 맨 이름은 잠긴 파일의 폴더에서도.
  // `cd 폴더 && …` 하나로 이어진 줄은 그 폴더에서만 푼다 (임시 폴더의 사본을 고치는 줄이 막히지 않게)
  const cds = [...cmd.matchAll(/\bcd\s+(?:"([^"]*)"|'([^']*)'|([^\s;&|)]+))/g)].map((m) => path.resolve(repo, m[1] ?? m[2] ?? m[3] ?? ''))
  // 셸이 이미 다른 폴더에 가 있을 수 있어, 저장소에서 풀어 실제로 있는 폴더일 때만 그렇게 본다
  const sure = cds.length === 1 && !/\bcd\s+[^;&|]*\.\./.test(cmd) && fs.existsSync(cds[0]!) && /^\s*cd\s+(?:"[^"]*"|'[^']*'|[^\s;&|]+)\s*&&/.test(cmd) && !/;|\|\||\n/.test(cmd)
  const dirs = sure ? cds : [repo, ...cds.slice(0, 8)]
  const near = sure ? dirs : [...new Set([...dirs, ...locked.map((f) => path.dirname(f))])], seen = new Map<string, [exact?: string, holds?: string]>()
  const find = (word: string): [exact?: string, holds?: string] => {
    const had = seen.get(word); if (had) return had
    const at = [...new Set((/[/*?[]/.test(word) ? dirs : near).map((d) => path.resolve(d, word)).flatMap((p) => [p, seen.size < 2000 ? realPlace(p) ?? p : p]))]
    const under = (f: string) => ((word.match(/\*/g)?.length ?? 0) > 4 ? true : shutAt(at, f)), all = locked.filter(under)
    const got: [exact?: string, holds?: string] = [all.find((f) => !under(path.dirname(f))), all[0]]
    seen.set(word, got); return got
  }
  cmd = cmd.replace(/[^\s'"`;&|<>(){}=,]+/g, (word, i: number) => {
    if (word === LOCKED) return word
    const [exact, holds] = find(word), before = exact || !holds ? '' : cmd.slice(Math.max(0, i - 500), i).match(/[^;&|\n]*$/)![0]
    // find가 이름 하나로 고르고 그 이름이 잠긴 파일과 그 위 폴더에 맞지 않으면 지나간다 (`find . -name "*.pyc" -delete`)
    const after = before ? cmd.slice(i + word.length).match(/^[^;&|\n]*/)![0] : '', name = after.match(/^\s+(?:-type\s+[fd]\s+)?-i?name\s+(["']?)([\w.*-]+)\1(?=\s)/)?.[2]
    const other = !!name && /^\s*find\s*$/.test(before) && !/[!,$`]|\s-(?:o|or|not)\b/.test(after) && !locked.some((l) => path.relative(repo, l).split(path.sep).some((n) => shutAt([`/${name}`], `/${n}`)))
    const f = exact ?? ((/\b(rm|find)\b/.test(before) && !other) || (/\bmv\b/.test(before) && /^['"]?[ \t]+[^\s;&|]/.test(cmd.slice(i + word.length, i + word.length + 50))) ? holds : undefined)
    if (f) hit ??= f
    return f ? LOCKED : word.replace(/workbench/gi, 'w')
  })
  // 앞에서 다른 까닭으로 멈춘 줄도 조각마다 다시 본다
  return hit && [cmd, ...shellSegments(cmd)].some((c) => neverBypassBoxed(c) === 'workbench-write') ? lockedDenied(repo, hit) : undefined
}

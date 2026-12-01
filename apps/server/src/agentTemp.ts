/**
 * 글자로 임시 폴더라고 본 경로가 실제로도 임시 폴더 안인가 (12/1 중앙 판정 점검).
 * 판정(core)은 /tmp/… 로 시작하면 임시 폴더로 봤다: /tmp 안의 링크를 거치면(rm -rf /tmp/link/… · echo x > /tmp/link/a) 임시 폴더 일로 보이는 줄이 밖을 지우고 쓴다.
 * core 는 파일을 읽지 않으므로 서버가 판정 한 번을 withRealPlaces 로 감싸 링크를 따라간 답을 준다 (agentPolicy.ts 의 judge).
 * 이 답으로 더 가벼워지는 판정은 없다: 「임시 폴더가 아니다」가 나온 판정은 글자만 본 판정(전과 같은 것)과 견주어 무거운 쪽을 쓴다
 * (읽기 전용 대화는 폴더 안 지우기를 막고 폴더 밖 일은 묻는다: 임시 폴더가 「밖」이 되면서 막기가 묻기로 바뀌지 않게).
 * 판정한 뒤 명령이 돌기 전에 생긴 링크, 같은 줄이 만드는 링크는 여기서 보지 못한다 (같은 줄의 ln 은 core 가 따로 막는다. 나머지는 OS 격리의 몫).
 */
import fs from 'node:fs'
import { tempShape, withRealTemp } from '@rw/core'
import { realPlace } from './agentPlaces.js'

/** 실제 자리가 임시 폴더(나 그 뿌리)인가: 맥의 /tmp 는 /private/tmp 의 링크라 뿌리 자체도 받는다 */
const realTempDir = (at: string) => /^(\/private)?\/tmp$|^(\/private)?\/var\/folders\/[^/]+\/[^/]+\/T$/.test(at) || tempShape(at)
/** 셸이 펼치는 글자가 든 마디 (무늬 · 남은 중괄호 · zsh 의 꼬리표) */
const WILD = /[*?[\]{}()^#~]/
/** 무늬가 든 경로 하나에서 따라가 볼 자리 수의 한도: 넘으면 밖으로 본다 */
const PLACES_MAX = 300

/**
 * * 와 ? 만 든 무늬면 이름이 맞는지 보는 함수, 다른 꼴이면 null (모든 이름에 맞을 수 있다고 본다).
 * 정규식(.*)으로 바꾸지 않는다 (독립 검토: 별이 여럿이고 긴 이름이 맞지 않으면 되짚기로 시간이 기하급수로 늘어, 판정이 도는 서버가 멈췄다).
 * 별 하나의 자리만 기억하며 한 번 훑는다: 걸리는 시간은 많아야 무늬 길이 × 이름 길이다
 */
export function simpleGlob(seg: string): ((name: string) => boolean) | null {
  if (!/^[\w.,@%+=:*?-]+$/.test(seg)) return null
  return (name) => {
    let p = 0, n = 0, star = -1, mark = 0
    while (n < name.length) {
      if (seg[p] === '*') { star = p++; mark = n }
      else if (p < seg.length && (seg[p] === '?' || seg[p] === name[n])) { p++; n++ }
      else if (star >= 0) { p = star + 1; n = ++mark }
      else return false
    }
    while (seg[p] === '*') p++
    return p === seg.length
  }
}

/** 링크를 따라간 자리가 임시 폴더(나 그 뿌리: cd /tmp, 맥에서는 /private/tmp)인가. 끊긴 링크는 어디인지 모른다: 아니다 */
const stays = (p: string) => { const at = realPlace(p); return !!at && realTempDir(at) }

/**
 * segs[from…] 를 base 아래에서 따라간다. 무늬가 든 마디는 그 폴더의 실제 이름으로 펼쳐, 맞는 것마다 끝까지 따라가 본다:
 * 하나라도 임시 폴더 밖으로 나가면(끊긴 링크 · 한도 넘김 포함) 밖이다. 맞는 것이 없으면(없는 폴더) 건드릴 것도 없다.
 * 밖으로 나갈 수 있는 것만 본다: 마지막 마디에서는 링크, 가운데 마디에서는 링크와 폴더 (점으로 시작하는 이름도: 셸보다 넓게)
 */
function wildStays(segs: string[], from: number, base: string, left: { n: number }): boolean {
  const wild = segs.findIndex((x, i) => i >= from && WILD.test(x))
  if (wild < 0) return stays([base, ...segs.slice(from)].join('/'))
  const dir = realPlace([base, ...segs.slice(from, wild)].join('/') || '/')
  if (!dir || !realTempDir(dir)) return false
  // ** 는 몇 층이든 내려간다(zsh · bash 의 globstar): 한 층씩 펼쳐서는 알 수 없다. 밖으로 본다 (독립 검토)
  if (segs[wild]!.includes('**')) return false
  const last = wild === segs.length - 1
  let names: string[]
  try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isSymbolicLink() || (!last && d.isDirectory())).map((d) => d.name) } catch { return true }
  const fits = simpleGlob(segs[wild]!)
  for (const name of fits ? names.filter(fits) : names) {
    if (--left.n < 0) return false
    if (!wildStays(segs, wild + 1, `${dir}/${name}`, left)) return false
  }
  return true
}

function check(word: string): boolean {
  // $TMPDIR/… 는 서버가 아는 값으로 (에이전트의 명령은 서버의 환경을 물려받는다). 값이 없으면 /… 가 된다: 임시 폴더가 아니다
  const env = (process.env.TMPDIR ?? '').replace(/\/+$/, '')
  const p = word.replace(/^\$(?:TMPDIR(?![A-Za-z0-9_])|\{TMPDIR\})/, env)
  if (!p.startsWith('/')) return false
  return wildStays(p.split('/'), 1, '', { n: PLACES_MAX })
}

/** 판정 한 번에 쓸 물음 (같은 글은 한 번만 본다: 값을 넣어 다시 읽는 판정이 같은 경로를 여러 번 묻는다) */
export function realTemp(): (word: string) => boolean {
  const seen = new Map<string, boolean>()
  return (word) => {
    let v = seen.get(word)
    if (v === undefined) { v = seen.size < 2000 && check(word); seen.set(word, v) }
    return v
  }
}

const WEIGHT = { allow: 0, ask: 1, deny: 2 }
/**
 * 판정(run)을 링크를 따라간 답과 함께 낸다. 「임시 폴더가 아니다」가 한 번도 나오지 않았으면 글자만 본 판정과 같으니 그대로,
 * 나왔으면 글자만 본 판정도 내어 둘 가운데 무거운 쪽(같은 무게면 글자만 본 쪽: 카드가 전과 같다)을 돌려준다
 */
export function withRealPlaces<V extends { kind: 'allow' | 'ask' | 'deny' }>(run: () => V): V {
  const ask = realTemp()
  let left = false
  const real = withRealTemp((word) => { const ok = ask(word); if (!ok) left = true; return ok }, run)
  if (!left) return real
  const plain = run()
  return WEIGHT[real.kind] > WEIGHT[plain.kind] ? real : plain
}

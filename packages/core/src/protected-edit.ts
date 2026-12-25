/**
 * 보호 목록 고치기 (12/5 할 일 33, 앱 문서 › 에이전트 지침 › 잠긴 글 목록). 읽기와 판정은 chat-protected.ts이고, 여기는 소개 절의 글을 바꾸기만 한다.
 * 목록의 한 줄(`  - 설명: \`경로\`, \`경로\``)이 한 묶음이다. 영어 줄이 있으면 한국어와 함께 바꾼다. 정본 .agents/rules/development.md는
 * 12/12부터 영어뿐이라, 한국어 줄이 없으면 영어 줄을 바꾸고 두 이름이 같다. 경로가 없는 줄(원고 · 노트)은 그대로 둔다
 */
import { protectedPaths } from './chat-protected.js'

export interface ProtectedGroup { ko: string; en: string; paths: string[] }

const HEADS = ['- **허락 없이 고치지 않는 것.**', '- **Never changed without permission.**'] as const
const ROW = /^( {2}- )(.+?): (`[^`]+`(?:, `[^`]+`)*)$/

interface Row { at: number; label: string; paths: string[] }
function rowsOf(lines: string[], head: string): Row[] {
  const i = lines.findIndex((l) => l.startsWith(head))
  const rows: Row[] = []
  for (let at = i + 1; i >= 0 && at < lines.length; at++) {
    const line = lines[at] ?? ''
    if (line.trim() && !/^\s/.test(line)) break
    const m = ROW.exec(line)
    if (m) rows.push({ at, label: m[2] ?? '', paths: [...(m[3] ?? '').matchAll(/`([^`]+)`/g)].map((x) => x[1] ?? '') })
  }
  return rows
}

/** 묶음마다 한국어 줄과 (있으면) 영어 줄. 영어 줄이 있는데 목록이 다르거나 묶음 밖에 경로가 있으면 던진다 (한쪽만 고치지 않으려고) */
function pairs(md: string): { ko: Row; en?: Row }[] {
  const lines = md.split('\n')
  let [ko, en] = [rowsOf(lines, HEADS[0]), rowsOf(lines, HEADS[1])]
  // 정본 .agents/rules/development.md는 12/12부터 영어뿐이다: 한국어 줄이 없으면 영어 줄이 그 자리에 선다
  if (!lines.some((l) => l.startsWith(HEADS[0]))) [ko, en] = [en, []]
  const same = !en.length || (ko.length === en.length && ko.every((r, i) => r.paths.join('\n') === en[i]?.paths.join('\n')))
  if (!same || ko.flatMap((r) => r.paths).join('\n') !== protectedPaths(md).join('\n')) throw new Error('보호 목록의 한국어와 영어 줄이 맞지 않습니다')
  return ko.map((r, i) => ({ ko: r, ...(en[i] && { en: en[i] }) }))
}

export const protectedGroups = (md: string): ProtectedGroup[] => pairs(md).map(({ ko, en }) => ({ ko: ko.label, en: en?.label ?? ko.label, paths: ko.paths }))

/** Claude Code 묻기 규칙: 고치는 도구(Edit)가 보호 경로를 쓰기 전에 사용자에게 묻는다 (scripts/ci/protected.mjs askRules와 같고, protected.test.mjs가 settings.json과 견준다) */
export const askRules = (paths: readonly string[]): string[] => paths.map((p) => {
  const pattern = p.startsWith('~') ? p : `/${p}`
  return `Edit(${pattern.endsWith('/') ? `${pattern}**` : pattern})`
})

/** 고친 목록에서 만든 줄 + 지금 줄 가운데 목록에서 만들지 않은 것(사람이 따로 적은 줄) */
const withOthers = (now: string[], was: string[], current: readonly string[], key = (x: string) => x): string[] => { const made = new Set([...now, ...was]); return [...now, ...current.filter((x) => !made.has(key(x)))] }

/** 묻기 규칙(permissions.ask)을 고친 목록에 맞춘다. now · was · 남기는 줄은 denyWritePaths와 같다 */
export const askRulesFor = (now: readonly string[], was: readonly string[], current: readonly string[]): string[] => withOthers(askRules(now), askRules(was), current)

/**
 * 셸 쓰기 막기(.claude/settings.json의 sandbox.filesystem.denyWrite): 묻기 규칙은 고치는 도구에만 걸려, 셸 쓰기는 이 목록이 막는다. 폴더도 끝의 / 없이 적는다.
 * now = 고친 목록, was = 고치기 전 목록. 고치기 전 목록에서 만들지 않은 줄은 사람이 따로 적은 것이라 그대로 둔다
 */
export function denyWritePaths(now: readonly string[], was: readonly string[], current: readonly string[]): string[] {
  const bare = (p: string) => p.replace(/\/$/, '')
  return withOthers(now.map(bare), was.map(bare), current, bare)
}

/** 설정에서 빼지 못하는 경로: 검사(scripts/ci/protected.test.mjs)가 목록에 있어야 한다고 정한 것. 빼면 그 PR은 CI를 지나지 못한다. 양식(.agents/forms/)은 사용자가 글마다 켜고 끄므로 넣지 않는다 */
export const FIXED_PROTECTED = ['.agents/rules/', '.agents/skills/', 'apps/web/src/about/principles/', '.agents/goals/', '.agents/reference/', '.agents/README.md', '.agents/specs/README.md', '.agents/decisions.md', 'AGENTS.md', 'CLAUDE.md', '.github/', 'scripts/ci/', '~/.config/research-workspace/'] as const

/** 목록에 적을 수 있는 경로 (PR 설명에도 적으므로 < > @ 는 안 된다): 저장소 기준이거나 ~/ 로 시작하고, 폴더는 / 로 끝나고 파일은 확장자가 있다 */
export const okProtectedPath = (p: string): boolean =>
  p.length <= 200 && /^(~\/)?[^\s`~/\\,*<>@][^\s`~\\,*<>@]*$/.test(p) && !p.split('/').some((s, i, a) => s === '..' || s === '.' || (s === '' && i < a.length - 1)) && (p.endsWith('/') || /\.[a-z]+$/i.test(p))

/** 묶음 설명으로 적을 수 있는 글: 한 줄, 목록 줄의 꼴(「설명: `경로`」)을 깨는 : 와 ` 는 안 된다 (12/8 설명 고치기) */
export const okProtectedLabel = (l: string): boolean => l.length >= 1 && l.length <= 120 && l === l.trim() && !/[`:\n\r]/.test(l)

/**
 * 묶음마다의 경로(와 labels를 주면 한국어 설명)를 바꾼 글. 묶음은 더하거나 빼지 못하고, 비울 수 없다.
 * 영어 줄이 있으면 경로만 함께 바꾸고 영어 설명은 그대로 둔다 (설명은 앞 줄, 영어뿐인 정본이면 영어 줄의 것을 바꾼다)
 */
export function editProtected(md: string, groups: readonly (readonly string[])[], labels?: readonly string[]): string {
  const at = pairs(md)
  const all = groups.flat()
  if (groups.length !== at.length || groups.some((g) => !g.length)) throw new Error('묶음마다 경로가 하나는 있어야 합니다')
  if (labels && labels.length !== at.length) throw new Error('묶음마다 설명이 하나 있어야 합니다')
  const badLabel = (labels ?? []).filter((l) => !okProtectedLabel(l))
  if (badLabel.length) throw new Error(`묶음 설명은 한 줄로, : 와 \` 없이 120자까지 적습니다: ${badLabel.join(', ')}`)
  const bad = all.filter((p) => !okProtectedPath(p))
  if (bad.length) throw new Error(`경로 꼴이 틀렸습니다 (폴더는 /로 끝나고, 파일은 확장자가 있어야 합니다): ${bad.join(', ')}`)
  const gone = FIXED_PROTECTED.filter((p) => !all.includes(p))
  if (gone.length) throw new Error(`설정에서 빼지 못하는 경로입니다: ${gone.join(', ')}`)
  if (new Set(all).size !== all.length) throw new Error('같은 경로가 두 번 있습니다')
  const lines = md.split('\n')
  at.forEach((p, i) => {
    for (const r of p.en ? [p.ko, p.en] : [p.ko]) lines[r.at] = `  - ${r === p.ko && labels ? labels[i] : r.label}: ${groups[i]!.map((x) => `\`${x}\``).join(', ')}`
  })
  const out = lines.join('\n')
  if (protectedPaths(out).join('\n') !== all.join('\n')) throw new Error('고친 목록을 다시 읽지 못했습니다')
  if (labels && protectedGroups(out).some((g, i) => g.ko !== labels[i])) throw new Error('고친 설명을 다시 읽지 못했습니다')
  return out
}

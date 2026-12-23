// 맞추기를 멈출 만큼 파일이 한꺼번에 없어졌는지 (backup.ts). 폴더가 통째로 빠진 뒤 앱이 뼈대나 일지를 새로 만들면 빈 폴더가 아니게 되므로, 파일이 하나도 없는지만 보지 않는다

/** 이만큼까지는 평소에 지운 것으로 본다 */
const FEW = 4

/**
 * 지난번에 맞춘 파일 가운데 GitHub에 아직 있는 것(known)을 센다. 그 글이 이 컴퓨터 어디에도 없으면 없어진 것이다(옮기거나 이름만 바꾼 것은 세지 않는다).
 * 하나라도 없어졌을 때 다음이면 멈춘다:
 * - 그대로 남은 파일이 하나도 없다
 * - 없어진 것이 FEW개를 넘고 known의 절반도 넘는다
 */
export function lostTooMany(base: Map<string, string>, remote: Map<string, string>, local: Map<string, string>): boolean {
  const known = [...base].filter(([p]) => remote.has(p))
  const texts = new Set(local.values())
  const lost = known.filter(([p, sha]) => !local.has(p) && !texts.has(sha)).length
  if (!lost) return false
  return !known.some(([p, sha]) => local.get(p) === sha) || (lost > FEW && lost > known.length / 2)
}

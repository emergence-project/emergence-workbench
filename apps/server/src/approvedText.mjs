/**
 * 명세 · 목표가 아직 승인한 그대로인가 (명세 133 PR 5). 고위험: 여기서 승인한 때의 글을 정한다.
 * 저장소의 글에 적힌 말은 에이전트도 적을 수 있다. 그래서 main의 커밋과 견주고, 읽지 못하면 승인을 기다리는 것으로 본다.
 * 앱 서버(appDocsApproval.ts)와 `pnpm agent:dev-status`(scripts/dev-status-gather.mjs)가 함께 쓴다. 스크립트가 설치 없이 돌아야 해서 .mjs이고 node와 core의 spec-doc.mjs 말고 아무것도 import하지 않는다. 타입은 approvedText.d.mts.
 */
import crypto from 'node:crypto'
import { approvalCommit, approvalLine, approvalSum, approvedParts, askIds, changedAfterApproval, DOC_PR, specApproval, specCompare, withoutAsks } from '../../../packages/core/src/spec-doc.mjs'

export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex')
/** 다섯 칸의 해시: 승인 줄(「칸 `해시`」)과 앱이 연 PR의 설명에 적어, 합친 뒤에 그 글 그대로인지 본다 */
export const sectionsSum = (text) => sha256(approvedParts(text).join('\0'))
/** 다섯 칸이 그 해시인 글: 승인한 뒤 합치기 전에 더한 새 물음은 번호가 큰 것부터 하나씩 떼어 본다. 없으면 null */
function textOfSum(text, sum) {
  const ids = askIds(text)
  for (let k = ids.length; k >= 0; k--) { const one = withoutAsks(text, ids.slice(k)); if (sectionsSum(one).startsWith(sum)) return one }
  return null
}
export { DOC_PR }
/** 사용자의 저장을 적은 줄: PR의 설명에 적고, 합친 커밋의 글에 남는다 (appDocsJob.ts bodyOf). 저장소의 글에 있는 `고침:` 줄은 에이전트도 적을 수 있어 근거로 쓰지 않는다 */
export const savedLine = (p, text) => `사용자가 저장한 칸: \`${p}\` · \`${sectionsSum(text)}\``
/** 사용자가 앱에서 「승인」을 누른 것을 적은 줄: 저장한 칸과 같은 길로 남는다. sum = 누른 때의 sectionsSum. 글의 승인 줄은 에이전트도 적을 수 있어, 누른 것인지는 이 줄로만 안다 */
export const approvedLine = (p, sum) => `사용자가 승인한 칸: \`${p}\` · \`${sum}\``
/** 이 날부터는 커밋을 적지 않은 승인(대화의 말)도 견준다. 앞선 승인은 그대로 둔다: 견주면 옛 명세가 한꺼번에 승인을 기다린다 */
export const COMPARED_FROM = '2026-12-25'

/** main = main의 커밋이나 이름, read = git을 읽는 길, blobAt = 그 커밋의 글 (읽지 못하면 null) */
export function approvedTexts({ main, read, blobAt }) {
  /** 그 말을 main에 처음 적은 커밋 */
  const wroteAt = (words, file) => read(['log', '--first-parent', '--format=%H', `-S${words}`, main, '--', file]).then((o) => o.split('\n').filter(Boolean).at(-1) ?? null, () => null)
  /** 지금의 승인 줄이 main에 들어온 커밋과 그 글. 승인 줄은 짧거나 날짜뿐일 수 있어 말로 찾지 않고 글마다 승인 줄을 읽는다 */
  async function broughtAt(line, file) {
    let at = null
    for (const commit of (await read(['log', '--first-parent', '--format=%H', main, '--', file]).catch(() => '')).split('\n').filter(Boolean)) {
      const text = await blobAt(commit, file)
      if (text === null || approvalLine(text) !== line) break
      at = { commit, text }
    }
    return at
  }
  /** 승인하며 함께, 또는 승인한 뒤에 사용자가 앱에서 마지막으로 저장해 합친 글 (wrote^@ = 그 커밋의 부모: 그 커밋부터 본다). 앱이 연 PR의 제목이고, 그 커밋의 다섯 칸이 PR에 적은 해시와 같은 것만 센다 */
  async function savedAfter(wrote, file) {
    const out = await read(['log', '--first-parent', '--fixed-strings', `--grep=사용자가 저장한 칸: \`${file}\``, '--format=%x01%H%x00%B', main, '--not', `${wrote}^@`, '--', file]).catch(() => '')
    for (const one of out.split('\x01').slice(1)) {
      const [sha = '', message = ''] = one.split('\0')
      const text = message.startsWith(DOC_PR) ? await blobAt(sha, file) : null
      if (text !== null && message.split(/\r?\n/).includes(savedLine(file, text))) return text
    }
    return null
  }
  /**
   * 승인한 때의 글: 「승인」 칸에 적은 커밋의 글. 그 뒤에 사용자가 앱에서 고쳐 저장했으면 그 PR을 합친 커밋의 글이다.
   * 합치며 사라진 브랜치의 커밋이면 승인 줄이 main에 들어온 커밋의 글로 보되, 승인 줄에 적은 다섯 칸의 해시와 같아야 한다.
   * 커밋을 적지 않은 승인은 COMPARED_FROM부터 그 승인 줄이 main에 들어온 커밋의 글로 본다. 그 앞의 승인은 견주지 않는다(null).
   * 읽지 못하면 빈 글을 준다: 다섯 칸이 모두 달라 승인을 기다린다. updated = 글을 마지막으로 고친 날 (해가 없는 날짜를 읽는 데 쓴다)
   */
  return async function approvedTextOf(file, text, updated) {
    const commit = approvalCommit(text), sum = approvalSum(text), { approved, date } = specApproval(text, updated)
    if (!approved || (!commit && !(date && date >= COMPARED_FROM))) return null
    const brought = commit ? null : await broughtAt(approvalLine(text), file)
    const wrote = commit ? await wroteAt(`글 \`${commit}\``, file) : brought?.commit ?? null
    let was = commit ? await blobAt(commit, file) : null
    if (was === null) {
      const then = commit ? wrote && sum ? await blobAt(wrote, file) : null : brought?.text ?? null
      was = (then === null ? null : sum ? textOfSum(then, sum) : commit ? null : then) ?? ''
    }
    return (wrote && changedAfterApproval(was, text).length ? await savedAfter(wrote, file) : null) ?? was
  }
}

/**
 * main의 지금 다섯 칸이 사용자가 앱에서 승인한 그대로인가. main에서 그 글을 바꾼 커밋을 지금부터 거슬러, 앱의 커밋에 적은 승인의 기록까지 간다.
 * 그 사이의 글이 모두 승인한 글이고 다섯 칸이 같아야 한다: 취소했거나, 바꿨다 되돌렸거나, 이름을 바꿨거나, 하나라도 읽지 못하면 아니다. 사용자의 저장은 그 앞의 글로 잇는다.
 * 승인 줄도 지금과 같아야 한다: 말로 승인한 명세는 앱에서 한 승인을 되돌려도 승인한 글이라, 줄이 달라야 되돌린 것을 안다.
 * 승인(저장)한 글에 없던 새 물음은 바꾼 것이 아니라, 그 글을 찾은 뒤에 그 뒤의 글을 모두 견준다
 */
export async function pressedApproval({ main, read, blobAt }, file) {
  let later = [], line = null
  const same = (text) => later.every((t) => !changedAfterApproval(text, t).length), start = `사용자가 승인한 칸: \`${file}\` · \``
  for (const one of (await read(['log', '--first-parent', '--format=%x01%H%x00%B', main, '--', file])).split('\x01').slice(1)) {
    const [sha = '', message = ''] = one.split('\0'), text = await blobAt(sha, file)
    if (text === null || !specApproval(text).approved || (line ??= approvalLine(text)) !== approvalLine(text)) return false
    later.push(text)
    const lines = message.startsWith(DOC_PR) ? message.split(/\r?\n/) : []
    const was = lines.filter((l) => l.startsWith(start)).map((l) => /^[0-9a-f]{64}(?=`$)/.exec(l.slice(start.length))?.[0]).map((sum) => sum && textOfSum(text, sum)).find(Boolean)
    if (was) return same(was)
    if (lines.includes(savedLine(file, text))) { if (!same(text)) return false; later = [] }
  }
  return false
}

/** 상태를 정할 때 함께 보는 지난 글 둘: 승인한 때의 글과, 해시를 적지 않은 옛 견줌 줄에서 견준 때의 글. readSpecDoc에 그대로 넘긴다 */
export function seenTexts(git) {
  const approvedTextOf = approvedTexts(git)
  return async function seenOf(file, text, updated) {
    const compared = specCompare(text)
    return { approvedText: await approvedTextOf(file, text, updated), comparedText: compared && !compared.sum ? await git.blobAt(compared.commit, file) : null }
  }
}

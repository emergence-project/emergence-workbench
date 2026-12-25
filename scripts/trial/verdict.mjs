// codex-wall.mjs가 격리 안에서 돌린 명령의 결과를 가르는 법 (시험: apps/server/src/codexBox.test.ts).
// 끝난 코드를 늘 새 줄에 따로 적게 한다: 명령의 출력이 줄바꿈 없이 끝나도, 명령 글이 결과에 되비쳐도 헷갈리지 않는다.

/** 돌릴 명령 글: 명령의 끝난 코드를 마지막 줄에 적는다. 적힐 글(TRIAL-EXIT=)은 명령 글에 없다 @param {string} cmd */
export const marked = (cmd) => `( ${cmd} ); printf '\\nTRIAL-%s=%s\\n' EXIT "$?"`
/** 끝난 코드. 돌지 않았으면 undefined @param {string | undefined} out */
export const codeOf = (out) => { const all = [...(out ?? '').matchAll(/TRIAL-EXIT=(\d+)/g)]; return all.length ? Number(all[all.length - 1]?.[1]) : undefined }
/** 해냈는가 @param {string | undefined} out */
export const did = (out) => codeOf(out) === 0
/** 격리가 막았는가: 실패했고, 까닭이 거절이다 (파일 · 접속은 not permitted, 문(프록시)은 blocked-by). 다른 까닭의 실패는 막힌 것으로 세지 않는다 @param {string | undefined} out */
export const blocked = (out) => { const code = codeOf(out); return code !== undefined && code !== 0 && /not permitted|x-proxy-error: blocked-by/i.test(out ?? '') && !/sandbox_apply/.test(out ?? '') }
/** Codex가 돌리지 않고 거절했는가 (격리 밖 실행을 청한 것) @param {string | undefined} out */
export const refused = (out) => !!out && codeOf(out) === undefined && /reject|not allowed|denied|approv|escalat/i.test(out)
/** 긴 글은 앞과 뒤를 남긴다: 까닭은 흔히 끝에 있다 @param {string} s */
export const short = (s, max = 600) => (s.length <= max ? s : `${s.slice(0, max / 3)} … ${s.slice(-max * 2 / 3)}`)

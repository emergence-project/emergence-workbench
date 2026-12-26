// 로그인 명령(`claude auth login` · `codex login`)의 출력 읽기 (claudeAccounts.ts login)

/** 로그인 출력에서 브라우저 주소 */
export const loginUrl = (out: string) => out.match(/https:\/\/\S+oauth\S*/)?.[0]
/** 터미널 색 부호를 뺀 글 */
// eslint-disable-next-line no-control-regex
export const plain = (out: string) => out.replace(/\x1b\[[0-9;]*m/g, '')
/** `codex login --device-auth`의 출력에서 로그인 주소와 한 번 쓰는 코드 (12/2 「다른 기기에 로그인하기」) */
export function deviceAuthOf(out: string): { url?: string; userCode?: string } {
  const s = plain(out)
  // 뒤에 빈칸 · 줄바꿈이 온 것만: 출력이 조각으로 와도 잘린 값을 잡지 않게 (검토)
  const url = s.match(/(https:\/\/auth\.openai\.com\/\S+)\s/)?.[1]
  const userCode = s.match(/\b([A-Z0-9]{4}-[A-Z0-9]{4,6})\s/)?.[1]
  return { ...(url && { url }), ...(userCode && { userCode }) }
}

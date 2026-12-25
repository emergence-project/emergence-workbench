/**
 * 글자 한 개짜리 단축키를 눌렀는지. 한글 자판이면 e.key가 'ㅡ'처럼 와서, 라틴 글자가 아니면 자리(e.code)로 본다.
 * 라틴 글자가 왔으면 그 글자를 믿는다 (자리가 다른 자판이 있다).
 */
export function letterKey(e: Pick<KeyboardEvent, 'key' | 'code'>, letter: string): boolean {
  if (/^[a-z]$/i.test(e.key)) return e.key.toLowerCase() === letter
  return e.code === `Key${letter.toUpperCase()}`
}

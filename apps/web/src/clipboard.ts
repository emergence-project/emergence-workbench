/** 클립보드에 쓴다. 안전하지 않은 주소(http로 연 원격 화면)에서는 navigator.clipboard가 없어 고른 글 복사로 */
export async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard) return navigator.clipboard.writeText(text).then(() => true, () => false)
  const ta = document.createElement('textarea')
  ta.value = text
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  try { return document.execCommand('copy') } finally { ta.remove() }
}

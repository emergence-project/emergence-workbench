/** 파일 크기를 읽기 쉬운 단위로 (파일 화면과 설정 › 저장 공간이 함께 쓴다) */
export function fileSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB']
  let n = bytes, i = 0
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++ }
  return i === 0 ? `${n} B` : `${n.toFixed(1)} ${units[i]}`
}

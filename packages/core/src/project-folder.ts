/**
 * 새 프로젝트 폴더 이름 (서버 clone.ts createProjectFolder가 만들고, 화면의 프로젝트 제안 카드가 만들 폴더를 미리 보인다):
 * 제목의 공백은 -로, 경로 · LaTeX에 쓸 수 없는 글자는 뺀다 (한글은 그대로)
 */
export function folderNameOf(title: string): string {
  const name = title.trim().replace(/[/\\:*?"<>|{}%#~$^&]/g, '').replace(/\s+/g, '-').replace(/^[.-]+|-+$/g, '')
  return name || 'project'
}

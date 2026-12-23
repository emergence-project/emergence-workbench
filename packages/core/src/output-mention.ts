/**
 * 글 속 작업물 경로: outputs/<날짜>-<이름> (저장소 기준 workbench/outputs/…, 노트 폴더에서의 ../../outputs/…도 같은 꼴).
 * 규칙은 여기 하나다: 서버가 쓰임을 세고(outputUses.ts), 화면이 노트의 칩을 만든다(web outputMention.ts). 첫 묶음이 작업물 id
 */
export const OUTPUT_IN_TEXT = /(?:^|[^A-Za-z0-9_-])outputs\/(\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*)/g

/**
 * 개념노트 id (명세 86 PR 2, 86-2): 라이브러리 안 상대 경로에서 `.md`를 뺀 것.
 * 영문 · 숫자 이름의 `concepts/<id>.md`는 예전 id(`<id>`)를 그대로 쓴다. 그 밖은 경로 그대로(`주제/그래프/평면 그래프`).
 * 옵시디언 볼트를 라이브러리로 열면 하위 폴더 · 한글 · 공백 이름의 노트가 그대로 노트가 된다.
 */

/** 예전 id: concepts/ 바로 아래의 영문 · 숫자 이름 */
export const LEGACY_CONCEPT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
/** 예전 id인지 (`/`가 없고 영문 · 숫자 이름) */
export const isLegacyConceptId = (id: string): boolean => LEGACY_CONCEPT_ID.test(id)

const BAD_SEGMENT = /[\\\u0000-\u001f\u007f]/
/** 경로 id 한 칸: 비어 있지 않고, 점으로 시작하지 않고(숨김 · `..`), 역슬래시 · 제어 문자가 없다 */
const segmentOk = (s: string) => !!s && !s.startsWith('.') && !BAD_SEGMENT.test(s) && s === s.trim()

/** 개념노트 id로 쓸 수 있는지. 경로 id는 `/`로 나눈 칸마다 본다. 400자까지 */
export function isConceptId(id: string): boolean {
  if (!id || id.length > 400) return false
  if (isLegacyConceptId(id)) return true
  return !id.endsWith('.md') && id.split('/').every(segmentOk)
}

/** 라이브러리 안 상대 경로(`/` 구분)의 `.md` 파일 → id. 노트가 될 수 없는 경로면 null */
export function conceptIdOfFile(rel: string): string | null {
  if (!rel.endsWith('.md')) return null
  const stem = rel.slice(0, -3)
  const legacy = /^concepts\/([^/]+)$/.exec(stem)
  if (legacy && isLegacyConceptId(legacy[1]!)) return legacy[1]!
  return isConceptId(stem) ? stem : null
}

/**
 * id → 노트 파일(라이브러리 안 상대 경로). 예전 id는 `concepts/<id>.md`, 경로 id는 `<id>.md`.
 * 예전 id의 노트가 맨 위에 있어도(서버 conceptFiles.ts conceptFileFor) 이 경로에서 같은 id를 읽는다(conceptIdOfFile)
 */
export const conceptFileOf = (id: string): string => (isLegacyConceptId(id) ? `concepts/${id}.md` : `${id}.md`)

/** id의 파일 이름(마지막 칸). 링크 이름 · 제목이 없을 때의 이름으로 쓴다 */
export const conceptBaseName = (id: string): string => id.split('/').pop() ?? id

import { conceptIdOfFile, isLegacyConceptId } from './concept-id.js'
import { sha256Hex } from './sha256.js'

/**
 * 지식 라이브러리를 연구 저장소와 같은 기록 장치로 다룰 때 쓰는 이름 (10/18 결정 "지식 라이브러리도 같은 장치로").
 * 기록 API(/api/researches/:rid/comments …)의 rid 자리에 넣으면 라이브러리의 .workbench/comments/를 읽고 쓴다. 연구 id는 [a-z0-9-]라 겹치지 않는다
 */
export const LIBRARY_RID = '_library'

/**
 * 개념노트의 기록 대상 이름 (라이브러리 .workbench/comments/concept-<대상>.md).
 * 예전 id(영문 · 숫자 이름)는 `concept-<id>` 그대로다. 경로 id(하위 폴더 · 한글 · 공백, 명세 86)는 글자를 바꾸면 겹칠 수 있어
 * `concept-<영문 슬러그>-<id의 sha256 앞 8자>`로 한다. 원래 경로는 기록 파일의 rw-source 줄에 남는다
 */
export const conceptRecordTarget = (id: string): string => {
  if (isLegacyConceptId(id) && id.length <= 160 && !id.includes('..')) return `concept-${id}`
  const slug = id.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/\.{2,}/g, '_').replace(/^[_.-]+|[_.-]+$/g, '').slice(0, 100)
  return `concept-${slug ? `${slug}-` : ''}${sha256Hex(id).slice(0, 8)}`
}

/**
 * 개념노트 기록이 가리키는 노트 id. 기록 파일의 rw-source(노트 파일, 라이브러리 기준 경로)가 정본이고,
 * 없으면 대상 이름(concept-<id>)에서 읽는다: 영문 · 숫자 id는 맞고, 해시를 붙인 이름은 rw-source 없이는 맞지 않는다. 개념노트 기록이 아니면 null
 */
export const conceptOfRecord = (target: string, source?: string | null): string | null => {
  if (!target.startsWith('concept-')) return null
  return (source ? conceptIdOfFile(source) : null) ?? (target.slice('concept-'.length) || null)
}

/** 라이브러리 논문의 기록 대상 이름 (라이브러리 .workbench/comments/paper-<bib 키>.md, 11/29 「논문 정리를 기록으로」). 원래 키는 그 파일의 rw-source(<키>.pdf)에 남는다 */
export const paperRecordTarget = (key: string): string => `paper-${commentTargetSlug(key)}`

/** 기록 대상 이름: 화면과 에이전트 요약이 같은 폴더 이름을 같은 대상으로 읽는다. */
export const commentTargetSlug = (s: string): string => s.replace(/[^A-Za-z0-9._-]/g, '_').replace(/\.{2,}/g, '_').slice(0, 160) || '_'

/** 노트의 기록 대상 이름: Markdown 노트만 기록을 붙인다(main.tex에는 없음). */
export function noteRecordTarget(n: { type: string; id: string; file: string }): string | undefined {
  if (n.file.endsWith('/note.md')) return `${n.type === 'calc' ? 'calc' : 'note'}-${commentTargetSlug(n.id)}`
  return undefined
}

/**
 * 주제 폴더 안 노트(`workbench/topics/<주제>/<노트>/…`)는 `workbench/notes/<노트>/…`와 같은 노트다 (10/13 연구 저장소 폴더).
 * 주인 주제를 바꾸면 폴더가 옮겨 가므로, 원고 key · 기록 대상 · 고침 검토처럼 노트를 가리키는 이름은 이 경로로 만든다.
 */
export const canonicalNoteFile = (file: string): string => file.replace(/^workbench\/topics\/[^/]+\/(?=[^/]+\/)/, 'workbench/notes/')

/** 같은 노트 파일인지 (주제 폴더 사이를 옮긴 뒤의 옛 경로도 같은 노트로 본다) */
export const sameNoteFile = (a: string, b: string): boolean => a === b || canonicalNoteFile(a) === canonicalNoteFile(b)

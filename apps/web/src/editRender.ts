// 수정 검토 · 제안이 문단만 떼어 그릴 때의 그림 주소 (12/26 피드백 「왜 그림이 바로바로 안보이는 버그가 있지?」).
// 글에 적힌 그림 경로는 그 노트의 폴더에서 센다. 주소를 주지 않으면 브라우저가 앱 주소 밑에서 찾아 깨진 그림이 된다
import { useMemo } from 'react'
import { NOTE_ASSET } from '@rw/core/contract/notes'
import { api, conceptsApi, type EditTarget } from './api'
import type { RenderOptions } from './ObsidianMarkdown'

/** 고친 노트의 그림 주소: 노트 화면과 같은 길. PDF는 이 자리에서 그리지 않아 빈 글(파일 이름만 보인다) */
export const editAsset = (target: EditTarget) => (name: string): string =>
  /\.pdf$/i.test(name) ? '' : target.kind === 'note' ? api.research(target.rid).noteAssetUrl(target.file, name) : conceptsApi.assetUrl(name)

/** 바뀐 문단을 그리는 값: 노트 옆의 그림은 그 노트의 주소로, 웹 주소는 그대로. 설명이 바뀐 것도 보이게 설명을 그림 아래에 단다 */
export function editRender(target: EditTarget, base: RenderOptions): RenderOptions {
  const asset = editAsset(target)
  return { ...base, caption: true, picture: (src) => (NOTE_ASSET.test(src) && !/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(src) ? asset(src) : undefined) }
}

export function useEditRender(target: EditTarget | undefined, base: RenderOptions): RenderOptions {
  const key = target && (target.kind === 'note' ? `${target.rid}\n${target.file}` : target.id)
  return useMemo(() => (target ? editRender(target, base) : base), [key, base]) // eslint-disable-line react-hooks/exhaustive-deps -- key가 target을 대신한다
}

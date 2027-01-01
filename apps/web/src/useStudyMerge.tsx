// 공부 창에서 저장이 충돌했을 때 여는 병합 편집기 (이름과 날짜 · 목차 · 주제 설명이 함께 쓴다). 글로 적고 읽는 것은 studyMerge.ts
import { useRef, useState, type ReactNode } from 'react'
import { studyApi, type StudyBook } from './api'
import type { MergeFile } from './mergeFile'
import { MergeGallery } from './MergeGallery'
import { studyMergeFiles } from './studyMerge'

/** view가 있으면 창 대신 그린다. 닫으면 창으로 돌아오고 초안은 그대로다. 이 주제를 저장했으면 창을 닫을 때 onDone */
export function useStudyMerge(book: StudyBook | undefined, onDone: (saved: StudyBook) => void): { open(): Promise<void>; view: ReactNode } {
  const [files, setFiles] = useState<MergeFile[] | null>(null)
  const saved = useRef(false)
  const end = () => {
    setFiles(null)
    if (!saved.current || !book) return
    saved.current = false
    void studyApi.get(book.id).then(onDone, () => onDone(book))
  }
  return {
    open: async () => { if (book) setFiles(await studyMergeFiles(book)) },
    view: files && <MergeGallery files={files} onClose={end} onSaved={(f) => { if (f.key === files[0]!.key) saved.current = true }} />,
  }
}

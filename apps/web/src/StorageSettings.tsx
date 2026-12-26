import { useQuery } from '@tanstack/react-query'
import type { StorageKind, StorageRow } from '@rw/core/contract/storage'
import { storageApi } from './api/storage'
import { fileSize } from './fileSize'
import { plural, t } from './i18n'
import { qk } from './queries'
import { SetRow } from './parts/SetRow'

/** 묶음마다의 이름과 한 줄 설명. 순서는 서버가 주는 순서(contract/storage.ts의 STORAGE_KINDS) */
const NAME: Record<StorageKind, { name: string; desc: string }> = {
  'latex-build': { name: t('노트 컴파일 결과', 'Compiled notes'), desc: t('다시 컴파일하면 생깁니다. 지운 노트의 것도 남아 있습니다.', 'Made again when you compile. Those of deleted notes are kept too.') },
  'figure-cache': { name: t('tikz 그림', 'tikz pictures'), desc: t('그림을 보일 때 다시 만듭니다.', 'Made again when a picture is shown.') },
  'library-build': { name: t('라이브러리 노트 컴파일 결과', 'Compiled library notes'), desc: t('다시 컴파일하면 생깁니다.', 'Made again when you compile.') },
  'template-previews': { name: t('서식 미리보기', 'Template previews'), desc: t('설정 › LaTeX를 열면 다시 만듭니다.', 'Made again when you open Settings › LaTeX.') },
  'old-index': { name: t('쓰지 않는 개념노트 색인', 'Unused concept note indexes'), desc: t('전에 쓰던 라이브러리의 검색 색인입니다.', 'Search indexes of libraries used before.') },
  'archived-chats': { name: t('보관한 에이전트 대화', 'Archived agent conversations'), desc: t('원문을 압축해 둔 대화입니다.', 'Conversations whose text is kept compressed.') },
  'output-versions': { name: t('작업물의 이전 판', 'Earlier versions of outputs'), desc: t('git에 올리지 않는 큰 작업물의 지난 판입니다.', 'Past versions of large outputs that are not in git.') },
  'note-trash': { name: t('노트 휴지통', 'Note trash'), desc: t('지운 지 15일이 지나면 비웁니다.', 'Emptied 15 days after a note is deleted.') },
  'moved-records': { name: t('옮기고 남은 옛 기록 파일', 'Old record files left after a move'), desc: t('새 형식으로 옮긴 뒤 남겨 둔 원본입니다.', 'Originals kept after moving to the new format.') },
  'broken-edits': { name: t('읽지 못한 수정 기록', 'Unreadable edit records'), desc: t('깨져서 옆에 치워 둔 파일입니다.', 'Broken files that were set aside.') },
}

/** 설정 › 저장 공간 (명세 93의 읽기 조각): 앱이 쌓은 것의 크기만 보인다. 지우기는 없다 */
export function StorageSettings() {
  // 폴더를 훑는 일이라 화면을 열 때마다 새로 센다 (저장해 두고 보이지 않는다)
  const q = useQuery({ queryKey: qk.storage, queryFn: storageApi.use, staleTime: 0 })
  if (!q.data) return <p className="muted">{q.isError ? t(`크기를 세지 못했습니다 (${q.error.message})`, `Could not measure sizes (${q.error.message})`) : t('크기를 세는 중…', 'Measuring sizes…')}</p>
  const group = (g: StorageRow['group'], title: string, ui: string) => {
    const rows = q.data.rows.filter((r) => r.group === g), full = rows.filter((r) => r.files > 0)
    return <>
      <h3 className="set-h3">{title} <span className="count">{fileSize(rows.reduce((n, r) => n + r.bytes, 0))}</span></h3>
      {full.length === 0 ? <p className="set-desc">{t('쌓인 것이 없습니다.', 'Nothing has built up.')}</p>
        : <div className="set-rows" data-ui={ui}>{full.sort((a, b) => b.bytes - a.bytes).map((r) => (
          <SetRow key={r.kind} ui="저장 공간 줄" item={r.kind} name={NAME[r.kind].name} desc={NAME[r.kind].desc}>
            <span className="muted set-size">{t(`파일 ${r.files}개`, plural(r.files, 'file'))} · {fileSize(r.bytes)}</span>
          </SetRow>
        ))}</div>}
    </>
  }
  return <>
    <p className="set-desc">{t('이 컴퓨터에 앱이 쌓은 파일의 크기입니다. 노트 · 원고 · 일지 · 기록은 세지 않습니다.', 'Sizes of the files the app has built up on this computer. Notes, manuscripts, journals and records are not counted.')}</p>
    {group('cache', t('앱이 다시 만들 수 있는 것', 'The app can make again'), '다시 만들 수 있는 것')}
    {group('kept', t('다시 만들지 못하는 것', 'Cannot be made again'), '다시 만들지 못하는 것')}
  </>
}

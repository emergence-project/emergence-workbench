import { useQuery } from '@tanstack/react-query'
import type { StorageKind, StorageRow } from '@rw/core/contract/storage'
import { backupApi } from './api/backup'
import { storageApi } from './api/storage'
import { fileSize } from './fileSize'
import { t } from './i18n'
import { qk } from './queries'
import { SetRow } from './parts/SetRow'

/** 묶음마다의 이름과 한 줄 설명. 순서는 서버가 주는 순서(contract/storage.ts의 STORAGE_KINDS) */
const NAME: Record<StorageKind, { name: string; desc: string }> = {
  'latex-build': { name: t('노트 컴파일 결과', 'Compiled notes'), desc: t('다시 컴파일하면 생깁니다. 지운 노트의 것도 남아 있습니다.', 'Made again when you compile. Those of deleted notes are kept too.') },
  'figure-cache': { name: t('tikz 그림', 'tikz pictures'), desc: t('그림을 보일 때 다시 만듭니다.', 'Made again when a picture is shown.') },
  'library-build': { name: t('라이브러리 노트 컴파일 결과', 'Compiled library notes'), desc: t('다시 컴파일하면 생깁니다.', 'Made again when you compile.') },
  'template-previews': { name: t('서식 미리보기', 'Template previews'), desc: t('설정 › 문서를 열면 다시 만듭니다.', 'Made again when you open Settings › Documents.') },
  'old-index': { name: t('쓰지 않는 개념노트 색인', 'Unused concept note indexes'), desc: t('전에 쓰던 라이브러리의 검색 색인입니다.', 'Search indexes of libraries used before.') },
  'archived-chats': { name: t('보관한 에이전트 대화', 'Archived agent conversations'), desc: t('원문을 압축해 둔 대화입니다.', 'Conversations whose text is kept compressed.') },
  'output-versions': { name: t('작업물의 이전 판', 'Earlier versions of outputs'), desc: t('git에 올리지 않는 큰 작업물의 지난 판입니다.', 'Past versions of large outputs that are not in git.') },
  'note-trash': { name: t('노트 휴지통', 'Note trash'), desc: t('지운 지 15일이 지나면 비웁니다.', 'Emptied 15 days after a note is deleted.') },
  'moved-records': { name: t('옮기고 남은 옛 기록 파일', 'Old record files left after a move'), desc: t('새 형식으로 옮긴 뒤 남겨 둔 원본입니다.', 'Originals kept after moving to the new format.') },
  'broken-edits': { name: t('읽지 못한 수정 기록', 'Unreadable edit records'), desc: t('깨져서 옆에 치워 둔 파일입니다.', 'Broken files that were set aside.') },
  'app-trash': { name: t('앱 휴지통', 'App trash'), desc: t('정리하며 옮겨 둔 것입니다. 15일이 지나면 비웁니다.', 'Things moved here when tidying. Emptied after 15 days.') },
  'open-chats': { name: t('에이전트 대화', 'Agent conversations'), desc: t('보관하지 않은 대화입니다.', 'Conversations that are not archived.') },
  'chat-uploads': { name: t('대화에 올린 파일', 'Files attached to conversations'), desc: t('입력란에서 붙인 그림과 파일입니다. 대화를 지우면 함께 지웁니다. 올렸지만 보내지 못한 파일은 하루가 지난 뒤 앱을 켤 때나 파일을 올릴 때 지웁니다.', 'Pictures and files attached in the message box. Deleted together with the conversation. Files that were uploaded but never sent are deleted once they are a day old, when the app starts or a file is uploaded.') },
  'chat-mockups': { name: t('남겨 둔 시안 그림', 'Kept mockup pictures'), desc: t('작업 폴더를 치울 때 옮겨 둔 시안입니다.', 'Mockups moved here when a work folder was cleared.') },
  'server-log': { name: t('서버 기록 파일', 'Server log'), desc: t('앱 서버가 남긴 기록입니다.', 'What the app server has logged.') },
  accounts: { name: t('계정별 대화 원문', 'Conversation files of each account'), desc: t('계정 폴더 전체의 크기입니다. 파일 내용은 읽지 않습니다.', 'The size of the whole account folders. The files are not read.') },
  'verification-work': { name: t('기계 검증의 작업 폴더', 'Work folder of machine verification'), desc: t('받은 Lean 라이브러리와 검사용 사본입니다.', 'Downloaded Lean libraries and copies made for checks.') },
  'agent-packages': { name: t('에이전트가 받은 꾸러미', 'Packages agents downloaded'), desc: t('Lean(Mathlib) · 파이썬 꾸러미입니다. 필요하면 다시 받습니다.', 'Lean (Mathlib) and Python packages. Downloaded again when needed.') },
  'chat-worktrees': { name: t('앱 수정 대화의 작업 폴더', 'Work folders of app-fixing conversations'), desc: t('대부분 꾸러미(node_modules)입니다. 올리지 않은 수정이 있을 수 있습니다.', 'Mostly packages (node_modules). May hold changes that are not pushed.') },
}

const sum = (rows: StorageRow[]) => fileSize(rows.reduce((n, r) => n + r.bytes, 0))

/** GitHub가 저장소에 권하는 크기 */
const REPO_ADVICE = 1024 ** 3

/** GitHub에 백업한 대화의 수 · 크기와 백업 저장소의 크기 (명세 186, 2027-01-01 승인 시안). 백업을 쓰지 않으면 없다. 이 컴퓨터의 전체 크기에는 넣지 않는다 */
function BackedUp() {
  const { data } = useQuery({ queryKey: qk.backup, queryFn: backupApi.status, staleTime: 0 })
  if (!data?.enabled) return null
  const { last } = data, chats = last?.chats
  const about = t('비공개 개인 저장소에 올린 대화의 글과, 붙인 그림 · 파일 가운데 10MB 이하인 것입니다. 더 큰 것은 이름만 남습니다.', 'The text of conversations in your private personal repository, with attached pictures and files of 10 MB or less. Larger ones keep only their name.')
  const failed = !chats && last?.error // 대화가 없는 성공 결과는 실패가 아니다: 아직 백업하지 않은 것으로 보인다
  const big = chats && chats.repoBytes > REPO_ADVICE
  return <>
    <h3 className="set-h3">{t('GitHub에 백업한 것', 'Backed up to GitHub')}</h3>
    <div className="set-rows" data-ui="GitHub에 백업한 것">
      <SetRow ui="저장 공간 줄" item="backup-chats" name={t('에이전트 대화', 'Agent conversations')}
        desc={<>{about}{chats && chats.skipped.length > 0 && ` ${t('너무 커서 올리지 않은 대화: ', 'Too large to upload: ')}${chats.skipped.join(', ')}`}{failed && <span className="error-text"> {failed}</span>}</>}>
        <span className="muted set-size">{chats ? `${t(`대화 ${chats.count.toLocaleString()}개`, `${chats.count.toLocaleString()} ${chats.count === 1 ? 'conversation' : 'conversations'}`)} · ${fileSize(chats.bytes)}`
          : failed ? t('올리지 못했습니다', 'Not uploaded') : t('아직 백업하지 않았습니다', 'Not backed up yet')}</span>
      </SetRow>
      {chats && <SetRow ui="저장 공간 줄" item="backup-repo" name={t('백업 저장소 전체', 'Whole backup repository')}
        desc={<>{big && t('GitHub가 권하는 1GB를 넘었습니다. ', 'Over the 1 GB that GitHub recommends. ')}{t('이 컴퓨터의 전체 크기에는 넣지 않습니다.', 'Not part of the total size of this computer.')}</>}>
        <span className="muted set-size">{fileSize(chats.repoBytes)}</span>
      </SetRow>}
    </div>
  </>
}

/** 설정 › 저장 공간 (명세 93의 읽기 조각): 앱이 쌓은 것의 크기만 보인다. 지우기는 없다 */
export function StorageSettings() {
  // 폴더를 훑는 일이라 화면을 열 때마다 새로 센다 (저장해 두고 보이지 않는다). 다 셀 때까지 센 묶음부터 보인다
  const q = useQuery({ queryKey: qk.storage, queryFn: storageApi.use, staleTime: 0, gcTime: 0, refetchInterval: (s) => (s.state.status === 'success' && s.state.data?.rows.some((r) => !r.counted) ? 1000 : false) })
  if (q.isError || !q.data) return <p className="muted">{q.isError ? t(`크기를 세지 못했습니다 (${q.error.message})`, `Could not measure sizes (${q.error.message})`) : t('크기를 세는 중…', 'Measuring sizes…')}</p>
  const all = q.data.rows, counting = t('세는 중…', 'Measuring…')
  const sizeOf = (rows: StorageRow[]) => (rows.every((r) => r.counted) ? sum(rows) : counting)
  const group = (g: StorageRow['group'], title: string, ui: string) => {
    const rows = all.filter((r) => r.group === g)
    // 아직 세는 줄이 위 (파일이 많아 늦는 묶음이라 대개 가장 크다), 그다음 큰 것부터
    const full = rows.filter((r) => !r.counted || r.files > 0).sort((a, b) => Number(a.counted) - Number(b.counted) || b.bytes - a.bytes)
    if (g === 'account' && full.length === 0) return null // 계정을 더하지 않은 컴퓨터
    return <>
      <h3 className="set-h3">{title} <span className="count">{sizeOf(rows)}</span></h3>
      {full.length === 0 ? <p className="set-desc">{t('쌓인 것이 없습니다.', 'Nothing has built up.')}</p>
        : <div className="set-rows" data-ui={ui}>{full.map((r) => (
          <SetRow key={r.kind} ui="저장 공간 줄" item={r.kind} name={NAME[r.kind].name} desc={NAME[r.kind].desc}>
            <span className="muted set-size">{r.counted ? `${t(`파일 ${r.files.toLocaleString()}개`, `${r.files.toLocaleString()} ${r.files === 1 ? 'file' : 'files'}`)} · ${fileSize(r.bytes)}` : counting}</span>
          </SetRow>
        ))}</div>}
    </>
  }
  const done = all.every((r) => r.counted)
  const how = t('크기는 파일 크기의 합입니다. 작업 폴더의 꾸러미는 디스크에서 함께 쓰는 것이 많아, 실제로 차지하는 크기는 이보다 훨씬 작을 수 있습니다.', 'Sizes are the sum of file sizes. Packages in work folders mostly share space on the disk, so the space really used can be much smaller.')
  return <>
    <p className="set-desc">{t('이 컴퓨터에 앱이 쌓은 파일의 크기입니다. 노트 · 원고 · 일지 · 기록은 세지 않습니다.', 'Sizes of the files the app has built up on this computer. Notes, manuscripts, journals and records are not counted.')}</p>
    <div className="set-rows storage-all">
      <SetRow ui="저장 공간 전체 크기" name={t('전체 크기', 'Total size')} desc={done ? how : <>{t(`지금까지 ${sum(all)}입니다.`, `${sum(all)} so far.`)} {how}</>}>
        <b className="set-size">{sizeOf(all)}</b>
      </SetRow>
    </div>
    <BackedUp />
    {group('cache',t('앱이 다시 만들 수 있는 것', 'The app can make again'), '다시 만들 수 있는 것')}
    {group('kept', t('다시 만들지 못하는 것', 'Cannot be made again'), '다시 만들지 못하는 것')}
    {group('account', t('로그인 정보가 있어 지우지 않는 것', 'Holds sign-in details, never deleted'), '로그인 정보가 있는 것')}
  </>
}

// ---------- 프로젝트 (연구 저장소 하나: 요약·진술·원고·카드·자료·일지) ----------
import type { RecordTurns } from '@rw/core/contract/comments'
import type { JournalEntry } from '@rw/core'
import type { AgentRules, AgentStatusPreview, AllBodyOnlyResult, BodyOnlyResult, CreatedNote, GuideDoc, GuideList,InfoBody, InfoSaved, JournalEdited, JournalEntryReply, JournalList, MainNoteCandidates, ManuscriptCompileResult, ManuscriptInfo, ManuscriptList, ManuscriptSpot, ManuscriptView, NoteToDocBody, NoteToDocMoved, NoteToDocPlan, NoteToDocPreviewBody, MaterialFile, MaterialList, MaterialUploaded, MovedDocFolder, NoteMetaBody, Ok, OperatingDoc, OperatingDocList, RepoCommits, RepoFile, RepoTree, PartDoc, PdfBoxes, ProfileBody, ProjectInfo, ProjectIssues, RemovedProjects, RepoReply, ResearchList, ResearchListItem, ResearchOrder, ResearchSummary, RestoredCopy, RestoredNote, Saved, StatementDoc, SyncReply, SyncUpdated, TopicList, TrashedNote, TrashList, WriteCopyList } from '@rw/core/contract/research'
import type { CreateProjectDocBody, DocSide } from '@rw/core/contract/research'
import type { RecordsPublished } from '@rw/core/contract/feedback'
import type { UnsummarizedCites } from '@rw/core/contract/papers'
import { choiceParams, type ExportChoice } from './noteExport'
import { ConflictError, enc, json, req, send } from './http'

export type {
  AgentRules, BibEntry, CompileResult, DocSide, GuideDoc, OperatingDocList, OperatingDocRow,LatexProblem as Problem, ManuscriptCompileResult, ManuscriptInfo, ManuscriptPart, ManuscriptPdfStatus, ManuscriptView, NoteToDocPlan,
  MaterialFile, RepoFile, RepoTree, NoteKind, NoteState, OpenTodo, PdfBox, ProjectColor, ProjectInfo, ProjectIssues, ProjectKind, ProjectState, RemovedProject, RepoInfo, RepoSync, ResearchListItem, ResearchSummary, SourceSpot, Statement,
  Topic, TrashedNote,
} from '@rw/core/contract/research'

/** 서버가 보내는 파일 변경 알림 */
export type WorkbenchEvent =
  | { type: 'journal'; research: string; date: string }
  | { type: 'research'; research: string }
  | { type: 'preamble'; research: string }
  | { type: 'statement'; research: string; id: string; hash: string | null }
  | { type: 'comments'; research: string; target: string }
  | { type: 'tasks'; research: string; id: string }
  | { type: 'problems'; research: string }
  | { type: 'outputs'; research: string }
  /** 기록 저절로 올리기의 결과가 바뀜 (실패가 생기거나 풀림). 파일 변경이 아니다 */
  | { type: 'records-publish'; research: string }
  /** 에이전트 대화가 바뀜 (서버 routes/agentChats.ts). 파일 변경이 아니다 */
  | { type: 'agent-chat'; research: string; id: string }
  /** 터미널 세션(터미널에서 띄운 Claude Code · Codex)의 상태 (훅, 10/30) */
  | { type: 'agent-hooks'; research: null }
  /** 개인 저장소에서 피드백 처리 기록을 새로 받음 (11/4) */
  | { type: 'feedback'; research: null }
  /** 앱 안의 GitHub 로그인이 끝나거나 풀림 (11/8) */
  | { type: 'account'; research: null }
  /** Claude · Codex 계정 목록이 바뀜: 뒤에서 한도를 채움 (11/30) */
  | { type: 'agent-accounts'; research: null }
  /** 앱 업데이트 상태가 바뀜: 화면을 바꿔 끼움 · 다시 시작 대기 (11/19). AppUpdate.tsx가 다시 확인한다 */
  | { type: 'app'; research: null }
  | { type: 'plugins'; research: null }
  /** 에이전트가 쓰는 중인 글 (다 쓰기 전, 0.3초마다). 대화를 다시 받지 않고 열린 대화에 그대로 보인다 */
  | { type: 'agent-draft'; research: string; id: string; text: string }
  | { type: 'note'; research: string; file: string; hash: string | null }
  /** research.yaml sources의 파일(작업 목록·검토 문서·참고문헌)이 바뀜 */
  | { type: 'sources'; research: string }
  /** 공용 라이브러리 파일이 바뀜 (어느 프로젝트의 것도 아님). file은 라이브러리 기준 경로 */
  | { type: 'library'; research: null; part: 'concepts' | 'figures' | 'papers' | 'records' | 'study'; file: string }

/** 등록한 프로젝트 목록과 태그 */
export const researchListCalls = {
  researches: () => req('/api/researches').then((r) => json<ResearchList>(r)),

  /** 유형 · 분야 · 진행 상태 중 보낸 것만 바꾼다 */
  setProfile: (rid: string, patch: Omit<ProfileBody, 'tags'>) => req(`/api/researches/${enc(rid)}`, send('PATCH', patch)).then((r) => json<ResearchListItem>(r)),
  /** 목록에서 제거 (폴더는 그대로) · 방금 제거한 것 되돌리기 */
  removeProject: (rid: string) => req(`/api/researches/${enc(rid)}`, { method: 'DELETE' }).then((r) => json<Ok>(r)),
  restoreProject: (rid: string) => req(`/api/researches/${enc(rid)}/restore`, { method: 'POST' }).then((r) => json<ResearchListItem>(r)),
  /** 최근에 목록에서 뺀 프로젝트 (앱을 다시 켠 뒤에도 되돌릴 수 있는 것) */
  removedProjects: () => req('/api/research-removed').then((r) => json<RemovedProjects>(r)),
  /** 프로젝트 순서 (홈 카드 끌기) */
  setOrder: (ids: string[]) => req('/api/researches/order', send('PUT', { ids })).then((r) => json<ResearchOrder>(r)),
  /** 프로젝트 카드 그림 주소 (research.yaml의 image:가 있을 때만) */
  imageUrl: (rid: string, v = '') => `/api/researches/${enc(rid)}/image${v ? `?v=${enc(v)}` : ''}`,
  /** 프로젝트마다 확인이 필요한 보조 노트 수 (왼쪽 띠의 프로젝트 버튼) */
  researchIssues: () => req('/api/research-issues').then((r) => json<ProjectIssues>(r)),
  /** 답을 기다리는 에이전트 기록 하나하나 (상단바 알림 종) */
  recordTurns: () => req('/api/record-turns').then((r) => json<RecordTurns>(r)),
}

/** 연구 하나에 대한 요청들 */
export function researchApi(rid: string) {
  const base = `/api/researches/${enc(rid)}`
  return {
    /** 이 묶음의 프로젝트 id (화면 캐시 키에 쓴다) */
    rid,
    summary: () => req(base).then((r) => json<ResearchSummary>(r)),
    sync: (fetch = false) => req(`${base}/sync${fetch ? '?fetch=1' : ''}`).then((r) => json<SyncReply>(r)).then((r) => r.sync),
    repo: (fetch = false) => req(`${base}/repo${fetch ? '?fetch=1' : ''}`).then((r) => json<RepoReply>(r)).then((r) => r.repo),
    /** 「동기화하기」: 받기 또는 올리기 (10/28) */
    syncNow: () => req(`${base}/sync/now`, { method: 'POST' }).then((r) => json<SyncUpdated>(r)).then((r) => r.sync),
    syncMerge: () => req(`${base}/sync/merge`, { method: 'POST' }).then((r) => json<SyncUpdated>(r)).then((r) => r.sync),
    /** 「main으로 돌리기」 */
    toMain: () => req(`${base}/sync/main`, { method: 'POST' }).then((r) => json<SyncUpdated>(r)).then((r) => r.sync),
    /** 「커밋하고 올리기」: git에 없는 workbench/를 커밋해 올린다 (10/30) */
    publishWorkbench: () => req(`${base}/repo/workbench`, { method: 'POST' }).then((r) => json<RecordsPublished>(r)),
    journal: (days = 30) => req(`${base}/journal?days=${days}`).then((r) => json<JournalList>(r)),
    readStatement: (sid: string) => req(`${base}/statements/${enc(sid)}`).then((r) => json<StatementDoc>(r)),
    saveStatement: async (sid: string, content: string, baseHash: string): Promise<string> => {
      const r = await req(`${base}/statements/${enc(sid)}`, send('PUT', { content, baseHash }))
      if (r.status === 409) throw new ConflictError(((await r.json()) as { currentHash: string }).currentHash)
      return (await json<Saved>(r)).hash
    },
    project: () => req(`${base}/project`).then((r) => json<ProjectInfo>(r)),
    setInfo: (patch: Omit<InfoBody, 'baseHash'>, baseHash: string) => req(`${base}/info`, send('PATCH', { ...patch, baseHash })).then((r) => json<InfoSaved>(r)),
    agentStatus: () => req(`${base}/agent-status`).then((r) => json<AgentStatusPreview>(r)),
    agentRules: () => req(`${base}/agent-rules`).then((r) => json<AgentRules>(r)),
    /** 지침 파일 (명세 126): 목록 · 하나 · 본문 고치기 · 잠금. baseHash가 다르면 ConflictError */
    guides: () => req(`${base}/guides`).then((r) => json<GuideList>(r)),
    guide: (file: string) => req(`${base}/guides/doc?file=${enc(file)}`).then((r) => json<GuideDoc>(r)),
    saveGuide: (file: string, body: string, baseHash: string) => req(`${base}/guides/doc`, send('PUT', { file, body, baseHash })).then((r) => json<GuideDoc>(r)),
    // ---------- 규칙과 운영의 글과 폴더 (명세 158) ----------
    operatingDocs: () => req(`${base}/operating-docs`).then((r) => json<OperatingDocList>(r)),
    createProjectDoc: (body: CreateProjectDocBody) => req(`${base}/project-docs`, send('POST', body)).then((r) => json<OperatingDoc>(r)),
    moveProjectDoc: (file: string, side: DocSide, folder: string | null) => req(`${base}/project-docs/move`, send('POST', { file, side, folder })).then((r) => json<OperatingDoc>(r)),
    renameProjectDoc: (file: string, title: string) => req(`${base}/project-docs/title`, send('POST', { file, title })).then((r) => json<OperatingDoc>(r)),
    trashProjectDoc: (file: string) => req(`${base}/project-docs?file=${enc(file)}`, { method: 'DELETE' }).then((r) => json<TrashedNote>(r)),
    moveDocFolder: (side: DocSide, name: string, to: { side: DocSide; name: string }) => req(`${base}/project-docs/folder`, send('POST', { side, name, to })).then((r) => json<MovedDocFolder>(r)),
    noteToDocPreview: (note: string, folder: string | null) => req(`${base}/project-docs/note/preview`, send('POST', { note, folder } satisfies NoteToDocPreviewBody)).then((r) => json<NoteToDocPlan>(r)),
    noteToDoc: (note: string, folder: string | null, plan: string) => req(`${base}/project-docs/note`, send('POST', { note, folder, plan } satisfies NoteToDocBody)).then((r) => json<NoteToDocMoved>(r)),
    trashDocFolder: (side: DocSide, name: string) => req(`${base}/project-docs/folder?side=${side}&name=${enc(name)}`, { method: 'DELETE' }).then((r) => json<TrashedNote>(r)),
    lockGuide: (file: string, locked: boolean, baseHash: string) => req(`${base}/guides/lock`, send('PUT', { file, locked, baseHash })).then((r) => json<GuideDoc>(r)),
    manuscripts: () => req(`${base}/manuscripts`).then((r) => json<ManuscriptList>(r)),
    manuscript: (ms = '', o: ExportChoice = {}) => req(`${base}/manuscript?${[`ms=${enc(ms)}`, ...choiceParams(o)].join('&')}`).then((r) => json<ManuscriptView>(r)),
    topics: () => req(`${base}/topics`).then((r) => json<TopicList>(r)).then((r) => r.topics),
    readPart: (file: string) => req(`${base}/manuscript/part?file=${enc(file)}`).then((r) => json<PartDoc>(r)),
    savePart: async (file: string, content: string, baseHash: string): Promise<string> => {
      const r = await req(`${base}/manuscript/part`, send('PUT', { file, content, baseHash }))
      if (r.status === 409) throw new ConflictError(((await r.json()) as { currentHash: string }).currentHash)
      return (await json<Saved>(r)).hash
    },
    /** o: 컴파일 설정에서 고른 서식·저자·날짜 (빼면 프로젝트 서식과 처음 값) */
    compileManuscript: (ms = '', o: ExportChoice = {}) => req(`${base}/manuscript/compile?${[`ms=${enc(ms)}`, ...choiceParams(o)].join('&')}`, { method: 'POST' }).then((r) => json<ManuscriptCompileResult>(r)),
    manuscriptPdfUrl: (v: number, ms = '') => `${base}/manuscript/pdf?v=${v}&ms=${enc(ms)}`,
    /** Markdown 노트 폴더 안의 그림 (읽기 화면의 ![](파일)) */
    noteAssetUrl: (file: string, name: string) => `${base}/manuscript/asset?file=${enc(file)}&name=${enc(name)}`,
    manuscriptView: (file: string, line: number) => req(`${base}/manuscript/synctex/view?file=${enc(file)}&line=${line}`).then((r) => json<PdfBoxes>(r)),
    manuscriptEdit: (page: number, x: number, y: number, ms = '') => req(`${base}/manuscript/synctex/edit?page=${page}&x=${x}&y=${y}&ms=${enc(ms)}`).then((r) => json<ManuscriptSpot>(r)),
    materials: () => req(`${base}/materials`).then((r) => json<MaterialList>(r)),
    /** 인용했지만 정리하지 않은 논문 (명세 87) */
    unsummarizedCites: () => req(`${base}/citations/unsummarized`).then((r) => json<UnsummarizedCites>(r)),
    materialUrl: (name: string) => `${base}/materials/${enc(name)}`,
    fetchPaper: (key: string) => req(`${base}/materials/fetch/${enc(key)}`, { method: 'POST' }).then((r) => json<MaterialFile>(r)),
    openMaterial: (name: string) => req(`${base}/materials/${enc(name)}/open`, { method: 'POST' }).then((r) => json<Ok>(r)),
    /** 기록 글 속 저장소 경로 찾기 (옮긴 곳 · 지운 파일까지, body면 글 파일의 내용도) */
    repoFile: (path: string, body = false) => req(`${base}/file?path=${enc(path)}${body ? '&body=1' : ''}`).then((r) => json<RepoFile>(r)),
    /** 파일 탭에서 고친 글 저장. 읽은 뒤 바뀌었으면 ConflictError */
    saveRepoFile: (path: string, text: string, baseHash: string) => req(`${base}/file`, send('PUT', { path, text, baseHash })).then((r) => json<RepoFile>(r)),
    /** 노트에 적힌 커밋 번호 가운데 GitHub에서 열리는 것 */
    repoCommits: (shas: string[]) => req(`${base}/commits?sha=${shas.map(enc).join(',')}`).then((r) => json<RepoCommits>(r)),
    /** 프로젝트 정보 › 파일: 저장소 파일 목록과 커밋 안 한 변경 */
    repoTree: () => req(`${base}/files`).then((r) => json<RepoTree>(r)),
    repoFileRawUrl: (path: string) => `${base}/file/raw?path=${enc(path)}`,
    /** 웹 쪽을 가둔 틀로 볼 때의 주소 (서버 outputFrame.ts). iframe에도 sandbox를 함께 쓴다 (WebPage.tsx) */
    repoFileFrameUrl: (path: string) => `${base}/file/raw?view=frame&path=${enc(path)}`,
    openRepoFile: (path: string) => req(`${base}/file/open`, send('POST', { path })).then((r) => json<Ok>(r)),
    uploadMaterial: (file: File) => req(`${base}/materials/${enc(file.name)}`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: file }).then((r) => json<MaterialUploaded>(r)),
    // ---------- 메인 노트 정하기 (갈래 T2) ----------
    mainNoteCandidates: () => req(`${base}/main-note/candidates`).then((r) => json<MainNoteCandidates>(r)),
    setMainNote: (path: string, name: string, baseHash: string) => req(`${base}/main-note`, send('PUT', { path, name, baseHash })).then((r) => json<Ok>(r)),
    unsetMainNote: (path: string) => req(`${base}/main-note?path=${enc(path)}`, { method: 'DELETE' }).then((r) => json<Ok>(r)),
    /** 연구노트·계산 노트의 note.yaml 정보. baseHash는 본문이 아닌 노트 목록 줄의 머리말 해시 */
    setNoteMeta: (ms: string, patch: Omit<NoteMetaBody, 'baseHash'>, baseHash: string) => req(`${base}/notes/meta?ms=${enc(ms)}`, send('PATCH', { ...patch, baseHash })).then((r) => json<ManuscriptInfo>(r)),
    /** 연구노트·계산 노트 지우기: 15일 보관 뒤 지움 (10/4 17:04) */
    trashNote: (ms: string) => req(`${base}/notes?ms=${enc(ms)}`, { method: 'DELETE' }).then((r) => json<TrashedNote>(r)),
    noteTrash: () => req(`${base}/notes/trash`).then((r) => json<TrashList>(r)),
    restoreNote: (id: string) => req(`${base}/notes/trash/${enc(id)}/restore`, { method: 'POST' }).then((r) => json<RestoredNote>(r)),
    /** 에이전트가 덮어쓰기 전에 남긴 사본과 복원 (서버 routes/writeCopies.ts) */
    writeCopies: () => req(`${base}/write-copies`).then((r) => json<WriteCopyList>(r)),
    restoreCopy: (id: string) => req(`${base}/write-copies/${enc(id)}/restore`, { method: 'POST' }).then((r) => json<RestoredCopy>(r)),
    createNote: (kind: 'note' | 'calc', name: string, from?: string) => req(`${base}/notes`, send('POST', { kind, name, ...(from !== undefined && { from }) })).then((r) => json<CreatedNote>(r)),
    /** 연구노트·계산 노트에서 머리와 제목·저자 줄을 뗀다 (앱이 컴파일·내보내기 때 붙인다) */
    makeBodyOnly: (ms: string) => req(`${base}/manuscript/body-only?ms=${enc(ms)}`, { method: 'POST' }).then((r) => json<BodyOnlyResult>(r)),
    /** 머리나 제목 줄이 남은 연구노트·계산 노트를 모두 본문만 남긴다 */
    makeAllBodyOnly: () => req(`${base}/notes/body-only`, { method: 'POST' }).then((r) => json<AllBodyOnlyResult>(r)),
    // ---------- (갈래 T2 끝) ----------
    addJournal: (kind: 'memo', text: string, target?: string) =>
      req(`${base}/journal`, send('POST', { kind, text, target })).then((r) => json<JournalEntryReply>(r)),
    setTodo: (e: JournalEntry, done: boolean) =>
      req(`${base}/journal/${e.date}/${e.index}`, send('PATCH', { done, was: e.text, link: e.link })).then((r) => json<JournalEdited>(r)),
    editJournal: (e: JournalEntry, text: string) =>
      req(`${base}/journal/${e.date}/${e.index}`, send('PATCH', { text, was: e.text, link: e.link })).then((r) => json<JournalEdited>(r)),
    deleteJournal: (e: JournalEntry) =>
      req(`${base}/journal/${e.date}/${e.index}?was=${enc(e.text)}${e.link ? `&link=${enc(e.link)}` : ''}`, { method: 'DELETE' }).then((r) => json<Ok>(r)),
  }
}

export type ResearchApi = ReturnType<typeof researchApi>

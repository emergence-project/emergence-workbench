# 코드 안정성 검토 보고서 (2026-12-16)

## 요약

- **검토 기준**: `origin/main` 커밋 `22a3f682` (코드 수정 없이 정적 검토 + `pnpm type-check` + `nice -n 19 pnpm test` 1회 실행)
- **검증 결과**:
  - `pnpm type-check`: 통과 (전체 패키지 · 스크립트 오류 0)
  - `nice -n 19 pnpm test`: `packages/core` 55/55 통과, `apps/web` 160/160 통과, `apps/server` 279/281 통과(2,474 통과 · 2 실패 · 23 건너뜀). `src/parentLink.test.ts:32` 실패 뒤 자식 프로세스가 남아 vitest가 4분 이상 멈췄으며(`#28`), `src/setup.test.ts:40`은 로컬 `$HOME` 설정을 읽어 실패했다(`#29`).
- **총 발견**: 31건 (고위험 영역 13건)

| 심각도 | 개수 | 해당 항목 |
|---|---:|---|
| 데이터 유실 | 10 | #1, #2, #3, #4, #5, #6, #7, #8, #11, #24 |
| 멈춤 · 오류 | 9 | #10, #13, #15, #16, #17, #18, #20, #22, #28 |
| 틀린 결과 | 7 | #9, #12, #14, #19, #21, #25, #29 |
| 불편 | 5 | #23, #26, #27, #30, #31 |
| **합계** | **31** | |

### 가장 먼저 고칠 5개

1. **#1 `gitsync.ts` · `appWorktree.ts`의 `withRepoLock` 누락** — 백그라운드 자동 받기(`autoPull`) · 리베이스(`mergeDiverged`)가 30초 자동 푸시(`publishPaths`) · 에이전트 커밋과 같은 저장소에서 동시 실행되어 `index.lock` 실패나 리베이스 중 커밋 오염을 일으킨다. (데이터 유실 · 고위험)
2. **#2 `pathsync.ts` · `appWorktree.ts`의 `core.quotepath=true` 한글 경로 누락 · 덮어쓰기** — git이 비ASCII 경로를 C-이스케이프 문자열로 돌려주는데 따옴표 해제 없이 `fs.existsSync` · `blobOf` · `rmSync`에 넘겨, 한글 개념노트가 자동 푸시에서 빠지거나 `git reset --keep`에 덮일 수 있다. (데이터 유실 · 고위험)
3. **#3 대화 · 방 · 압축 · 병합 파일의 비원자적 `fs.writeFileSync`** — `agentChatsBase.ts` · `agentTidy.ts` · `pathsync.ts` 등이 임시 파일 교체 없이 덮어쓰고, 깨진 JSON/gzip을 읽을 때 조용히 건너뛰어 비정상 종료 때 대화나 병합 결과가 사라진다. (데이터 유실 · 고위험)
4. **#14 읽기 전용 · 계획 승인 전 대화의 `run > edit` 편집 차단 우회** — `commandKind`가 가중치 최댓값 하나만 돌려줘 `pnpm test && sed -i ...`가 `run`으로 판정되고, `auto.run`이나 `run:<프로그램>` 늘 허락이 켜져 있으면 편집 금지 경계를 통과한다. (틀린 결과 · 고위험)
5. **#18 모든 `chokidar.watch`의 `'error'` 리스너 누락과 `watcher.ts` 비보호 `readFileSync`** — 감시 폴더 제거 · 일시적 파일 삭제 · 파일 디스크립터 부족 시 미처리 예외로 서버 프로세스 전체가 종료된다. (멈춤 · 오류)

### 이미 알려진 버그 4건 색인

- `new_note` · `add_output` 새 파일 미커밋 → **#6**
- 앱 재시작 · 재부팅 뒤 대화 비용 누계(`result.cost`) 되돌아감 → **#12**
- 앱 재시작 때 에이전트 임시 폴더 · 로그 사라짐 → **#11**
- `paperNotesMigrate` 권한 테스트 루트 컨테이너 실패 → **#30**

---

## 1. 파일 안전

### #1. `gitsync.ts`와 `appWorktree.ts`가 `withRepoLock` 없이 git을 실행해 자동 푸시 · 리베이스가 경합함

- **심각도**: 데이터 유실
- **위치**: `apps/server/src/gitsync.ts:200-316`, `apps/server/src/routes/sync.ts:86-98`, `apps/server/src/appWorktree.ts:294-330`
- **재현 방법 / 근거**:
  - `apps/server/src/pathsync.ts:125-127`(`publishPaths`)와 `apps/server/src/appupdate.ts:239-241`(`updateApp`)은 `withRepoLock(root, ...)` 안에서 git 쓰기 명령을 직렬화한다.
  - 반면 `gitsync.ts`의 `fastForward`(`:200`), `autoPull`(`:222`), `syncNow`(`:233`), `mergeDiverged`(`:266`, `git rebase --autostash`), `switchToDefault`(`:300`)는 `withRepoLock`을 전혀 잡지 않는다.
  - 서버가 10분마다 `autoPull`을 돌리고(`routes/sync.ts:86-98`), 기록 수정 뒤 30초마다 `publishPaths`를 돌리므로(`routes/recordsPublish.ts`, `agentCommit.ts:38`), 두 작업이 같은 저장소에서 겹치면 `.git/index.lock` 충돌, 리베이스 도중 임시 인덱스 오염, `git reset --keep` 실패가 발생한다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 저장소 단위 뮤텍스(`repoLock.ts`)를 `pathsync`와 `appupdate`에만 도입하고 기존 git 동기화 · worktree · 백업 경로에 적용하지 않았다.
  - 같은 패턴:
    - `apps/server/src/appWorktree.ts:294-330`: `prepare` · `dispose` · `tidy`가 `root`에서 `git fetch`, `worktree add/remove/prune`, `branch -D`를 `withRepoLock(root)` 없이 실행한다.
    - `apps/server/src/backup.ts:144-289`: `backupWorkbenches`가 백업 저장소에서 `git pull`/`add`/`commit`/`push`를 `withRepoLock` 없이 실행한다(`routes/backup.ts:29`가 `backup` 자체 중복만 막고 다른 경로의 접근은 막지 못함).
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `gitsync.ts`의 모든 쓰기 함수(`fastForward`, `autoPull`, `syncNow`, `mergeDiverged`, `switchToDefault`), `appWorktree.ts`의 `root` git 변경, `backup.ts`의 git 동기화를 `withRepoLock(root, ...)`으로 감싼다.
  - 크기: 작음
  - 재발 방지: `publishPaths`와 `autoPull`/`mergeDiverged`를 같은 저장소에서 `Promise.all`로 동시에 10회 이상 호출해 `index.lock` 오류나 커밋 유실이 없는지 확인하는 동시성 테스트를 `gitsync.test.ts`에 추가한다.
- **고위험 영역**: 예 (`gitsync.ts` 두 컴퓨터 합치기, `appWorktree.ts` 합치기 관문 · 작업 폴더)

---

### #2. git 기본 `core.quotepath=true` 때문에 한글 · 비ASCII 경로가 자동 푸시에서 빠지거나 덮임

- **심각도**: 데이터 유실
- **위치**: `apps/server/src/git.ts:72-99`, `apps/server/src/pathsync.ts:108-109, 166-171, 198-211`
- **재현 방법 / 근거**:
  - `apps/server/src/git.ts:72-99`의 `git()`은 `-c core.quotepath=false`를 넘기지 않는다.
  - `pathsync.ts`는 `-z` 없이 `git diff --name-only`(`:108`), `git ls-files --others`(`:109`), `git diff-tree --name-only`(`:166, :169, :198, :211`)의 출력을 줄바꿈으로 쪼개 파일 경로로 쓴다.
  - git 기본값(`core.quotepath=true`)에서 한글 개념노트(`concepts/양자역학.md`)나 비ASCII 작업물 경로는 `"concepts/\354..."` 꼴의 C-이스케이프 문자열로 출력된다.
  - 결과:
    1. `publishPathsNow`(`:198-200`): `blobOf(root, 'HEAD', f)`에 따옴표 붙은 경로를 넣어 `null === null`이 되므로 해당 파일이 푸시에서 조용히 빠진다.
    2. `adoptPushed`(`:169-171`): `fs.existsSync(path.join(root, f))`가 따옴표 붙은 경로 때문에 `false`를 돌려줘 보호 검사를 통과하고, 뒤이어 `git reset --keep onTop`(`:174`)이 로컬의 미추적 · 무시된 한글 파일을 덮어쓸 수 있다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 일부 파일(`repoFiles.ts:79, 118`)만 `-z`를 쓰고, 나머지 git 호출이 `core.quotepath` 기본값과 따옴표 출력을 고려하지 않았다.
  - 같은 패턴:
    - `apps/server/src/appWorktree.ts:353, 376, 438, 445, 476-478`: `worktreeDiff`와 `worktreeRestore`가 `-z` 없이 `diff --name-only` · `ls-files`를 읽어, `fs.rmSync(path.join(dir, f))`(`:478`)가 한글 추가 파일을 지우지 못한다.
    - `apps/server/src/repoFiles.ts:61-67`: `findRepoFile`이 `git show -M --name-status`를 `-z` 없이 파싱해 한글 파일의 이름 바꿈 · 삭제 이력을 찾지 못한다.
    - `apps/server/src/appupdate.ts:151-153, 281`: `status --porcelain` · `diff --name-only` 파싱.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `git.ts`의 공통 실행기에서 기본으로 `-c core.quotepath=false`를 전달하고, 파일 목록을 받는 호출은 가능한 `-z`와 NUL 분할로 통일한다.
  - 크기: 작음
  - 재발 방지: `pathsync.test.ts`, `appWorktree.test.ts`, `repoFiles.test.ts`에 한글 · 공백이 포함된 파일명(`concepts/한글 노트.md`)의 푸시 · `adopt` · `worktreeRestore` · 이동 이력 추적 테스트를 추가한다.
- **고위험 영역**: 예 (`appWorktree.ts` · 자동 동기화 `pathsync.ts`)

---

### #3. 대화 · 방 · 압축 · 병합 파일에 비원자적 `fs.writeFileSync`를 써서 비정상 종료 때 파일이 깨지고 버려짐

- **심각도**: 데이터 유실
- **위치**: `apps/server/src/agentChatsBase.ts:250, 340`, `apps/server/src/agentTidy.ts:36, 48, 73`, `apps/server/src/pathsync.ts:63, 238`, `apps/server/src/fsutil.ts:8, 21-36`
- **재현 방법 / 근거**:
  - `agentChatsBase.ts:340`은 대화 이벤트마다 `fs.writeFileSync(this.fileOf(c.id), JSON.stringify(...))`로 원본 JSON을 직접 덮어쓴다.
  - 서버가 `launchctl kickstart -k`(SIGKILL)나 정전으로 쓰기 도중 종료되면 반쪽 JSON이 남고, 재시작 시 `agentChatsBase.ts:250`(`catch { /* 깨진 파일은 건너뛴다 */ }`)가 그 대화를 조용히 버린다.
  - `agentTidy.ts:36`은 `fs.writeFileSync(packFile(...), zlib.gzipSync(...))`로 압축 파일을 비원자적으로 쓰며, 파일이 깨지면 `unpack`(`:48`)이 `catch`에서 오류를 삼키고 `c.items`를 비운 채 `delete c.packed`로 영구 손실시킨다.
  - `pathsync.ts:238`은 3-way 병합 결과를 `fs.writeFileSync(path.join(root, f), text)`로 비원자적으로 덮어쓰며, 앞선 `hash-object` 확인(`:234`)과 쓰기(`:238`) 사이에 `await`가 있어 그 사이 사용자 · 에이전트가 저장한 내용을 덮어쓸 수 있다(TOCTOU).
  - 보조 유틸리티 `fsutil.ts:21-36`(`writeAtomic`)도 `writeFileSync`/`renameSync` 실패 시 임시 파일(`.tmp`)을 지우지 않아 찌꺼기가 남고, `fsutil.ts:8`(`isInside`)은 `dir` 끝에 `/`가 있으면 `dir + path.sep`이 `//`가 되어 오판한다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: `fsutil.ts`에 `writeAtomic`이 있지만 많은 상태 · 사용자 파일 쓰기가 여전히 `fs.writeFileSync`를 직접 부른다.
  - 같은 패턴:
    - `apps/server/src/agentRoom.ts:99, 278, 293` (방 상태 · 판정 로그 JSON)
    - `apps/server/src/agentTidy.ts:73` (중앙 메모)
    - `apps/server/src/libraryRecordsDir.ts:103` (병합 기록 파일을 비원자적으로 쓴 직후 `:104`에서 원본 `rmSync`)
    - `apps/server/src/routes/materials.ts:40` (업로드 자료 파일, 최대 200MB를 메모리에 올린 뒤 비원자적 쓰기 + `existsSync` TOCTOU)
    - `apps/server/src/devices.ts:105`, `apps/server/src/deviceServer.ts:42`, `apps/server/src/appKey.ts:81`, `apps/server/src/backup.ts:252, 260`, `apps/server/src/accountSync.ts:316, 342`, `apps/server/src/aboutChecks.ts:80`
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법:
    1. `fsutil.ts`의 `writeAtomic`에 `try/catch`로 실패 시 임시 파일 삭제와 `dir` 끝 슬래시 정규화(`isInside`)를 넣는다.
    2. 위 상태 · 기록 · 병합 파일 쓰기를 모두 `writeAtomic`으로 교체한다(`pathsync.ts:238`은 `fs.readFileSync`로 직전 내용 해시를 재확인하거나 동일 락 안에서 처리).
    3. `agentChatsBase.ts:250`과 `agentTidy.ts:48`은 파싱 실패 시 파일을 지우거나 무시하지 말고 `.corrupt`로 보존하고 경고를 남긴다.
  - 크기: 중간
  - 재발 방지: `scripts/ci/`에 서버 소스에서 금지 대상 경로의 `fs.writeFileSync` 직접 호출을 검출하는 정적 검사를 추가하고, `agentChatsBase.test.ts` · `agentTidy.test.ts`에 손상 파일 보존 테스트를 넣는다.
- **고위험 영역**: 예 (`agentTidy.ts` 자동 정리, `agentChatsBase.ts` chat 실행기 저장, `pathsync.ts`)

---

### #4. 구 `.workbench/` 이전(`libraryRecordsDir.ts`)이 같은 id 카드의 새 답을 확인 없이 삭제함

- **심각도**: 데이터 유실
- **위치**: `apps/server/src/libraryRecordsDir.ts:52-58, 60-63, 101-106`
- **재현 방법 / 근거**:
  - `mergeRecordFile`(`:52-58`)은 새 파일(`.workbench/comments/*.md`)에 이미 같은 `c.id`가 있으면 옛 파일(`workbench/comments/*.md`)의 카드를 건너뛴다(`!have.has(c.id)`).
  - 이어서 `:103-104`가 새 파일을 덮어쓰고 원본 옛 파일을 즉시 `fs.rmSync(src)`로 삭제한다.
  - 다른 컴퓨터의 구버전 앱이 기존 카드 id 아래에 새 `### 답 · ...`이나 본문 수정을 붙인 경우, 새 앱이 이전하면서 그 변경분을 확인 없이 영구 삭제한다.
  - 추가로 `isRecordFile`(`:60-63`)은 깊이 2(`comments/*.md`)만 인정해 `comments/archive/*.md`를 제외하므로, 보관 파일이 충돌하면 `out.kept`에 남아 읽을 때마다 경고가 반복된다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: `paperNotesMigrate.ts`는 원본을 `.migrated`에 남기고 `changedSince`를 검사하는 반면, `libraryRecordsDir.ts`는 카드 id 존재 여부만 보고 원본을 즉시 지웠다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: 같은 id 카드의 본문/답변 목록이 다르면 `comments` 병합 규칙(답변 합집합 · 더 긴 본문 유지 또는 충돌 복사본 보관)을 적용하고, 원본을 바로 `rmSync`하는 대신 백업하거나 내용 일치 시에만 삭제한다. `isRecordFile`에 `comments/archive/*.md`도 포함한다.
  - 크기: 작음
  - 재발 방지: `libraryRecordsDir.test.ts`에 「같은 id 카드에 옛 파일 쪽에만 새 답이 달린 경우 답이 보존됨」과 「`comments/archive/*.md` 이전」 테스트를 추가한다.
- **고위험 영역**: 아니오 (파일을 저절로 지우는 코드이므로 `HIGH_RISK_AREAS` 「그런 일을 새로 하는 코드」에 준해 검토 필요)

---

### #5. `gitsync.ts`의 `mergeDiverged`가 `rebase --autostash` 충돌 뒤 절반 리베이스된 상태를 남기고 실패 안내가 틀림

- **심각도**: 데이터 유실
- **위치**: `apps/server/src/gitsync.ts:288-293`
- **재현 방법 / 근거**:
  - `mergeDiverged`는 `git rebase --quiet --autostash @{upstream}`(`:288`)을 실행하고, 실패하면 `catch`에서 `git rebase --abort`(`:290`)를 부른 뒤 「아무것도 바꾸지 않았습니다」를 돌려준다(`:291`).
  - 리베이스 자체는 성공하고 마지막 자동 `stash pop` 단계에서 작업 트리 충돌이 나면, `.git/rebase-merge` 디렉터리가 이미 삭제된 상태이므로 `git rebase --abort`는 아무것도 되돌리지 못한다.
  - 결과적으로 `HEAD`는 이미 리베이스되어 있고, 작업 트리에는 충돌 마커가 남거나 자동 stash가 스택에 남는데도 사용자에게는 「아무것도 바꾸지 않았습니다」라고 잘못 알린다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 리베이스 전 `HEAD` 커밋을 기록하지 않고 `rebase --abort`만으로 원복된다고 가정했다.
  - 같은 패턴: `apps/server/src/gitsync.ts:242-254`의 `syncNow`는 `--ff-only`만 써서 안전하나, 리베이스를 쓰는 `mergeDiverged`가 유일하게 이 문제를 가진다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: 리베이스 전 작업 트리가 더러우면 명시적으로 `git stash create` 또는 선커밋/거절로 분리하거나, 리베이스 전 `origHead`를 저장해 `autostash` 단계 실패 시 실제 상태를 검사해 사용자에게 충돌 · stash 존재를 정확히 안내한다(또는 더러운 작업 트리에서는 `mergeDiverged`를 막고 커밋/정리를 먼저 안내한다).
  - 크기: 작음
  - 재발 방지: `gitsync.test.ts`에 「원격과 갈라진 상태에서 리베이스는 성공하지만 로컬 미커밋 변경과 충돌하는 경우」 테스트를 추가해 작업 트리 · stash · 오류 메시지를 검증한다.
- **고위험 영역**: 예 (`gitsync.ts` 두 컴퓨터 합치기)

---

### #6. [알려진 버그 #1] `new_note` · `add_output` 등 에이전트가 만들거나 고친 파일이 git에 커밋되지 않음

- **심각도**: 데이터 유실
- **위치**: `apps/server/src/agentCommit.ts:22-39`, `apps/server/src/routes/agentEdits.ts:63, 290`, `apps/server/src/routes/manuscript.ts:124`, `apps/server/src/routes/outputs.ts:73`, `apps/server/src/routes/concepts.ts:134`, `apps/server/src/routes/tasks.ts:24-40`, `apps/server/src/routes/topics.ts:42-60`, `apps/server/src/routes/notes.ts`
- **재현 방법 / 근거**:
  - `commitAgentWrite`는 `routes/agentEdits.ts:63` (`POST /api/agent-edits/write`)에서만 호출되고, `commitTakenSuggestion`은 `routes/agentEdits.ts:290`에서만 호출된다.
  - `new_note`(`mcp.ts:470` → `POST /api/researches/:rid/notes` → `routes/manuscript.ts:124`)는 `note.md` · `note.yaml`을 생성하지만 커밋하지 않는다.
  - 이어서 에이전트가 그 노트를 `edit_note`로 고쳐도 `cleanBeforeAgent`(`agentCommit.ts:22-31`)가 `git status --porcelain -- <rel>`에 `??`(미추적)이 찍혀 있으면 `null`을 돌려주므로, 이후 편집까지 계속 커밋되지 않는다.
  - 미커밋 상태로 방치된 새 노트 · 작업물은 다른 컴퓨터로 동기화되지 않고, 작업 트리 정리나 실수 시 복구 이력이 없다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: `edit_note` · `edit_concept` 경로에만 에이전트 커밋을 붙였고, 다른 MCP 쓰기 API에는 커밋 경로가 없다.
  - 같은 패턴 (에이전트 MCP가 호출하지만 `commitAgentWrite`를 부르지 않는 쓰기 라우트 전체):
    - `add_output` (`mcpOutputs.ts:46` → `POST /api/researches/:rid/outputs`, `routes/outputs.ts:73`)
    - `edit_concept` 제목 변경/파일 이동 (`mcp.ts:487` → `POST /api/concepts/:id/title`, `routes/concepts.ts:134`)
    - `add_task` · `report_task` · `checkpoint_task` (`mcpTasks.ts:66, 99, 116` → `routes/tasks.ts:24, 33, 36`)
    - `new_topic` · `note_topics` (`mcpTopics.ts:28, 38` → `routes/topics.ts:42`, `routes/notes.ts` `PATCH /notes/head`)
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법:
    1. 에이전트 호출(`x-rw-agent` 헤더 또는 에이전트 이름 전달)로 새 파일(`new_note`, `add_output`, `add_task`, `new_topic`, `note_topics`, `report_task` 등)을 만들거나 바꿀 때 생성/변경된 경로 묶음을 `commitAgentWrite`로 커밋한다.
    2. `commitAgentWrite`가 다중 경로(`string[]`, 예: `note.md` + `note.yaml`, 작업물 파일 + `outputs.yaml`)를 한 커밋으로 올릴 수 있게 확장한다.
  - 크기: 중간
  - 재발 방지: `agentCommit.test.ts`와 `mcp.test.ts`에 `new_note` 직후 git 커밋 생성 + 연이은 `edit_note` 커밋 성공, `add_output`/`add_task`/`new_topic` 호출 후 `git status`가 깨끗한지 확인하는 테스트를 추가한다.
- **고위험 영역**: 아니오 (단, `pathsync.ts` 호출 시 #1 · #2와 함께 점검 필요)

---

### #7. `outputs.ts` 고정 임시 파일명 경합과 `noteTrash.ts` 초 단위 충돌 · 부분 복구

- **심각도**: 데이터 유실
- **위치**: `apps/server/src/outputs.ts:344-349, 419-422`, `apps/server/src/noteTrash.ts:26, 32-38, 82-83, 92-98, 121-127`
- **재현 방법 / 근거**:
  - `outputs.ts:419-422`(`addOutput`)는 복사 임시 파일 이름을 `.${name}.incoming`으로 고정한다. 같은 이름의 작업물을 두 대화나 병렬 도구 호출이 동시에 올리면 서로의 `.incoming` 파일을 덮어쓰거나 `renameSync`에서 `ENOENT`가 난다. `newId`(`:344-349`)도 확인-생성 사이 TOCTOU가 있다.
  - `noteTrash.ts:92-98`(`trashFiles`)는 휴지통 폴더 ID를 초 단위 타임스탬프(`${stem}-${YYYYMMDDTHHMMSS}`)로 만들고 `fs.mkdirSync(dest, { recursive: true })` 뒤 `fs.renameSync`를 실행한다. 같은 초 안에 같은 이름의 노트를 두 번 지우면(또는 지우기→복원→지우기) 이전 휴지통 파일을 조용히 덮어쓴다.
  - `noteTrash.ts:82-83`(`restoreNote`)은 `fs.renameSync(dir, target)` 전에 `trash.yaml`을 먼저 삭제하므로, `renameSync`가 실패하면 원래 경로 메타정보가 영구 유실된다.
  - `noteTrash.ts:26`은 `fs.readFileSync(yaml, 'utf8').includes(info.main)` 부분 문자열 검사여서 주석이나 다른 경로에 같은 문자열이 포함되면 정상 노트 삭제를 잘못 막는다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 임시 파일 · 휴지통 ID에 무작위 접미사가 없고, 복원 시 메타 삭제와 파일 이동 순서가 뒤집혀 있다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `outputs.ts`의 임시 파일명에 `crypto.randomBytes(4).toString('hex')`를 붙인다. `noteTrash.ts`는 휴지통 폴더 생성 시 충돌 회피 접미사(또는 `{ recursive: false }` 재시도)를 두고, `restoreNote`는 `renameSync` 성공 뒤에 `trash.yaml`을 지우며, 메인 노트 여부는 파싱된 `research.yaml`의 `sources.manuscript`에서 비교한다.
  - 크기: 작음
  - 재발 방지: `outputs.test.ts`에 동시 `addOutput` 테스트, `noteTrash.test.ts`에 같은 시각(`now` 동일) 연속 `trashFiles` 호출 시 둘 다 보존되는 테스트를 추가한다.
- **고위험 영역**: 아니오

---

### #8. `comments.ts`의 `addComment`가 심볼릭 링크 검사 없이 `fs.appendFileSync`를 호출함

- **심각도**: 데이터 유실
- **위치**: `apps/server/src/comments.ts:154`
- **재현 방법 / 근거**:
  - `fsutil.ts:17`(`writeAtomic`)과 `linkedTodoWrite.ts:19`는 악의적이거나 잘못된 심볼릭 링크를 따라 저장소 밖 파일(`~/.zshrc` 등)에 쓰지 않도록 링크를 검사한다.
  - 반면 `comments.ts:154`는 `fs.appendFileSync(file, ...)`를 직접 호출한다. `workbench/comments/<대상>.md`가 심볼릭 링크이면 대상 파일을 따라가 덧붙인다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: `addComment`만 기존 파일 끝에 덧붙이기 위해 `writeAtomic` 대신 `appendFileSync`를 썼다.
  - 같은 패턴: `apps/server/src/pdfRecords.ts:75` (`fs.appendFileSync(pdfFile, ...)`, 단 PDF 파일 생성 흐름).
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `addComment`에서 쓰기 전에 `lstatSync`로 심볼릭 링크를 거부하거나 `writeAtomic`으로 교체한다.
  - 크기: 작음
  - 재발 방지: `comments.test.ts`에 `workbench/comments/<target>.md`가 외부 파일을 가리키는 심볼릭 링크일 때 거부되는 테스트를 추가한다.
- **고위험 영역**: 아니오

---

### #9. `feedbackMerge.ts`가 키 순서에 민감한 `JSON.stringify`와 문자열 사전순 시각 비교로 오충돌 · 잘못된 판정 선택을 냄

- **심각도**: 틀린 결과
- **위치**: `apps/server/src/feedbackMerge.ts:28, 36, 73-78`
- **재현 방법 / 근거**:
  - `:28`의 `same = (a, b) => JSON.stringify(a) === JSON.stringify(b)`는 객체 키 순서가 다르면 같은 값도 다르다고 본다. 두 컴퓨터에서 YAML 직렬화 순서가 달라지면 `merge3`(`:36`)가 불필요한 `CONFLICT`를 내거나 `keepBothVerdicts`(`:78`)의 `union`에 중복 항목이 쌓인다.
  - `:73-74`의 `keepBothVerdicts`는 판정 시각을 `String(v.edited ?? v.at ?? '')` 문자열 사전순으로 비교한다. 타임존 오프셋(`+09:00` vs `Z`)이나 초/밀리초 표기가 섞이면 더 이른 판정이 최신 판정으로 잘못 채택된다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 구조적 동등 비교와 시각 파싱(`Date.parse`) 대신 단순 문자열 비교를 사용했다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `same`을 키 정렬 정규화(또는 Node `util.isDeepStrictEqual`)로 바꾸고, 시각 비교는 `Date.parse` 수치 비교(파싱 불가 시 문자열 폴백)로 바꾼다.
  - 크기: 작음
  - 재발 방지: `feedbackMerge.test.ts`에 키 순서가 다른 동일 YAML 객체 병합, `+09:00`과 `Z` 타임존이 섞인 판정 비교 테스트를 추가한다.
- **고위험 영역**: 예 (`feedbackMerge.ts` 두 컴퓨터 합치기)

---

## 2. 에이전트 대화 · 재시작 · 권한 판정

### #10. 정상 종료(`app.close()` → `stopAll()`)가 실행 중인 대화를 `'stopped'`로 덮어 재시작 자동 이어 가기를 깨고, 서비스 모드 `server.ts`에는 종료 신호 처리기가 없음

- **심각도**: 멈춤 · 오류
- **위치**: `apps/server/src/routes/agentChats.ts:229`, `apps/server/src/agentChats.ts:520-524`, `apps/server/src/agentChatsRun.ts:382, 426`, `apps/server/src/agentChatsBase.ts:225`, `apps/server/src/server.ts:316-329`
- **재현 방법 / 근거**:
  - `server.ts:316-329`는 `RW_EXIT_WITH_PARENT=1`(설치판 데스크톱 앱)일 때만 `app.close()`를 부르며, 실사용 `launchd` 서비스(`scripts/serve.sh`)나 `pnpm start`에는 `SIGTERM`/`SIGINT` 핸들러가 없다. 그래서 서비스 재시작(`launchctl kickstart -k`) 시 `app.close()` · SQLite `close()` · 진행 중 쓰기 정리 없이 프로세스가 즉시 죽는다.
  - 반대로 설치판 앱 등에서 `app.close()`가 정상 호출되면 `routes/agentChats.ts:229`가 `chats.stopAll()`을 부른다.
  - `stopAll()`(`agentChats.ts:520-524`)은 실행 중인 대화의 `abort.abort()`를 호출하고, `agentChatsRun.ts:382, 426`은 이를 사용자 중지로 처리해 `this.finish(c, 'stopped')`로 디스크에 `state: 'stopped'`를 저장한다.
  - 다음 기동 시 `agentChatsBase.ts:225`는 `LIVE.has(c.state)`(`'running' | 'waiting' | 'queued'`)인 대화만 `restarted`로 기록해 자동 이어 가기(`resumeRestarted`)와 끊긴 명령 감지(`interruptedCommands`)를 수행하므로, 정상 종료된 실행 중 대화는 자동 이어 가기에서 완전히 누락된다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 「사용자가 멈춤 버튼을 누른 종료」와 「앱 재시작 · 종료로 인한 중단」이 같은 `abort` 경로와 `'stopped'` 상태를 공유한다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법:
    1. `stopAll()`이 `this.closing = true`를 세운 뒤 `abort`할 때는 `agentChatsRun.ts`가 `c.state`를 `'stopped'`로 덮어쓰지 않고(또는 전용 재개 플래그 `interruptedByShutdown: true`를 원자적으로 기록해) 다음 기동에서 `restarted`로 이어 가게 한다.
    2. `server.ts`에 `SIGTERM`/`SIGINT` 핸들러를 붙여 `app.close()`(시간 제한 5초)를 호출해 SQLite · 파일 감시 · 대화 저장을 깔끔히 마친 뒤 종료한다.
  - 크기: 중간
  - 재발 방지: `agentChats.test.ts`에 「실행 중인 대화가 있을 때 `app.close()` 후 새 `buildApp`으로 다시 열면 `resumeRestarted`가 자동으로 이어 간다」 테스트를 추가한다.
- **고위험 영역**: 예 (`agentChats.ts`, `agentChatsRun.ts`, `agentChatsBase.ts` chat 실행기)

---

### #11. [알려진 버그 #3] 앱 재시작 · 재부팅 때 에이전트 임시 폴더 · 작업 폴더의 무시 파일 · 로그가 사라짐

- **심각도**: 데이터 유실
- **위치**: `apps/server/src/appWorktreeTidy.ts:33-35`, `apps/server/src/appWorktree.ts:280-284, 319-330`, `apps/server/src/agentFeedbackTick.ts:490-506`, `apps/server/src/routes/agentChats.ts:191`, `apps/server/src/agentExtras.ts:120`, `apps/server/src/agentChatsBase.ts:221`
- **재현 방법 / 근거**:
  - 원인 경로가 세 가지 겹쳐 있다:
    1. **무시된 파일 · 로그가 든 작업 폴더 자동 삭제**: `appWorktreeTidy.ts:33-35`의 `clean(dir)`은 `git status --porcelain -- . ':(exclude)mockups'`만 검사한다. `.gitignore`에 걸린 임시 폴더 · `.log` · 빌드/실험 산출물은 출력에 나타나지 않아 `clean(dir) === true`가 된다. 재시작 2분 뒤 실행되는 `tidyWorktrees`(`routes/agentChats.ts:191`, `agentFeedbackTick.ts:490-506`)는 재시작 직후 `this.sessions`가 비어 있는 상태에서 `clean && pushed`로 판정하고 `git worktree remove --force` + `fs.rmSync(dir, { recursive: true, force: true })`(`appWorktree.ts:280-284`)로 폴더 전체를 지운다.
    2. **`clean` 확인과 `remove` 사이의 비동기 경합**: `appWorktree.ts:319-330`(`tidy`)은 `await clean(dir)` 뒤 네트워크 호출인 `await pushed(...)`(`gh pr list`, `git fetch`)를 기다린 다음 `remove(dir)`를 부른다. 그 사이 새 작업이나 재개된 대화가 만든 파일이 `--force`로 삭제된다.
    3. **시스템 임시 폴더(`/tmp`, `$TMPDIR`)와 백그라운드 로그 소실**: `agentExtras.ts:120`은 스킬 플러그인 임시 폴더를 `os.tmpdir()`에 두고, 에이전트 셸 명령이 관행적으로 `/tmp` · `$TMPDIR`에 임시 결과 · 로그를 쓰는데 macOS 재부팅 시 `/tmp`와 `/var/folders/.../T/`가 정리된다(`「추정」`: 재부팅이 아닌 단순 서비스 재시작 때 `/tmp` 파일이 사라졌다면 `launchctl kickstart -k`가 자식 프로세스 그룹을 끊으며 Claude Code 백그라운드 작업이 정리되거나 `appWorktree.ts` 자동 정리가 작업 폴더를 치웠을 가능성이 높다). 또한 `agentChatsBase.ts:221`은 재시작 시 `jobs`를 모두 종료 처리한다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 자동 정리(`appWorktreeTidy`)가 git 추적/미추적만 보고 `.gitignore` 산출물과 진행 중 재개를 구분하지 못하며, 임시 경로가 영속 폴더와 분리되어 있지 않다.
  - 같은 패턴: `scripts/ci/test-tmp.mjs:54-61`은 이전 실행의 `rw-testrun-*` 폴더를 시작/종료 시 일괄 정리한다(테스트 전용).
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법:
    1. `appWorktreeTidy.ts`의 `clean` 직후가 아니라 삭제 직전에도 `withRepoLock` 안에서 `clean`과 세션 활성 여부를 재확인한다.
    2. 보관/완료 후 일정 유예 시간(예: 24시간) 이전이거나 에이전트 임시 산출물 전용 폴더(예: `.rw-tmp/` 또는 `logs/`)가 최근 수정된 작업 폴더는 자동 삭제에서 건너뛴다.
    3. 에이전트 안내와 환경 변수에 재시작을 넘겨야 하는 임시 로그/산출물 경로를 `/tmp` 대신 앱 설정 폴더 아래 영속 경로(예: `<configDir>/agent-scratch/<chatId>/`)로 제공한다.
  - 크기: 중간
  - 재발 방지: `appWorktreeTidy.test.ts`에 「`.gitignore` 대상 로그/임시 폴더가 최근 수정되었거나 `pushed` 대기 중 새 파일이 생긴 경우 삭제하지 않음」 테스트를 추가한다.
- **고위험 영역**: 예 (`appWorktreeTidy.ts` 자동 정리, `appWorktree.ts`, `agentFeedbackTick.ts`)

---

### #12. [알려진 버그 #2] 앱 재시작 · 재부팅 뒤 대화 비용 누계(`result.cost`)와 월 지출 추정이 옛 값으로 돌아가거나 누락됨

- **심각도**: 틀린 결과
- **위치**: `apps/server/src/agentRunner.ts:99`, `apps/server/src/agentSpend.ts:53-63`, `apps/server/src/mcpCentralRead.ts:100-101`, `apps/server/src/agentPrompts.ts:397`, `apps/server/src/agentChatsBase.ts:333-339`, `apps/web/src/agentTokens.ts:28-37`, `apps/web/src/AgentChatInfo.tsx:101-102`
- **재현 방법 / 근거**:
  - `agentRunner.ts:99`는 SDK 결과의 `m.total_cost_usd`를 그대로 `result.cost`에 저장한다. 그런데 `total_cost_usd`는 대화 전체 누계가 아니라 **현재 `query()` 프로세스(또는 세션 재개 스냅샷)의 실행 누계**다.
  - 앱 재시작 · 재부팅(또는 유휴 종료 후 `resume`) 뒤 새 `query()`가 돌면 `m.total_cost_usd`가 `$0` 또는 이전 스냅샷 값으로 내려간다.
  - 이 값을 잘못 읽는 곳이 4곳 있다:
    1. `mcpCentralRead.ts:100-101` (`chatDigest`): 마지막 `result.cost` 하나만 그대로 `cost so far $${result.cost.toFixed(2)}`로 출력한다. 재시작 뒤 직전 턴 비용이 `$0.12`면 대화 전체 비용이 `$0.12`로 되돌아간 것처럼 보인다.
    2. `agentPrompts.ts:397`: 곁 질문/요약용 대화 다이제스트도 `it.spent` 대신 `it.cost`를 `(turn cost about $${it.cost.toFixed(2)})`로 출력한다.
    3. `agentSpend.ts:57-61` (`noteClaudeSpend`): `cost < last ? cost : cost - last`로 차분을 구한다. 재개된 새 `query()`가 `$0`부터 시작해 이번 턴에 `$0.80`을 썼는데 직전 `last`가 `$0.50`이면 `cost >= last` 분기를 타 `$0.80 - $0.50 = $0.30`만 더해 **`$0.50`을 과소 계상**한다. 또 `agent-spend.json`이 없거나 `MAX_SESSIONS(2000)`에서 밀려 `last === undefined`인데 `parent`가 있으면 `:58`이 `add = 0`을 돌려줘 그 턴 비용이 통째로 빠진다.
    4. `apps/web/src/AgentChatInfo.tsx:101-102` + `agentTokens.ts:28-37`: `costOf(results)`가 현재 `chat.items`에 남은 `result` 항목만 합산한다. 대화가 길어져 `agentChatsBase.ts:333-339`(`MAX_ITEMS = 400`)로 앞쪽 `result` 항목이 잘려 나가면 화면의 대화 총비용이 과거보다 줄어든다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 「프로세스 누적값(`result.cost`)」과 「턴 증가분(`result.spent`)」과 「대화 전체 누적값(`chat.totalCost`)」을 구분해 영속 필드로 유지하지 않았다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법:
    1. `query()` 인스턴스별로 직전 `total_cost_usd`를 메모리(같은 프로세스 내 연속 턴)로만 차감해 정확한 턴 비용(`spent`)을 계산한다(새 `query()`가 뜰 때는 이전 세션 누적 포함 여부를 SDK 계약대로 구분하거나 `usage` 토큰 단가 교차 검증).
    2. 대화 저장 구조(`Stored`)에 단조 증가하는 영속 필드 `totalCost` · `totalTokens`를 두고, 턴 종료마다 `spent`를 더해 `MAX_ITEMS=400` 트리밍과 재시작 뒤에도 누계가 줄어들지 않게 한다.
    3. `mcpCentralRead.ts:101`, `agentPrompts.ts:397`, `AgentChatInfo.tsx`가 `totalCost`와 `it.spent`를 쓰도록 통일한다.
  - 크기: 중간
  - 재발 방지: `agentSpend.test.ts`와 `agentChats.test.ts`에 「재시작 후 새 `query()`가 `total_cost_usd`를 0부터 보고할 때(이전 값보다 큰 값 · 작은 값 모두) 누계가 줄어들지 않고 정확히 합산됨」과 「400줄 트리밍 뒤에도 `totalCost` 유지」 테스트를 추가한다.
- **고위험 영역**: 예 (`agentRunner.ts`, `agentSpend.ts`, `agentChatsRun.ts` chat 실행기)

---

### #13. `chat-readonly.ts`가 일반 객체 프로토타입 조회를 해 `toString` · `valueOf` · `constructor` 낱말에서 판정 크래시 · 오허용을 냄

- **심각도**: 멈춤 · 오류
- **위치**: `packages/core/src/chat-readonly.ts:25, 101, 146, 207, 513`
- **재현 방법 / 근거**:
  - `PROGRAMS`, `FETCH_PROGRAMS`, `GIT`, `GH`, `PKG` 등이 모두 일반 JS 객체(`Record<string, Rule>`)이고, 조회 시 `Object.hasOwn`을 검사하지 않는다(`:513`: `const rule = programs[prog.split('/').pop()!]; if (!rule || !rule(w.slice(1))) return 'no'`).
  - 에이전트가 `valueOf` · `hasOwnProperty` 같은 단어를 명령 첫머리에 쓰면 `Object.prototype.valueOf`가 함수로 반환되어 `rule(args)` 호출 시 `TypeError: Cannot convert undefined or null to object`가 발생해 권한 판정(`canUseTool`)이 크래시한다.
  - `toString`이나 `constructor`는 `Object.prototype.toString(args)` → `"[object Undefined]"`(truthy) 또는 `Object(args)`(truthy)를 돌려줘 `stateOnlyCommand("toString")` / `stateOnlyCommand("constructor")`가 `'ok'`로 잘못 허용된다.
  - 같은 조회가 `sub`(`:25`), `ghSub`(`:101`), `gitRule`(`:146`), `findRule`(`:207`)에도 있어 `git hasOwnProperty`, `gh pr valueOf`, `pnpm hasOwnProperty`, `find . -exec valueOf \;` 모두 같은 오류를 낸다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 허용 목록 딕셔너리를 `Map`이나 `Object.create(null)` 대신 일반 객체로 두고 `table[key]`로 바로 호출했다.
  - 같은 패턴: `apps/server/src/agentCommit.ts:11, 16` (`NAMES[key]`, 문자열이라 크래시는 안 나지만 `agent="toString"`이면 함수 반환 가능).
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `chat-readonly.ts`의 모든 조회 헬퍼에 `Object.hasOwn(table, key)` 검사(또는 `Map` / `Object.assign(Object.create(null), ...)` 적용)를 넣는다.
  - 크기: 작음
  - 재발 방지: `packages/core/src/chat-readonly.test.ts`에 `constructor`, `toString`, `valueOf`, `hasOwnProperty`, `__proto__`를 최상위 · `git` · `gh` · `pnpm` · `find -exec` 위치에 넣었을 때 예외 없이 모두 `'no'`를 돌려주는 테스트를 추가한다.
- **고위험 영역**: 예 (`packages/core/src/chat-readonly.ts` 권한 · 명령 판정)

---

### #14. 읽기 전용 · 계획 승인 전 대화에서 `WEIGHT.run > WEIGHT.edit` 때문에 `pnpm test && sed -i ...`가 편집 차단을 우회함

- **심각도**: 틀린 결과
- **위치**: `packages/core/src/chat-auto.ts:47, 143`, `apps/server/src/agentPolicy.ts:420-447`
- **재현 방법 / 근거**:
  - `chat-auto.ts:47`은 `WEIGHT = { read: 0, edit: 1, run: 2, web: 3, delete: 4, outside: 5 }`로 한 줄의 명령을 가장 무거운 종류 **하나**로만 축약한다.
  - `agentPolicy.ts:431-433`의 읽기 전용(`ctx.write === 'read'`) · 계획 승인 전(`gated`) 편집 차단은 `if (does === 'edit' || does === 'delete')` 분기에서만 실행된다.
  - 따라서 `pnpm test && sed -i '' 's/a/b/' note.md`나 `node -e '' && echo x > note.md`처럼 `run`(2)과 `edit`(1)을 이으면 `commandKind`가 `'run'`을 돌려준다.
  - `agentPolicy.ts:439-447`의 `if (does === 'run')` 분기는 `ctx.write === 'read'`나 `gated`를 검사하지 않으므로, `auto.run`이 켜져 있거나 `run:pnpm test`가 늘 허락되어 있으면 읽기 전용 대화에서도 파일 편집이 묻지 않고 통과한다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 복합 명령의 여러 효과 집합(`Set<ChatKind>`)을 단일 스칼라(`ChatKind`)로 합치면서 `edit` 정보가 `run`에 가려진다.
  - 참고: `STATUS.md`에도 같은 문제가 기록되어 있으며, `chat-auto.ts:130`과 `chat-auto.ts:198` 주석이 이 가중치 역전 문제를 부분적으로 의식하고 있으나 `run` + `edit` 일반 조합은 여전히 열려 있다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `commandKinds(cmd, o): Set<ChatKind>`(또는 `commandKind`와 함께 `hasEdit`/`hasDelete` 플래그)를 계산해, `ctx.write === 'read'` 또는 `gated`일 때는 줄 안의 어느 한 조각이라도 `edit` · `delete`를 포함하면 다른 조각이 `run`이더라도 무조건 거절(`deny`)한다.
  - 크기: 중간
  - 재발 방지: `agentPolicy.test.ts`에 읽기 전용 대화(`auto.run=true` 및 `always=['run:pnpm test']`)와 계획 승인 전 대화에서 `pnpm test && sed -i ...`, `node -e '1' && echo x > a.md`가 모두 `deny`되는 테스트를 추가한다.
- **고위험 영역**: 예 (`agentPolicy.ts`, `packages/core/src/chat-auto.ts` 권한 · 명령 판정)

---

### #15. `chat-auto.ts` 중첩 래퍼(`find -exec` · `xargs` · 변수 치환)의 지수적 비용 폭발과 `xargsLift` 전역 상태 오염 위험

- **심각도**: 멈춤 · 오류
- **위치**: `packages/core/src/chat-auto.ts:74-76, 116-135, 167-182, 200-228`
- **재현 방법 / 근거**:
  - `wordsKind`(`:201-228`)는 `wrapped(prog, args)` 결과를 재귀 호출하면서 `depth <= 5`, `outer <= DEPTH_MAX(40)`만 제한하고 **전체 호출 횟수 예산(total node budget)**이 없다.
  - `find`는 한 단계에 최대 64개 `-exec`(`:334`), `fd`는 16개(`:350`), `xargs`는 2개 읽기(`xargsCommands:21`), `alternatives(w)`는 중괄호/변수 대안을 분기시키며, `kindCore`는 `VARIANTS_MAX = 600`과 `heredocVariants`(최대 4개)를 곱한다.
  - 중첩된 `find . -exec find . -exec ...`나 중첩 `sh -c`/`xargs`/변수 치환 입력이 들어오면 동기 실행인 `commandKind`가 이벤트 루프를 수 초~수 분 이상 점유해 서버 전체가 멈출 수 있다(`STATUS.md`에도 유사한 지수 폭발 우려 기록).
  - 또한 `xargsLift = { seen: false }`(`:200`)가 모듈 전역 객체인데 `:116-135`에서 `try/finally` 없이 복구하므로, 내부 예외가 한 번이라도 발생하면 이후 모든 `commandKind` 호출이 `xargsLift.seen === true`로 오염된다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 재귀 깊이만 제한하고 총 탐색 단계 수 상한이 없으며, 컨텍스트 객체를 인자로 넘기는 대신 모듈 전역 변수를 임시 토글했다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `commandKind` 최상위 호출마다 `{ steps: 0, xargsLift: false }` 상태 객체를 만들어 인자로 전달하고, `steps > MAX_STEPS`(예: 2,000)를 넘으면 즉시 가장 보수적인 `'outside'`(또는 `'run'`)로 단락한다. 모듈 전역 `xargsLift`를 제거한다.
  - 크기: 작음
  - 재발 방지: `chat-auto.test.ts`에 5겹 중첩 `find -exec` · `xargs` · 중괄호/변수 조합 입력이 50ms 이내에 안전하게 판정 완료되는 성능/상한 테스트를 추가한다.
- **고위험 영역**: 예 (`packages/core/src/chat-auto.ts` 권한 · 명령 판정)

---

### #16. 동시 `canUseTool` 호출이 공유 `ctx.mergeRisk`와 `c.state`를 덮어써 허락 카드가 있는데 `'running'`으로 바뀌거나 위험 판정이 섞임

- **심각도**: 멈춤 · 오류
- **위치**: `apps/server/src/agentChatsRun.ts:179-293`
- **재현 방법 / 근거**:
  - 한 턴 안에서 병렬 도구 호출(또는 주 에이전트 + 하위 에이전트)이 동시에 `canUseTool`에 들어올 수 있다.
  - `:192`는 `ctx.mergeRisk = () => risk`로 공유 객체 `ctx`의 메서드를 덮어쓴다. A 호출이 `await app.risk(...)`(`:187`)를 마치고 `ctx.mergeRisk`를 세운 직후, B 호출이 `ctx.mergeRisk`를 다른 값으로 덮어쓰면 A의 `judge(ctx, ...)`가 B의 위험 정보를 읽는다.
  - `:255`, `:289`는 허락 카드 하나에 답이 오면 무조건 `if (c.state === 'waiting') c.state = 'running'`으로 바꾼다. 대기 중인 다른 허락 카드(`c.items`에 미답변 `ask`)가 아직 남아 있어도 대화 상태가 `'running'`으로 바뀌어 알림 · UI · 대기 상태가 어긋난다.
  - `:187`의 `await app.risk(...)` 직후 `abort.signal.aborted`나 `this.closing`을 확인하지 않아, 이미 중단된 대화에 뒤늦게 허락 카드가 열릴 수 있다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: `canUseTool`이 직렬로 한 번에 하나씩만 들어온다고 가정하고 공유 `ctx`를 직접 변이했다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `judge`에 `ctx`의 얕은 복사본(`{ ...ctx, mergeRisk: () => risk }`)을 넘겨 호출 간 격리하고, `c.state`를 `'running'`으로 되돌리기 전에 `this.pendingAsks(c)`(미답변 `ask` 카드 수)가 0인지 확인한다. `await app.risk(...)` 직후 `if (abort.signal.aborted)`를 검사해 중단 시 즉시 거절을 반환한다.
  - 크기: 작음
  - 재발 방지: `agentChats.test.ts`에 두 개의 `canUseTool`이 동시에 허락 카드를 연 뒤 첫 번째만 답했을 때 `c.state === 'waiting'`이 유지되고 두 번째까지 답해야 `'running'`이 되는 테스트를 추가한다.
- **고위험 영역**: 예 (`agentChatsRun.ts` chat 실행기 · 합치기 관문)

---

### #17. ACP 실행기(`agentAcp.ts`)에 요청 타임아웃과 `SIGKILL` 후속 종료가 없어 에이전트가 멈추면 대화가 영구 대기 · 좀비 프로세스가 남음

- **심각도**: 멈춤 · 오류
- **위치**: `apps/server/src/agentAcp.ts:43-65, 232, 348`
- **재현 방법 / 근거**:
  - `AcpConnection.request()`(`:56-65`)는 JSON-RPC 응답을 기다리는 Promise를 `pending` 맵에 넣고 타임아웃을 두지 않는다. Codex/Gemini CLI가 `initialize` · `session/new` · `session/prompt` 중 네트워크/내부 교착으로 응답하지 않으면 대화가 영구 `'running'` 상태로 남는다.
  - `:43-54`의 `end()`는 `readline` 인터페이스(`rl`)를 닫지 않는다.
  - `:232` · `:348`의 중지/정리는 `proc.kill()`(`SIGTERM`)만 보내고 일정 시간 뒤 `SIGKILL` 후속 처리를 하지 않아, `SIGTERM`을 무시하거나 자식 프로세스를 붙든 ACP 에이전트가 고아 프로세스로 남을 수 있다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: Claude SDK 실행기와 달리 ACP JSON-RPC 프로세스 래퍼에 요청 기한과 강제 종료 폴백이 빠져 있다.
  - 같은 패턴: `apps/server/src/agentMcpHttp.ts:38-44`는 `reply.raw.on('close')`로 정리하지만 `gateCall`(`:36`)이 허락 카드 응답을 무한 대기하는 동안 클라이언트가 연결을 끊어도 대기를 취소하지 않는다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `initialize`/`session/new` 등 제어 요청에 타임아웃(예: 30~60초)을 두고, `end()`에서 `rl.close()`를 호출하며, `proc.kill('SIGTERM')` 뒤 3~5초 내 종료되지 않으면 `proc.kill('SIGKILL')`로 정리한다.
  - 크기: 작음
  - 재발 방지: `agentAcp.test.ts`에 응답 없는 가짜 ACP 프로세스에 대한 타임아웃 오류 반환 및 `SIGTERM` 무시 프로세스 강제 종료 테스트를 추가한다.
- **고위험 영역**: 예 (`agentAcp.ts` chat 실행기)

---

## 3. 서버

### #18. 모든 `chokidar.watch`에 `'error'` 리스너가 없고 `watcher.ts`의 비보호 `readFileSync`가 미처리 예외로 서버를 죽임

- **심각도**: 멈춤 · 오류
- **위치**: `apps/server/src/watcher.ts:93, 106, 112`, `apps/server/src/libraryWatch.ts:61`, `apps/server/src/app.ts:302-324`
- **재현 방법 / 근거**:
  - 서버의 `chokidar.watch(...)` 호출 3곳(`watcher.ts:93`, `libraryWatch.ts:61`, `app.ts:314`) 모두 `.on('error', ...)` 리스너가 없다. Node.js `EventEmitter`는 `'error'` 리스너가 없을 때 오류가 발생하면 즉시 미처리 예외(`uncaughtException`)를 던져 서버 프로세스를 종료한다(감시 폴더 삭제 · 외장/iCloud 마운트 해제 · `EMFILE`/`EACCES` 시 발생).
  - `watcher.ts:106, 112`는 `watcher.on('all', ...)` 콜백 안에서 `fs.existsSync(file)` 검사 뒤 `try/catch` 없이 `fs.readFileSync(file, 'utf8')`을 부른다. 에이전트나 `git`이 파일을 막 바꾸거나 지우는 순간 `ENOENT`/`EISDIR`/`EACCES`가 던져져 서버가 크래시한다.
  - `app.ts:302-324`(`watchSources`)는 이전 감시기를 `void sourceWatchers.get(rid)?.close()`로 기다리지 않고 곧바로 새 `chokidar.watch`를 열어, `research.yaml`이 연달아 바뀔 때 감시기가 일시 중복 · 파일 핸들 누수가 생길 수 있다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 이벤트 리스너 안의 동기 파일 읽기와 `FSWatcher` 오류 이벤트를 방어하지 않았다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법:
    1. 모든 `chokidar.watch` 인스턴스에 `.on('error', (err) => console.warn(...))`를 붙인다.
    2. `watcher.ts:106, 112`의 `readFileSync`를 `try/catch`로 감싸 실패 시 `hash: null` 처리 또는 무시한다.
    3. `app.ts` `watchSources`에서 감시 대상 경로 집합이 같으면 재시작을 건너뛰고, 다를 때는 순차적으로 `close()` 후 새로 연다.
  - 크기: 작음
  - 재발 방지: `watcher.test.ts`에 `watcher.emit('error', new Error('EACCES'))`와 파일 읽기 도중 `ENOENT`가 나도 예외가 전파되지 않는 테스트를 추가한다.
- **고위험 영역**: 아니오

---

### #19. `app.ts`와 `App.tsx`에 구 경로 `workbench/comments/`가 남아 `.workbench/comments/` 변경 시 캐시 · 화면이 갱신되지 않음

- **심각도**: 틀린 결과
- **위치**: `apps/server/src/app.ts:413`, `apps/web/src/App.tsx:231-233`
- **재현 방법 / 근거**:
  - 명세 86(2026-12-12)으로 라이브러리 기록 폴더가 `workbench/comments/`에서 `.workbench/comments/`로 옮겨졌고, `libraryWatch.ts:21, 70`은 `.workbench/comments/paper-<키>.md` · `.workbench/comments/concept-<id>.md` 경로를 이벤트로 보낸다.
  - 그러나 `apps/server/src/app.ts:413`은 여전히 `file.startsWith('workbench/comments/paper-')`만 검사해, 외부에서 논문 기록 파일이 바뀌어도 `libraryReads.invalidatePapers()`가 호출되지 않는다.
  - 동시에 `apps/web/src/App.tsx:232`도 주석에는 `.workbench/comments/`라고 적어 놓고 정규식은 `/^workbench\/comments\/((?:concept|paper)-[^/]+)\.md$/`로 되어 있어, 개념노트 · 논문 기록이 바뀌어도 열린 기록 패널 · 본문 · PDF 하이라이트의 `commentsChanged(...)`가 실행되지 않는다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 점 폴더(`.workbench/`) 이전 시 감시기(`libraryWatch.ts`)는 바꿨으나 이벤트 소비자 두 곳의 접두사 검사를 놓쳤다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `app.ts:413`을 `/^\.?workbench\/comments\/paper-/.test(file)`로, `App.tsx:232`를 `/^\.?workbench\/comments\/((?:concept|paper)-[^/]+)\.md$/`로 수정한다(구 컴퓨터 호환을 위해 선택적 `.` 허용).
  - 크기: 작음
  - 재발 방지: `libraryWatch.test.ts` 및 웹 `App` 이벤트 처리 테스트에 `.workbench/comments/paper-a.md` · `.workbench/comments/concept-x.md` 이벤트가 각각 `invalidatePapers()`와 `commentsChanged()`를 호출하는지 검증한다.
- **고위험 영역**: 아니오

---

### #20. `eventSockets.ts` 브로드캐스트 중 닫힌 소켓 하나의 `send` 예외가 나머지 클라이언트의 알림을 모두 중단시킴

- **심각도**: 멈춤 · 오류
- **위치**: `apps/server/src/eventSockets.ts:15-21`
- **재현 방법 / 근거**:
  - `broadcast()`는 `for (const s of all) if (s.readyState === 1) s.send(data)`로 모든 연결에 동기 전송한다.
  - 반쯤 닫힌(half-closed) WebSocket이나 직렬화/전송 오류가 한 클라이언트에서 예외를 던지면 `for` 루프가 중단되어 뒤의 모든 탭/기기 클라이언트가 이벤트를 받지 못하고, 호출자(파일 감시기나 라우트 핸들러)까지 예외가 번진다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: `s.send(data)`를 개별 `try/catch`로 감싸지 않았다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: 각 소켓 전송을 `try { s.send(data) } catch { all.delete(s) }`로 감싸 불량 소켓을 제거하고 나머지 클라이언트에 계속 전달한다.
  - 크기: 작음
  - 재발 방지: `eventSockets` 단위 테스트에 첫 소켓의 `send`가 예외를 던져도 둘째 소켓이 메시지를 받고 첫 소켓이 집합에서 빠지는지 검증한다.
- **고위험 영역**: 아니오

---

### #21. `routes/terminal.ts`의 `logs` 맵이 검증 없는 `rid` 키로 무한 누적되고, 빈 키 폴백이 다른 화면 터미널 출력을 노출할 수 있음

- **심각도**: 틀린 결과
- **위치**: `apps/server/src/routes/terminal.ts:23, 44, 54, 72`
- **재현 방법 / 근거**:
  - `:54, :72`는 WebSocket 쿼리 `req.query.rid ?? ''`가 등록된 프로젝트인지 검증하지 않고 `logs.set(req.query.rid ?? '', log)`에 저장하며, 삭제하는 코드가 전혀 없다. 프로젝트가 제거되거나 임의의 `rid`로 연결할 때마다 `TermLog` 버퍼가 서버 종료 때까지 메모리에 남는다.
  - `:44`(`terminalTail(rid)`)는 `logs.get(rid) ?? logs.get('')`로 폴백한다. 특정 프로젝트에서 터미널을 연 적이 없는데 홈/전역 화면(`rid=''`)에서 열어 둔 터미널이 있으면, 프로젝트 에이전트가 전혀 다른 폴더의 전역 터미널 출력을 이 프로젝트 출력으로 읽을 수 있다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 프로젝트 수명주기와 터미널 로그 캐시 수명주기가 분리되어 있고, 전역 키 `''`를 폴백으로 썼다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `rid`가 비어 있지 않으면 등록된 프로젝트(또는 허용된 특수 ID)인지 확인하고, `logs` 맵 크기를 제한(LRU 또는 최대 프로젝트 수)하며, `terminalTail(rid)`에서 `rid`가 주어졌을 때는 `logs.get('')`로 폴백하지 않는다.
  - 크기: 작음
  - 재발 방지: `terminal.test.ts`에 「전역 터미널만 있을 때 특정 `rid`의 `terminalTail(rid)`가 전역 출력을 돌려주지 않음」 테스트를 추가한다.
- **고위험 영역**: 아니오

---

### #22. `conceptIndex.ts` 비동기 갱신 중 부분 커밋 노출 · `details()` 무한 재귀 위험 · `ROLLBACK` 중첩 예외

- **심각도**: 멈춤 · 오류
- **위치**: `apps/server/src/conceptIndex.ts:138-159, 198-255, 301-319`
- **재현 방법 / 근거**:
  - `ready()`(`:138-147`)는 50개 노트마다 `COMMIT` 후 `await setImmediate()`로 양보한다(`:202-206, 210-214`). 그 사이 동기 호출자(`list`, `resolve`, `links`, `count`, `issues`)가 들어오면 `refresh()`(`:154`)는 `if (this.pending) return`으로 그대로 진행해 **절반만 삭제 · 갱신된 SQLite 상태**를 읽는다.
  - `:252`의 `catch (e)`는 `this.db.exec('ROLLBACK')`을 무조건 실행한다. 만약 `:203` `COMMIT` 직후 `:205` `BEGIN` 전이나 `BEGIN` 자체에서 오류가 나면 활성 트랜잭션이 없어 `ROLLBACK`이 `SQLITE_ERROR: cannot rollback - no transaction is active`를 던지며 원래 예외를 덮어쓴다.
  - `details()`(`:301-319`)는 200개 청크를 읽는 사이 `this.revision`이 바뀌면 `return this.details()`(`:316`)로 횟수 제한 없이 재귀 호출한다. 에이전트나 동기화가 개념노트를 연속 수정하는 동안 요청이 끝나지 않고 계속 재시도할 수 있다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 대용량 개념노트(수만 개)에서 이벤트 루프를 안 막기 위해 트랜잭션을 쪼개면서 동시 읽기 일관성 · 트랜잭션 상태 추적 · 재시도 상한을 두지 않았다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `inTx` 불리언으로 `BEGIN`/`COMMIT` 상태를 추적해 `inTx === true`일 때만 `ROLLBACK`한다. `details()`에는 최대 재시도 횟수(예: 5회)를 둔다. 대량 재색인 중에는 HTTP 라우트가 모두 `await index.ready()`를 통과하도록 일관화한다.
  - 크기: 작음
  - 재발 방지: `conceptIndex.test.ts`에 `details()` 도중 `revision`이 반복 변경될 때 무한 재귀하지 않고 종료하는 테스트와 트랜잭션 오류 복구 테스트를 추가한다.
- **고위험 영역**: 아니오

---

### #23. `routes/chatPlace.ts` 비보호 `decodeURIComponent` · `JSON.parse` 예외와 일부 쿼리 입력 검증 · 캐시 상한 누락

- **심각도**: 불편
- **위치**: `apps/server/src/routes/chatPlace.ts:60, 157`, `apps/server/src/outputs.ts:124`, `apps/server/src/routes/concepts.ts:44, 78, 82`, `apps/server/src/routes/docs.ts:60`, `apps/server/src/routes/outputs.ts:33`
- **재현 방법 / 근거**:
  - `routes/chatPlace.ts:60`의 `decodeURIComponent(m[1])`은 잘못된 `%` 인코딩 URL(예: `/api/agent-chats/%E0%A4%A`)에서 `URIError`를 던져 `preHandler` 전체가 500을 낸다.
  - `routes/chatPlace.ts:157`의 `JSON.parse(buf.toString('utf8'))`은 원격 서버나 프록시가 200 HTML을 돌려줄 때 예외를 던지고, `:165` `catch`가 이를 「서버에 닿지 않습니다(503)」로 잘못 보고한다.
  - `outputs.ts:124`의 `shaCache`는 상한 없는 모듈 전역 `Map`이라 장기간 켜 둔 서버에서 작업물이 쌓이면 메모리가 계속 늘어난다.
  - `routes/concepts.ts`, `routes/docs.ts`, `routes/outputs.ts`의 숫자 쿼리 파라미터(`limit`, `offset`)는 zod로 검증하지 않고 `Number(req.query.limit)`를 직접 쓴다(`conceptIndex.ts` 내부에서 clamp하지만 음수/`NaN` 입력이 400으로 거절되지 않고 묵살된다).
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 요청 본문(`parseBody`)은 zod 계약이 잘 적용되어 있으나 URL 경로 파라미터와 쿼리스트링, 일부 메모리 캐시는 수동 처리에 의존한다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `chatIdOf`에 `try/catch`를 두고, `chatPlace.ts:157`의 `JSON.parse` 실패는 중계 버퍼를 그대로 전달한다. `outputs.ts`의 `shaCache`에 크기 상한(예: 2,000건)을 둔다.
  - 크기: 작음
  - 재발 방지: `chatPlace.test.ts`에 잘못된 `%` URL과 비-JSON 200 원격 응답 처리 테스트를 추가한다.
- **고위험 영역**: 아니오

---

## 4. 웹 프런트엔드

### #24. `autosave.ts`의 `dispose()`가 저장 중 추가 편집을 `beforeunload` 보호에서 일찍 빼고, 언마운트 중 저장 실패를 조용히 삼킴

- **심각도**: 데이터 유실
- **위치**: `apps/web/src/autosave.ts:154-162, 206-215, 242-247`
- **재현 방법 / 근거**:
  - 사용자가 편집 중 자동 저장 1회차(`state === 'saving'`)가 진행되는 동안 몇 글자를 더 입력하고 탭을 바꾸거나 언마운트하면 `dispose()`(`:154-162`)가 실행된다.
  - `this.state === 'saving'` 분기(`:160`)는 `flush()`를 예약하지 않고 현재 `this.chain.finally(done)`만 걸어 둔다.
  - 1회차 저장이 끝나면 `writeOnce`(`:206-207`)가 `this.text !== text`를 보고 `this.set('dirty'); this.schedule()`(800ms 타이머)을 걸지만, 바로 그 순간 `this.chain.finally(done)`이 실행되어 `live.delete(this)`로 `beforeunload` 보호 목록에서 빠진다.
  - 그 800ms 안에 창을 닫으면 브라우저 경고 없이 마지막 입력이 유실된다.
  - 또한 `dispose()` 중 네트워크 오류나 409 충돌이 나도 `this.detached === true`여서 `onError`가 호출되지 않고(`:214`), `live.delete(this)`로 정리되어 저장 실패가 사용자에게 전혀 알려지지 않는다.
  - 부가적으로 `onOutside`(`:242-247`)는 저장 중 도착한 옛 이벤트 해시를 `settled()` 뒤에 재평가할 때, 그사이 새 저장이 성공해 해시가 바뀌었더라도 옛 해시와 다르다는 이유로 불필요한 `reload()`나 오충돌(`conflict`)을 유발할 수 있다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: `dispose()`가 「현재 진행 중인 저장 1회」만 기다리고 「그사이 더 바뀐 글의 후속 저장」까지 `drain`하지 않으며, `detached` 상태에서 오류 알림 경로를 닫았다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `dispose()`에서 `this.state === 'saving'`일 때도 `this.text !== this.saved`이면 `flush()`를 연쇄 호출해 모든 미저장 변경이 끝난 뒤에 `live.delete(this)`를 수행한다. `detached` 상태에서 저장이 실패하거나 409가 나면 전역 `flash(..., { error: true })` 경로로 사용자에게 알린다.
  - 크기: 작음
  - 재발 방지: `apps/web/src/autosave.test.ts`에 「저장 중 추가 입력 뒤 `dispose()` 호출 시 2회차 저장까지 `anyPending() === true` 유지 및 저장 완료」와 「`dispose()` 중 저장 실패 알림」 테스트를 추가한다.
- **고위험 영역**: 아니오

---

### #25. `AppUpdate.tsx`가 비-200 JSON 오류 응답을 그대로 `applyStatus`에 넣어 앱 업데이트 확인을 영구 비활성화함

- **심각도**: 틀린 결과
- **위치**: `apps/web/src/AppUpdate.tsx:69-75, 80-87, 98-101, 263`
- **재현 방법 / 근거**:
  - `checkAppUpdate`(`:85`), `refreshAppStatus`(`:100`), 초기 조회(`:263`)는 `api/http.ts`의 `json()` 헬퍼 대신 `(await req('/api/app/status')).json()`을 직접 호출해 `res.ok`를 검사하지 않는다.
  - 서버가 일시적으로 500 · 503 · 401 JSON(`{ error: "..." }`)을 반환하면 `applyStatus`가 `b.enabled === undefined`, `b.bundled === undefined`로 받아 `:72`에서 `set({ enabled: false, status: null, bundled: false })`를 저장한다.
  - 이후 `:81`의 `if (state.phase !== 'idle' || state.enabled === false && !state.bundled) return` 조건에 걸려 페이지를 수동 새로 고침할 때까지 모든 자동 · 수동 업데이트 확인이 영구 중단된다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: `req(...).then(r => r.json())`을 `res.ok` 확인 없이 상태 저장 함수에 넘겼다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `AppUpdate.tsx:85, 100, 112, 263`의 `.json()` 호출을 `api/http.ts`의 `json()`으로 교체해 비-200 응답 시 예외를 던져 `state.enabled`를 덮어쓰지 않게 한다.
  - 크기: 작음
  - 재발 방지: `AppUpdate.test.tsx`에 `/api/app/status`가 500 JSON을 한 번 돌려준 뒤에도 다음 `checkAppUpdate()`가 정상 재시도되는 테스트를 추가한다.
- **고위험 영역**: 아니오

---

### #26. 웹 상태 경쟁과 오래된 캐시 (`ConceptNotes.tsx` 실패 Promise 영구 캐시, `AgentChats.tsx` 대화 전환 오염 · 인덱스 키, `MarkdownNote.tsx` 비취소 효과)

- **심각도**: 불편
- **위치**: `apps/web/src/ConceptNotes.tsx:53-64`, `apps/web/src/AgentChats.tsx:94, 108-109, 114-130`, `apps/web/src/MarkdownNote.tsx:65`, `apps/web/src/App.tsx:160, 189-193, 332`
- **재현 방법 / 근거**:
  - `ConceptNotes.tsx:53-64` (`useKnowledge`): `indexCache = { info, p: knowledgeApi.index() }`가 실패한 Promise를 캐시에서 지우지 않는다. 일시적 서버 재시작 중 한 번 실패하면 `info` 참조가 바뀔 때까지 모든 컴포넌트가 실패 상태를 영구 재사용한다.
  - `AgentChats.tsx:94, 114-130` (`ChatView.change`): `saving` ref가 대화 `id`별로 초기화되지 않아, 대화 A 설정 변경 직후 대화 B로 전환하면 A의 오류(`setFail`)가 B 화면에 표시되거나 A의 완료가 B의 낙관적 상태(`over`)를 지울 수 있다.
  - `AgentChats.tsx:108-109`: 대화 줄 목록이 `key={i}`(배열 인덱스)를 쓴다. `chat.items`가 400줄을 넘어 앞에서 잘리면 모든 인덱스가 밀려 `ProcLine` 접힘/펼침 등 자식 컴포넌트 내부 상태가 다른 줄로 어긋난다.
  - `MarkdownNote.tsx:65` (`useNoteRender`): `loadCitedBib(...).then(setBib)`에 언마운트/전환 취소 플래그와 `.catch`가 없어 빠른 노트 전환 시 이전 노트의 참고문헌이 덮어쓰거나 미처리 거부가 난다.
  - `App.tsx:332`: 프로젝트 순서 변경 뒤 `setResearches`만 갱신하고 TanStack Query `qk.researches` 캐시를 갱신하지 않아 다음 캐시 동기화 때 순서가 튀거나 낡은 값이 보일 수 있다. `homeTimer`(`:189-193`)는 언마운트 시 `clearTimeout`이 없다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 일부 화면이 TanStack Query 밖의 모듈 전역 캐시 · 수동 `useEffect` · 배열 인덱스 키를 사용한다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `useKnowledge`는 실패 시 `indexCache = null`로 비우거나 `useQuery`로 옮긴다. `ChatView`는 `saving` 콜백에서 현재 `id` 일치 여부를 확인하고, 블록 키에 항목의 안정 식별자(`at` + `kind` + 고유 번호)를 쓴다. `useNoteRender`에 `live` 취소 플래그와 `.catch`를 추가한다.
  - 크기: 작음
  - 재발 방지: `ConceptNotes` · `AgentChats` 단위 테스트에 실패 후 재시도, 대화 전환 중 설정 응답 도착, 400줄 초과 트리밍 시 상태 유지 검증을 추가한다.
- **고위험 영역**: 아니오

---

### #27. 큰 저장소 · 불안정한 네트워크에서의 성능 병목 (`subscribeEvents` 고정 1.5초 재연결 + 전체 무효화, `listRepoTree` 동기 `lstatSync` 5,000회, `FileTree` 미가상화)

- **심각도**: 불편
- **위치**: `apps/web/src/api/research.ts:160-174`, `apps/web/src/App.tsx:241-246`, `apps/server/src/repoFiles.ts:79, 117-120`, `apps/web/src/FileTree.tsx:134-152`, `apps/web/src/TerminalPane.tsx:108`
- **재현 방법 / 근거**:
  - `api/research.ts:160-174` (`subscribeEvents`)는 연결이 끊기면 백오프 없이 매 1.5초마다 재연결을 시도하고, 연결이 복구될 때마다 `App.tsx:242`가 `client.invalidateQueries()`로 앱 전체 쿼리를 한꺼번에 무효화한다. Tailscale이나 Wi-Fi가 잠깐씩 흔들리면 요청 폭주가 일어난다.
  - `repoFiles.ts:117-120` (`listRepoTree`)은 최대 `MAX_TREE = 5000`개 파일에 대해 동기 `fs.lstatSync`를 루프에서 한 번에 호출해 이벤트 루프를 점유하고, `git ls-files -z`에 `maxBuffer: 256MB`를 허용한다.
  - `FileTree.tsx:134-152`는 열린 폴더의 모든 파일 행을 가상화 없이 매 렌더마다 정렬(`localeCompare`)하고 DOM에 한꺼번에 그린다. 수천 개 파일이 있는 폴더를 펼치면 브라우저가 버벅거린다.
  - `TerminalPane.tsx:108`의 `ResizeObserver`는 사이드바 폭을 드래그할 때 디바운스 없이 매 프레임 `fit.fit()`과 서버 PTY resize 메시지를 보낸다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 소규모 연구 저장소 기준으로 단순 구현된 경로가 수천 파일 · 원격 불안정 망에서 병목이 된다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `subscribeEvents`에 지수 백오프(1.5s → 최대 30s, `online`/`visibilitychange` 시 즉시 재시도)를 적용한다. `listRepoTree`는 배치 단위 `setImmediate` 양보(또는 `fs.promises.lstat` 병렬 제한)로 이벤트 루프 차단을 막는다. `FileTree`는 폴더별 정렬을 `useMemo`하고 큰 폴더에 "더 보기" 또는 가상 스크롤을 적용한다.
  - 크기: 중간
  - 재발 방지: `scripts/scale/`의 대용량 측정 스크립트에 `listRepoTree(5,000 파일)` 응답 지연과 이벤트 루프 차단 상한 검사를 추가한다.
- **고위험 영역**: 아니오

---

## 5. 테스트 자체

### #28. `parentLink.test.ts`가 `try/finally` 없이 자식 프로세스를 띄워 실패 시 `pnpm test` 전체가 영구 멈춤 (실제 재현)

- **심각도**: 멈춤 · 오류
- **위치**: `apps/server/src/parentLink.test.ts:22-36`
- **재현 방법 / 근거**:
  - `nice -n 19 pnpm test` 실행 시 `src/parentLink.test.ts:32`(`expect(alive()).toBe(true)`)가 `false`로 실패했다(단독 실행 `vitest run src/parentLink.test.ts`에서는 1.71s 만에 통과; 전체 테스트의 높은 CPU 부하 또는 `test-tmp.mjs`의 긴 `TMPDIR` 경로에서 `tsx` IPC 소켓 초기화 실패로 자식이 먼저 종료된 것으로 `「추정」`).
  - `:32`에서 `AssertionError`가 던져지면서 바로 아래 `:33`의 `p.kill('SIGTERM')`이 실행되지 않았다(`try/finally` 없음).
  - `p` 프로세스는 `setInterval(() => {}, 1000)`으로 무한 대기하며 `stdio: ['ignore', 'pipe', 'inherit']` 파이프를 쥐고 있어, vitest와 `pnpm test` 전체가 4분 넘게 종료되지 않고 영구 멈춤 상태에 빠졌다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 테스트가 외부 프로세스를 띄우면서 정리 코드를 `finally` 블록 밖의 정상 경로 끝에 두었다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법:
    1. `p`와 `pid` 종료(`try { p.kill('SIGTERM') } catch {}` 및 자식 정리)를 `try { ... } finally { ... }`로 감싸고, `p.unref()`와 `stderr` 캡처를 붙여 실패 원인을 로그에 남긴다.
    2. 자식 프로세스 기동 확인은 고정 `setTimeout(1500)` 대신 자식이 준비 완료 신호를 stdout으로 보낼 때까지 대기하도록 바꾼다(부하에 의한 오실패 제거).
  - 크기: 작음
  - 재발 방지: `parentLink.test.ts`에서 강제 실패 시나리오에도 자식 프로세스가 남지 않는지 확인하고, `scripts/ci/` 테스트가 타임아웃 없이 종료되는지 CI에서 검증한다.
- **고위험 영역**: 아니오

---

### #29. `setup.test.ts`가 실제 `$HOME`의 Claude · Codex 설정을 읽어 MCP가 등록된 개발 맥에서 무조건 실패함 (실제 재현)

- **심각도**: 틀린 결과
- **위치**: `apps/server/src/setup.test.ts:18-44`
- **재현 방법 / 근거**:
  - `nice -n 19 pnpm test` 실행 시 `src/setup.test.ts:40`이 실패했다: `claude-desktop`, `claude-code`, `codex` 모두 기대값 `false` 대신 실제 개발자 홈 폴더의 등록 상태(`true`)가 반환되었다.
  - `beforeAll`(`:18-26`)이 `GIT_CONFIG_GLOBAL`, `RW_PERSONAL_REMOTE`, `RW_BACKUP_REMOTE`는 임시 값으로 덮어쓰지만 `HOME`을 격리하지 않아, `agentRegistered`가 실제 사용자 홈의 설정 파일(`~/.claude.json`, `~/.codex/config.toml`, Claude Desktop 설정)을 읽는다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: CI 환경은 `$HOME`이 비어 있어 통과하지만, 실제로 앱을 쓰는 개발 맥에서는 환경에 의존해 실패한다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `setup.test.ts`의 `beforeAll`/`afterAll`에서 `HOME`을 임시 폴더로 격리하거나(또는 `buildApp`/`routes/setup.ts`에 `homeDir` 옵션을 주입해) 실제 사용자 홈을 읽지 않게 한다.
  - 크기: 작음
  - 재발 방지: `setup.test.ts`에서 임시 `HOME` 안에 가짜 설정 파일이 없을 때/있을 때를 모두 명시적으로 검증한다.
- **고위험 영역**: 아니오

---

### #30. [알려진 버그 #4] `paperNotesMigrate.test.ts`가 루트 권한 건너뛰기 없이 `chmodSync(0o000)`을 검증해 루트 컨테이너에서 실패함

- **심각도**: 불편
- **위치**: `apps/server/src/paperNotesMigrate.test.ts:172-190`
- **재현 방법 / 근거**:
  - `:176`에서 `fs.chmodSync(locked, 0o000)`으로 읽기 권한을 뺀 뒤 읽기 실패(`EACCES`)를 기대한다.
  - Linux 루트 권한 컨테이너(`process.getuid() === 0`, 예: Docker/클라우드 에이전트 환경)에서는 루트가 `0o000` 파일도 읽을 수 있어 기대와 달리 마이그레이션이 성공하며 테스트가 실패한다.
- **원인과 같은 패턴이 있는 다른 곳**:
  - 비교: 같은 저장소의 `apps/server/src/static.test.ts:41`은 `it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)`로, `apps/server/src/texTools.test.ts:141`은 `if (canWrite(fake.dir)) return`으로 이미 루트 환경을 건너뛰고 있다. `paperNotesMigrate.test.ts`만 이 가드가 누락되었다.
  - 부가: `apps/server/src/texTools.test.ts:148`의 `fs.mkdtempSync(path.join(os.tmpdir(), 'rw-tex-home-'))`는 테스트 종료 시 삭제되지 않는다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: `paperNotesMigrate.test.ts:172`에 `it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)`(또는 실제 `fs.accessSync(locked, fs.constants.R_OK)` 체크로 읽기 가능 시 건너뛰기)를 추가한다.
  - 크기: 작음
  - 재발 방지: `scripts/ci/` 검사나 코드 리뷰 기준에 `chmodSync(..., 0o000|0o444|0o555)` 테스트의 루트 건너뛰기 규칙을 명시한다.
- **고위험 영역**: 아니오

---

### #31. 고정 `setTimeout` 의존 · 환경(TeX/zsh) 의존 테스트와 핵심 경합 경로의 테스트 공백

- **심각도**: 불편
- **위치**: `apps/server/src/chatPlace.test.ts:207-209`, `apps/server/src/libraryWatch.test.ts:94`, `apps/server/src/agentSuggestClaim.test.ts:209, 233`, `apps/server/src/appWorktreeTidy.test.ts:236-273`, `scripts/ci/test-all.mjs:14`, `apps/server/src/testkit.ts:30-35`
- **재현 방법 / 근거**:
  - 여러 서버 테스트가 상태 폴링(`until`) 대신 고정 시간 대기(`setTimeout(r, 20)` ~ `setTimeout(r, 600)`)에 의존한다. CPU가 바쁜 환경(`nice -n 19` 등)에서 간헐적 실패(flakiness)를 일으킬 수 있다(`#28`의 `parentLink.test.ts:31`에서 실제 발생).
  - 환경 의존:
    - `testkit.ts:30-35`: TeX 패키지가 일부 없으면 23개 컴파일 테스트가 건너뛰어진다(이번 로컬 실행에서도 23개 건너뜀 발생; CI `tex.yml`이 `RW_REQUIRE_TEX`로 강제하므로 CI에서는 잡히지만 로컬 검증 사각지대가 된다).
    - `scripts/ci/test-all.mjs:14`: `/bin/zsh`가 없는 Linux 환경에서는 `scripts/remote/*.test.mjs` 전체가 건너뛰어진다.
  - 테스트 공백 (이번 검토에서 확인된 미검증 핵심 경합):
    1. `gitsync`(`autoPull`/`mergeDiverged`)와 `pathsync`(`publishPaths`) 동시 실행 경합 (`#1`)
    2. 한글 · 비ASCII 파일명의 `pathsync` 푸시 · `adopt` · `appWorktree` 복구 (`#2`)
    3. `app.close()` 정상 종료 후 실행 중 대화 자동 재개 (`#10`)
    4. 재시작 후 SDK `total_cost_usd` 리셋 시 대화 비용 누계 · 월 지출 계산 (`#12`)
    5. 병렬 `canUseTool` 동시 허락 카드 상태 전이 (`#16`)
    6. `chokidar` `'error'` 이벤트 및 감시 콜백 내 `ENOENT` 생존 (`#18`)
- **원인과 같은 패턴이 있는 다른 곳**:
  - 원인: 정상 경로 단위 테스트는 매우 풍부하나(2,499+ 서버 테스트), 동시성 · 재시작 · 비ASCII · 장애 주입(fault injection) 테스트가 상대적으로 부족하다.
- **고치는 방법 · 크기 · 재발 방지 검사/테스트**:
  - 방법: 고정 `setTimeout` 대기를 조건 폴링 헬퍼(예: `waitFor(cond, timeoutMs)`)로 점진 교체하고, 위 6개 경합 · 장애 주입 테스트를 해당 모듈의 `*.test.ts`에 추가한다.
  - 크기: 중간
  - 재발 방지: 각 결함(#1, #2, #10, #12, #16, #18)을 수정하는 PR마다 해당 재현 테스트를 필수 포함해 회귀를 막는다.
- **고위험 영역**: 아니오

---
id: library-admin
card: feature
tier: core
status: done
definition: layout/settings
component: 설정
title: { ko: 라이브러리 설정, en: Library settings }
goal:
  ko: 사용자는 라이브러리의 노트와 기록, 논문 PDF의 저장 위치를 목록에서 고르고, 자리와 상태를 한 쪽에서 보고, git 저장소가 아닌 라이브러리를 무엇이 담기는지 보고 나서 로컬 git 저장소로 시작한다.
  en: The user picks from lists where the library's notes and records, and its paper PDFs, are saved, sees how they stand on one page, and starts a library that is not a git repository as a local one after seeing what it will hold.
summary:
  ko: 저장 위치(노트와 기록은 GitHub나 이 컴퓨터, 논문 PDF는 이 컴퓨터에 연결된 클라우드나 이 컴퓨터), 라이브러리 폴더(경로 · Git · 개념노트와 그림의 수 · Obsidian Study), 라이브러리 지침(라이브러리 맨 위의 규칙과 약속), 모두 세 절입니다. git 저장소가 아닌 라이브러리는 「git 저장소로 시작」으로 커밋할 것과 빼는 것을 미리 보고, 「시작」을 눌러야 로컬 저장소를 만들어 첫 커밋을 합니다.
  en: Three sections: Save location (notes and records on GitHub or this computer, paper PDFs in a cloud connected to this computer or on this computer), Library folder (path, Git, concept note and figure counts, Obsidian Study) and Library guidance (rules and agreements at the top of the library). For a library that is not a git repository, Start Git repository previews what will be committed and left out, and only Start makes a local repository with a first commit.
code: [apps/web/src/LibrarySettings.tsx, apps/web/src/LibraryPlaces.tsx, apps/server/src/routes/libraryPlaces.ts, apps/server/src/cloudPlaces.ts, apps/web/src/LibraryPathRow.tsx, apps/web/src/LibraryGitRow.tsx, apps/web/src/LibraryPushBar.tsx, apps/web/src/librarySync.ts, apps/web/src/PdfFolderSettings.tsx, apps/web/src/LibraryLink.tsx, apps/web/src/LibraryDocs.tsx, apps/server/src/libraryDocs.ts, apps/server/src/libraryGitPlan.ts, apps/server/src/libraryGitStart.ts, apps/server/src/routes/library.ts]
---
<!-- ko -->
- 설정 › 라이브러리는 세 절입니다(명세 172).
  - **저장 위치**: 노트와 기록, 논문 PDF의 저장 위치를 각각 목록에서 고릅니다.
    - 노트와 기록은 GitHub나 「이 컴퓨터만」입니다. 「이 컴퓨터만」이면 앱은 라이브러리를 올리지도 받지도 않습니다. GitHub에 있는 것과 이 컴퓨터의 파일은 그대로 있습니다. GitHub로 되돌리면 그사이의 고침은 Git 줄의 「올리기」나 「합치기」로 올립니다. GitHub로 로그인하지 않았으면 「GitHub 연결…」이 계정을 엽니다.
    - 논문 PDF의 목록에는 이 컴퓨터에 연결된 클라우드와 「이 컴퓨터」만 나옵니다. 같은 클라우드의 계정이 여럿이면 계정마다 한 줄입니다. 응답하지 않는 클라우드와, 클라우드를 다시 연결하며 맥에 남은 날짜 붙은 옛 폴더는 나오지 않습니다. 클라우드를 고르면 앱이 그 안에 `Emergence Workbench/papers` 폴더를 만들고 새 PDF를 거기에 둡니다. 있던 폴더와 PDF는 옮기지 않고 계속 찾습니다.
    - 목록 맨 아래의 「＋ 클라우드 추가」는 클라우드마다 앱을 받거나 계정을 더하는 공식 쪽과 「다른 폴더」 고르기를 보입니다. 앱으로 돌아오면 새로 연결한 클라우드가 목록에 나옵니다. 「폴더 설정」은 새 PDF를 저장하는 폴더와 PDF를 더 찾는 폴더를 고치는 「논문 PDF 폴더」 창을 엽니다. 다른 컴퓨터에 적어 둔 폴더 가운데 이 컴퓨터에도 있는 것은 거기서 「추가」 한 번으로 더합니다(11/20).
    - 고른 폴더를 지금 열 수 없으면 「연결 끊김」으로 알리고, 고른 값은 그대로 둡니다.
  - **라이브러리 폴더**: 노트와 기록이 들어 있는 이 컴퓨터의 폴더입니다. 경로 · Git · 개념노트 수 · 그림 수 · Obsidian Study 원본 줄. 폴더의 경로는 경로 줄에서 정합니다(명세 161, 그 전에는 계정). 다른 컴퓨터가 쓰는 라이브러리를 이 컴퓨터에 받아 두었으면 「연결」 한 번, 없으면 「만들기」, 아니면 연필로 경로를 적습니다. 경로는 앱 설정 파일 `config.yaml`의 `library:`에 적힙니다. 경로에 공백이나 특수문자가 있어도 됩니다(iCloud Drive의 볼트 등). 그런 경로에서는 [노트 PDF](#/about/settings/latex)만 만들지 못합니다.
  - **라이브러리 지침**(12/29까지 이름은 「운영 문서」): 라이브러리 맨 위의 규칙과 약속(`README.md` · `AGENTS.md` · `CLAUDE.md` · `INTERFACES.md`). 「열기」는 글을 고치는 창을 엽니다. 읽은 뒤 다른 곳에서 바뀌었으면 저장하지 않습니다. 맨 위의 다른 글도 「＋ 추가」로 라이브러리 지침으로 정합니다. 그러면 지식 목록에서 빠지고, ✕로 다시 개념노트가 됩니다. 정한 이름은 라이브러리의 `.workbench/docs.yaml`에 있습니다. 같은 문서를 [앱 문서](#/about/settings/app-docs)에서도 읽습니다(12/28).
- 라이브러리 폴더가 git 저장소가 아니면 Git 줄에 「에이전트가 있던 문단을 고치면 제안으로 옵니다」를 함께 적습니다(12/1).
- 이 컴퓨터와 GitHub 양쪽에 새 커밋이 있으면 라이브러리의 자동 받기가 멈춥니다. 그때 Git 줄에 멈췄다는 안내와 **합치기**가 보이고, 알림 종에도 한 줄이 뜹니다(12/26).
  - 합치기는 양쪽 커밋을 합쳐 GitHub에 올립니다. 같은 파일을 다르게 고쳤으면 아무것도 바꾸지 않고 그 파일을 알립니다. 조건은 프로젝트의 「합치기」와 같습니다([저장소와 동기화](#/about/project/sync)).
  - 합친 뒤 GitHub에 올리지 못했으면 안내와 알림 종의 줄이 그 까닭으로 바뀌고, 단추는 **올리기**가 됩니다. 올리기를 누르면 합친 커밋을 올립니다. 합치기나 올리기가 실패하면 까닭이 그 줄에 남습니다.
  - 올리지 않은 커밋만 있어도 같은 안내와 **올리기**, 알림 종의 한 줄이 보입니다(12/28). 에이전트가 셸로 만든 커밋은 앱이 올리지 않기 때문입니다. 앱의 커밋은 곧 올라가므로 만든 지 2분이 지난 커밋부터 알립니다.
  - 라이브러리 대화에는 입력란 위에 같은 상태가 한 줄로 보이고, 거기서 바로 올리거나 합칩니다(12/28).
  - 갈라진 것을 앱이 합치지 못하면 까닭 옆에 **에이전트에게 맡기기**가 보입니다(12/28). 누르면 에이전트가 까닭을 받아 이 컴퓨터에서 합칩니다. 설정에서 누르면 새 라이브러리 대화가 열립니다. 에이전트는 올리지 않고, 사용자가 「올리기」를 누릅니다. 인터넷이 끊기거나 GitHub에 닿지 못해 실패했으면 까닭만 보입니다.
  - 동기화 폴더가 맞추는 라이브러리에는 보이지 않습니다.
- git 저장소가 아닐 때 **git 저장소로 시작**을 누르면 무엇을 커밋하는지가 펼쳐집니다.
  - 커밋할 파일 수.
  - 빼는 것이 종류마다 한 줄씩: 라이브러리 안 PDF 폴더와 그 안 파일 수 · 1MB 넘는 파일 · 안의 다른 git 저장소(담지 않음) · 비밀값으로 보이는 이름의 파일(`.env` · 열쇠 파일 등) · 맥이 남긴 파일(`.DS_Store` · `._*`). 경로는 종류마다 5개까지와 「외 n개」입니다.
  - 커밋하지만 확인할 파일(`.key`: 열쇠 파일일 수도 Keynote 문서일 수도 있음)과, 함께 커밋하는 맨 위 숨김 항목(`.obsidian/` 등).
- **시작**을 눌러야 그 폴더를 로컬 git 저장소로 만들어 첫 커밋을 합니다(12/1).
  - 담을 파일의 이름과 빼는 것(분류)이 사용자가 본 미리보기와 같을 때만 만듭니다. 파일 내용이 바뀐 것은 보지 않고 지금 내용을 커밋합니다. 달라졌으면 만들지 않고 까닭과 새 미리보기를 보입니다.
  - 빼는 것은 `.gitignore` 뒤에 한 줄씩 붙이고, 있던 내용은 바이트 그대로 둡니다. 원격 · 올리기는 하지 않습니다.
  - 앱이 저절로 만들지는 않고, 라이브러리가 있는 컴퓨터의 화면에서 누를 때만 만듭니다(다른 기기에서 연 화면으로는 안 됨).
  - 이미 저장소이거나 다른 저장소 안의 폴더이면 단추가 없습니다. 이 컴퓨터에서 git을 쓸 수 없으면 단추 자리에 「이 컴퓨터에 git이 없음」이 보입니다.
  - 문서 · 데스크톱 · 사진 · iCloud Drive나 외장 디스크 맨 위 같은 큰 폴더, 커밋할 파일이 2만 개를 넘는 폴더, `.gitignore`가 링크인 폴더, `.gitattributes`에 filter(Git LFS 등)가 있는 폴더는 거절하고 까닭을 미리보기 자리에 보입니다.
  - 저장소는 라이브러리 안의 임시 폴더(`.rw-git-start-…`)에서 다 만든 뒤, `.git`이 없을 때만 한 번에 제자리에 놓습니다. 만드는 동안 사용자의 git 훅 · 템플릿 · 필터 프로그램은 돌리지 않습니다.
  - 실패하거나 그사이 다른 쪽이 `.git`을 만들었으면 앱이 만들던 것만 치웁니다. 라이브러리의 파일 · `.gitignore` · 다른 쪽의 `.git`은 건드리지 않습니다.
  - 계정 동기화가 도는 동안에는 시작하지 않습니다.
### 목적
- 라이브러리의 자리와 상태가 여러 화면에 흩어지면 어디가 비었는지 알기 어렵고, git 저장소가 아닌 라이브러리는 에이전트가 고친 것을 되돌릴 수 없습니다.
### 의도
- 라이브러리의 자리와 상태를 한 쪽에 모으고, git 저장소로 시작하는 것은 사용자가 무엇이 담기는지 본 뒤 직접 누를 때만 합니다.
### 종결 조건
- 사용자는 라이브러리 설정을 실제 연구에 쓴다.
- 사용자는 미리보기를 보고 라이브러리를 로컬 git 저장소로 시작한다.
- 사용자는 PDF 폴더를 더하고 지운다.
### 범위 밖
- 원격 저장소를 만들지 않습니다. 올리는 것은 사용자가 누르는 「합치기」(갈라졌을 때)와 「올리기」(올리지 않은 커밋이 있을 때)뿐입니다.
- 사진 · 스캔 폴더 연결은 아직 없습니다.
### 중단 조건
- 사용자가 라이브러리를 git 밖에서만 다루는 편이 낫다고 판단할 때.
### 지킬 것
- git 저장소로 시작은 사용자가 미리보기를 보고 「시작」을 누를 때만, 라이브러리가 있는 컴퓨터의 화면에서만 합니다.
- 미리보기와 담을 파일 이름 · 빼는 것이 다르면 만들지 않습니다.
- `.gitignore`의 있던 내용은 바이트 그대로 두고, 빼는 것은 뒤에 붙입니다.
- 실패해도 라이브러리의 파일 · `.gitignore` · 다른 쪽의 `.git`은 건드리지 않고, 사용자의 git 훅 · 템플릿 · 필터 프로그램은 돌리지 않습니다.
- 큰 폴더와 위험한 폴더(파일 2만 개 초과 · 링크 `.gitignore` · filter가 있는 `.gitattributes`)는 거절합니다.
### 결정
- **앱 문서에서는 라이브러리의 운영 문서를 「에이전트 지침」 아래에 둔다. 관리자 앱이 아니어도 「에이전트 지침」을 보이고, 앱 개발의 글만 뺀다.** (2026-12-28)
  - 까닭: 이 문서들도 에이전트가 따르는 지침이다. 관리자가 아닌 사용자도 중앙 · 프로젝트 · 라이브러리의 지침은 고칠 수 있어야 한다. 앞서(#1997)는 앱의 글이 아니라 사용자의 라이브러리라서 맨 아래에 따로 묶었고, 그 자리는 에이전트가 골랐다.
  - 다시 볼 때: 앱에 든 글도 내 글로 바꾸게 할 때(명세 157).
  - 출처: 12/28 사용자 「라이브러리 지침들 다 에이전트 지침 하위 아니야?」 · 「옮겨」 · 「앱개발 대화말고, 나머지는 다 바꿀 수 있어야하지 않아?」(시안 library-guides · library-not-admin)
- **PDF 폴더를 하나도 적지 않으면 라이브러리 안의 pdfs 폴더를 기본으로 쓰고, 다른 컴퓨터에 적어 둔 폴더는 ＋ 추가 한 번으로 더한다.** (2026-11-20)
- **노트와 기록, 논문 PDF의 저장 위치를 각각 고른다. 목록에는 이 컴퓨터에 연결된 클라우드만 보이고, 맨 아래에 「클라우드 추가」와 「폴더 설정」을 나란히 둔다.** (2026-12-29)
  - 까닭: 사람마다 쓰는 클라우드가 다르다. 앞서(11/29)의 다섯 절은 세 절이 되었고, 눌리지 않던 「연결하기」 두 줄은 뺐다.
  - 다시 볼 때: 글까지 클라우드에 둘 수 있게 될 때(명세 91).
  - 출처: 12/29 사용자 「클라우드를 선택하는 것은 사용자가 뭘 등록해놨냐에 따라 다른 거지 저렇게 고정하면 좀 이상한데??」 · 「클라우드 추가하는 버튼과 설정버튼을 하단에 같이 두는 것은 어때?」 · 「큰 파일 설정은 어떤 걸 이야기하는 거야? 제목을 잘 모르겠어」(이름을 담긴 것이 보이는 말로 바꿈)
- **라이브러리 관리의 절마다 설명 한 줄과 줄 카드 하나로 맞춘다.** (2026-11-29)
- **git 저장소가 아닌 라이브러리는 「git 저장소로 시작」으로 미리 보고 「시작」을 눌러야 로컬 저장소를 만든다. Git 줄에 에이전트가 고친 문단이 제안으로 온다는 것을 적는다.** (2026-12-01)
- **라이브러리의 운영 문서는 라이브러리 관리에서 관리하고, 앱 문서에서도 볼 수 있게 한다.** (2026-12-28)
  - 까닭: 운영 문서를 개념노트에서 빼자 앱에서 볼 자리가 없어졌다.
  - 다시 볼 때: 두 곳 가운데 한 곳만 쓰일 때.
  - 출처: 12/28 사용자 「라이브러리 관리도 맞는데 동시에 앱문서에서도 볼 수 있게해줘」
- **이름을 「운영 문서」에서 「라이브러리 지침」으로 바꾼다.** (2026-12-29)
  - 까닭: 프로젝트의 「운영 문서」는 에이전트가 참고만 하는 글이라, 한 이름이 반대의 뜻이 된다.
  - 다시 볼 때: 사용자가 바뀐 이름을 찾지 못할 때.
  - 출처: 명세 158
- **라이브러리에 올리지 않은 커밋만 있어도 알리고, 라이브러리 대화에서 바로 올린다. 앱이 풀지 못하는 갈라짐은 에이전트에게 맡긴다.** (2026-12-28)
  - 까닭: 셸로 만든 커밋이 알려지지 않아 라이브러리가 사용자가 모르는 사이에 GitHub와 갈라졌다. 앞서(12/26)는 합치기와 상관없는 커밋을 알리지 않았다.
  - 다시 볼 때: 알림이 너무 자주 떠 사용자가 보지 않고 넘길 때.
  - 출처: 12/28 사용자 「추천대로 해줘」 · 「복잡한 깃 꼬임은 그냥 에이전트보고 해결하라고해」

<!-- en -->
- Library settings has three sections (spec 172).
  - **Save location**: the user picks from lists where notes and records, and paper PDFs, are saved.
    - Notes and records are on GitHub or on This computer only. With This computer only, the app neither pushes nor pulls the library. What is on GitHub and the files on this computer stay as they are. After switching back to GitHub, the edits made meanwhile go up with "Push" or "Merge" in the Git row. Without a GitHub sign-in, Connect GitHub opens Account.
    - The list for paper PDFs shows only the clouds connected to this computer, and This computer. Several accounts of one cloud take one row each. When the user picks a cloud, the app makes the folder `Emergence Workbench/papers` in it and puts new PDFs there. Existing folders and PDFs are not moved and are still searched.
    - At the bottom of the list, ＋ Add cloud shows each cloud's official page for getting the app or adding an account, and a choice of Other folder. A newly connected cloud appears when the user comes back to the app. Folder settings opens the Paper PDF folders window, for the folder where new PDFs are saved and the folders the app also looks in. Folders set on the user's other computers that also exist here are added there with one Add (11/20).
    - When the chosen folder cannot be opened now, the row says Not connected and the choice stays.
  - **Library folder**: the folder on this computer that holds the notes and records. It has path, Git, concept note count, figure count and Obsidian Study source rows. The folder's path is set in the path row (spec 161; before, in Account): Connect once if the library another computer uses is already on this computer, Create if there is none, or write the path with the pencil. It is kept under `library:` in the app settings file `config.yaml`. The path may have spaces or special characters (a vault in iCloud Drive, for example). On such a path only [note PDFs](#/about/settings/latex) cannot be made.
  - **Library guidance** (called "Operating documents" until 12/29): the rules and agreements at the top of the library (`README.md`, `AGENTS.md`, `CLAUDE.md`, `INTERFACES.md`). Open shows a window that edits the text. If the file changed elsewhere after it was read, it is not saved. ＋ Add makes another file at the top library guidance. It then leaves the Knowledge list, and ✕ makes it a concept note again. The chosen names are in `.workbench/docs.yaml` in the library. The same documents can be read in [App docs](#/about/settings/app-docs) (12/28).
- When the library folder is not a git repository, the Git row also says "Agent edits to existing paragraphs come as suggestions" (12/1).
- When this computer and GitHub both have new commits, automatic pulls of the library stop. The Git row then shows a notice and **Merge**, and the bell shows one line (12/26).
  - Merge combines the commits of both sides and pushes to GitHub. If the two sides changed the same file differently, nothing changes and those files are listed. The conditions are the same as "Merge" for a project ([Repositories and sync](#/about/project/sync)).
  - If the merged commits could not be pushed to GitHub, the notice and the bell line give that reason instead, and the button becomes **Push**. Push pushes the merged commits. When Merge or Push fails, the reason stays on the row.
  - Unpushed commits alone also show the notice, **Push** and one bell line (12/28), because the app does not push commits that an agent made in the shell. The app's own commits go up soon, so only commits older than 2 minutes count.
  - A library conversation shows the same state in one line above the input, and the user pushes or merges right there (12/28).
  - When the app cannot merge the two sides, **Hand to agent** appears next to the reason (12/28). The agent gets the reason and merges on this computer. From Settings it opens a new library conversation. The agent does not push; the user presses "Push".
  - It does not show for a library that a sync folder keeps in step.
- When the folder is not a Git repository, **Start Git repository** shows what will be committed.
  - The file count.
  - What is left out, one line per kind: PDF folders inside the library with their file count, files over 1 MB, other git repositories inside (not included), files whose names look like secrets (`.env`, key files and so on), and files left by macOS (`.DS_Store`, `._*`). Up to five paths per kind, then "and n more".
  - Files that are committed but worth checking (`.key`: a key file or a Keynote document), and the hidden top-level items that are committed (`.obsidian/` and the like).
- Only **Start** makes the folder a local git repository with a first commit (12/1).
  - It works only while the names of the files to commit and what is left out match the preview the user saw. Changed file contents are not compared; the current contents are committed. Otherwise nothing is made, and the reason and a new preview are shown.
  - Left-out files are appended to `.gitignore` one line each, and what was there stays byte for byte. Nothing is pushed to a remote.
  - The app never does this on its own, and only from the screen of the computer that holds the library (not from a screen opened on another device).
  - A folder that is already a repository or sits inside another one has no button. On a computer where git cannot be used, the button's place says "No Git on this computer".
  - Broad folders like Documents, Desktop, Pictures or the top of iCloud Drive or an external disk, folders with more than 20,000 files to commit, folders whose `.gitignore` is a link, and folders whose `.gitattributes` sets a filter (Git LFS and the like) are refused, with the reason shown in the preview's place.
  - The repository is built in a temporary folder inside the library (`.rw-git-start-…`) and put in place in one step only when there is no `.git`. The user's git hooks, templates and filter programs are not run while it is built.
  - If it fails or something else made a `.git` meanwhile, only what the app was making is removed. The library's files, `.gitignore` and the other `.git` are left untouched.
  - It does not start while account sync is running.
### Purpose
- When where the library lives and how it stands are spread over several screens, gaps are hard to see, and in a library that is not a git repository agent edits cannot be undone.
### Intent
- Gather the library's places and state on one page, and start a git repository only when the user presses it after seeing what it will hold.
### Done when
- The user actually uses Library settings in their research.
- The user sees the preview and starts the library as a local git repository.
- The user adds and removes PDF folders.
### Out of scope
- No remote repository is made. The only pushes are "Merge" (when the two sides have diverged) and "Push" (when there are unpushed commits), and only when the user presses them.
- Linking photo and scan folders does not exist yet.
### Stop when
- The user decides it is better to keep the library outside git only.
### Keep
- Start Git repository runs only when the user presses Start after the preview, and only from the screen of the computer that holds the library.
- If the file names to commit or what is left out differ from the preview, nothing is made.
- What was in `.gitignore` stays byte for byte, and left-out files are appended.
- Even on failure, the library's files, `.gitignore` and the other `.git` are not touched, and the user's git hooks, templates and filter programs are not run.
- Broad and risky folders (more than 20,000 files, a linked `.gitignore`, a `.gitattributes` with a filter) are refused.
### Decisions
- **In App docs, the library's operating documents are under Agent guides. An app that is not the admin app shows Agent guides too, without the texts for app development.** (2026-12-28)
  - Why: these documents are also guidance that agents follow. A user who is not the admin must be able to edit the guides of Central, projects and the library. Before (#1997) they were a separate group at the bottom because they belong to the user's library and not to the app, and an agent had chosen that place.
  - Revisit when: the user can also replace the texts that come with the app (spec 157).
  - Source: user, 12/28 (mockups library-guides, library-not-admin)
- **With no PDF folder set, the pdfs folder inside the library is the default, and folders set on other computers are added with one ＋ Add.** (2026-11-20)
- **Notes and records, and paper PDFs, each have their own save location. The list shows only the clouds connected to this computer, with Add cloud and Folder settings side by side at the bottom.** (2026-12-29)
  - Why: people use different clouds. The five sections from 11/29 became three, and the two Link rows that could not be pressed are gone.
  - Revisit when: text can be kept in a cloud too (spec 91).
  - Source: the user on 12/29, "which clouds to choose depends on what the user has registered" and "how about putting the add-cloud button and the settings button together at the bottom?"
- **Each Library settings section has one line of description and one row card.** (2026-11-29)
- **A library that is not a git repository is previewed with Start Git repository, and a local repository is made only when the user presses Start. The Git row says that agent edits to existing paragraphs come as suggestions.** (2026-12-01)
- **The library's operating documents are managed in Library settings and can also be read in App docs.** (2026-12-28)
  - Why: when operating documents stopped being concept notes, the app had no place to show them.
  - Revisit when: only one of the two places is used.
  - Source: the user on 12/28, "Library settings is right, but let me see them in App docs too"
- **The name changes from "Operating documents" to "Library guidance".** (2026-12-29)
  - Why: a project's operating documents are only references for agents, so one name would have opposite meanings.
  - Revisit when: the user cannot find it under the new name.
  - Source: spec 158
- **Unpushed library commits are shown even without a merge, and pushed right from a library conversation. A divergence the app cannot resolve goes to an agent.** (2026-12-28)
  - Why: commits made in the shell were not shown, so the library diverged from GitHub without the user knowing. Before (12/26) commits that did not come from a merge were not shown.
  - Revisit when: the notice shows so often that the user skips it.
  - Source: the user on 12/28, "do what you recommend" and "have an agent sort out complicated git tangles"

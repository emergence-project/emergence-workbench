---
id: pdf-folders
card: feature
tier: core
status: done
definition: layout/library
component: 논문
title: { ko: PDF 폴더, en: PDF folders }
goal:
  ko: 사용자는 논문 PDF를 iCloud · Google Drive · 이 컴퓨터의 폴더에 두고, 클라우드에만 있는 PDF도 앱에서 바로 연다.
  en: The user keeps paper PDFs in folders in iCloud, in Google Drive or on this computer, and opens even a PDF that is only in the cloud from the app at once.
summary:
  ko: 앱은 PDF를 사용자가 고른 PDF 폴더에 보관합니다. PDF가 클라우드에만 있으면 앱이 먼저 받고, 받지 못하면 까닭과 「다시 시도」를 보입니다.
  en: The app keeps PDFs in the PDF folders that the user chooses. If a PDF is only in the cloud, the app downloads it first; if it cannot, it shows the reason and "Try again".
code:
  - apps/web/src/PdfFolderSettings.tsx
  - apps/web/src/PdfElsewhere.tsx
  - apps/web/src/LibraryStorage.tsx
  - apps/server/src/papers.ts
  - apps/server/src/cloudPlaces.ts
  - apps/server/src/paperPeek.ts
---
<!-- ko -->
- 앱은 PDF를 PDF 폴더에 보관합니다. 사용자는 설정 › 라이브러리의 「논문 PDF」에서 이 컴퓨터에 연결된 클라우드(iCloud Drive, Google Drive, Dropbox, OneDrive 등)나 이 컴퓨터를 고릅니다(명세 172). 폴더의 경로는 적지 않아도 됩니다. 새 PDF는 고른 곳의 폴더에 놓이고, 앞의 폴더에 있는 PDF는 그 자리에서 열립니다. 사용자가 폴더를 고르지 않으면 앱은 라이브러리의 `pdfs` 폴더를 씁니다.
- PDF가 클라우드에만 있으면 앱이 PDF를 먼저 받습니다. 앱이 PDF를 받지 못하면 그 까닭과 「다시 시도」 버튼을 보입니다.
- macOS가 앱 서버의 클라우드 받기를 막으면 앱은 macOS의 `osascript`로 PDF를 받습니다.
### 목적
- PDF는 크고 많아 라이브러리 저장소(git)에 두기 어렵고, 이미 클라우드 폴더에 모아 둔 PDF가 있습니다.
### 의도
- PDF는 사용자가 쓰던 클라우드 폴더에 그대로 두고, 앱은 그 자리의 파일을 엽니다.
### 종결 조건
- 사용자는 PDF 폴더를 실제 연구에 쓴다.
- 사용자는 클라우드에만 있는 PDF를 앱에서 열고, 받지 못하면 까닭을 보고 「다시 시도」한다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 PDF를 라이브러리 저장소 안에만 두는 편이 낫다고 판단할 때.
### 지킬 것
- 받지 못한 PDF는 빈 화면이 아니라 까닭과 「다시 시도」를 보입니다.
### 결정
- **클라우드에만 있는 논문 PDF를 먼저 받아 열고, 못 받으면 까닭을 보인다.** (2026-11-08)
  - 출처: #390
- **macOS가 막은 Google Drive PDF는 macOS의 받기 도구로 받고, PDF 오류에 「다시 시도」를 둔다.** (2026-11-09)
  - 출처: #401
- **클라우드에만 있는 PDF를 받기를 켠 도우미로 받아 열고, 「다시 시도」에 받는 중을 표시한다.** (2026-11-09)
  - 출처: #407

<!-- en -->
- The app keeps PDFs in PDF folders. The user picks a cloud connected to this computer (iCloud Drive, Google Drive, Dropbox, OneDrive and so on) or this computer under Paper PDFs in Settings › Library (spec 172), without writing a path. New PDFs go to a folder in the chosen place, and PDFs in the earlier folders open where they are. If the user chooses no folder, the app uses the `pdfs` folder in the library.
- If a PDF is only in the cloud, the app downloads it first. If the download fails, the app shows the reason and a "Try again" button.
- If macOS blocks a cloud download by the app server, the app downloads the PDF with `osascript`, which is part of macOS.
### Purpose
- PDFs are large and many, so they are hard to keep in the library repository (git), and the user already has PDFs collected in cloud folders.
### Intent
- Leave PDFs in the cloud folders that the user already uses, and let the app open the files in their place.
### Done when
- The user actually uses PDF folders in their research.
- The user opens a PDF that is only in the cloud from the app, and when the download fails, they see the reason and "Try again".
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that it is better to keep PDFs only inside the library repository.
### Keep
- A PDF that could not be downloaded shows the reason and "Try again", not an empty screen.
### Decisions
- **A paper PDF that is only in the cloud is downloaded first and opened; if it cannot be downloaded, the reason shows.** (2026-11-08)
  - Source: #390
- **A Google Drive PDF that macOS blocks is downloaded with the macOS download tool, and PDF errors get "Try again".** (2026-11-09)
  - Source: #401
- **A PDF that is only in the cloud is downloaded through a helper with download access, and "Try again" shows that it is downloading.** (2026-11-09)
  - Source: #407

---
id: ports
kind: reference
title: { ko: 다른 앱에 옮기기, en: Porting to another app }
summary:
  ko: 이 앱의 기능을 다른 앱에 만들 때 쓰는 이식 안내서 목록입니다. 안내서는 저장소 `docs/ports/`에 있고, 옮기는 쪽이 코드와 견주어 맞춥니다.
  en: The list of porting guides for building this app's features in another app. The guides are in the repository's `docs/ports/`, and the porting side checks them against the code.
---
<!-- ko -->
- 이 앱의 기능을 다른 앱에도 만들 때 쓰는 이식 안내서가 저장소 `docs/ports/`에 있습니다(11/19). 다른 앱의 에이전트에게 "이 안내서와 관련 코드를 읽고 이 앱에도 같게 만들어 줘"라고 맡기면 됩니다. 안내서마다 무엇 · 핵심 파일 · 저장 모양 · 단계 · 점검 목록이 있고, 맨 위에 그 기능을 설명하는 소개 절과 구현 파일 목록이 있습니다.
- 개발 방식 (피드백에서 기록까지의 전체 순환 · 작게 시작하는 순서): [docs/ports/development-method.md](https://github.com/emergence-project/emergence-workbench/blob/main/docs/ports/development-method.md)
- 피드백 (남기기 · 처리 기록 · 답 · 모아 보기): [docs/ports/feedback.md](https://github.com/emergence-project/emergence-workbench/blob/main/docs/ports/feedback.md)
- 에이전트 대화 (차례 · 허락 · 기록 · 이어 하기): [docs/ports/agent-chat.md](https://github.com/emergence-project/emergence-workbench/blob/main/docs/ports/agent-chat.md)
- 에이전트가 앱 고치기 (작업 폴더 · 앱이 올리고 합치기 · 피드백 맡기): [docs/ports/app-fix.md](https://github.com/emergence-project/emergence-workbench/blob/main/docs/ports/app-fix.md)
- PDF 읽기와 코멘트 (고른 자리 · 기록 파일 · 다시 찾기): [docs/ports/pdf-comments.md](https://github.com/emergence-project/emergence-workbench/blob/main/docs/ports/pdf-comments.md)
- 소개와 안내서는 서로 가리킵니다: 위 기능의 소개 절을 열면 정보 패널의 「구현」 절에 그 안내서로 가는 줄이 있습니다(11/30, 전에는 본문 절 맨 아래). 안내서는 업데이트마다 맞추지 않습니다. 기능을 다른 앱에 옮길 때 옮기는 쪽이 안내서의 코드와 견주어 고칩니다(11/27). 파일을 옮기면 안내서 경로도 고칩니다. CI는 짝과 경로를 검사합니다.

<!-- en -->
- Porting guides for building this app's features in another app are in the repository's `docs/ports/` (11/19). Ask that app's agent to "read this guide and the code it names, and build the same here". Each guide has what it is · key files · stored shape · steps · checklist, and starts with the about sections that describe the feature and the list of files that implement it.
- Development method (the whole loop from feedback to records · how to start small): [docs/ports/development-method.md](https://github.com/emergence-project/emergence-workbench/blob/main/docs/ports/development-method.md)
- Feedback (leaving · handling record · answers · overview): [docs/ports/feedback.md](https://github.com/emergence-project/emergence-workbench/blob/main/docs/ports/feedback.md)
- Agent conversations (turns · permissions · record · resume): [docs/ports/agent-chat.md](https://github.com/emergence-project/emergence-workbench/blob/main/docs/ports/agent-chat.md)
- Agents fixing the app (work folder · the app pushes and merges · feedback claims): [docs/ports/app-fix.md](https://github.com/emergence-project/emergence-workbench/blob/main/docs/ports/app-fix.md)
- PDF reading and comments (selected spot · record file · re-finding): [docs/ports/pdf-comments.md](https://github.com/emergence-project/emergence-workbench/blob/main/docs/ports/pdf-comments.md)
- The about page and the guides point at each other: opening the about section of each feature above shows a line to its guide in the "Implementation" block of the Info panel (11/30; before, at the bottom of the section). Guides are not synced on every update. When a feature is actually ported to another app, the porting side compares the guide with its code and fixes it (11/27). Moving a file also updates the guide's paths. CI checks the pairs and the paths.

---
id: library
card: definition
tier: core
title: { ko: 라이브러리, en: Library }
summary:
  ko: 프로젝트를 넘어 다시 쓰는 지식 · 논문 · 그림을 한곳에 쌓습니다. 라이브러리 저장소 하나에 있어 한 곳에서 고치면 그것을 쓰는 모든 연구에 반영됩니다.
  en: Collects the knowledge, papers and figures that the user uses again across projects in one place. They live in one library repository, so a change in one place reaches every project that uses it.
---
<!-- ko -->
- 라이브러리는 앱 설정의 `library:`가 가리키는 라이브러리 저장소 하나입니다. 개념노트는 `concepts/`, 문헌노트는 `papers/`, 논문 목록은 `papers.yaml`, 참고문헌은 `references.bib`, 그림은 `figures/`, 공부는 `study/`, 분류는 `subjects.yaml`, 공용 서식은 `preamble/`, 개념노트와 논문의 기록은 `workbench/comments/`에 있습니다. 형식은 `docs/repo-format.md` §10입니다.
- 같은 GitHub 계정으로 로그인한 여러 컴퓨터는 같은 라이브러리를 봅니다.
### 목적
- 프로젝트를 넘어 다시 쓰는 지식 · 논문 · 그림을 한곳에 쌓습니다.
### 의도
- 한 연구에서 검증한 개념과 읽은 논문이 다음 연구의 출발점이 됩니다.
### 구성요소
- **지식** — 개념노트(일반지식이나 프로젝트 공통지식 하나)와, 개념노트 사이의 링크를 그린 지식 지도. 레일 › 지식에서 봅니다.
- **논문** — 라이브러리의 논문과 책, 그 PDF, 문헌노트(논문 하나의 정리), 논문에 단 기록, 추천 논문. 프로젝트의 참고 자료도 논문 라이브러리로 이어집니다. 레일 › 논문에서 봅니다.
- **작업물** — 노트에서 함께 쓰는 tikz · svg 등의 그림과, 프로젝트의 그림 형식 작업물. 레일 › 작업물에서 봅니다.
- **공부** — 주제마다의 설명 · 자료 · 계획과 진도. 정리는 개념노트로 쌓습니다. 레일 › 공부에서 봅니다.
- **분류** — 지식 · 논문 · 그림이 함께 쓰는 분류 나무. 항목마다 분류를 1–3개 붙입니다. 지식 · 논문 · 작업물의 사이드바에서 봅니다.
### 지킬 것
- 정의는 한 곳에만 씁니다. 일반지식과 프로젝트 공통지식은 라이브러리에, 한 프로젝트만 쓰는 특수 지식은 그 프로젝트에 둡니다. 기준은 소개 › 개념노트 정리 규칙에 있습니다.
- 프로젝트 그림이 같은 이름의 공용 그림보다 앞섭니다.
- 개념노트 · 논문 · 그림의 정보 패널은 문서 하나의 양식(기본정보 · 그 종류의 절 · 연결)을 함께 씁니다.
### 결정
- **같은 GitHub 계정의 여러 컴퓨터가 같은 프로젝트 · 라이브러리 · 논문을 본다.** (2026-11-08)
  - 출처: #391
- **지식 · 문헌 · 그림은 본체 저장소에 둔다.** (2026-11-28)
  - 까닭: 다른 기능이 읽는 파일 형식의 주인은 본체다.
  - 출처: #782
- **개념노트 · 논문 · 그림의 정보 패널을 문서 하나의 양식으로 맞춘다.** (2026-11-30)
  - 까닭: 사용자 결정 「화면 결정 모음」 8d–8f.
  - 출처: #832, #834, #836
- **레일 「그림」을 「작업물」로 부른다(사용자 결정). 프로젝트의 그림 형식 작업물도 라이브러리 › 작업물 › 프로젝트별에서 보고 공용으로 가져온다. 저장 위치 `figures/`와 주소는 그대로다. 사이드바의 이름 「프로젝트별」은 12/29에 「프로젝트」로 바뀌었다(#2206).** (2026-12-09)
- **세 라이브러리의 사이드바는 「프로젝트」 옆에 프로젝트의 수를, 지식은 「분류」 옆에 노트의 수를 적는다. 점검 위젯의 제목 앞에는 주황 점을 두지 않는다(사용자 결정).** (2027-01-01)
  - 까닭: 프로젝트는 다섯까지만 보여 모두 몇 개인지 보이지 않는다. 점검은 줄마다 주황 수가 있어 점과 뜻이 겹친다. 12/29에 왼쪽 목록과 위젯을 부품으로 옮기며 수와 점이 알림 없이 빠졌다.
  - 다시 볼 때: 이름 옆의 수를 줄의 수와 헷갈린다는 말이 나올 때.
  - 출처: 사용자가 시안 카드에서 고름(2027-01-01), #2206

<!-- en -->
- The library is one library repository that the `library:` setting points to. Concept notes are in `concepts/`, literature notes in `papers/`, the list of papers in `papers.yaml`, the bibliography in `references.bib`, figures in `figures/`, study in `study/`, subjects in `subjects.yaml`, shared LaTeX headers in `preamble/`, and the records of concept notes and papers in `workbench/comments/`. Format: `docs/repo-format.md` §10.
- All computers that sign in with the same GitHub account see the same library.
### Purpose
- Collect the knowledge, papers and figures that the user uses again across projects in one place.
### Intent
- A concept that the user checked in one research project, and a paper that they read, become the start of the next project.
### Components
- **Knowledge** — concept notes (one piece of general or shared project knowledge) and the knowledge map that draws the links between them. Seen in Rail › Knowledge.
- **Papers** — the papers and books in the library, their PDFs, literature notes (the summary of one paper), the records on papers, and recommended papers. The reference materials of a project also lead to the paper library. Seen in Rail › Papers.
- **Outputs** — figures such as tikz and svg that notes share, and the figure outputs of projects. Seen in Rail › Outputs.
- **Study** — the description, references, plan and progress of each topic. Notes go into concept notes. Seen in Rail › Study.
- **Subjects** — one subject tree that knowledge, papers and figures share. Each item carries one to three subjects. Seen in the sidebars of Knowledge, Papers and Outputs.
### Keep
- Write a definition in one place only. General knowledge and shared project knowledge go in the library; special knowledge that only one project uses stays in that project. The criteria are in About › Rules for concept notes.
- A project figure wins over a shared figure of the same name.
- The Info panels of concept notes, papers and figures share one document form (basic info, the section of that kind, connections).
### Decisions
- **All computers of the same GitHub account see the same projects, library and papers.** (2026-11-08)
  - Source: #391
- **Knowledge, literature and figures stay in the core repositories.** (2026-11-28)
  - Why: the core owns the file formats that other features read.
  - Source: #782
- **The Info panels of concept notes, papers and figures use one document form.** (2026-11-30)
  - Why: the user's decision "screen decisions" 8d–8f.
  - Source: #832, #834, #836
- **Rail › Figures is called Outputs (user decision). The figure outputs of projects also show in Library › Outputs › By project, and the user imports them to the shared figures. The `figures/` folder and the addresses stay the same. The sidebar name "By project" became "Projects" on 12/29 (#2206).** (2026-12-09)
- **The sidebars of the three libraries show the number of projects next to "Projects", and Knowledge shows the number of notes next to "Subjects". The Check widget has no orange dot before its title (user decision).** (2027-01-01)
  - Why: only five projects show, so the total was not visible. Each Check row has its own orange count, so a dot says the same thing twice. The counts and the dot were dropped without notice on 12/29, when the left lists and widgets moved to shared parts.
  - Revisit when: someone mistakes the count next to a name for the count of a row.
  - Source: the user's pick on the mockup card (2027-01-01), #2206

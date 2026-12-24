---
kind: norm
title: { ko: 저장소가 주인, en: The repository is in charge }
summary:
  ko: 앱은 저장소마다 workbench/ 한 폴더만 만들고, 프로젝트의 정본은 그 자리에서 읽습니다. 고치지 않은 부분은 바꾸지 않습니다.
  en: The app creates only one folder, workbench/, in each repository and reads a project's sources of truth where they are. It leaves the parts it did not edit untouched.
was: [agents/the-repository-is-in-charge]
---
<!-- ko -->
- 앱이 만드는 것은 각 저장소의 `workbench/` 한 폴더뿐입니다. 그 프로젝트가 이미 가진 정본(원고, 작업 목록, bib, 자료 폴더, 검토 문서)은 `research.yaml`의 `sources:`에 적어 그 자리에서 읽습니다.
- 앱은 고치지 않은 부분의 바이트를 바꾸지 않습니다. 파일이 바깥에서 바뀌면 알아채 다시 읽고, 저장이 부딪히면 덮어쓰지 않고 알립니다.
<!-- en -->
- The only thing the app creates is one folder, `workbench/`, in each repository. The sources of truth a project already has (manuscript, task list, bib, materials folder, review documents) are listed under `sources:` in `research.yaml` and read where they are.
- The app does not change the bytes of parts it did not edit. When a file changes outside, it notices and rereads it, and when saves collide it tells the user instead of overwriting.

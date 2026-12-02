// 모든 서버 테스트 파일 앞에 돈다 (vitest.config.ts setupFiles).
// 개인 저장소가 비공개인지 묻는 GitHub API(personalRepo.ts githubVisibility)는 테스트에서 바깥에 묻지 않는다:
// 이 컴퓨터의 gh 로그인을 읽지 않고, GitHub는 404(로그인 없이 보이지 않음 = 비공개)로 답하게 둔다. 다르게 답해야 하는 테스트는 그 파일에서 바꾼다
import { useGithubFetch, useGithubToken } from './personalRepo.js'

useGithubToken(async () => null)
useGithubFetch(async () => new Response('', { status: 404 }))

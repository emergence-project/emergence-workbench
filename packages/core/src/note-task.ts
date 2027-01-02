/**
 * 작업 노트 (명세 156 PR 2): note.yaml에 task(나온 작업의 id)가 있고 주제가 없는 노트. 작업의 「노트와 작업물」에 보이고 주제와 「주제 없는 노트」에는 보이지 않는다.
 * 주제에 옮기면 그 주제의 노트가 되고, 남은 task는 노트 정보의 「나온 작업」이다
 */
export const isTaskNote = <N extends { task?: string | undefined; topics: readonly string[] }>(n: N): n is N & { task: string } => !!n.task && !n.topics.length

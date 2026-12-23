def swap(graph, color, start, i, j):
    """Swap colors i and j on the Kempe chain through start."""
    chain, todo = set(), [start]
    while todo:
        v = todo.pop()
        if v in chain or color[v] not in (i, j):
            continue
        chain.add(v)
        todo.extend(graph[v])
    return {v: (i + j - c if v in chain else c) for v, c in color.items()}

> 개발용 가짜 예제입니다. 멈춘 이유와 다시 열 조건을 기록하는 방법을 보여 줍니다.

## 목표와 가정

아래 목록 색칠 조건을 Kempe 사슬 논증에 쓸 수 있는지 확인하는 상황을 가정한다.
그래프의 가정, 목록 $L(v)$의 정의, 바깥 면의 처리는 원문과 대조하기 전이다.

## 확인할 식 (기존 예제)

모든 꼭짓점에서 $|L(v)| \ge 5$이면 어떤 색칠 $c$가 있어

$$
c(v) \in L(v), \qquad c(u) \ne c(v) \ \text{for every edge } uv
$$

## 멈춘 근거 (식·반례·문헌 위치)

- 식 위치: 바로 위 조건. 이 조건에서 다시 칠한 색칠에 필요한 Kempe 바꾸기로 넘어가는 단계를 아직 적지 못했다.
- 문헌 위치: Ipsum–Dolor 원문의 정확한 정리 번호·쪽수와 가정을 아직 확인하지 않았다. 확인 전에는 적용 근거로 확정하지 않는다.
- 반례·계산: 이 예제에는 없다. 바깥 면 크기에 대한 의존성도 확인하지 않았다.

## 다시 열 조건

1. 원문의 서지 정보와 정리 번호·쪽수, 가정, 목록의 정의를 이 노트에 적는다.
2. 칠하려는 그래프가 그 가정을 만족하는지 대조하고, 위 식 다음에 필요한 비교를 한 줄씩 적는다.
3. 비교가 성립하지 않으면 그 단계와 이유를 남기고, 무엇을 더 확인할지 다시 정한다.

## 남은 것

- 목록 색칠에서 [[Planar graph]] 조건이 얼마나 필요한지

## 블록 예

> [!definition] List assignment
> Let $G$ be a graph. A list assignment $L$ gives each vertex $v$ of $G$ a finite set $L(v)$ of colors.
> #list-coloring
<!-- rw-claim: k7m2q -->

> [!theorem|yellow] Colorings from lists of size five
> Let $G$ be a finite planar graph and let $L$ be a list assignment with $|L(v)| \ge 5$ for every vertex $v$. Then there is a coloring $c$ of $G$ such that
> $$
> c(v) \in L(v), \qquad c(u) \ne c(v) \ \text{for every edge } uv .
> $$
> Uses: [[#^k7m2q]]
> #list-coloring #planar-graph
<!-- rw-claim: x3f9a -->

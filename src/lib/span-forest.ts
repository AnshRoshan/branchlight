/** Presentation-only hierarchy: parent IDs and stored order are never edited. */
type SpanIdentity = { id: string; spanId: string; parentSpanId: string | null };
export type LinkProblem = 'missing-parent' | 'ambiguous-parent' | 'cycle';
export const LINK_LABELS: Record<LinkProblem, string> = {
  'missing-parent': 'Parent not recorded',
  'ambiguous-parent': 'Ambiguous parent ID',
  cycle: 'Parent cycle',
};
export const MAX_INDENT = 6;
export type TreeRow<T> = { span: T; depth: number; linkProblem: LinkProblem | null };

const cmp = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

/**
 * All recorded rows in parent-first order. Peers sort by span ID and then row
 * ID, independently of arrival order or timestamp precision. Ambiguous and
 * cyclic links do not become nesting. This is not an execution timeline.
 */
export function buildSpanForest<T extends SpanIdentity>(spans: readonly T[]): TreeRow<T>[] {
  const nodes = [...spans].sort((a, b) => cmp(a.spanId, b.spanId) || cmp(a.id, b.id));
  const unique = new Map<string, T | null>();
  for (const span of nodes) unique.set(span.spanId, unique.has(span.spanId) ? null : span);
  const parent = new Map<T, T>();
  const problem = new Map<T, LinkProblem>();
  for (const span of nodes) {
    if (!span.parentSpanId) continue;
    const p = unique.get(span.parentSpanId);
    if (p) parent.set(span, p);
    else problem.set(span, p === null ? 'ambiguous-parent' : 'missing-parent');
  }

  // Visit each chain once. Suppress all intra-cycle edges instead of picking
  // one member as a fictional causal root; noncyclic children stay attached.
  const finished = new Set<T>();
  for (const node of nodes) {
    if (finished.has(node)) continue;
    const path: T[] = [];
    const position = new Map<T, number>();
    let p: T | undefined = node;
    while (p && !finished.has(p) && !position.has(p)) {
      position.set(p, path.length);
      path.push(p);
      p = parent.get(p);
    }
    if (p && position.has(p)) {
      for (const member of path.slice(position.get(p))) {
        parent.delete(member);
        problem.set(member, 'cycle');
      }
    }
    for (const member of path) finished.add(member);
  }

  const roots: T[] = [];
  const children = new Map<T, T[]>();
  for (const span of nodes) {
    const p = parent.get(span);
    if (!p) { roots.push(span); continue; }
    const siblings = children.get(p);
    if (siblings) siblings.push(span);
    else children.set(p, [span]);
  }
  const stack = roots.reverse().map(span => ({ span, depth: 0 }));
  const rows: TreeRow<T>[] = [];
  while (stack.length) {
    const row = stack.pop()!;
    rows.push({ ...row, linkProblem: problem.get(row.span) ?? null });
    const descendants = children.get(row.span) ?? [];
    for (let i = descendants.length - 1; i >= 0; i--) {
      stack.push({ span: descendants[i], depth: row.depth + 1 });
    }
  }
  return rows;
}

export type TreeSelection = { runId: string; rowId: string } | null;

/** Resume the same stored span on refresh, but never carry selection across runs. */
export function selectionForRun<T extends SpanIdentity>(
  runId: string, spans: readonly T[], previous: TreeSelection,
): TreeSelection {
  if (previous?.runId === runId && spans.some(s => s.id === previous.rowId)) return previous;
  const first = buildSpanForest(spans)[0];
  return first ? { runId, rowId: first.span.id } : null;
}


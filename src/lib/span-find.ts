/** Search the already-built forest. Depth is display topology, never a new
 * parent inference. Only explicitly named metadata fields participate. */
type FindableRow = { depth: number; span: {name: string; kind: string; status: string} };
export type FindMark = 'match' | 'context' | null;

export function filterSpanRows<R extends FindableRow>(forest: readonly R[], input: string) {
  const needle = input.trim().toLowerCase();
  const marks: FindMark[] = new Array(forest.length).fill(null);
  const parent: number[] = [];
  const path: number[] = [];
  if (needle) {
    for (const [index, {span, depth}] of forest.entries()) {
      path.length = depth;
      parent[index] = path[depth - 1] ?? -1;
      path.push(index);
      if ([span.name, span.kind, span.status].some(value => value.toLowerCase().includes(needle))) {
        marks[index] = 'match';
      }
    }
    // Parent-first order means a single reverse pass reaches every ancestor.
    for (let i = forest.length - 1; i >= 0; i--) {
      const p = parent[i];
      if (marks[i] && p >= 0 && !marks[p]) marks[p] = 'context';
    }
  }
  const rows: (R & {findMark: FindMark})[] = [];
  const matches: number[] = [];
  forest.forEach((row, i) => {
    if (needle && !marks[i]) return;
    if (marks[i] === 'match') matches.push(rows.length);
    rows.push({...row, findMark: marks[i]});
  });
  return {
    rows, matches, active: Boolean(needle),
    contexts: needle ? rows.length - matches.length : 0,
    hidden: forest.length - rows.length,
  };
}

/** Wrap in rendered order. Context rows can be inspected but are not matches. */
export function adjacentMatch(matches: readonly number[], selected: number, reverse: boolean) {
  if (!matches.length) return -1;
  if (reverse) {
    for (let i = matches.length - 1; i >= 0; i--) if (matches[i] < selected) return matches[i];
    return matches[matches.length - 1];
  }
  return matches.find(i => i > selected) ?? matches[0];
}

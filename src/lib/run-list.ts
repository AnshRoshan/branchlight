/** Project the already-loaded list; never fetch or search spans, payloads, or outputs. */
export type LifecycleFilter = 'all' | 'pending' | 'finalized';
export type RunSort = 'newest' | 'oldest' | 'dne';

type RunMetadata = {
  taskDigest: string; traceId: string; model: string; taskHash: string;
  status: string; createdAt: string; dneCount: number;
};

export function projectRunList<T extends RunMetadata>(
  runs: readonly T[], search: string, lifecycle: LifecycleFilter, sort: RunSort,
): T[] {
  const query = search.trim().toLowerCase();
  return runs.filter(run =>
    (lifecycle === 'all' || run.status === lifecycle) &&
    (!query || [run.taskDigest, run.traceId, run.model, run.taskHash]
      .join(' ').toLowerCase().includes(query))
  ).sort((a, b) => sort === 'dne' ? b.dneCount - a.dneCount :
    sort === 'oldest' ? Date.parse(a.createdAt) - Date.parse(b.createdAt) :
    Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

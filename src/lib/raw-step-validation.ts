import { normalizeRaw } from './core.ts';

/** Raw uploads represent one complete run. Unlike OTLP retries, silently
 * coalescing two steps in the same raw file would discard submitted evidence. */
export function normalizeRawUpload(input: unknown) {
  // The existing normalizer validates the envelope/count and assigns effective
  // IDs, including aliases and generated IDs. Check those exact IDs, not a
  // second implementation of its ID-generation rules.
  const rows = normalizeRaw(input);
  const { steps } = input as { steps: unknown[] };
  const seen = new Map<string, number>();
  for (const [index, row] of rows.entries()) {
    const step = steps[index];
    if (step === null || typeof step !== 'object' || Array.isArray(step)) {
      throw new Error(`steps[${index}] must be an object.`);
    }
    const previous = seen.get(row.spanId);
    if (previous !== undefined) {
      throw new Error(
        `steps[${index}] and steps[${previous}] resolve to the same span ID. Give each step a unique ID.`,
      );
    }
    seen.set(row.spanId, index);
  }
  return rows;
}

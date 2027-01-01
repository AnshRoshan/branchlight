import { normalizeRaw } from './core.ts';
import { validateRawStepIdentity } from './raw-step-identity.ts';

/** Unlike repeated OTLP spans, duplicate effective steps in a complete raw file are ambiguous. */
export function normalizeRawUpload(input: unknown) {
  const rows = normalizeRaw(input);
  const problem = validateRawStepIdentity((input as {steps: unknown[]}).steps, i => rows[i].spanId);
  if (problem) throw new Error(problem);
  return rows;
}

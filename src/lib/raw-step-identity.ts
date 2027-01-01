/** Browser-safe positional diagnostics. Server callers supply IDs from the actual normalizer. */
export function validateRawStepIdentity(steps: unknown[], effectiveId: (index: number) => string) {
  const seen = new Map<string, number>();
  for (const [index, step] of steps.entries()) {
    if (step === null || typeof step !== 'object' || Array.isArray(step)) {
      return `steps[${index}] must be an object.`;
    }
    const id = effectiveId(index);
    const previous = seen.get(id);
    if (previous !== undefined) {
      return `steps[${index}] and steps[${previous}] resolve to the same span ID. Give each step a unique ID.`;
    }
    seen.set(id, index);
  }
  return null;
}

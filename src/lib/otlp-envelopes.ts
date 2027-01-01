/** Browser-safe traversal of the receiver's OTLP JSON resource/scope wrappers.
 * It validates only the wrapper structure; callers interpret individual spans.
 * Error text uses fixed field names and array indexes, never payload values.
 */
type Fields = Record<string, unknown>;

function object(value: unknown, path: string): Fields {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error(path + ' must be an object');
  return value as Fields;
}

function children(parent: Fields, field: string, path: string, metadata: string[] = []): unknown[] {
  const value = parent[field];
  if (value === undefined) {
    if (Object.keys(parent).some(key => !metadata.includes(key)))
      throw new Error(path + ' is missing ' + field + '[]');
    return [];
  }
  if (!Array.isArray(value)) throw new Error(path + '.' + field + ' must be an array');
  return value;
}

function* spanLists(scopes: unknown[], path: string) {
  for (const [i, scope] of scopes.entries()) {
    const location = path + '[' + i + ']';
    const group = object(scope, location);
    if (group.scope !== undefined) object(group.scope, location + '.scope');
    if (group.instrumentationLibrary !== undefined) object(group.instrumentationLibrary, location + '.instrumentationLibrary');
    yield children(group, 'spans', location, ['scope', 'instrumentationLibrary', 'schemaUrl']);
  }
}

export function* otlpResourceGroups(input: unknown) {
  const envelope = object(input, 'OTLP trace request');
  if ('steps' in envelope) throw new Error('Raw steps belong on the raw ingest endpoint');
  const resources = children(envelope, 'resourceSpans', 'OTLP trace request');
  for (const [i, value] of resources.entries()) {
    const path = 'resourceSpans[' + i + ']';
    const resource = object(value, path);
    if ('scopeSpans' in resource && 'instrumentationLibrarySpans' in resource)
      throw new Error(path + ' must use only one scope list');
    const field = 'instrumentationLibrarySpans' in resource ? 'instrumentationLibrarySpans' : 'scopeSpans';
    const scopes = children(resource, field, path, ['resource', 'schemaUrl']);
    const attributes = resource.resource === undefined ? undefined : object(resource.resource, path + '.resource').attributes;
    yield { attributes, spanLists: spanLists(scopes, path + '.' + field) };
  }
}

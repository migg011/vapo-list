function canonicalStringify(value: unknown): string {
  if (value === null) return 'null';
  const t = typeof value;
  if (t !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalStringify).join(',') + ']';
  }
  const keys = Object.keys(value as Record<string, unknown>).sort();
  const pairs = keys.map((k) => JSON.stringify(k) + ':' + canonicalStringify((value as Record<string, unknown>)[k]));
  return '{' + pairs.join(',') + '}';
}

export async function calcularHashDeIntegridade(
  data: unknown,
  operationId: string,
  path: string,
  authorityVersion?: number,
): Promise<string> {
  const canonical = canonicalStringify({
    d: data,
    i: operationId,
    p: path,
    v: authorityVersion ?? 0,
  });
  const encoder = new TextEncoder();
  const buffer = await crypto.subtle.digest('SHA-256', encoder.encode(canonical));
  const hex = Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return hex;
}

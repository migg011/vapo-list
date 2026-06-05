export async function computeIntegrityHash(
  data: unknown,
  operationId: string,
  path: string,
  authorityVersion?: number,
): Promise<string> {
  const canonical = JSON.stringify({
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

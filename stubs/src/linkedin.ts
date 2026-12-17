export interface LinkedInError {
  status: 401 | 422;
  message: string;
}

const REQUIRED_FIELDS = ['author', 'commentary', 'visibility', 'distribution', 'lifecycleState'];

/** Valida cabeçalhos e corpo de POST /rest/posts como a API real exigiria. */
export function validateLinkedInRequest(
  headers: Record<string, string | string[] | undefined>,
  body: unknown,
): LinkedInError | null {
  if (!String(headers.authorization ?? '').startsWith('Bearer ')) {
    return { status: 401, message: 'Authorization: Bearer <token> é obrigatório' };
  }
  if (!/^\d{6}$/.test(String(headers['linkedin-version'] ?? ''))) {
    return { status: 422, message: 'LinkedIn-Version deve estar no formato YYYYMM' };
  }
  if (headers['x-restli-protocol-version'] !== '2.0.0') {
    return { status: 422, message: 'X-Restli-Protocol-Version deve ser 2.0.0' };
  }
  if (typeof body !== 'object' || body === null) return { status: 422, message: 'Corpo inválido' };
  const fields = body as Record<string, unknown>;
  for (const field of REQUIRED_FIELDS) {
    if (fields[field] === undefined) return { status: 422, message: `Campo obrigatório ausente: ${field}` };
  }
  if (fields.lifecycleState !== 'PUBLISHED') return { status: 422, message: 'lifecycleState deve ser PUBLISHED' };
  return null;
}

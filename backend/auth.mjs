import { Buffer } from 'node:buffer';
import { createVerify } from 'node:crypto';

const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

function decodeBase64Url(segment) {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padding = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padding), 'base64');
}

export function createFirebaseTokenVerifier({
  projectId,
  fetchRequest = globalThis.fetch,
} = {}) {
  let cachedCerts = null;
  let expiresAt = 0;

  async function getCerts() {
    if (cachedCerts && Date.now() < expiresAt) return cachedCerts;
    const response = await fetchRequest(FIREBASE_CERTS_URL, {
      method: 'GET',
      redirect: 'error',
    });
    if (!response.ok) throw new Error('Unable to load Firebase signing certificates');
    const cacheControl = response.headers.get('cache-control') ?? '';
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
    const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
    cachedCerts = await response.json();
    expiresAt = Date.now() + Math.max(60, maxAgeSec) * 1000;
    return cachedCerts;
  }

  return async function verifyIdToken(token) {
    if (!projectId || typeof token !== 'string') return null;
    const parts = token.trim().split('.');
    if (parts.length !== 3) return null;
    try {
      const header = JSON.parse(decodeBase64Url(parts[0]).toString('utf8'));
      const payload = JSON.parse(decodeBase64Url(parts[1]).toString('utf8'));
      if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;

      const now = Math.floor(Date.now() / 1000);
      const expectedIssuer = `https://securetoken.google.com/${projectId}`;
      if (payload.aud !== projectId) return null;
      if (payload.iss !== expectedIssuer) return null;
      if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 128) return null;
      if (typeof payload.exp !== 'number' || payload.exp <= now) return null;
      if (typeof payload.iat !== 'number' || payload.iat > now + 300) return null;

      const certs = await getCerts();
      const certPem = certs?.[header.kid];
      if (typeof certPem !== 'string') return null;

      const verifier = createVerify('RSA-SHA256');
      verifier.update(`${parts[0]}.${parts[1]}`);
      verifier.end();
      const signature = decodeBase64Url(parts[2]);
      if (!verifier.verify(certPem, signature)) return null;

      return {
        uid: payload.sub,
        email: typeof payload.email === 'string' ? payload.email : null,
      };
    } catch {
      return null;
    }
  };
}

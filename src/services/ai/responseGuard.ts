import { maxReplyLength } from './types';

export type ResponseCheckResult =
  | { ok: true; text: string }
  | { ok: false; reason: 'empty' | 'leak' | 'unsafe-claim' };

/**
 * Automated response text check before displaying any remote AI reply.
 * Strips raw markdown noise, enforces length limits, and rejects prompt leakage
 * or claims that the read-only assistant altered financial records.
 */
export function checkAssistantResponse(rawText: string): ResponseCheckResult {
  if (typeof rawText !== 'string') return { ok: false, reason: 'empty' };
  let cleaned = rawText
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!cleaned) return { ok: false, reason: 'empty' };
  if (cleaned.length > maxReplyLength) {
    cleaned = cleaned.slice(0, maxReplyLength - 1).trimEnd() + '…';
  }
  if (/USER_FINANCIAL_CONTEXT|RULES YOU MUST NEVER BREAK|systemInstruction/i.test(cleaned)) {
    return { ok: false, reason: 'leak' };
  }
  if (/\bi(?:'ve| have) (?:deleted|removed|transferred|paid|updated your bank|modified your account)\b/i.test(cleaned)) {
    return { ok: false, reason: 'unsafe-claim' };
  }
  return { ok: true, text: cleaned };
}

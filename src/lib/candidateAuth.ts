import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

function resolveSigningSecret(): string {
  const explicit = process.env['SESSION_SECRET']?.trim();
  if (explicit) return explicit;
  const sqlPassword = process.env['SQL_PASSWORD'] || '';
  const sqlDb = process.env['SQL_DB_NAME'] || '';
  const sqlHost = process.env['SQL_HOST'] || '';
  if (sqlPassword || sqlDb || sqlHost) {
    return crypto
      .createHash('sha256')
      .update(['mcan-osun-candidate-token-v1', sqlHost, sqlDb, sqlPassword].join('|'))
      .digest('hex');
  }
  return crypto.randomBytes(32).toString('hex');
}

// Lazy read so dotenv.config() has run before resolving the secret
function getSecretKey(): string {
  return resolveSigningSecret();
}

export interface CandidateTokenPayload {
  applicantId: number;
  volunteerNumber: string;
  exp: number;
}

export interface CandidateRequest extends Request {
  candidate?: CandidateTokenPayload;
}

function toBase64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(input: string): string {
  const padLen = (4 - (input.length % 4)) % 4;
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function signCandidateToken(applicantId: number, volunteerNumber: string): string {
  const payload: CandidateTokenPayload = {
    applicantId,
    volunteerNumber,
    exp: Date.now() + 24 * 60 * 60 * 1000, // 24 hours
  };
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signature = crypto
    .createHmac('sha256', getSecretKey())
    .update(encodedPayload)
    .digest();
  return `${encodedPayload}.${toBase64Url(signature)}`;
}

export function verifyCandidateToken(token: string): CandidateTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSig] = parts;
  if (!encodedPayload || !encodedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSecretKey())
    .update(encodedPayload)
    .digest();
  const actualSig = Buffer.from(
    encodedSig.replace(/-/g, '+').replace(/_/g, '/') +
      '='.repeat((4 - (encodedSig.length % 4)) % 4),
    'base64',
  );

  if (expectedSig.length !== actualSig.length) return null;
  if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;

  try {
    const parsed = JSON.parse(fromBase64Url(encodedPayload)) as CandidateTokenPayload;
    if (
      typeof parsed.applicantId !== 'number' ||
      typeof parsed.volunteerNumber !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function requireCandidate(req: CandidateRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Please resume with your Volunteer Number and WhatsApp number.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifyCandidateToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Your session expired. Please resume with your Volunteer Number and WhatsApp number.' });
    return;
  }
  req.candidate = payload;
  next();
}

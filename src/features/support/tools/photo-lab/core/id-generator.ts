const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const EPOCH_2025_SEC = Math.floor(Date.UTC(2025, 0, 1, 0, 0, 0) / 1000);

const issuedTokens = new Set<string>();

function encodeBase32Fixed(value: number, length: number): string {
  let remaining = Math.max(0, Math.floor(value));
  let out = '';
  for (let i = 0; i < length; i++) {
    out = CROCKFORD_ALPHABET[remaining & 31] + out;
    remaining = Math.floor(remaining / 32);
  }
  return out;
}

function randomBase32Chars(length: number): string {
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CROCKFORD_ALPHABET[bytes[i] & 31];
  }
  return out;
}

/**
 * Generates a compact 10-char Crockford Base32 token:
 * 6 chars time (seconds since 2025-01-01, ~34 years) + 4 chars CSPRNG (20 bits).
 * Collision-guarded within the current runtime via `issuedTokens`.
 */
export function generateUniqueToken(): string {
  const elapsedSec = Math.max(0, Math.floor(Date.now() / 1000) - EPOCH_2025_SEC);
  const timePart = encodeBase32Fixed(elapsedSec, 6);

  for (let attempt = 0; attempt < 64; attempt++) {
    const token = `${timePart}${randomBase32Chars(4)}`;
    if (!issuedTokens.has(token)) {
      issuedTokens.add(token);
      if (issuedTokens.size > 100_000) {
        issuedTokens.clear();
        issuedTokens.add(token);
      }
      return token;
    }
  }

  // Fallback with extra randomness if 64 attempts somehow collided
  const fallback = `${timePart}${randomBase32Chars(6)}`;
  issuedTokens.add(fallback);
  return fallback;
}

export function generateVideoId(): string {
  return `V${generateUniqueToken()}`;
}

export function generateSequenceId(): string {
  return `SQ${generateUniqueToken()}`;
}

export function generateSubjectId(): string {
  return `P${generateUniqueToken()}`;
}

export function formatFrameId(videoId: string, frameIndex: number): string {
  const core = videoId.startsWith('V') ? videoId.slice(1) : videoId;
  const padded = String(Math.max(0, Math.floor(frameIndex))).padStart(6, '0');
  return `F${core}_${padded}`;
}

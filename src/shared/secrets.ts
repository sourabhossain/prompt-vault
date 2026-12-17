// Local secret scanner. Prompts sync to the user's Google account through Chrome Sync, so a
// prompt that contains a payment card number, an API key or a password is data leaving the
// user's control. We warn BEFORE saving and offer "Keep on this device only". Pure, fast,
// runs entirely on the device; nothing is ever transmitted.

export type SecretKind = 'card' | 'private-key' | 'cloud-key' | 'api-token' | 'password';

export interface SecretFinding {
  kind: SecretKind;
  /** Masked excerpt safe to show on screen, e.g. "•••• 4242". */
  masked: string;
}

/** Luhn checksum for a digit string. */
export function luhnValid(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (d < 0 || d > 9) return false;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

function maskTail(value: string, keep = 4): string {
  const tail = value.slice(-keep);
  return `•••• ${tail}`;
}

const CARD_CANDIDATE = /(?<![\d-])(?:\d[ -]?){12,18}\d(?![\d-])/g;

const PATTERNS: Array<{ kind: SecretKind; re: RegExp }> = [
  { kind: 'private-key', re: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/g },
  // AWS access key id, Google API key.
  { kind: 'cloud-key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{35}\b/g },
  // Stripe secret/restricted keys, GitHub tokens, Slack tokens, OpenAI/Anthropic-style keys, JWTs.
  {
    kind: 'api-token',
    re: /\b(?:sk|rk)_(?:live|test)_[0-9A-Za-z]{16,}\b|\bgh[pousr]_[0-9A-Za-z]{30,}\b|\bxox[abposr]-[0-9A-Za-z-]{10,}\b|\bsk-(?:ant-|proj-)?[0-9A-Za-z_-]{20,}\b|\beyJ[0-9A-Za-z_-]{10,}\.[0-9A-Za-z_-]{10,}\.[0-9A-Za-z_-]{10,}\b/g,
  },
  // password = "…", passwd: …, pwd=…, api_key: …, secret: … (with a non-trivial value).
  {
    kind: 'password',
    re: /\b(?:password|passwd|pwd|api[_-]?key|secret|token)\s*[:=]\s*["']?[^\s"'{}]{6,}/gi,
  },
];

/** Scan text for likely secrets. Deduplicated by kind + masked excerpt. */
export function detectSecrets(text: string): SecretFinding[] {
  const findings: SecretFinding[] = [];
  const seen = new Set<string>();
  const add = (kind: SecretKind, masked: string): void => {
    const key = `${kind}:${masked}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ kind, masked });
  };

  for (const match of text.matchAll(CARD_CANDIDATE)) {
    const digits = match[0].replace(/[ -]/g, '');
    if (digits.length < 13 || digits.length > 19) continue;
    if (/^(\d)\1+$/.test(digits)) continue; // 0000…, 1111… placeholders
    if (luhnValid(digits)) add('card', maskTail(digits));
  }
  for (const { kind, re } of PATTERNS) {
    for (const match of text.matchAll(re)) {
      // Skip template placeholders such as password={{password}}.
      if (/\{\{/.test(match[0])) continue;
      add(
        kind,
        kind === 'private-key'
          ? '-----BEGIN … PRIVATE KEY-----'
          : kind === 'password'
            ? // A password-like value is short: even its last 4 characters give too much away.
              `${match[0].split(/\s*[:=]/)[0]}=••••`
            : maskTail(match[0]),
      );
    }
  }
  return findings;
}

/** True when the text looks sensitive enough to mask its on-screen preview. */
export function looksSensitive(text: string): boolean {
  return detectSecrets(text).length > 0;
}

const SECRET_FIELD_NAME =
  /(?:^|[^a-z])(?:password|passwd|pwd|passphrase|secret|token|api[ _-]?key|otp|pin|cvv|cvc|card[ _-]?number)(?:$|[^a-z])/i;

/**
 * A filled value that should not be remembered for next time: the field is named like a secret
 * ("password", "API key", "otp"), or the value itself looks like one (a card number, a token).
 */
export function isSecretValue(fieldName: string, value: string): boolean {
  const name = fieldName.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return SECRET_FIELD_NAME.test(name) || looksSensitive(value);
}

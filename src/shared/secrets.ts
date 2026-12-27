// Local secret scanner. Prompts sync to the user's Google account through Chrome Sync, so a
// prompt that contains a payment card number, an API key or a password is data leaving the
// user's control. We warn BEFORE saving and offer "Keep on this device only". Pure, fast,
// runs entirely on the device; nothing is ever transmitted.

export type SecretKind =
  'card' | 'private-key' | 'cloud-key' | 'api-token' | 'password' | 'auth-header';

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
];

// A secret-named key with a non-trivial value: password=…, "passwd": "…", DB_PASSWORD=…,
// store_passwd=…, client_secret: …, clientSecret=…. There is deliberately no word boundary
// before the key, so prefixes such as DB_, store_ and client still match; the key may be quoted
// (JSON, Python, JavaScript). Group 1 is the key word, group 2 the value.
const KEY_VALUE =
  /(password|passwd|pwd|api[_-]?key|secret[_-]?(?:access[_-]?)?key|secret|token)["']?\s*[:=]\s*["']?([^\s"'{}]{6,})/gi;
// An HTTP Authorization header that carries credentials.
const AUTH_HEADER = /\bauthorization["']?\s*[:=]\s*["']?(bearer|basic|token)\s+([^\s"'{}]{6,})/gi;
// A database or queue URL with a password in it: mysql://user:password@host/db.
const CONNECTION_URL =
  /\b(mysql|mariadb|postgres(?:ql)?|mongodb(?:\+srv)?|rediss?|amqps?):\/\/[^\s:/@]*:([^\s/@]+)@/gi;
// A value that names a secret instead of holding one: $DB_PASSWORD, $db_password,
// $env:DB_PASSWORD, %PASS%, <YOUR_PASSWORD>, process.env.DB_PASSWORD, os.environ[...],
// ********, and in a connection URL also ${PGPASSWORD} and {{password}} (the other two value
// patterns stop at braces). The whole value must have that shape: $uper$ecret99, %Abc12345,
// <Hunter2> or process.env.PW||hunter2 hold a real password. Case-sensitive on purpose: a
// mixed-case $Tr0ngPass is a password, not a variable name.
const PLACEHOLDER_VALUE =
  /^(?:\$(?:[Ee]nv:)?(?:[A-Z_][A-Z0-9_]*|[a-z_][a-z0-9_]*)|\$\{[A-Za-z_]\w*\}|\{\{[^{}]*\}\}|\{[A-Za-z_][\w.]*\}|%[A-Za-z_]\w*%|<[A-Za-z][A-Za-z_ -]*>|(?:process\.env|import\.meta\.env|os\.environ|os\.getenv)\b[\w.[\]()]*|[*•●xX.]+)$/;
// The Token scheme also reads as prose ("Authorization: token required"): only a value that
// looks like a credential (letters and digits, 16 characters or more) counts for it.
const CREDENTIAL_LIKE = /^(?=[^\d]*\d)(?=[^A-Za-z]*[A-Za-z]).{16,}$/;

/**
 * The key as written, with a short prefix such as DB_, store_ or client (DB_PASSWORD,
 * clientSecret). Only whole word-like segments of up to 10 letters are kept, at most two, so a
 * token glued to the key word (xx_ghp_…_token=) is never echoed in the warning.
 */
function keyName(text: string, start: number, keyword: string): string {
  let from = start;
  while (from > 0 && start - from < 40 && /[\w.-]/.test(text[from - 1]!)) from--;
  const parts = text.slice(from, start).split(/(?<=[._-])/);
  let prefix = '';
  for (let i = parts.length - 1; i >= 0 && i >= parts.length - 2; i--) {
    if (!/^(?:[a-z]{1,10}|[A-Z]{1,10}|[A-Z][a-z]{1,9})[._-]?$/.test(parts[i]!)) break;
    prefix = parts[i]! + prefix;
  }
  return prefix + keyword;
}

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
      add(kind, kind === 'private-key' ? '-----BEGIN … PRIVATE KEY-----' : maskTail(match[0]));
    }
  }
  // For these three, a password-like value is short: even its last 4 characters give too much
  // away, so the masked text shows none of the value.
  for (const match of text.matchAll(KEY_VALUE)) {
    if (PLACEHOLDER_VALUE.test(match[2]!)) continue;
    add('password', `${keyName(text, match.index, match[1]!)}=••••`);
  }
  for (const match of text.matchAll(AUTH_HEADER)) {
    if (PLACEHOLDER_VALUE.test(match[2]!)) continue;
    const lower = match[1]!.toLowerCase();
    if (lower === 'token' && !CREDENTIAL_LIKE.test(match[2]!)) continue;
    const scheme = lower === 'basic' ? 'Basic' : lower === 'token' ? 'Token' : 'Bearer';
    add('auth-header', `Authorization: ${scheme} ••••`);
  }
  for (const match of text.matchAll(CONNECTION_URL)) {
    if (PLACEHOLDER_VALUE.test(match[2]!)) continue;
    add('password', `${match[1]!.toLowerCase()}://…:••••@…`);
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

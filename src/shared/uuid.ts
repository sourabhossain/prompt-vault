/**
 * UUID v4 via the Web Crypto API. `crypto.randomUUID` is available in service
 * workers, content scripts, and extension pages, so no polyfill is required.
 */
export function uuid(): string {
  return crypto.randomUUID();
}

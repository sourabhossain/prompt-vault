// Build gate: statically scan the service worker's transitive chunk graph in dist/ and
// fail if any reachable chunk references a DOM-only global (document, window, …) at
// MODULE TOP LEVEL — i.e. code that executes on import and would crash the SW with
// "X is not defined" (status code 15). MV3 service workers have no DOM.
//
// Uses the TypeScript parser (already a dependency) for real scope analysis, so it does
// not false-positive on `foo.document` property access, comments, or strings, and it
// ignores DOM refs nested inside function/method bodies (those don't run on import).
//
// Usage: node scripts/verify-sw-dom.mjs [dist-dir]   (defaults to dist)
import ts from 'typescript';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const DIST = resolve(process.argv[2] ?? 'dist');

// DOM globals that do NOT exist in a service worker. (navigator/self/fetch/caches exist
// in workers, so they are intentionally absent here.)
const BANNED = new Set([
  'document',
  'window',
  'getComputedStyle',
  'getSelection',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'localStorage',
  'sessionStorage',
  'customElements',
  'alert',
  'confirm',
  'DOMParser',
  'XMLSerializer',
  'MutationObserver',
  'ShadowRoot',
  'DOMRect',
  'Element',
  'Text',
  'Node',
  'Range',
  'Selection',
  'InputEvent',
  'MouseEvent',
  'KeyboardEvent',
  'HTMLElement',
  'HTMLInputElement',
  'HTMLTextAreaElement',
  'HTMLCanvasElement',
  'HTMLDivElement',
]);

// Positive marker: a distinctive identifier that ONLY the real background entry pulls
// into its chunk (runMigrations is imported by the SW entry and by nothing the content
// script touches). Its absence means the SW was wired to a wrong — possibly DOM-free —
// chunk, which the negative scan alone would not catch.
const BACKGROUND_MARKER = 'runMigrations';

/** Local relative import/export specifiers + string-literal dynamic imports. */
function importSpecifiers(sf) {
  const specs = [];
  const visit = (node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specs.push(node.moduleSpecifier.text);
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      specs.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return specs.filter((s) => s.startsWith('.') || s.startsWith('/'));
}

function isFunctionLike(node) {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isConstructorDeclaration(node) ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isSetAccessorDeclaration(node)
  );
}

/** An IIFE body executes at import, so it should be treated as top level. */
function isImmediatelyInvoked(fnNode) {
  let outer = fnNode;
  if (outer.parent && ts.isParenthesizedExpression(outer.parent)) outer = outer.parent;
  const call = outer.parent;
  return call && ts.isCallExpression(call) && call.expression === outer;
}

function isBannedReference(node) {
  if (!ts.isIdentifier(node) || !BANNED.has(node.text)) return false;
  const p = node.parent;
  if (!p) return false;
  if (ts.isPropertyAccessExpression(p) && p.name === node) return false; // foo.document
  if (ts.isQualifiedName(p) && p.right === node) return false; // A.document (types)
  if (ts.isPropertyAssignment(p) && p.name === node) return false; // { document: ... }
  if (
    (ts.isVariableDeclaration(p) ||
      ts.isParameter(p) ||
      ts.isFunctionDeclaration(p) ||
      ts.isBindingElement(p) ||
      ts.isPropertyDeclaration(p)) &&
    p.name === node
  ) {
    return false; // declaration name
  }
  return true;
}

function scanTopLevel(sf) {
  const hits = [];
  let fnDepth = 0;
  const visit = (node) => {
    const entersFn = isFunctionLike(node) && !isImmediatelyInvoked(node);
    if (entersFn) fnDepth++;
    if (fnDepth === 0 && isBannedReference(node)) {
      const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
      hits.push({ name: node.text, line: line + 1 });
    }
    ts.forEachChild(node, visit);
    if (entersFn) fnDepth--;
  };
  visit(sf);
  return hits;
}

// --- Resolve the SW chunk graph, then scan every reachable chunk --------------------

const swLoader = resolve(DIST, 'service-worker-loader.js');
if (!existsSync(swLoader)) {
  // No module service worker in this build — nothing to check.
  console.log('[verify-sw-dom] OK: no service-worker-loader.js to check.');
  process.exit(0);
}

/**
 * Guard the collision CLASS (not just this instance): no two JS entries declared in
 * manifest.config.ts may share a basename, or crxjs can cross-wire them. (HTML entries —
 * popup/options index.html — are keyed by full path by crxjs and do not collide.)
 */
function findEntryBasenameCollision() {
  const manifestSrc = resolve('manifest.config.ts');
  if (!existsSync(manifestSrc)) return null;
  const text = readFileSync(manifestSrc, 'utf8');
  const specs = [...text.matchAll(/['"](src\/[^'"]+\.tsx?)['"]/g)].map((m) => m[1]);
  const byBasename = new Map();
  for (const spec of specs) {
    const base = spec.split('/').pop();
    byBasename.set(base, [...(byBasename.get(base) ?? []), spec]);
  }
  for (const [base, list] of byBasename) {
    if (list.length > 1) return `${list.join(' and ')} share basename "${base}"`;
  }
  return null;
}

const seen = new Set();
const queue = [swLoader];
const failures = [];
let backgroundMarkerFound = false;

while (queue.length > 0) {
  const file = queue.shift();
  if (seen.has(file) || !existsSync(file)) continue;
  seen.add(file);

  const text = readFileSync(file, 'utf8');
  if (text.includes(BACKGROUND_MARKER)) backgroundMarkerFound = true;

  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const hits = scanTopLevel(sf);
  if (hits.length > 0) failures.push({ file, hits });

  for (const spec of importSpecifiers(sf)) {
    const target = resolve(dirname(file), spec);
    if (!seen.has(target)) queue.push(target);
  }
}

// 1. Negative scan: no DOM globals executed at top level anywhere the SW imports.
if (failures.length > 0) {
  console.error(
    '[verify-sw-dom] FAIL: DOM globals referenced at top level in the service worker graph.',
  );
  console.error(
    '[verify-sw-dom] MV3 service workers have no DOM — these will crash SW registration.',
  );
  for (const { file, hits } of failures) {
    const rel = file.slice(DIST.length + 1);
    for (const h of hits) console.error(`  ${rel}:${h.line}  ->  ${h.name}`);
  }
  console.error(`[verify-sw-dom] Scanned ${seen.size} chunk(s) reachable from the service worker.`);
  process.exit(1);
}

// 2. Positive assertion: the SW graph actually contains the real background entry, so a
//    future collision that hands the SW a wrong-but-DOM-free chunk cannot pass silently.
if (!backgroundMarkerFound) {
  console.error(
    `[verify-sw-dom] FAIL: background marker "${BACKGROUND_MARKER}" not found in the SW graph.`,
  );
  console.error(
    '[verify-sw-dom] The service worker is wired to the wrong chunk (likely an entry-filename collision).',
  );
  process.exit(1);
}

// 3. Source-level guard closing the collision class.
const collision = findEntryBasenameCollision();
if (collision) {
  console.error(`[verify-sw-dom] FAIL: entry basename collision — ${collision}`);
  console.error('[verify-sw-dom] Give each JS entry a distinct filename (e.g. service-worker.ts).');
  process.exit(1);
}

console.log(
  `[verify-sw-dom] OK: ${seen.size} SW chunk(s) DOM-free, background entry present, entry basenames unique.`,
);
process.exit(0);

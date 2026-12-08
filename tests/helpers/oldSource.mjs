// Extracts the src/ tree of an earlier release commit (with `git archive`, which never touches
// the working tree or .git state) into node_modules/.cache, so tests can run that release's real
// code. Plain JavaScript because the test tsconfig has no Node types.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function oldSourceDir(commit) {
  const dir = join(root, 'node_modules', '.cache', `pv-src-${commit}`);
  if (!existsSync(join(dir, 'src', 'shared', 'storage.ts'))) {
    mkdirSync(dir, { recursive: true });
    const tar = execFileSync('git', ['archive', '--format=tar', commit, 'src'], {
      cwd: root,
      maxBuffer: 64 * 1024 * 1024,
    });
    execFileSync('tar', ['-x', '-C', dir], { input: tar });
  }
  return join(dir, 'src');
}

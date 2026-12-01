#!/usr/bin/env node
// Runs the same checks CI runs, on one local file.
//   node tools/desk-check/local.mjs <path-to-your-file>
//
// What it cannot check locally: that your pull request changes nothing else,
// that the path does not exist on main yet, and the pull request title. It
// prints the title CI will expect.
import { lstatSync, writeFileSync, mkdtempSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, relative, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSafePath, isProtected, matchSlot, loadProject, finish } from './lib/common.mjs';
import { readGameText } from './game.mjs';
import { runTemplateCheck } from './template-check.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

async function main() {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const flags = new Set(process.argv.slice(2).filter((a) => a.startsWith('--')));
  if (args.length !== 1) {
    console.log('usage: node tools/desk-check/local.mjs <path-to-your-file> [--docker]');
    process.exit(2);
  }
  const reject = (reason) => process.exit(finish(null, { accepted: false, reason }));
  const abs = resolve(args[0]);
  let st, realFile;
  try {
    st = lstatSync(abs);
  } catch {
    reject(`no such file: ${args[0]}`);
  }
  if (st.isSymbolicLink() || !st.isFile()) reject('the file must be a regular file, not a symlink or folder');
  try {
    realFile = realpathSync(abs);
  } catch (error) {
    reject(error.message);
  }
  const rel = relative(realpathSync(ROOT), realFile).split(sep).join('/');
  if (rel.startsWith('..')) reject('the file must be inside this repository, at its slot path');

  const project = loadProject(join(ROOT, 'desk', 'project.json'));
  const unsafe = isSafePath(rel);
  if (unsafe) reject(`bad path: ${unsafe}`);
  if (isProtected(project, rel)) reject(`path ${rel} is protected`);
  const match = matchSlot(project, rel);
  if (!match) reject(`path ${rel} is not a slot this project accepts`);
  let text;
  try {
    text = readGameText(realFile, match.slot.max_bytes);
  } catch (error) {
    reject(error.message);
  }
  if (text.length === 0) reject('file is empty');

  console.log(`path: ${rel}`);
  console.log(`item: ${match.itemId}  (your pull request title must be exactly: ${match.itemId})`);
  console.log('not checked locally: the pull request adds only this file, and the path is not on main yet');

  // Same as CI: the check reads a copy under a fixed name in a scratch folder.
  const scratch = mkdtempSync(join(tmpdir(), 'desk-local-'));
  try {
    const file = join(scratch, `submission${extname(rel)}`);
    writeFileSync(file, text);
    const verdict = await runTemplateCheck({ file, text, path: rel, itemId: match.itemId, groups: match.groups, root: ROOT, docker: flags.has('--docker') });
    process.exitCode = finish(null, verdict);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

main();

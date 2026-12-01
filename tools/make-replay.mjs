// Development only. Python Playwright drives an installed headless browser.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./replay_capture.py', import.meta.url));
const result = spawnSync('python3', ['-B', script, ...process.argv.slice(2)], { stdio: 'inherit' });
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;

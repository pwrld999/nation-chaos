// Locate the pre-installed Playwright (global install) without adding it as a project dependency.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
let pw;
try { pw = createRequire(import.meta.url)('playwright'); }
catch { pw = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright'); }
export const { chromium, devices } = pw;

#!/usr/bin/env node
// Weekly run: every monitor and report in order, then one summary. Safe to schedule: it reads, analyses and drafts; it never publishes, orders or spends.
import { execFileSync } from 'node:child_process';
import { root, today, writeReport } from './lib.mjs';
const steps = [['Trend scan', 'trend-scan.mjs'], ['Competitor prices', 'competitor-monitor.mjs'], ['Supply and catalogue', 'inventory.mjs'], ['Price recommendations', 'pricing-report.mjs'], ['Performance', 'analyse.mjs'], ['Support digest', 'support-digest.mjs'], ['Content drafts', 'content-gen.mjs']];
const pass = process.argv.slice(2), lines = [];
for (const [name, file] of steps) {
  try { const out = execFileSync('node', ['--disable-warning=ExperimentalWarning', `${root}automation/${file}`, ...pass], { encoding: 'utf8', timeout: 300000 }).trim().split('\n').at(-1); lines.push(`| ${name} | ok | ${out.replace(/\|/g, '/')} |`); console.log(out); }
  catch (e) { lines.push(`| ${name} | FAILED | ${String(e.stderr || e.message).trim().split('\n').at(-1).replace(/\|/g, '/')} |`); console.error(`${name} failed`); }
}
const f = writeReport(`weekly-${today()}.md`, `# Weekly run — ${today()}\n\n| Step | Result | Summary |\n|---|---|---|\n${lines.join('\n')}\n\nDetail for each step is in the matching report in this folder. Nothing was published, ordered or changed on the live store.\n`);
console.log(`weekly: summary in ${f}`);
if (lines.some(l => l.includes('FAILED'))) process.exitCode = 1;

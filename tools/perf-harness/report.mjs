/*
 * Build the comparison report from two results files.
 *   node report.mjs --a master --b modern-ui [--out results/report.md]
 * Reads results/<label>.json written by run.mjs or compare.mjs.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderReport } from './lib/report-md.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };

const A = arg('a', 'master');
const B = arg('b', 'perf-preview');
const OUT = arg('out', join(HERE, 'results', `report-${A}-vs-${B}.md`));

const load = async (label) => JSON.parse(await readFile(join(HERE, 'results', `${label}.json`), 'utf8'));

const md = renderReport(await load(A), await load(B));
await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, md);
console.log(md);
console.log(`\n[report] wrote ${OUT}`);

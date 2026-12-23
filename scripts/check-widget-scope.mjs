// Warns when a pull request that adds a widget also changes files that a widget does not need. A new widget is its folder,
// its line in the registry, and its help. Usage: node scripts/check-widget-scope.mjs [base commit]
import { execFileSync } from 'node:child_process';

const base = process.argv[2] ?? 'HEAD^1';
const changes = execFileSync('git', ['diff', '--name-status', '--no-renames', base, 'HEAD'], { encoding: 'utf8' })
  .trim().split('\n').filter(Boolean).map(line => line.split('\t'));

const newWidgets = changes
  .filter(([status, file]) => status === 'A' && /^src\/app\/widgets\/[^/]+\/[^/]+\.definition\.ts$/.test(file))
  .map(([, file]) => file.slice(0, file.lastIndexOf('/') + 1));
const expected = [...newWidgets, 'src/app/widgets/widget-registry.ts', 'src/assets/help-docs/', 'README.md', 'CHANGELOG.md', 'CONTRIBUTORS.md'];
const others = newWidgets.length ? changes.map(([, file]) => file).filter(file => !expected.some(path => file.startsWith(path))) : [];

if (!newWidgets.length) console.log('No new widget.');
else if (!others.length) console.log(`Only what a new widget needs: ${newWidgets.join(', ')}`);
for (const file of others) {
  console.log(`::warning file=${file}::This pull request adds a widget, which needs only its folder and its line in widget-registry.ts. If KIP itself must change, say why in the description.`);
}

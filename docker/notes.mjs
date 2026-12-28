// Prints one version's notes from CHANGELOG.md. Used by the release workflow.
import fs from 'node:fs';
const part = fs.readFileSync('CHANGELOG.md', 'utf8').split(/^## /m).find((p) => p.split('\n')[0].trim() === process.argv[2]);
if (part) process.stdout.write(part.slice(part.indexOf('\n')).trim() + '\n');

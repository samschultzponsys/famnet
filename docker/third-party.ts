// Writes THIRD-PARTY.md: every package and font that ships in the image or in the pages. Run: npm run licenses
import fs from 'node:fs';
interface Pkg { version: string; license?: string; dev?: boolean; optional?: boolean }
const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8')) as { packages: Record<string, Pkg> };
const inPages = ['svelte', '@simplewebauthn/browser', '@fontsource-variable/figtree', '@fontsource-variable/fredoka', '@fontsource-variable/lexend'];
const rows = Object.entries(lock.packages).filter(([k, v]) => k && (!v.dev || inPages.includes(k.replace('node_modules/', '')))).map(([k, v]) => ({ name: k.replace(/^.*node_modules\//, ''), version: v.version, license: v.license ?? 'see package' }));
const ok = /^(\(?(MIT|ISC|0BSD|BSD-[23]-Clause|Apache-2\.0|OFL-1\.1|BlueOak-1\.0\.0|CC0-1\.0|Unlicense|Python-2\.0)( (OR|AND) )?\)?)+$/;
const bad = rows.filter((r) => !ok.test(r.license));
if (bad.length) { console.error('Check these licenses by hand:', bad); process.exitCode = 1; }
fs.writeFileSync('THIRD-PARTY.md', `# Third-party software\n\nFamNet's own code is not open source: see LICENSE. The parts listed here belong to others and keep their own licenses. These packages and fonts ship with it. Full license texts are in each package under \`node_modules\` in the image. The image is built on Alpine Linux and includes Node.js (MIT), libstdc++ (GPL-3.0 with the GCC Runtime Library Exception) and su-exec (MIT). It also ships kiwix-serve and kiwix-manage from Kiwix (GPL-3.0-or-later) as separate, unmodified programs. Their license and source links are in \`docker/licenses\`.\n\nThe laptop app is built with Electron (MIT) and Chromium. Their license texts are installed with it, in \`/opt/FamNet\`.\n\n| Name | Version | License |\n|---|---|---|\n${rows.map((r) => `| ${r.name} | ${r.version} | ${r.license} |`).join('\n')}\n`);

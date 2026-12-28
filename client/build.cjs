// Makes the RPM and the DEB. The version comes from the main package.json, so the two can't drift apart.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), { build, Platform } = require('electron-builder');
const root = path.join(__dirname, '..'), version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, short = version.replace(/\.0$/, '');
for (const f of ['CHANGELOG.md', 'LICENSE']) fs.copyFileSync(path.join(root, f), path.join(__dirname, f));
const font = path.join(root, 'node_modules/@fontsource-variable/figtree'); fs.copyFileSync(path.join(font, 'files/figtree-latin-wght-normal.woff2'), path.join(__dirname, 'src/shell/font.woff2')); fs.copyFileSync(path.join(font, 'LICENSE'), path.join(__dirname, 'src/shell/font-license.txt'));
const post = path.join('build', 'after-install.sh'), gone = path.join('build', 'after-remove.sh');
build({ targets: Platform.LINUX.createTarget(['rpm', 'deb']), publish: 'never', config: {
  publish: null,   appId: 'fam.famnet.app', productName: 'FamNet', copyright: 'Copyright 2026 samschultzponsys. All rights reserved.', extraMetadata: { version },
  directories: { output: 'dist', buildResources: 'build' }, files: ['src/**/*', 'CHANGELOG.md', 'LICENSE'], asar: true, electronLanguages: ['en-US'],
  extraResources: [{ from: 'build/session', to: 'session' }],
  // Switches Electron's own back doors off: no running as Node, no debugger, no other code than ours.
  electronFuses: { runAsNode: false, enableNodeOptionsEnvironmentVariable: false, enableNodeCliInspectArguments: false, onlyLoadAppFromAsar: true, enableCookieEncryption: false },
  linux: { syncDesktopName: true, executableName: 'famnet', category: 'Education', icon: 'build/icons', maintainer: 'samschultzponsys', synopsis: "Your family's FamNet, and nothing else", desktop: { entry: { Name: 'FamNet', StartupWMClass: 'famnet', Keywords: 'kids;family;' } } },
  // Without _build_id_links, two apps made with the same Electron can't both be installed on Fedora.
  rpm: { artifactName: `famnet-${short}.x86_64.rpm`, afterInstall: post, afterRemove: gone, fpm: ['--rpm-compression', 'xzmt', '--rpm-compression-level', '4', '--rpm-rpmbuild-define', '_build_id_links none', '--rpm-tag', 'Recommends: cage', '--rpm-tag', 'Recommends: speech-dispatcher'] },
  deb: { artifactName: `famnet_${short}_amd64.deb`, afterInstall: post, afterRemove: gone, recommends: ['cage', 'speech-dispatcher'] },
} }).then((made) => {
  const files = {}; for (const f of made.filter((x) => /\.(rpm|deb)$/.test(x))) { const b = fs.readFileSync(f); files[path.basename(f)] = { sha256: crypto.createHash('sha256').update(b).digest('hex'), size: b.length }; }
  if (Object.keys(files).length !== 2) throw new Error('Expected one RPM and one DEB.');
  fs.writeFileSync(path.join(__dirname, 'dist/app-files.json'), JSON.stringify(files, null, 2)); console.log(files);
}).catch((e) => { console.error(e); process.exit(1); });

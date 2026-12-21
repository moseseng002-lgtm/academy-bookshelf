#!/usr/bin/env node
// Builds "Academy Bookshelf.exe", the Windows app (see desktop/launcher.js).
//
// It is Node.js for Windows with desktop/launcher.js built in, using Node's
// "single executable application" feature, plus the bookshelf icon and name.
// Runs on Linux, macOS or Windows:
//
//   node tools/build-desktop.js <node.exe> <output.exe>
//
// <node.exe> must be the same Node version as the one running this script
// (the release build downloads it from nodejs.org).
'use strict';

const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');

const [nodeExe, outExe] = process.argv.slice(2);
if (!nodeExe || !outExe) {
  console.error('Usage: node tools/build-desktop.js <node.exe> <output.exe>');
  process.exit(1);
}
const root = path.join(__dirname, '..');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'bookshelf-exe-'));

// 1. The launcher as a "blob" Node can run.
const blob = path.join(work, 'launcher.blob');
const config = path.join(work, 'sea-config.json');
fs.writeFileSync(config, JSON.stringify({
  main: path.join(root, 'desktop', 'launcher.js'),
  output: blob,
  disableExperimentalSEAWarning: true,
  useSnapshot: false,
  useCodeCache: false, // keeps the blob usable by Node on another system (Windows)
}));
execFileSync(process.execPath, ['--experimental-sea-config', config], { stdio: 'inherit' });

const plain = path.join(work, 'node.exe');
fs.copyFileSync(nodeExe, plain);
// 2. Put the launcher inside a copy of node.exe.
execFileSync(process.execPath, [
  require.resolve('postject/dist/cli.js'), plain, 'NODE_SEA_BLOB', blob,
  '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2', '--overwrite',
], { stdio: 'inherit' });

// 3. Give it the bookshelf's icon and name, and drop Node's signature
//    (it no longer matches now that the launcher is inside).
const ResEdit = require('resedit');
const exe = ResEdit.NtExecutable.from(fs.readFileSync(plain), { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(exe);
const icon = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(root, 'desktop', 'icon.ico')));
const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
const iconId = groups.length ? groups[0].id : 1;
const lang = groups.length ? groups[0].lang : 1033;
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, iconId, lang, icon.icons.map((i) => i.data));
const [info] = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
if (info) {
  const lang2 = { lang: 1033, codepage: 1200 };
  for (const l of info.getAllLanguagesForStringValues()) info.removeAllStringValues(l);
  info.setStringValues(lang2, {
    ProductName: 'Academy Bookshelf',
    FileDescription: 'Academy Bookshelf',
    InternalName: 'Academy Bookshelf',
    OriginalFilename: 'Academy Bookshelf.exe',
    CompanyName: 'Academy Bookshelf',
    LegalCopyright: 'Includes Node.js (MIT licence)',
  });
  info.outputToResourceEntries(res.entries);
}
res.outputResource(exe);
fs.writeFileSync(plain, Buffer.from(exe.generate()));

fs.mkdirSync(path.dirname(path.resolve(outExe)), { recursive: true });
fs.copyFileSync(plain, outExe);
fs.rmSync(work, { recursive: true, force: true });
console.log(`Built ${outExe} (${Math.round(fs.statSync(outExe).size / 1e6)} MB)`);

/*
 * Builds the UFASOFILMEBI app for the LG TV:
 *   npm run build:ufaso   ->  dist/net.ufasofilmebi.tv_<version>_all.ipk
 * A plain web app (ES5 for the TV's Chromium 79), packaged as is.
 */
'use strict';
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const appDir = path.join(root, 'ufaso', 'app');
const app = JSON.parse(fs.readFileSync(path.join(appDir, 'appinfo.json'), 'utf8'));

// keep the version in app.js in step with appinfo.json
const appJs = path.join(appDir, 'js', 'app.js');
const src = fs.readFileSync(appJs, 'utf8');
const synced = src.replace(/var VERSION = '[^']*';/, "var VERSION = '" + app.version + "';");
if (synced !== src) { fs.writeFileSync(appJs, synced); console.log('app.js VERSION -> ' + app.version); }

fs.mkdirSync(dist, { recursive: true });
execFileSync(process.execPath, [
  path.join(root, 'node_modules', '@webos-tools', 'cli', 'bin', 'ares-package.js'),
  appDir, '--no-minify', '-o', dist
], { stdio: 'inherit' });
const ipk = path.join(dist, app.id + '_' + app.version + '_all.ipk');
console.log(fs.existsSync(ipk) ? 'built ' + path.relative(root, ipk) + ' (' + Math.round(fs.statSync(ipk).size / 1024) + ' KB)' : 'package not found: ' + ipk);

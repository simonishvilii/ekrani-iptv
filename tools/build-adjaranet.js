/*
 * Builds the Adjaranet app for the LG TV:
 *   npm run build:adjaranet   ->  dist/to.adjaranet.webos_<version>_all.ipk
 * adjaranet/app (the web app) and adjaranet/service (network helper) go into one package.
 * Code is ES5 for the TV's Chromium 79 / Node 12, so it is packaged as is.
 */
'use strict';
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const appDir = path.join(root, 'adjaranet', 'app');
const app = JSON.parse(fs.readFileSync(path.join(appDir, 'appinfo.json'), 'utf8'));
const svcFile = path.join(root, 'adjaranet', 'service', 'package.json');
const svc = JSON.parse(fs.readFileSync(svcFile, 'utf8'));
if (svc.version !== app.version) {
  svc.version = app.version;
  fs.writeFileSync(svcFile, JSON.stringify(svc, null, 2) + '\n');
  console.log('service version -> ' + app.version);
}

// keep the version in app.js in step with appinfo.json
const appJs = path.join(appDir, 'js', 'app.js');
const src = fs.readFileSync(appJs, 'utf8');
const synced = src.replace(/var VERSION = '[^']*';/, "var VERSION = '" + app.version + "';");
if (synced !== src) { fs.writeFileSync(appJs, synced); console.log('app.js VERSION -> ' + app.version); }


fs.mkdirSync(dist, { recursive: true });
execFileSync(process.execPath, [
  path.join(root, 'node_modules', '@webos-tools', 'cli', 'bin', 'ares-package.js'),
  appDir, path.join(root, 'adjaranet', 'service'),
  '--no-minify', '-o', dist
], { stdio: 'inherit' });
const ipk = path.join(dist, app.id + '_' + app.version + '_all.ipk');
console.log(fs.existsSync(ipk) ? 'built ' + path.relative(root, ipk) + ' (' + Math.round(fs.statSync(ipk).size / 1024) + ' KB)' : 'package not found: ' + ipk);

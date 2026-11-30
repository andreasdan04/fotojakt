import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installedAppDestination} from '../lib/pwa-entry.ts';
test('added home screen goes to the game while normal visits stay on the homepage',()=>{
 assert.equal(installedAppDestination(false,'','#hjemskjerm'),null);
 assert.equal(installedAppDestination(true,'',''),'/app');
 assert.equal(installedAppDestination(true,'?source=app','#test'),'/app?source=app#test');
 assert.equal(installedAppDestination(false,'','#join=test'),'/app#join=test');
 const manifest=JSON.parse(fs.readFileSync('public/manifest.webmanifest','utf8'));
 assert.equal(manifest.start_url,'/app');
 assert.equal(manifest.id,'/','PWA identity remains unchanged');
 assert.equal(manifest.scope,'/');
});

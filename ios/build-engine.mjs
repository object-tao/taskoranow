import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const file = path => fileURLToPath(new URL(path, import.meta.url));
export function bundle() {
  const source = ['../public/model.js','../public/merge.js','mobile.js']
    .map(path => readFileSync(file(path),'utf8').replace(/^import .*;\r?$/gm,'').replace(/^export /gm,'')).join('\n');
  return `'use strict';
const crypto = { randomUUID: () => nativeUUID() };
function structuredClone(value) { return JSON.parse(JSON.stringify(value)); }
${source}
function runJSON(value) {
  try {return JSON.stringify({result:mobile(JSON.parse(value))})}
  catch (e) {return JSON.stringify({error:e.message})}
}`;
}
if (process.argv[1] === file('./build-engine.mjs'))
  writeFileSync(file('TaskoraNow/Engine.js'),bundle());

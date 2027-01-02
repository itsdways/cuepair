#!/usr/bin/env node
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {compare} from './cuepair-core.mjs';
export {compare,parseSrt} from './cuepair-core.mjs';

async function main() {
  const {parseArgs} = await import('node:util');
  try {
    const {values,positionals} = parseArgs({
      allowPositionals:true,
      options:{'gap-ms':{type:'string'},'max-cps-a':{type:'string'},'max-cps-b':{type:'string'},glossary:{type:'string'},help:{type:'boolean'}}
    });
    if (values.help || positionals.length !== 2) {
      console.log('Usage: node cuepair.mjs first.srt second.srt [--gap-ms 500] [--max-cps-a N] [--max-cps-b N] [--glossary terms.json]');
      return values.help ? 0 : 2;
    }
    const num = key => {
      if (values[key] === undefined) return null;
      if (!values[key].trim()) throw new Error('Missing numeric threshold: ' + key);
      return Number(values[key]);
    };
    const inputs = await Promise.all(positionals.map(p=>readFile(p,'utf8')));
    const glossary = values.glossary===undefined ? undefined :
      JSON.parse((await readFile(values.glossary,'utf8')).replace(/^\uFEFF/,''));
    const result=compare(...inputs,{minGapMs:num('gap-ms')??500,maxCpsA:num('max-cps-a'),maxCpsB:num('max-cps-b'),glossary});
    console.log(JSON.stringify(result,null,2));
    return result.first.issues.length || result.second.issues.length ? 1 : 0;
  } catch(e) {
    console.error(e.message);
    return 2;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exitCode = await main();

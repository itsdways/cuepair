#!/usr/bin/env node
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {glossaryFindings} from './glossary.mjs';

const segmenter = new Intl.Segmenter(undefined, {granularity:'grapheme'});
const timestamp = /^(\d{2,}):([0-5]\d):([0-5]\d)[,.](\d{3})$/;
function milliseconds(value) {
  const p = timestamp.exec(value);
  if (!p) return NaN;
  const result = ((Number(p[1])*60 + Number(p[2]))*60 + Number(p[3]))*1000 + Number(p[4]);
  return Number.isSafeInteger(result) ? result : NaN;
}

export function parseSrt(source, {includeText=false}={}) {
  const cues = [], issues = [];
  const blocks = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().split(/\n(?:[ \t]*\n)+/);
  if (blocks.length === 1 && !blocks[0]) return {cues, issues:[{type:'empty-track'}]};
  for (const [i, block] of blocks.entries()) {
    const lines = block.split('\n');
    const id = /^\s*\d+\s*$/.test(lines[0]) ? lines.shift().trim() : null;
    const cue = id ?? String(i+1);
    const match = /^\s*(\S+)\s+-->\s+(\S+)(?:\s+.*)?$/.exec(lines.shift() ?? '');
    const start = milliseconds(match?.[1] ?? '');
    const end = milliseconds(match?.[2] ?? '');
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      issues.push({type:'invalid-timing', cue, block:i+1});
      continue;
    }
    const plain = lines.join(' ').replace(/<\/?(?:i|b|u|s|font)(?:\s[^>]*)?>/gi, '').trim();
    const graphemes = Array.from(segmenter.segment(plain), x=>x.segment).filter(g=>!/^\s+$/u.test(g)).length;
    if (!graphemes) issues.push({type:'empty-cue', cue, block:i+1});
    cues.push({cue,start,end,graphemes,...(includeText ? {plain} : {})});
  }
  return {cues,issues};
}

function merged(cues) {
  const out = [];
  for (const {start,end} of cues) {
    const prev = out.at(-1);
    if (prev && start <= prev.end) prev.end = Math.max(prev.end,end);
    else out.push({start,end});
  }
  return out;
}

function inspect(own, other, minGapMs, maxCps) {
  const issues = [...own.issues];
  let end = -1, owner = null;
  for (const c of own.cues) {
    if (c.start < end) issues.push({type:'overlap', cue:c.cue, withCue:owner, ms:Math.min(c.end,end)-c.start});
    if (c.end > end) { end=c.end; owner=c.cue; }
    const cps = c.graphemes * 1000 / (c.end-c.start);
    if (maxCps !== null && cps > maxCps)
      issues.push({type:'fast-reading', cue:c.cue, graphemesPerSecond:Number(cps.toFixed(2))});
  }
  const spans = merged(other.cues);
  let first = 0;
  for (const c of merged(own.cues)) {
    while (first < spans.length && spans[first].end <= c.start) first++;
    let cursor = c.start;
    const gap = end => {
      if (end > cursor && end-cursor >= minGapMs)
        issues.push({type:'uncovered', startMs:cursor, endMs:end, ms:end-cursor});
    };
    let j=first;
    for (; j < spans.length && spans[j].start < c.end; j++) {
      gap(spans[j].start);
      cursor = Math.max(cursor,spans[j].end);
      if (cursor >= c.end) break;
    }
    first=j;
    gap(c.end);
  }
  return {validCues:own.cues.length,issues};
}

export function compare(a,b,{minGapMs=500,maxCpsA=null,maxCpsB=null,glossary}={}) {
  if (!Number.isFinite(minGapMs) || minGapMs < 0 ||
      [maxCpsA,maxCpsB].some(x=>x!==null && (!Number.isFinite(x) || x<=0))) throw new Error('Invalid thresholds');
  const sort = text => {
    const t = parseSrt(text,{includeText:glossary!==undefined});
    t.cues.sort((x,y)=>x.start-y.start || x.end-y.end);
    return t;
  };
  const first=sort(a), second=sort(b);
  const result = {minGapMs, first:inspect(first,second,minGapMs,maxCpsA), second:inspect(second,first,minGapMs,maxCpsB)};
  if (glossary!==undefined) result.first.issues.push(...glossaryFindings(first.cues,second.cues,glossary));
  return result;
}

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

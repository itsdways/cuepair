import test from 'node:test';
import assert from 'node:assert/strict';
import {compare,parseSrt} from './cuepair.mjs';
import {readFileSync} from 'node:fs';
const fixture = p => readFileSync(new URL('./examples/'+p+'.srt',import.meta.url),'utf8');
test('two translated cues can cover one source cue without a warning',()=>{
  const result=compare(fixture('en'),fixture('ne'));
  assert.equal(result.first.validCues,2);
  assert.equal(result.second.validCues,1);
  assert.deepEqual(result.first.issues,[]);
  assert.deepEqual(result.second.issues,[]);
});
test('invalid timing, internal overlap and coverage gaps are distinct',()=>{
  const a='1\n00:00:01,000 --> 00:00:03,000\nHi\n\n2\n00:00:02,000 --> 00:00:04,000\nBye\n\n3\n00:00:09,000 --> 00:00:08,000\nBad';
  const b='1\n00:00:02,000 --> 00:00:03,000\nHi';
  const r=compare(a,b);
  assert.deepEqual(r.first.issues.map(x=>x.type),['invalid-timing','overlap','uncovered','uncovered']);
  assert.deepEqual(r.first.issues.filter(x=>x.type==='uncovered').map(x=>[x.startMs,x.endMs]),[[1000,2000],[3000,4000]]);
});
test('BOM, CRLF, markup, and joined script graphemes',()=>{
  const input='\uFEFF1\r\n00:00:00,000 --> 00:00:00,500\r\n<i>कि 👩‍🚀</i>\r\n';
  assert.equal(parseSrt(input).cues[0].graphemes,2);
  assert.equal(compare(input,input,{maxCpsA:3}).first.issues[0].type,'fast-reading');
  assert.throws(()=>compare(input,input,{minGapMs:-1}),/threshold/);
});

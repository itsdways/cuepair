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

const glossaryFindings = (a,b,glossary) => compare(a,b,{glossary}).first.issues.filter(i=>i.type==='glossary-missing');

test('directional glossary reports an omission but accepts alternatives and split phrases',()=>{
  const a='8\n00:00:01,000 --> 00:00:02,000\nPHEWA\n\n9\n00:00:02,000 --> 00:00:04,000\nLAKE and paddle.';
  const b='20\n00:00:00,500 --> 00:00:02,500\n<i>फेवा</i>\n\n7\n00:00:02,500 --> 00:00:04,000\nताल।';
  const g=[{source:'Phewa Lake',targets:['फेवाताल','फेवा ताल']},{source:'paddle',targets:['चप्पु']}];
  const r=glossaryFindings(a,b,g);
  assert.deepEqual(r,[{type:'glossary-missing',term:'paddle',acceptedTargets:['चप्पु'],
    sourceCues:['9'],targetCues:['20','7'],startMs:2000,endMs:4000,status:'term-not-found'}]);
  assert.equal(glossaryFindings(b,a,g).length,0);
  const gap=b.replace('00:00:02,500 --> 00:00:04,000','00:00:02,510 --> 00:00:04,000');
  assert.deepEqual(glossaryFindings(a,gap,g).map(i=>i.term),['Phewa Lake','paddle']);
});

test('glossary matches canonically equivalent text and guards marks, joiners, and punctuation',()=>{
  const line = text=>'1\n00:00:00,000 --> 00:00:03,000\n'+text;
  const g=[{source:'C++',targets:['ताल','café']}];
  assert.equal(glossaryFindings(line('Try c++!'),line('CAFE\u0301।'),g).length,0);
  assert.equal(glossaryFindings(line('Try c++!'),line('ताल।'),g).length,0);
  for (const text of ['तालमा','ताल्','ताल\u200D','तालि','अताल']) {
    assert.equal(glossaryFindings(line('Try C++!'),line(text),g).length,1);
  }
  assert.equal(glossaryFindings(line('ABC++!'),line('no match'),g).length,0);
});

test('glossary ignores nearby cues without timestamp overlap and validates config',()=>{
  const a='1\n00:00:00,000 --> 00:00:02,000\nlake';
  const b='2\n00:00:02,000 --> 00:00:04,000\nताल';
  const g=[{source:'lake',targets:['ताल']}];
  assert.equal(glossaryFindings(a,b,g)[0].status,'no-target-overlap');
  for (const bad of [null,[],{},[{}],g.concat({source:'LAKE',targets:['दह']})]) {
    assert.throws(()=>compare(a,b,{glossary:bad}),/glossary/i);
  }
});

test('opt-in Han-adjacent target boundaries allow Esc beside Chinese but reject embedded terms',()=>{
  const line = text=>'1\n00:00:00,000 --> 00:00:03,000\n'+text;
  const src=line('Press Esc to exit.');
  const strict=[{source:'Esc',targets:['Esc']}];
  const han=[{...strict[0],targetBoundary:'han-adjacent'}];
  assert.equal(glossaryFindings(src,line('按Esc退出。'),strict).length,1);
  for (const text of ['按Esc退出。','按 Esc 退出。','按Esc。','Esc退出。','𠀀ESC字','按esc退出。']) {
    assert.equal(glossaryFindings(src,line(text),han).length,0,text);
  }
  for (const text of ['Escape','按Escape退出。','按xEsc退出。','按Esc2退出。','按_Esc退出。','按Esc_退出。','按Esc\u200d退出。','按Esc\u0301退出。','按退出。']) {
    assert.equal(glossaryFindings(src,line(text),han).length,1,text);
  }
  assert.equal(glossaryFindings(line('Press Escape to exit.'),line('按退出。'),han).length,0);
  assert.throws(()=>compare(src,line('按Esc退出。'),{glossary:[{...han[0],targetBoundary:'anything'}]}),/targetBoundary/);
});

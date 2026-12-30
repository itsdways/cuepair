// Directional literal glossary check; no translation model or file writes.
const word = '[\\p{L}\\p{M}\\p{N}\\p{Pc}\\u200C\\u200D]';
const normalize = value => value.normalize('NFC').toLowerCase().normalize('NFC').replace(/\s+/gu,' ').trim();
const quote = value => value.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
const pattern = (value,boundary='strict') => {
  const han = '\\p{Script=Han}';
  const left = boundary==='han-adjacent' ? '(?:(?<!'+word+')|(?<='+han+'))' : '(?<!'+word+')';
  const right = boundary==='han-adjacent' ? '(?:(?!'+word+')|(?='+han+'))' : '(?!'+word+')';
  return new RegExp(left+quote(normalize(value))+right,'gu');
};

export function parseGlossary(input) {
  if (!Array.isArray(input) || !input.length)
    throw new Error('Glossary must be a nonempty JSON array of {source, targets} rules');
  const seen = new Set();
  return input.map((rule, index) => {
    const isPhrase = value => typeof value==='string' && /[\p{L}\p{N}]/u.test(value);
    if (!rule || !isPhrase(rule.source) || !Array.isArray(rule.targets) ||
        !rule.targets.length || !rule.targets.every(isPhrase))
      throw new Error('Glossary rule '+(index+1)+' needs a source phrase and nonempty target phrase alternatives');
    if (rule.targetBoundary!==undefined && !['strict','han-adjacent'].includes(rule.targetBoundary))
      throw new Error('Glossary rule '+(index+1)+' targetBoundary must be strict or han-adjacent');
    const key = normalize(rule.source);
    if (seen.has(key)) throw new Error('Duplicate source phrase in glossary rule '+(index+1));
    seen.add(key);
    return {source:rule.source.trim(), targets:rule.targets.map(t=>t.trim()),
      sourcePattern:pattern(rule.source), targetPatterns:rule.targets.map(t=>pattern(t,rule.targetBoundary))};
  });
}

// Join touching/overlapping cue windows in timestamp order, preserving each
// cue's text offset. Never let a phrase bridge a positive gap.
function* runs(cues) {
  let group = [], end = -Infinity;
  for (const cue of cues) {
    if (cue.start > end && group.length) {
      yield group;
      group = [];
    }
    group.push(cue);
    end = group.length === 1 ? cue.end : Math.max(end,cue.end);
  }
  if (group.length) yield group;
}
const upperBound = (items, accepts) => {
  let low = 0, high = items.length;
  while (low < high) {
    const middle = low + Math.floor((high-low)/2);
    if (accepts(items[middle])) low = middle+1;
    else high = middle;
  }
  return low;
};

export function glossaryFindings(source,target,input) {
  const rules = parseGlossary(input);
  const missing = [];
  let maxEnd = -Infinity;
  const targetEnds = target.map(c => maxEnd=Math.max(maxEnd,c.end));
  for (const group of runs(source)) {
    let text = '';
    const offsets = [];
    for (const cue of group) {
      const line = normalize(cue.plain);
      if (!line) continue;
      if (text) text += ' ';
      offsets.push({offset:text.length,cue});
      text += line;
    }
    for (const rule of rules) {
      for (const hit of text.matchAll(rule.sourcePattern)) {
        const first = upperBound(offsets,i=>i.offset<=hit.index)-1;
        const after = upperBound(offsets,i=>i.offset<hit.index+hit[0].length);
        const sourceCues = offsets.slice(first,after).map(i=>i.cue);
        const startMs = sourceCues[0].start;
        const endMs = sourceCues.reduce((end,c)=>Math.max(end,c.end),startMs);
        const startIndex = upperBound(targetEnds,end=>end<=startMs);
        const endIndex = upperBound(target,c=>c.start<endMs);
        const overlaps = target.slice(startIndex,endIndex).filter(c=>c.end>startMs);
        const found = [...runs(overlaps)].some(group => {
          const text = group.map(c=>normalize(c.plain)).filter(Boolean).join(' ');
          return rule.targetPatterns.some(p=>{p.lastIndex=0; return p.test(text);});
        });
        if (!found) missing.push({type:'glossary-missing',term:rule.source,acceptedTargets:rule.targets,
          sourceCues:sourceCues.map(c=>c.cue),targetCues:overlaps.map(c=>c.cue),startMs,endMs,
          status:overlaps.length ? 'term-not-found' : 'no-target-overlap'});
      }
    }
  }
  return missing.sort((a,b)=>a.startMs-b.startMs || a.endMs-b.endMs);
}

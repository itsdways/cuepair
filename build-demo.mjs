import {readFile,writeFile,mkdir} from 'node:fs/promises';
const read=p=>readFile(new URL(p,import.meta.url),'utf8');
const [template,core,glossary,a,b]=await Promise.all(['./demo.template.html','./cuepair-core.mjs','./glossary.mjs','./examples/en.srt','./examples/ne.srt'].map(read));
const code=glossary.replace(/^export /gm,'')+'\n'+core.replace(/^import .*\n/gm,'').replace(/^export /gm,'');
const sample='const SAMPLE_A='+JSON.stringify(a)+';\nconst SAMPLE_B='+JSON.stringify(b)+';';
const html=template.replace('/*__CORE__*/',()=>code).replace('/*__SAMPLES__*/',()=>sample);
await mkdir(new URL('./docs/',import.meta.url),{recursive:true});
await writeFile(new URL('./docs/index.html',import.meta.url),html);
await writeFile(new URL('./docs/LICENSE',import.meta.url),await read('./LICENSE'));

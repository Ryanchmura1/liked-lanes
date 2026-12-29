require('/root/w/v30/groove.js'); const fs=require('fs'); fs.mkdirSync('/root/w/gr',{recursive:true});
for(const i of process.argv.slice(2)){const f=JSON.parse(fs.readFileSync(`/root/w/feat/${i}.json`)); const r=TTGroove.build(f); fs.writeFileSync(`/root/w/gr/${i}.json`,JSON.stringify(r));
 let g=null; if(!(f.lock<.15)) g=TTGroove.prepare(f); const m=f.dur/60000;
 console.log(i,Math.round(60000/f.per),g?g.parts.map(p=>String.fromCharCode(65+p)).join(''):'loose',['easy','normal','hard','expert'].map(d=>{const L=r[d];return `${d[0]}:${Math.round(L.length/m)}/m h${L.filter(n=>n[2]).length} d${L.filter(n=>n[3]).length} [${[0,1,2].map(l=>L.filter(n=>!n[3]&&n[1]===l).length)}]`}).join(' '));}

// old automatic charts for a wav: node old.js id...
global.window={}; require('/root/w/tt/analysis.js'); const {execFileSync}=require('child_process'),fs=require('fs');
for(const i of process.argv.slice(2)){const b=execFileSync('ffmpeg',['-v','error','-i',`/root/w/wav/${i}.wav`,'-ac','1','-ar','22050','-f','f32le','-'],{maxBuffer:1<<28});
const x=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)),an=window.LLAnalysis.analyzeSamples(x),levels={};
for(const d of ['easy','normal','hard','expert'])levels[d]=window.LLAnalysis.chart(an,d,1800).map(n=>[n.time,n.lane,n.len]);
fs.writeFileSync(`/root/w/old/${i}.json`,JSON.stringify({levels,bpm:an.bpm}));}

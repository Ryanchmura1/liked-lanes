/* listens to added songs beside the page, so nothing on it stutters */
self.window = self; importScripts('analysis-36.js', 'groove-35.js');
onmessage = e => { let out = null; try { const A = LLAnalysis, an = A.analyzeSamples(e.data), m = TTGroove.build(TTGroove.hear(an, A.gridT, A.beatAt)); out = { an, rate: ['easy', 'normal', 'hard', 'expert'].map(d => TTGroove.rate(m[d])) }; } catch (x) {} postMessage(out); };

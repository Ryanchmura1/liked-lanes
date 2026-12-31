/* ---------- which look a song gets ----------
   Seven new looks and the 29 worlds from before. First every new look comes by once. From then on a new look and
   an old world take turns. Nothing comes back until all of its kind have been seen; among those left, the one that
   suits the song best is picked: by its genre tag, by the place chosen for it by hand, and by its tempo. */
const LOOKS = ['hell', 'chip', 'slip', 'tour', 'hole', 'keys', 'mix'], LOOKV = 39;
const SUITS = {
  hell: ['hell church manor sewer meat', /metal|hardcore|punk|phonk|horror|dark|trap|drill|industrial|rock/],
  chip: ['grid base stereo clock', /techno|electro|idm|glitch|dubstep|bass|drum|jungle|breaks|digital/],
  slip: ['city metro noir club mall', /house|garage|trance|synth|dance|electronic|edm|rave|uk/],
  tour: ['beach ice fair candy farm rainbow jungle desert', /pop|funk|disco|reggae|latin|afro|country|surf|hyper/],
  hole: ['orbit sky reef church', /ambient|space|drone|classical|soul|r&b|lo-?fi|chill|psych|score/],
  keys: ['toys stereo palace blossom mall candy', /indie|alternative|jazz|piano|hip.?hop|rap|electropop|bedroom/],
};
const suits = (k, s, env) => { const q = SUITS[k]; if (!q) return .55; const g = (s.genre || '').toLowerCase(), b = s.bpm || 0; return (q[0].split(' ').includes(env) ? 1 : 0) + (g && q[1].test(g) ? 1.2 : 0) + (b ? k === 'hell' && b > 145 || k === 'hole' && b < 100 || k === 'slip' && b > 120 && b < 135 ? .25 : 0 : 0); };
// what comes next, without using it up yet: { look } or { env }
function nextLook(s) {
  const c = store.get('looks39', { seen: [], old: [], n: 0 }), own = placeOf(s), left = (all, seen) => { const l = all.filter(k => !seen.includes(k)); return l.length ? l : all.filter(k => k !== seen[seen.length - 1]); };
  if (c.n < LOOKS.length || c.n % 2) { let best = null, bw = -1; for (const k of left(LOOKS, c.seen)) { const w = !c.n && k === 'mix' ? -.5 : suits(k, s, own[0]) + Math.random() * .7; if (w > bw) { bw = w; best = k; } } return { look: best }; }
  const l = left(TTWorld.ENV, c.old); return { env: l.includes(own[0]) || ['lose control', 'ghost'].includes(norm(s.title)) ? own[0] : l[Math.random() * l.length | 0] };
}
function usedLook(p) { const c = store.get('looks39', { seen: [], old: [], n: 0 }), k = p.look ? 'seen' : 'old', all = p.look ? LOOKS : TTWorld.ENV, v = p.look || p.env; if (all.every(x => c[k].includes(x))) c[k] = c[k].slice(-1); c[k] = c[k].filter(x => x !== v); c[k].push(v); c.n++; store.set('looks39', c); }
let looks = null, looksP = null;
const getLooks = () => looksP || (looksP = import('./looks-' + LOOKV + '.js').then(m => looks = new m.default($('gl3'), 'looks/')).catch(e => { console.warn('looks', e); looksP = null; return null; }));

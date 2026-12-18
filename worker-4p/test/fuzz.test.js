const R=(()=>{const m={exports:{}};new Function('module',require('fs').readFileSync(require('path').join(__dirname,'../../public/chess/four-rules.js'),'utf8'))(m);return m.exports})();let games=0,ends={};
const t0=Date.now();
for(let g=0;g<30;g++){let s=R.initial();for(let i=0;i<300&&!s.over;i++){const ms=R.allLegal(s,s.turn);if(!ms.length)throw new Error('no moves but not over');
 const caps=ms.filter(m=>s.board[m.to[0]][m.to[1]]);const pool=caps.length&&Math.random()<.6?caps:ms;const m=pool[Math.floor(Math.random()*pool.length)];
 const tgt=s.board[m.to[0]][m.to[1]];s=R.move(s,m);
 if(!s.over)for(const x of R.SEATS)if(!R.kingOf(s,x))throw new Error('king missing');}
 ends[s.over?s.over.result:'none']=(ends[s.over?s.over.result:'none']||0)+1;games++}
console.log(games,ends,(Date.now()-t0)+'ms');

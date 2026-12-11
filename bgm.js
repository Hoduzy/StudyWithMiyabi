/* 미야비와 영어 암기 — lo-fi 배경음악
 * 외부 음원 없이 Web Audio API로 실시간 합성한다.
 * music/playlist.json이 있으면 그 파일들을 우선 재생한다.
 * 설정 저장: localStorage 'miyabi-bgm' = {on, vol, track}
 */
(function(){
'use strict';
const AC = window.AudioContext || window.webkitAudioContext;
const $ = id => document.getElementById(id);

/* ---------- 곡 데이터 ---------- */
// 코드: [근음 피치클래스(0=C), 종류]. 1마디에 코드 1개.
const Q = {
  maj7:[0,4,7,11], maj9:[0,4,7,11,14], '69':[0,4,7,9,14], m7:[0,3,7,10], m9:[0,3,7,10,14],
  m11:[0,3,7,10,14,17], '7':[0,4,7,10], '9':[0,4,7,10,14], '7sus4':[0,5,7,10], '9sus4':[0,5,7,10,14]
};
// 드럼: x=강, o=약(고스트), .=쉼. 16칸 = 1마디
const DR = {
  A:{k:'x.........x.....', s:'....x.......x...', h:'x.xxx.x.x.xxx.x.'},
  B:{k:'x......x..x.....', s:'....x.......x..o', h:'x.x.x.xxx.x.x.xx'},
  C:{k:'x.....x...x..x..', s:'....x.......x...', h:'x.xxx.xxx.xxx.x.'},
  D:{k:'x..x......x.....', s:'....x..o....x...', h:'x.x.xxx.x.x.xxx.'},
  E:{k:'x.......xx......', s:'....x.......x.o.', h:'x.xxx.x.x.xxx.xx'},
  F:{k:'x.....x.......x.', s:'....x.......x...', h:'xxx.x.xxx.x.x.x.'}
};
// 전자피아노 치는 자리: [시작 칸, 길이(칸)]
const CP = {
  whole:[[0,15]], push:[[0,6],[6,10]], two:[[0,8],[8,8]], late:[[0,10],[10,6]], hold:[[0,11],[14,2]]
};
// 베이스: [시작 칸, 길이, 근음에서 반음]
const BS = {
  root:[[0,12,0]], walk:[[0,7,0],[10,6,0]], fifth:[[0,10,0],[12,4,7]], push:[[0,6,0],[6,4,0],[12,4,-2]]
};
// 멜로디 모티프(2마디=32칸): [칸, 펜타토닉 음 번호, 길이]
const SONGS = [
  {name:'새벽 2시의 단어장', key:2, minor:false, bpm:72, len:230, bright:.25, cut:2600, swing:.58, dr:'A', cp:'whole', bs:'root',
   prog:[[7,'maj7'],[6,'m7'],[4,'m9'],[9,'7sus4']], mel:[[0,4,4],[4,3,2],[6,2,8],[16,1,4],[20,2,10]], mb:[4,6]},
  {name:'비 오는 도서관', key:9, minor:true, bpm:76, len:215, bright:.35, cut:2800, swing:.57, dr:'B', cp:'push', bs:'walk',
   prog:[[5,'maj7'],[4,'m7'],[2,'m9'],[9,'m7'],[5,'maj7'],[4,'m7'],[2,'m7'],[4,'7sus4']], mel:[[2,7,3],[6,6,3],[10,4,6],[18,3,3],[22,4,8]], mb:[2,6]},
  {name:'자판기 앞 복숭아 아이스티', key:5, minor:false, bpm:86, len:225, bright:.85, cut:3900, swing:.55, dr:'C', cp:'two', bs:'fifth',
   prog:[[10,'maj7'],[9,'m7'],[7,'m9'],[0,'9sus4']], mel:[[0,5,2],[2,6,2],[4,7,4],[10,6,2],[12,5,4],[20,3,4],[24,4,6]], mb:[4,5,6]},
  {name:'여우귀 낮잠', key:3, minor:false, bpm:70, len:238, bright:.2, cut:2500, swing:.6, dr:'D', cp:'hold', bs:'root',
   prog:[[8,'maj7'],[7,'m7'],[5,'m9'],[10,'7sus4'],[3,'maj9'],[0,'m9'],[5,'m7'],[10,'7sus4']], mel:[[4,2,6],[12,4,4],[18,3,10]], mb:[6]},
  {name:'창가 자리 노을', key:0, minor:false, bpm:80, len:220, bright:.6, cut:3400, swing:.57, dr:'E', cp:'late', bs:'walk',
   prog:[[5,'maj7'],[4,'m7'],[9,'m9'],[2,'m7'],[5,'maj7'],[4,'m7'],[2,'m9'],[7,'7sus4']], mel:[[0,6,3],[4,5,3],[8,4,4],[14,2,2],[16,3,8],[26,2,4]], mb:[2,6]},
  {name:'지하철 막차', key:4, minor:true, bpm:74, len:232, bright:.3, cut:2700, swing:.58, dr:'F', cp:'whole', bs:'push',
   prog:[[0,'maj7'],[11,'m7'],[9,'m9'],[4,'m11']], mel:[[0,4,6],[8,3,2],[10,2,6],[20,0,10]], mb:[4,6]},
  {name:'빈칸 채우는 밤', key:7, minor:false, bpm:78, len:218, bright:.5, cut:3100, swing:.56, dr:'A', cp:'push', bs:'fifth',
   prog:[[0,'maj9'],[11,'m7'],[4,'m9'],[9,'m7'],[0,'maj7'],[11,'m7'],[9,'m9'],[2,'7sus4']], mel:[[2,4,2],[4,5,4],[10,4,2],[12,2,4],[18,3,6],[26,1,4]], mb:[2,4,6]},
  {name:'기숙사 옥상', key:10, minor:false, bpm:88, len:228, bright:.75, cut:3700, swing:.55, dr:'B', cp:'two', bs:'walk',
   prog:[[3,'maj7'],[2,'m7'],[0,'m9'],[5,'7sus4']], mel:[[0,7,2],[2,5,2],[4,6,6],[12,4,4],[16,5,2],[18,3,8]], mb:[4,6]}
];
const PENT_MAJ=[0,2,4,7,9], PENT_MIN=[0,3,5,7,10];
const mtof = m => 440*Math.pow(2,(m-69)/12);
const rand = (a,b) => a + Math.random()*(b-a);

/* ---------- 설정 ---------- */
let cfg = {on:true, vol:40, track:0};
try { const c = JSON.parse(localStorage.getItem('miyabi-bgm')||'null'); if (c && typeof c==='object'){
  if (typeof c.on==='boolean') cfg.on=c.on;
  if (Number.isFinite(c.vol)) cfg.vol=Math.max(0,Math.min(100,Math.round(c.vol)));
  if (Number.isInteger(c.track) && c.track>=0) cfg.track=c.track; } } catch(e) {}
function store(){ try { localStorage.setItem('miyabi-bgm', JSON.stringify(cfg)); } catch(e) {} }

/* ---------- 오디오 그래프 ---------- */
let ctx=null, G=null, unlocked=false, kicked=false, ducked=false, hiddenPause=false, tickT=0;
const volGain = v => Math.pow(v/100, 2) * 0.9;

function makeImpulse(c, sec){
  const n=Math.floor(c.sampleRate*sec), b=c.createBuffer(2,n,c.sampleRate), pre=Math.floor(c.sampleRate*.012);
  for (let ch=0; ch<2; ch++){ const d=b.getChannelData(ch);
    for (let i=pre;i<n;i++){ const t=(i-pre)/(n-pre); d[i]=(Math.random()*2-1)*Math.pow(1-t,3)*.6; } }
  return b;
}
function makeNoise(c, sec){
  const n=Math.floor(c.sampleRate*sec), b=c.createBuffer(1,n,c.sampleRate), d=b.getChannelData(0);
  for (let i=0;i<n;i++) d[i]=Math.random()*2-1; return b;
}
function makePink(c, sec){ // Paul Kellet 근사
  const n=Math.floor(c.sampleRate*sec), b=c.createBuffer(1,n,c.sampleRate), d=b.getChannelData(0);
  let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0;
  for (let i=0;i<n;i++){ const w=Math.random()*2-1;
    b0=.99886*b0+w*.0555179; b1=.99332*b1+w*.0750759; b2=.969*b2+w*.153852; b3=.8665*b3+w*.3104856; b4=.55*b4+w*.5329522; b5=-.7616*b5-w*.016898;
    d[i]=(b0+b1+b2+b3+b4+b5+b6+w*.5362)*.11; b6=w*.115926; }
  return b;
}
function makeClicks(c, sec){ // 바이닐 지직: 드문드문 작은 클릭
  const n=Math.floor(c.sampleRate*sec), b=c.createBuffer(1,n,c.sampleRate), d=b.getChannelData(0);
  const k=Math.floor(sec*7);
  for (let j=0;j<k;j++){ const at=Math.floor(Math.random()*(n-60)), a=Math.random()<.15 ? rand(.5,.9) : rand(.08,.3), s=Math.random()<.5?1:-1;
    for (let i=0;i<40;i++) d[at+i]+=s*a*Math.exp(-i/6)*(i%2?-.6:1); }
  return b;
}
// 공용 체인: 곡들 → (드라이 + 리버브) → 컴프레서 → 테스트 감쇠 → 켜기/끄기 페이드 → 볼륨 → 출력
function buildGraph(c, out){
  const g={c};
  g.vol=c.createGain(); g.vol.gain.value=volGain(cfg.vol);
  g.fade=c.createGain(); g.fade.gain.value=0;
  g.duck=c.createGain(); g.duck.gain.value=ducked?.6:1;
  g.comp=c.createDynamicsCompressor();
  g.comp.threshold.value=-20; g.comp.knee.value=12; g.comp.ratio.value=4; g.comp.attack.value=.01; g.comp.release.value=.25;
  g.comp.connect(g.duck); g.duck.connect(g.fade); g.fade.connect(g.vol); g.vol.connect(out||c.destination);
  g.songs=c.createGain(); g.songs.connect(g.comp);
  g.rev=c.createConvolver(); g.rev.buffer=makeImpulse(c,1.6);
  g.send=c.createGain(); g.send.gain.value=.22; g.songs.connect(g.send); g.send.connect(g.rev); g.rev.connect(g.comp);
  g.noise=makeNoise(c,1.5);
  // 바이닐: 핑크 노이즈(아주 작게) + 클릭
  g.vinyl=c.createGain(); g.vinyl.gain.value=1;
  const vlp=c.createBiquadFilter(); vlp.type='lowpass'; vlp.frequency.value=4200;
  const vhp=c.createBiquadFilter(); vhp.type='highpass'; vhp.frequency.value=250;
  vlp.connect(vhp); vhp.connect(g.vinyl); g.vinyl.connect(g.comp);
  const pink=c.createBufferSource(); pink.buffer=makePink(c,4); pink.loop=true;
  const pg=c.createGain(); pg.gain.value=.03; pink.connect(pg); pg.connect(vlp); pink.start();
  const clk=c.createBufferSource(); clk.buffer=makeClicks(c,5.3); clk.loop=true;
  const cg=c.createGain(); cg.gain.value=.11; clk.connect(cg); cg.connect(vlp); clk.start();
  return g;
}
function ensureCtx(){
  if (ctx || !AC) return ctx;
  try { ctx=new AC(); G=buildGraph(ctx); } catch(e){ ctx=null; G=null; }
  return ctx;
}

/* ---------- 악기 ---------- */
function env(c, t, a, peak, dec, sus, rel, endT){
  const g=c.createGain(), p=g.gain;
  p.setValueAtTime(0,t); p.linearRampToValueAtTime(peak,t+a);
  p.setTargetAtTime(peak*sus, t+a, dec);
  p.setTargetAtTime(0, endT, rel);
  return g;
}
function osc(c, type, f, t, stop, wob){
  const o=c.createOscillator(); o.type=type; o.frequency.setValueAtTime(f,t);
  if (wob) wob.connect(o.detune);
  o.start(t); o.stop(stop); return o;
}
function epNote(P, t, m, dur, vel){
  const c=P.c, f=mtof(m), end=t+dur, stop=end+1.2, b=P.s.bright;
  const g=env(c,t,.012,.06*vel,.9,.35,.18,end); g.connect(P.inst);
  osc(c,'sine',f,t,stop,P.wob).connect(g);
  const tg=c.createGain(); tg.gain.value=.22+.35*b; osc(c,'triangle',f,t,stop,P.wob).connect(tg); tg.connect(g);
  const tine=env(c,t,.004,.018*vel*(.5+b),.12,0,.05,t+.3); tine.connect(P.inst); // 톡 하는 타건음
  osc(c,'sine',f*2,t,t+.6,P.wob).connect(tine);
}
function bassNote(P, t, m, dur, vel){
  const c=P.c, f=mtof(m), end=t+dur, stop=end+.9;
  const g=env(c,t,.03,.28*vel,1.4,.6,.14,end); g.connect(P.inst);
  osc(c,'sine',f,t,stop,P.wob).connect(g);
  const h=c.createGain(); h.gain.value=.12; osc(c,'sine',f*2,t,stop,P.wob).connect(h); h.connect(g);
}
function leadNote(P, t, m, dur, vel){
  const c=P.c, f=mtof(m), end=t+dur, stop=end+1;
  const g=env(c,t,.025,.05*vel,.6,.5,.2,end); g.connect(P.inst);
  osc(c,'triangle',f,t,stop,P.wob).connect(g);
  const s=c.createGain(); s.gain.value=.5; osc(c,'sine',f*2,t,stop,P.wob).connect(s); s.connect(g);
}
function kick(P, t, vel){
  const c=P.c, o=c.createOscillator(), g=c.createGain();
  o.frequency.setValueAtTime(115,t); o.frequency.exponentialRampToValueAtTime(42,t+.11);
  g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(.75*vel,t+.004); g.gain.exponentialRampToValueAtTime(.001,t+.34);
  o.connect(g); g.connect(P.drums); o.start(t); o.stop(t+.38);
}
function noiseHit(P, t, type, f, q, peak, dec){
  const c=P.c, n=c.createBufferSource(); n.buffer=G.noise;
  const fl=c.createBiquadFilter(); fl.type=type; fl.frequency.value=f; fl.Q.value=q;
  const g=c.createGain(); g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(peak,t+.002); g.gain.exponentialRampToValueAtTime(.001,t+dec);
  n.connect(fl); fl.connect(g); g.connect(P.drums);
  n.start(t, Math.random()*1.2); n.stop(t+dec+.02);
}
function snare(P, t, vel){
  noiseHit(P,t,'bandpass',1800,.7,.32*vel,.17);
  const c=P.c, o=c.createOscillator(), g=c.createGain(); o.type='triangle'; o.frequency.setValueAtTime(190,t); o.frequency.exponentialRampToValueAtTime(150,t+.06);
  g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(.18*vel,t+.002); g.gain.exponentialRampToValueAtTime(.001,t+.09);
  o.connect(g); g.connect(P.drums); o.start(t); o.stop(t+.11);
}
function hat(P, t, vel){ noiseHit(P,t,'highpass',7200,.5,.1*vel,.04); }

/* ---------- 곡 하나 = 플레이어 ---------- */
function voice(root, q){ // 근음은 C3~B3, 음은 대략 C3~E5 안에
  const r=48+(root%12);
  return Q[q].map(iv=>{ let m=r+iv; if (m>76) m-=12; return m; });
}
function makePlayer(c, dest, idx, t0, fadeIn){
  const s=SONGS[idx], bar=240/s.bpm, s16=bar/16;
  const N=Math.max(8, Math.round(s.len/bar/2)*2);
  const P={c, s, idx, t0, bar, s16, N, step:0, end:t0+N*bar, queued:false, cut:Infinity};
  P.out=c.createGain(); P.out.connect(dest);
  const ts=Math.max(0,t0); P.out.gain.setValueAtTime(0,ts); P.out.gain.linearRampToValueAtTime(1,ts+Math.max(.05,fadeIn));
  P.filter=c.createBiquadFilter(); P.filter.type='lowpass'; P.filter.frequency.value=s.cut; P.filter.Q.value=.5; P.filter.connect(P.out);
  P.inst=c.createGain(); P.inst.gain.value=1; P.inst.connect(P.filter);
  P.drums=c.createGain(); P.drums.gain.value=.85; P.drums.connect(P.filter);
  // 테이프 흔들림: 0.3~0.6Hz, 깊이 몇 센트
  P.lfo=c.createOscillator(); P.lfo.frequency.value=.3+(idx%4)*.09;
  P.wob=c.createGain(); P.wob.gain.value=5; P.lfo.connect(P.wob); P.lfo.start(Math.max(0,t0)); P.lfo.stop(P.end+4);
  P.pent=(s.minor?PENT_MIN:PENT_MAJ);
  return P;
}
function stepTime(P, k){
  const b=Math.floor(k/16), i=k%16;
  return P.t0 + b*P.bar + Math.floor(i/2)*2*P.s16 + (i%2 ? 2*P.s16*P.s.swing : 0);
}
function scheduleStep(P, k){
  const s=P.s, b=Math.floor(k/16), i=k%16, t=stepTime(P,k);
  if (t>=P.cut) return;
  const inBar=b%16, last=b>=P.N-2, intro=b<2;
  // 16마디마다 변화: 홀수 구간은 필터를 4마디 동안 열었다가 다시 닫음
  if (i===0){
    const sec=Math.floor(b/16)%2===1, fp=P.filter.frequency;
    if (sec && inBar===0) fp.setTargetAtTime(Math.min(s.cut*1.35,4600), t, P.bar*1.5);
    if (sec && inBar===12) fp.setTargetAtTime(s.cut, t, P.bar*1.2);
  }
  // 코드
  const ch=s.prog[b%s.prog.length], notes=voice(ch[0]+s.key, ch[1]);
  for (const [at,len] of CP[s.cp]) if (at===i){
    const lay=rand(.018,.04), vel=(at===0?1:.8)*rand(.85,1);
    const order=Math.random()<.7 ? notes : notes.slice().reverse();
    order.forEach((m,j)=>epNote(P, t+lay+j*rand(.012,.026), m, len*P.s16*.95, vel*(j===0?1:.9)));
  }
  // 베이스
  const br=36+((ch[0]+s.key)%12); // C2~B2
  for (const [at,len,iv] of BS[s.bs]) if (at===i) bassNote(P, t+.01, br+iv, len*P.s16*.9, rand(.85,1));
  // 드럼: 처음 2마디·끝 2마디·16마디마다 마지막 마디(브레이크)는 쉼
  if (!intro && !last && inBar!==15){
    const d=DR[s.dr];
    if (d.k[i]!=='.') kick(P, t, rand(.88,1));
    if (d.s[i]!=='.') snare(P, t+.008, d.s[i]==='o' ? rand(.25,.38) : rand(.78,.95));
    if (d.h[i]!=='.') hat(P, t, (i%4===0?.85:i%2?.5:.68)*rand(.75,1.15));
  } else if (inBar===15 && !last && !intro && i%4===2) hat(P, t, rand(.25,.4));
  // 멜로디: 8마디 중 정해진 자리에서만 2마디짜리 모티프
  const cyc=b%8, startBar=s.mb.includes(cyc) ? 0 : s.mb.includes(cyc-1) ? 1 : -1;
  if (b>=4 && !last && startBar>=0 && Math.floor(b/8)%3!==2){
    const pos=startBar*16+i;
    for (const [at,deg,len] of s.mel) if (at===pos){
      const m=60+s.key+P.pent[deg%5]+12*Math.floor(deg/5)+(s.key>6?-12:0);
      leadNote(P, t+rand(.005,.02), m, len*P.s16*.95, rand(.8,1));
    }
  }
}
function schedulePlayer(P, until){
  const total=P.N*16;
  while (P.step<total && stepTime(P,P.step)<until){ scheduleStep(P,P.step); P.step++; }
}
function killPlayer(P){
  try { P.lfo.stop(); } catch(e) {}
  try { P.out.disconnect(); } catch(e) {}
}

/* ---------- 파일 재생 (music/playlist.json) ---------- */
let FILES=null, filesFail=0;
const filesReady = fetch('music/playlist.json', {cache:'no-cache'})
  .then(r=>r.ok ? r.json() : null)
  .then(j=>{ if (Array.isArray(j)){ const l=j.filter(x=>x && typeof x.src==='string' && x.src); if (l.length) FILES=l.map(x=>({title:String(x.title||x.src), src:x.src})); } })
  .catch(()=>{});
function makeFilePlayer(idx, fadeIn){
  const c=ctx, it=FILES[idx], el=new Audio(); el.preload='auto'; el.src=it.src;
  const P={file:true, idx, el, queued:false, title:it.title};
  P.out=c.createGain(); P.out.gain.setValueAtTime(0,c.currentTime); P.out.gain.linearRampToValueAtTime(1,c.currentTime+Math.max(.05,fadeIn));
  try { c.createMediaElementSource(el).connect(P.out); } catch(e) {}
  P.out.connect(G.comp);
  el.addEventListener('ended', ()=>{ if (!P.queued){ P.queued=true; advance(P, 0); } setTimeout(()=>dropPlayer(P), 100); });
  el.addEventListener('error', ()=>{ filesFail++; dropPlayer(P);
    if (filesFail>=FILES.length){ FILES=null; if (cfg.on && unlocked && !players.length) startTrack(cfg.track, 0); }
    else if (!P.queued){ P.queued=true; startTrack(P.idx+1, 3); } });
  el.addEventListener('playing', ()=>{ filesFail=0; });
  const pr=el.play(); if (pr && pr.catch) pr.catch(()=>{});
  return P;
}

/* ---------- 재생 목록 ---------- */
let players=[];
const listLen = () => FILES ? FILES.length : SONGS.length;
const titleOf = i => FILES ? FILES[i].title : SONGS[i].name;
function startTrack(idx, fadeIn, at){
  if (!ctx || !G) return;
  idx=((idx%listLen())+listLen())%listLen();
  cfg.track=idx; store(); updateUI();
  let P;
  if (FILES) P=makeFilePlayer(idx, fadeIn);
  else { P=makePlayer(ctx, G.songs, idx, at ?? ctx.currentTime+.06, fadeIn); schedulePlayer(P, ctx.currentTime+.3); }
  players.push(P);
  const wait = at ? Math.max(0,(at-ctx.currentTime)*1000) : 0;
  setTimeout(()=>{ if (players.includes(P)) announce(titleOf(idx)); }, wait);
  startTick();
}
function fadeOut(P, t0, sec){
  const g=P.out.gain; g.cancelScheduledValues(t0); g.setValueAtTime(g.value,t0); g.linearRampToValueAtTime(0,t0+sec);
  if (P.file) setTimeout(()=>dropPlayer(P), sec*1000+200); else P.cut=Math.min(P.cut, t0+sec);
}
function dropPlayer(P){
  const i=players.indexOf(P); if (i<0) return; players.splice(i,1);
  if (P.file){ try { P.el.pause(); P.el.removeAttribute('src'); P.el.load(); } catch(e) {} try { P.out.disconnect(); } catch(e) {} }
  else killPlayer(P);
}
// 곡 끝 3초 전에 다음 곡을 겹쳐 시작 (크로스페이드)
function advance(P, sec){
  if (P.file){ if (sec) fadeOut(P, ctx.currentTime, sec); startTrack(P.idx+1, sec); return; }
  const at=Math.max(ctx.currentTime+.05, P.end-sec);
  fadeOut(P, at, sec); startTrack(P.idx+1, sec, at);
}
function skip(dir){
  if (!ctx || !G) return;
  const now=ctx.currentTime;
  while (players.length>1) dropPlayer(players[0]); // 연타하면 오래된 곡은 바로 정리
  players.forEach(P=>{ P.queued=true; fadeOut(P, now, 3); });
  startTrack(cfg.track+dir, 3);
}
function tick(){
  if (!ctx || ctx.state!=='running') return;
  const now=ctx.currentTime;
  for (const P of players.slice()){
    if (P.file){
      const d=P.el.duration;
      if (!P.queued && d && isFinite(d) && d-P.el.currentTime<=3.05 && !P.el.paused){ P.queued=true; advance(P, Math.min(3, Math.max(.1, d-P.el.currentTime))); }
      continue;
    }
    schedulePlayer(P, now+.3);
    if (!P.queued && now>=P.end-3-.4){ P.queued=true; advance(P, 3); }
    if (now>Math.min(P.end, P.cut)+1.5) dropPlayer(P);
  }
}
function startTick(){ if (!tickT) tickT=setInterval(tick, 50); }

/* ---------- 켜기·끄기 ---------- */
function rampFade(to, sec){
  if (!G) return; const p=G.fade.gain, t=ctx.currentTime;
  p.cancelScheduledValues(t); p.setValueAtTime(p.value,t); p.linearRampToValueAtTime(to,t+sec);
}
let stopT=0;
async function play(fadeSec){
  if (!ensureCtx()) return;
  kicked=true;
  clearTimeout(stopT);
  try { await ctx.resume(); } catch(e) {}
  await filesReady;
  if (!cfg.on || hiddenPause) return;
  if (!players.length) startTrack(cfg.track, 0);
  players.forEach(P=>{ if (P.file && P.el.paused){ const pr=P.el.play(); if (pr && pr.catch) pr.catch(()=>{}); } });
  rampFade(1, fadeSec);
}
function pause(fadeSec, keepOn){
  if (!ctx) return;
  rampFade(0, fadeSec);
  clearTimeout(stopT);
  stopT=setTimeout(()=>{ players.forEach(P=>{ if (P.file) P.el.pause(); }); if (ctx.state==='running') ctx.suspend().catch(()=>{}); }, fadeSec*1000+60);
}
function setOn(on){
  cfg.on=on; store(); updateUI();
  if (on){ unlocked=true; play(1.5); } else pause(.5);
  if (typeof API.onToggle==='function') try { API.onToggle(on); } catch(e) {}
}
function setVolume(v){
  cfg.vol=Math.max(0,Math.min(100,Math.round(v))); store(); updateUI();
  if (G){ const p=G.vol.gain, t=ctx.currentTime; p.cancelScheduledValues(t); p.setValueAtTime(p.value,t); p.linearRampToValueAtTime(volGain(cfg.vol),t+.08); }
}
function duck(on){
  on=!!on; if (on===ducked) return; ducked=on;
  if (G){ const p=G.duck.gain, t=ctx.currentTime; p.cancelScheduledValues(t); p.setValueAtTime(p.value,t); p.linearRampToValueAtTime(on?.6:1,t+.4); }
}

/* 아이폰·아이패드: 첫 터치 전에는 소리를 내지 않는다 */
const GEST=['pointerdown','touchend','click','keydown'];
function onGesture(e){
  if (!ensureCtx()){ GEST.forEach(n=>document.removeEventListener(n,onGesture,true)); return; }
  if (ctx.state!=='running' && (cfg.on || !unlocked)) ctx.resume().catch(()=>{});
  unlocked=true;
  // 음악 버튼·패널을 누른 경우엔 그 버튼이 켤지 끌지 정하고, 다른 곳을 누르면 켜짐 상태일 때 재생 시작
  const onBgm = e.target && e.target.closest && e.target.closest('#bgmWrap,#bgmPanel');
  if (!kicked && cfg.on && !onBgm) play(1.5);
  if (kicked || !cfg.on) GEST.forEach(n=>document.removeEventListener(n,onGesture,true));
}
GEST.forEach(n=>document.addEventListener(n,onGesture,{capture:true, passive:true}));

document.addEventListener('visibilitychange', ()=>{
  if (document.hidden){ if (ctx && ctx.state==='running'){ hiddenPause=true; pause(.15); } else hiddenPause=true; }
  else { const was=hiddenPause; hiddenPause=false; if (was && cfg.on && unlocked) play(1.5); }
});

/* ---------- 화면 ---------- */
let toastEl=null, toastT=0;
function announce(title){
  if (!toastEl){ toastEl=document.createElement('div'); toastEl.className='bgmt'; toastEl.setAttribute('role','status'); document.body.appendChild(toastEl); }
  // 아래쪽 말풍선·수업 조작 바 위로
  let top=innerHeight;
  [$('dock'), $('lCtl')].forEach(el=>{ if (!el || el.hidden || !el.offsetParent && getComputedStyle(el).position!=='fixed') return;
    if (getComputedStyle(el).display==='none') return; const r=el.getBoundingClientRect(); if (r.height && r.bottom>innerHeight-260 && r.top<innerHeight) top=Math.min(top, r.top); });
  toastEl.style.bottom=(innerHeight-top+12)+'px';
  toastEl.textContent='♪ '+title;
  toastEl.classList.remove('on'); void toastEl.offsetWidth; toastEl.classList.add('on');
  clearTimeout(toastT); toastT=setTimeout(()=>toastEl.classList.remove('on'), 2500);
}
function updateUI(){
  const w=$('bgmWrap'), b=$('bgmBtn'); if (!w || !b) return;
  w.classList.toggle('off', !cfg.on);
  b.setAttribute('aria-pressed', cfg.on); b.setAttribute('aria-label', cfg.on ? '배경음악 끄기' : '배경음악 켜기');
  b.title = cfg.on ? '배경음악 끄기 (길게 누르면 설정)' : '배경음악 켜기 (길게 누르면 설정)';
  const n=((cfg.track%listLen())+listLen())%listLen();
  if ($('bgmNow')) $('bgmNow').textContent = `${n+1} / ${listLen()} · ${titleOf(n)}`;
  if ($('bgmVol')){ $('bgmVol').value=cfg.vol; $('bgmVolN').textContent=cfg.vol; }
}
function openPanel(){
  const p=$('bgmPanel'), r=$('bgmWrap').getBoundingClientRect();
  updateUI(); p.hidden=false;
  p.style.top=(r.bottom+8)+'px';
  p.style.right=Math.max(12, Math.min(innerWidth-r.right, innerWidth-p.offsetWidth-12))+'px';
  $('bgmMore').setAttribute('aria-expanded','true');
}
function closePanel(){ const p=$('bgmPanel'); if (p && !p.hidden){ p.hidden=true; $('bgmMore').setAttribute('aria-expanded','false'); } }
function bindUI(){
  const b=$('bgmBtn'), m=$('bgmMore'), p=$('bgmPanel'); if (!b || !m || !p) return;
  let lpT=0, lp=false;
  b.addEventListener('pointerdown', e=>{ if (e.button>0) return; lp=false; clearTimeout(lpT); lpT=setTimeout(()=>{ lp=true; openPanel(); }, 500); });
  ['pointerup','pointerleave','pointercancel'].forEach(n=>b.addEventListener(n, ()=>clearTimeout(lpT)));
  b.addEventListener('contextmenu', e=>e.preventDefault());
  b.addEventListener('click', e=>{ if (lp){ lp=false; e.preventDefault(); return; } setOn(!cfg.on); });
  m.addEventListener('click', ()=>{ if (p.hidden) openPanel(); else closePanel(); });
  $('bgmPrev').addEventListener('click', ()=>{ unlocked=true; if (cfg.on && ctx && players.length) skip(-1); else { cfg.track=(cfg.track-1+listLen())%listLen(); store(); updateUI(); if (cfg.on) play(1.5); } });
  $('bgmNext').addEventListener('click', ()=>{ unlocked=true; if (cfg.on && ctx && players.length) skip(1); else { cfg.track=(cfg.track+1)%listLen(); store(); updateUI(); if (cfg.on) play(1.5); } });
  $('bgmVol').addEventListener('input', e=>setVolume(+e.target.value));
  document.addEventListener('pointerdown', e=>{ if (!p.hidden && !e.target.closest('#bgmPanel,#bgmWrap')) closePanel(); }, true);
  document.addEventListener('keydown', e=>{ if (e.key==='Escape') closePanel(); });
  addEventListener('resize', closePanel);
  updateUI();
}
if (document.readyState==='loading') document.addEventListener('DOMContentLoaded', bindUI); else bindUI();
filesReady.then(updateUI);

const API = window.MiyabiBGM = {
  onToggle:null, duck, setOn, setVolume, next:()=>skip(1), prev:()=>skip(-1),
  songs: SONGS.map(s=>({name:s.name, bpm:s.bpm, key:s.key})),
  state: () => ({on:cfg.on, vol:cfg.vol, track:cfg.track, mode:FILES?'files':'synth', ctx:ctx?ctx.state:'none', unlocked, ducked,
    players:players.map(P=>({idx:P.idx, end:P.end, gain:P.out.gain.value})), time:ctx?ctx.currentTime:0, fade:G?G.fade.gain.value:0, duckGain:G?G.duck.gain.value:1}),
  // 테스트용: 오프라인 렌더링으로 곡을 미리 들어 보기
  _render: async (idx, sec, from) => {
    const OC=window.OfflineAudioContext||window.webkitOfflineAudioContext, sr=22050, c=new OC(2, Math.ceil(sr*sec), sr);
    const saveG=G; const g=buildGraph(c); g.fade.gain.value=1; G=g;
    const P=makePlayer(c, g.songs, idx, -(from||0), 0); P.out.gain.cancelScheduledValues(0); P.out.gain.value=1;
    P.step=Math.ceil((from||0)/P.s16)+1;
    schedulePlayer(P, sec+.5); G=saveG;
    const buf=await c.startRendering(), d=buf.getChannelData(0);
    let pk=0, ss=0, nan=0; for (let i=0;i<d.length;i++){ const v=d[i]; if (v!==v) nan++; else { pk=Math.max(pk,Math.abs(v)); ss+=v*v; } }
    return {peak:pk, rms:Math.sqrt(ss/d.length), nan, bars:P.N, sec:P.N*P.bar};
  }
};
})();

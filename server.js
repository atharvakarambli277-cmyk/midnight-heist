const http=require('http'),fs=require('fs'),crypto=require('crypto');
const KEYS=[1,2,3,4,5].map(n=>'PLAYER-0'+n),AV=['🦊','🐙','🦉','🐸','🦝'],rooms={};
const pick=a=>a[crypto.randomInt(a.length)],SPEED=+process.env.SPEED||1;
const ROUNDS=[
 {id:'alibi',name:'Terrible Alibi',sec:60,prompts:['Why were you inside the museum fridge at 3 a.m.?','Explain the goat in your backpack.','Why is the royal crown covered in ketchup?']},
 {id:'meld',name:'Mind Meld',sec:40,prompts:['Name a thing a clumsy thief drops','Name a bad hiding place','Name a suspicious snack']},
 {id:'forger',name:'The Forger',sec:45,prompts:[['Food','pizza'],['Animal','penguin'],['Place','airport'],['Object','umbrella']]},
 {id:'vault',name:'Vault Number',sec:30,prompts:['Pick 1 to 20. The LOWEST number nobody else picks wins.']},
 {id:'sprint',name:'Lock Picking',sec:30,prompts:[['Unscramble: DMNAOID','diamond'],['Unscramble: RETSEAUR','treasure'],['Next number: 2, 6, 12, 20, 30, ?','42']]},
 {id:'heist',name:'FINAL: Double Cross',sec:45,prompts:['Guard your loot, or rob a friend of 40%. Rob a guard and you pay 150.']}];
const TWISTS=[['none','A quiet night… suspicious.'],['double','Full moon: points are DOUBLED!'],['underdog','Underdog: last place earns double!'],['tax','Tax raid: leader pays 100 to last place!']];
const P=r=>Object.values(r.players),on=p=>p.conns.size>0;
function view(r,me){
 const vote=r.phase==='vote';
 return{code:r.code,phase:r.phase,round:r.round,title:ROUNDS[r.round]?.name,type:ROUNDS[r.round]?.id,twist:r.twist?.[1],left:Math.max(0,Math.ceil((r.end-Date.now())/1000)),
 you:me.key,host:r.host===me.key,done:(vote?r.votes:r.answers)[me.key]!==undefined,
 secret:!ROUNDS[r.round]?'':ROUNDS[r.round].id==='forger'?(r.forger===me.key?`You are the FORGER. Category: ${r.prompt[0]}. Bluff!`:`Secret word: ${r.prompt[1]}. Give one clue, not too obvious.`):ROUNDS[r.round].id==='sprint'?r.prompt[0]:r.prompt,
 options:vote?P(r).filter(p=>p.key!==me.key&&r.answers[p.key]!==undefined).map(p=>({key:p.key,text:r.answers[p.key],name:r.type==='forger'?p.name:''})):[],
 log:r.phase==='reveal'||r.phase==='end'?r.log:[],
 players:P(r).map(p=>({key:p.key,name:p.name,av:p.av,score:p.score,on:on(p),ready:(vote?r.votes:r.answers)[p.key]!==undefined}))}}
function push(r){for(const p of P(r))for(const res of p.conns)res.write(`data: ${JSON.stringify(view(r,p))}\n\n`)}
function phase(r,name,sec){r.phase=name;r.end=Date.now()+sec*1000/SPEED;clearTimeout(r.timer);if(sec)r.timer=setTimeout(()=>advance(r),sec*1000/SPEED);push(r)}
function next(r){
 if(++r.round>=ROUNDS.length)return phase(r,'end',0);
 const d=ROUNDS[r.round];r.type=d.id;r.prompt=pick(d.prompts);r.answers={};r.votes={};r.log=[];
 r.twist=d.id==='heist'?['none','Last chance. Trust nobody.']:pick(TWISTS);r.forger=pick(P(r)).key;phase(r,'input',d.sec)}
function advance(r){
 if(r.phase==='input'&&(r.type==='alibi'||r.type==='forger'))return phase(r,'vote',40);
 if(r.phase==='input'||r.phase==='vote'){score(r);return phase(r,'reveal',0)}
 if(r.phase==='reveal')next(r)}
function score(r){
 const ps=P(r),A=r.answers,V=r.votes,g={},say=s=>r.log.push(s),add=(k,n)=>g[k]=(g[k]||0)+n,nm=k=>r.players[k].name;
 const count=k=>Object.values(V).filter(v=>v===k).length;
 if(r.type==='alibi')for(const k in A){add(k,count(k)*100);say(`${nm(k)}: “${A[k]}” (${count(k)} votes)`)}
 if(r.type==='meld')for(const k in A){const m=Object.keys(A).filter(o=>o!==k&&A[o].toLowerCase()===A[k].toLowerCase()).length;add(k,m===1?200:m?50:0);say(`${nm(k)} said “${A[k]}”`)}
 if(r.type==='forger'){const f=r.forger,caught=ps.every(p=>p.key===f||count(p.key)<count(f));for(const k in V)if(V[k]===f)add(k,150);if(!caught)add(f,300);say(`The forger was ${nm(f)}: ${caught?'CAUGHT!':'escaped!'} The word was ${r.prompt[1]}.`)}
 if(r.type==='vault'){const u=Object.keys(A).filter(k=>Object.values(A).filter(v=>v===A[k]).length===1).sort((a,b)=>A[a]-A[b]);u.forEach((k,i)=>add(k,i?50:300));for(const k in A)say(`${nm(k)} picked ${A[k]}`)}
 if(r.type==='sprint'){Object.keys(A).filter(k=>A[k].toLowerCase()===r.prompt[1]).forEach((k,i)=>add(k,[300,220,160,100,50][i]));say('Answer: '+r.prompt[1])}
 if(r.type==='heist'){const old=Object.fromEntries(ps.map(p=>[p.key,p.score]));
  for(const k in A){const t=A[k];if(t==='guard'){say(`${nm(k)} stood guard`);continue}
   if(A[t]==='guard'){add(k,-150);add(t,150);say(`${nm(k)} got caught robbing ${nm(t)}!`)}
   else{const n=Object.values(A).filter(v=>v===t).length,loot=Math.round(old[t]*.4/n);add(k,loot+100);add(t,-loot);say(`${nm(k)} robbed ${nm(t)}!`)}}}
 const rank=[...ps].sort((a,b)=>b.score-a.score),top=rank[0],low=rank[length-1];
 if(r.twist[0]==='double')for(const k in g)g[k]*=2;
 if(r.twist[0]==='underdog'&&g[low.key])g[low.key]*=2;
 if(r.twist[0]==='tax'){add(top.key,-100);add(low.key,100)}
 for(const p of ps){const n=g[p.key]||0;p.score=Math.max(0,p.score+n);say(`${p.av} ${p.name} ${n>=0?'+':''}${n}`)}}
function act(b){
 const bad=m=>{throw Error(m)};
 if(b.a==='create'){if(Object.keys(rooms).length>200)bad('Server is full');const code=crypto.randomBytes(3).toString('hex').toUpperCase();rooms[code]={code,players:{},phase:'lobby',round:-1,end:0,host:null,answers:{},votes:{}};return{code}}
 const r=rooms[b.room]||bad('Room not found. Create a new one.');
 if(b.a==='join'){const key=String(b.key).trim().toUpperCase(),name=String(b.name||'').trim().slice(0,14);
  if(!KEYS.includes(key))bad('Invalid access key');if(!name)bad('Enter a name');
  const old=r.players[key];if(old&&on(old))bad('That key is already in use');
  const token=crypto.randomUUID();
  r.players[key]={key,name,token,av:AV[KEYS.indexOf(key)],score:old?.score||0,conns:new Set()};r.host=r.host||key;push(r);return{token}}
 const me=P(r).find(p=>p.token===b.token)||bad('Please join again');
 if(b.a==='start'){if(me.key!==r.host||r.phase!=='lobby')bad('Only the host can start');if(P(r).filter(on).length<3)bad('All 5 players must be online');next(r)}
 else if(b.a==='next'){if(me.key!==r.host||r.phase==='lobby'||r.phase==='end')bad('Not allowed');advance(r)}
 else if(b.a==='restart'){if(me.key!==r.host)bad('Only the host can restart');clearTimeout(r.timer);P(r).forEach(p=>p.score=0);r.round=-1;r.answers={};r.votes={};phase(r,'lobby',0)}
 else if(b.a==='submit'){const v=String(b.value??'').trim().slice(0,80),store=r.phase==='vote'?r.votes:r.answers;
  if(!['input','vote'].includes(r.phase)||b.round!==r.round||b.phase!==r.phase)bad('Too late');
  if(!v||store[me.key]!==undefined)bad('Already sent or empty');
  if(r.phase==='vote'&&(v===me.key||r.answers[v]===undefined))bad('Invalid vote');
  if(r.phase==='input'&&r.type==='vault'&&!(Number.isInteger(+v)&&v>=1&&v<=20))bad('Pick 1 to 20');
  if(r.phase==='input'&&r.type==='heist'&&v!=='guard'&&(v===me.key||!r.players[v]))bad('Invalid target');
  store[me.key]=r.type==='vault'&&r.phase==='input'?String(+v):v;
  if(P(r).filter(on).every(p=>store[p.key]!==undefined))advance(r);else push(r)}
 return{ok:true}}
http.createServer((req,res)=>{
 const u=new URL(req.url,'http://x');
 if(u.pathname==='/events'){const r=rooms[u.searchParams.get('room')],p=r&&P(r).find(p=>p.token===u.searchParams.get('token'));
  if(!p){res.writeHead(403);return res.end()}
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','X-Accel-Buffering':'no'});p.conns.add(res);push(r);
  const ping=setInterval(()=>res.write(':\n\n'),15000);
  req.on('close',()=>{clearInterval(ping);p.conns.delete(res);
   if(!on(p)&&r.host===p.key)r.host=(P(r).find(on)||p).key;push(r)});return}
 if(req.method==='POST'&&u.pathname==='/api'){let s='';req.on('data',d=>{s+=d;if(s.length>2000)req.destroy()});req.on('end',()=>{let out,code=200;try{out=act(JSON.parse(s))}catch(e){code=400;out={error:e.message}}res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(out))});return}
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(fs.readFileSync(__dirname+'/index.html'))
}).listen(process.env.PORT||3000);

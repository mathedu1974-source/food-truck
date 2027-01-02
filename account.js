/* 공통 계정 모듈: 아이디·비밀번호 로그인, 게임별 전적, 명예의 전당.
   Firebase 인증과 Firestore를 REST로 호출하며 외부 파일이 필요 없습니다. 사용법은 ACCOUNT.md에 있습니다.
   CONFIG의 두 값은 웹페이지에 공개되는 값이고, 데이터 보호는 firestore.rules가 맡습니다. 비어 있으면 계정 기능이 꺼집니다. */
(function(){
"use strict";
const CONFIG={key:'AIzaSyCvrq-6r6odF_fZwHBK5KZ_OJMWj3bO66w',pid:'boardgame-night-ab894'};
const ON=!!(CONFIG.key&&CONFIG.pid),DOM='@food-truck.example.com',ROOT='projects/'+CONFIG.pid+'/databases/(default)/documents';
const GAMES={'food-truck':'푸드트럭 눈치대전','gang-of-dice':'갱 오브 다이스',saboteur:'사보타지','fog-harbour-night':'안개항의 밤',minivilles:'미니빌',poker:'포커',blackjack:'블랙잭',yutnori:'윷놀이',catan:'구름섬 개척기',seotda:'섯다',gostop:'고스톱','cake-cut':'케이크 정확하게 자르기','murder-mystery':'머더미스터리','head-soccer':'헤드사커',omok:'오목',chess:'체스'};
/* 승점 = 게임 가중치(1~10) x 승리의 크기 q / 4. q는 이길 때마다 사람 상대 x 4 + AI 상대이고, 사람 상대가 없으면 0입니다.
   가중치는 여기만 바꾸면 지난 승리까지 새 값으로 계산됩니다. */
const WEIGHTS={'food-truck':3,'gang-of-dice':2,saboteur:2,'fog-harbour-night':1,minivilles:3,poker:3,blackjack:1,yutnori:2,catan:5,seotda:1,gostop:2,'cake-cut':2,'murder-mystery':4,'head-soccer':1,omok:2,chess:3};
const weight=g=>WEIGHTS[g]||1;
/* q를 저장하기 전의 승리는 사람 한 명을 이긴 것(4)으로 봄 */
const qOf=d=>typeof d.q==='number'?d.q:d.w*4;
function winSize(r){if(!r.win)return 0;let h=r.humans;if(h==null&&typeof window.hubHumans==='function')try{h=window.hubHumans()}catch(e){}if(h==null||!(+h>=1))return 4;h=int(h);const ai=Math.max(0,int(r.players)-h);return h<2?0:Math.min(36,(h-1)*4+ai)}
/* 명예의 전당 조건. firestore.rules의 qual과 같아야 합니다. */
const qual=(game,w,m)=>w>=10||(game==='food-truck'&&m>=1000);
/* 뱃지는 전적에서 계산하며 따로 저장하지 않습니다. rec: {games, wins, money} 또는 null */
function badges(game,rec){const r=rec||{},L=[['first','첫 출전','게임 1판을 끝까지 마치기','games',1],['regular','단골','게임 20판을 끝까지 마치기','games',20],['win','첫 승리','1번 이기기','wins',1],['champ','열 번의 승리','10번 이기기','wins',10]];
 if(game==='food-truck')L.push(['rich','천 원의 주인','누적 1000원 벌기','money',1000]);
 return L.map(x=>({id:x[0],title:x[1],desc:x[2],got:int(r[x[3]])>=x[4],now:Math.min(x[4],int(r[x[3]])),goal:x[4]}))}
const PHOTO=/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/,photoOk=s=>typeof s==='string'&&s.length<=40000&&PHOTO.test(s)?s:'';
/* 별명은 20자까지. 보호 규칙의 글자 수와 같게 세므로 이모지는 보통 2자이고, 반으로 잘리지 않음 */
const cutName=s=>{let o='';for(const c of String(s||'').trim()){if(o.length+c.length>20)break;o+=c}return o.trim()};
/* 고른 사진을 가운데 기준 정사각형 160x160 JPEG로 줄임 */
async function shrink(file){const url=URL.createObjectURL(file);try{const im=new Image();await new Promise((ok,no)=>{im.onload=ok;im.onerror=()=>no(Object.assign(new Error('IMAGE'),{code:'IMAGE'}));im.src=url});
  const k=Math.min(im.naturalWidth,im.naturalHeight),cv=document.createElement('canvas');cv.width=cv.height=160;const g=cv.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,160,160);g.drawImage(im,(im.naturalWidth-k)/2,(im.naturalHeight-k)/2,k,k,0,0,160,160);
  for(const q of[.85,.7,.5,.3]){const d=photoOk(cv.toDataURL('image/jpeg',q));if(d)return d}throw Object.assign(new Error('IMAGE'),{code:'IMAGE'})}finally{URL.revokeObjectURL(url)}}
const ls={get(k){try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}},set(k,v){try{v==null?localStorage.removeItem(k):localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const jp=(s,d)=>{try{return JSON.parse(s)||d}catch(e){return d}},esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const int=x=>Math.max(0,Math.floor(+x||0));
const MSG={EMAIL_EXISTS:'이미 있는 아이디입니다.',INVALID_LOGIN_CREDENTIALS:'아이디 또는 비밀번호가 맞지 않습니다.',EMAIL_NOT_FOUND:'아이디 또는 비밀번호가 맞지 않습니다.',INVALID_PASSWORD:'아이디 또는 비밀번호가 맞지 않습니다.',WEAK_PASSWORD:'비밀번호는 6자 이상이어야 합니다.',PASSWORD_DOES_NOT_MEET_REQUIREMENTS:'비밀번호가 조건에 맞지 않습니다.',TOO_MANY_ATTEMPTS_TRY_LATER:'시도가 너무 많습니다. 잠시 뒤에 다시 해 주세요.',USER_DISABLED:'사용이 중지된 계정입니다.',IMAGE:'이 사진은 열 수 없습니다. JPG나 PNG 파일을 골라 주세요.',Missing:'지금은 볼 수 없습니다. 잠시 뒤에 다시 해 주세요.',NET:'서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요.'};
const errText=e=>MSG[e&&e.code]||'처리하지 못했습니다. ('+((e&&(e.code||e.message))||'알 수 없음')+')';
async function req(url,opt){let r,j;try{r=await fetch(url,opt);j=await r.json()}catch(e){throw Object.assign(new Error('NET'),{code:'NET'})}
 const er=Array.isArray(j)?(j[0]||{}).error:j.error;if(!r.ok||er){const code=String((er&&(er.message||er.status))||r.status).split(' ')[0];throw Object.assign(new Error(code),{code,status:r.status})}return j}
const auth=(m,b)=>req('https://identitytoolkit.googleapis.com/v1/accounts:'+m+'?key='+CONFIG.key,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({returnSecureToken:true},b))});
const enc=o=>{const f={};for(const k in o)f[k]=o[k]&&typeof o[k]==='object'?{mapValue:{fields:enc(o[k])}}:typeof o[k]==='number'?{integerValue:String(o[k])}:{stringValue:o[k]};return f};
const dec=f=>{const o={};for(const k in f||{}){const v=f[k];o[k]=v.mapValue?dec(v.mapValue.fields):v.integerValue!=null?+v.integerValue:v.timestampValue||v.stringValue||''}return o};
const histIn=h=>(Array.isArray(h)?h:[]).slice(0,30).map(x=>({d:int(x.d),r:int(x.r),n:int(x.n),m:int(x.m)}));

function open(opt){
 const game=opt.game||null,AK='bga_acc'+(opt.scope||''),CK=()=>'bga_'+game+'_'+user.uid;
 if(game&&!GAMES[game])throw new Error('알 수 없는 게임: '+game);
 let user=ON?ls.get(AK):null,tok=null,c=null,pf=null,wait='',timer=null,eTimer=null,q=Promise.resolve();
 const blank=()=>({name:'',look:'{}',g:0,w:0,m:0,hist:[],pend:[],dirty:0,base:null});
 const load=()=>{c=user&&game?Object.assign(blank(),ls.get(CK())||{}):null};
 const save=()=>{if(c&&user)ls.set(CK(),c)};
 const changed=()=>{if(opt.onchange)try{opt.onchange()}catch(e){console.error(e)}};
 const PK=()=>'bga_profile_'+user.uid,savePf=()=>{if(pf&&user)ls.set(PK(),pf)};
 const loadPf=()=>{pf=user?Object.assign({nick:'',photo:'',dirty:0},ls.get(PK())||{}):null};
 /* 게임별 이름이 아직 없으면 보관해 둔 별명(없으면 아이디)을 바로 씀 */
 const fillName=()=>{if(c&&!c.name&&user)c.name=(pf&&pf.nick)||cutName(user.id)};
 const loadAll=()=>{loadPf();load();fillName()};
 loadAll();
 function signedIn(j,id){user={uid:j.localId,id,rt:j.refreshToken};ls.set(AK,user);tok={t:j.idToken,exp:Date.now()+(+j.expiresIn-120)*1000}}
 function signOut(){user=null;tok=null;wait='';clearTimeout(timer);clearTimeout(eTimer);ls.set(AK,null);c=null;pf=null;changed()}
 async function token(){if(tok&&Date.now()<tok.exp)return tok.t;const u=user;
  try{const j=await req('https://securetoken.googleapis.com/v1/token?key='+CONFIG.key,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=refresh_token&refresh_token='+encodeURIComponent(u.rt)});
   if(user===u){u.rt=j.refresh_token;ls.set(AK,u);tok={t:j.id_token,exp:Date.now()+(+j.expires_in-120)*1000}}return j.id_token}
  catch(e){if(user===u&&/^(TOKEN_EXPIRED|USER_NOT_FOUND|USER_DISABLED|INVALID_REFRESH_TOKEN)/.test(e.code)){signOut();if(opt.notify)opt.notify('로그인이 만료되었습니다. 다시 로그인하세요.')}throw e}}
 async function fs(m,b,pub,parent){const h={'Content-Type':'application/json'};if(!pub)h.Authorization='Bearer '+await token();return req('https://firestore.googleapis.com/v1/'+ROOT+(parent||'')+':'+m+'?key='+CONFIG.key,{method:'POST',headers:h,body:JSON.stringify(b)})}
 async function getDoc(path,pub){const j=await fs('batchGet',{documents:[ROOT+'/'+path]},pub),x=j.find(r=>r.found||r.missing)||{};return x.found?Object.assign(dec(x.found.fields),{_ut:x.found.updateTime,_now:Date.parse(x.readTime)}):null}
 const upath=(u,g)=>'users/'+u+'/games/'+(g||game),hpath=(u,g)=>'halls/'+(g||game)+'/top/'+u;
 const hallW=(u,d)=>({update:{name:ROOT+'/'+hpath(u),fields:enc({name:d.name,look:d.look,w:d.w,m:d.m})}});
 const GT=[{fieldPath:'gt',setToServerValue:'REQUEST_TIME'}];
 /* 서버 기록 + 아직 올리지 못한 판 = 화면에 보이는 기록 */
 function show(){const b=c.base||{g:0,w:0,m:0,hist:[]},p=c.pend;c.g=b.g+p.length;c.w=b.w+p.filter(x=>x.win).length;c.m=b.m+p.reduce((a,x)=>a+x.m,0);c.hist=histIn(p.slice().reverse().concat(b.hist))}
 function setBase(d){c.base={g:d.g,w:d.w,q:qOf(d),m:d.m,hist:histIn(jp(d.hist,[]))};if(!c.dirty){c.name=d.name;c.look=d.look}show();save()}
 function sync(){if(!user)return q;clearTimeout(timer);
  q=q.then(runPf).then(run).then(()=>runRank().catch(e=>{if(e.code==='NET')throw e})).catch(e=>{if(!user)return;wait=e.code==='NET'?'인터넷에 다시 연결되면 기록을 저장합니다.':'기록을 아직 저장하지 못했습니다. 잠시 뒤 다시 시도합니다.';clearTimeout(timer);timer=setTimeout(sync,65000)}).then(changed);return q}
 /* 별명과 사진. 아직 올리지 못한 변경이 있으면 올리고, 없으면 서버 값을 받음 */
 async function runPf(){if(!user)return;const u=user.uid,me=user,ok=()=>user&&user.uid===u,d=await getDoc('profiles/'+u);if(!ok())return;
  if(pf.dirty||!d){const mark=pf.dirty,n={nick:pf.nick||(d&&d.nick)||me.id,photo:photoOk(pf.photo)};await fs('commit',{writes:[{update:{name:ROOT+'/profiles/'+u,fields:enc(n)}}]});if(!ok())return;if(pf.dirty===mark)Object.assign(pf,n,{dirty:0})}
  else{pf.nick=d.nick;pf.photo=photoOk(d.photo)}
  savePf();
  if(c&&c.nick!==pf.nick){if(c.nick!=null||!c.base){c.name=pf.nick;if(c.base)c.dirty=Date.now()+Math.random()}c.nick=pf.nick;save()}}
 async function saveProfile(p){if(!user)return;const u=user.uid,ph=p.photo==null?null:typeof p.photo==='string'?photoOk(p.photo):await shrink(p.photo);if(!user||user.uid!==u)return;
  const nick=p.nick!=null&&cutName(p.nick);if(nick)pf.nick=nick;if(ph!=null)pf.photo=ph;pf.dirty=Date.now()+Math.random();savePf();changed();await sync()}
 const profileOf=uid=>/^[A-Za-z0-9]{1,128}$/.test(uid)?getDoc('profiles/'+uid,true).then(d=>d&&{nick:d.nick,photo:photoOk(d.photo)}):Promise.resolve(null);
 async function run(){if(!user||!c)return;const u=user.uid,me=user,ok=()=>user&&user.uid===u;let later=0,hit=false,d=await getDoc(upath(u));if(!ok())return;
  if(!d){/* 이 계정으로 이 게임을 처음 엶: 이 기기의 기록을 명예의 전당 조건에 못 미치는 만큼만 옮김 */
   const s=c.seed||(opt.guest&&opt.guest())||{},g=Math.min(100,int(s.games));
   await fs('commit',{writes:[{update:{name:ROOT+'/'+upath(u),fields:enc({name:c.name||me.id,look:c.look,g,w:Math.min(9,g,int(s.wins)),m:game==='food-truck'?Math.min(999,int(s.money)):0,hist:JSON.stringify(histIn(s.hist)),last:''})},updateTransforms:GT,currentDocument:{exists:false}}]});
   if(!ok())return;if(g&&!c.seed&&opt.onsignup)opt.onsignup();c.dirty=0;d=await getDoc(upath(u));if(!ok())return}
  delete c.seed;
  while(c.pend.length){const p=c.pend[0];
   if(p.gid===d.last){c.pend.shift();save();continue}
   const left=61000-(d._now-Date.parse(d.gt));if(left>0){later=left;break}
   const n={name:d.name,look:d.look,g:d.g+1,w:d.w+(p.win?1:0),m:d.m+p.m,hist:JSON.stringify(histIn([p].concat(jp(d.hist,[])))),last:p.gid};
   const ql=qual(game,n.w,n.m),put=x=>fs('commit',{writes:[{update:{name:ROOT+'/'+upath(u),fields:enc(x)},updateTransforms:GT,currentDocument:{updateTime:d._ut}}].concat(ql?[hallW(u,n)]:[])});
   /* q를 모르는 예전 규칙이 게시되어 있으면 q 없이 저장 */
   try{try{await put(Object.assign({q:qOf(d)+(p.q==null?(p.win?4:0):p.q)},n))}catch(e){if(e.status!==403||typeof d.q==='number')throw e;await put(n)}}catch(e){if(ok()&&e.status===403){p.tries=(p.tries||0)+1;if(p.tries>7)c.pend.shift();save()}throw e}
   if(!ok())return;c.pend.shift();save();hit=hit||ql;d=await getDoc(upath(u));if(!ok())return}
  if(c.dirty){const mark=c.dirty,n={name:c.name||d.name,look:c.look},ql=qual(game,d.w,d.m);
   const ws=[{update:{name:ROOT+'/'+upath(u),fields:enc(n)},updateMask:{fieldPaths:['name','look']},currentDocument:{updateTime:d._ut}}];if(ql)ws.push(hallW(u,Object.assign({},d,n)));
   await fs('commit',{writes:ws});if(!ok())return;Object.assign(d,n);if(c.dirty===mark)c.dirty=0;hit=hit||ql}
  setBase(d);wait='';if(later){wait='방금 끝난 게임은 1분쯤 뒤 계정에 저장됩니다.';timer=setTimeout(sync,later)}
  if(hit&&opt.onhall)opt.onhall()}
 /* 순위표: 내 게임별 전적의 합. 규칙이 한 번에 한 게임씩 실제 전적과 맞는지 확인하므로 게임마다 따로 올림.
    허브에서는 모든 게임을, 게임 안에서는 그 게임만 맞춤. 규칙이 게시되기 전이면 조용히 건너뜀 */
 let rankSeen='';
 async function runRank(){if(!user)return;const u=user.uid,ok=()=>user&&user.uid===u,have={};
  if(c){if(!c.base)return;if(c.base.q==null)return;have[game]={g:c.base.g,w:c.base.w,q:c.base.q};const k=u+c.base.g+'/'+c.base.w;if(rankSeen===k)return}
  else{const j=await fs('batchGet',{documents:Object.keys(GAMES).map(g=>ROOT+'/'+upath(u,g))});j.forEach(x=>{if(x.found){const d=dec(x.found.fields);have[x.found.name.split('/').pop()]={g:d.g,w:d.w,q:qOf(d)}}})}
  if(!ok())return;let d=await getDoc('ranks/'+u);if(!ok())return;
  const pts=by=>Object.keys(by).reduce((a,g)=>a+by[g].q*weight(g),0);
  let list=Object.keys(have).filter(g=>have[g].g>0&&(!d||!d.by[g]||d.by[g].g!==have[g].g||d.by[g].w!==have[g].w||d.by[g].q!==have[g].q));
  if(!list.length&&d&&d.p!==pts(d.by))list=[d.last];
  for(const g of list){const a=d||{g:0,w:0,q:0,by:{}},o=a.by[g]||{g:0,w:0,q:0},n=have[g]||o,by=Object.assign({},a.by,{[g]:{g:n.g,w:n.w,q:n.q}});
   await fs('commit',{writes:[{update:{name:ROOT+'/ranks/'+u,fields:enc({g:a.g+n.g-o.g,w:a.w+n.w-o.w,q:a.q+n.q-o.q,p:pts(by),by,last:g})},currentDocument:d?{updateTime:d._ut}:{exists:false}}]});if(!ok())return;
   d=await getDoc('ranks/'+u);if(!ok()||!d)return}
  if(c)rankSeen=u+have[game].g+'/'+have[game].w}
 async function ranking(){const row=x=>{const o=dec(x.fields),by={},uid=x.name.split('/').pop();let points=0;Object.keys(o.by||{}).forEach(g=>{if(!GAMES[g])return;const p=o.by[g].q*weight(g)/4;by[g]={title:GAMES[g],games:o.by[g].g,wins:o.by[g].w,points:Math.round(p)};points+=p});points=Math.round(points);return{uid,me:!!user&&uid===user.uid,nick:'',photo:'',games:o.g,wins:o.w,points,by}};
  const top=f=>fs('runQuery',{structuredQuery:{from:[{collectionId:'ranks'}],orderBy:[{field:{fieldPath:f},direction:'DESCENDING'}],limit:100}},true).then(j=>j.filter(x=>x.document).map(x=>row(x.document)));
  const mine=user?fs('batchGet',{documents:[ROOT+'/ranks/'+user.uid]},true).then(j=>{const x=j.find(r=>r.found);return x?row(x.found):null}):null;
  const [a,b,me]=await Promise.all([top('g'),top('p'),mine]),all=a.concat(b,me||[]),ids=[...new Set(all.map(x=>x.uid))],who={};
  if(ids.length)(await fs('batchGet',{documents:ids.map(i=>ROOT+'/profiles/'+i)},true)).forEach(x=>{if(x.found){const d=dec(x.found.fields);who[x.found.name.split('/').pop()]={nick:d.nick,photo:photoOk(d.photo)}}});
  all.forEach(x=>Object.assign(x,who[x.uid]||{nick:'이름 없음'}));
  return{games:a.sort((x,y)=>y.games-x.games||y.points-x.points),points:b.filter(x=>x.points>0).sort((x,y)=>y.points-x.points||y.wins-x.wins||x.games-y.games),me}}
 function setProfile(p){if(!c)return;const name=p.name!=null?(cutName(p.name)||c.name):c.name,look=p.look!=null?JSON.stringify(p.look):c.look;if(name===c.name&&look===c.look)return;c.name=name;c.look=look;c.dirty=Date.now()+Math.random();save();clearTimeout(eTimer);eTimer=setTimeout(sync,900)}
 /* 한 판 결과. gid는 판마다 달라야 하고, 같은 gid를 여러 번 넘겨도 한 번만 기록됨 */
 function record(r){if(!c||!r.gid)return false;const gid=String(r.gid).slice(0,40);if(c.seen===gid)return false;c.seen=gid;
  c.pend.push({gid,win:!!r.win,q:winSize(r),m:game==='food-truck'?Math.min(300,int(r.money)):0,r:int(r.rank),n:int(r.players),d:Date.now()});show();save();sync();return true}
 async function hall(g){const j=await fs('runQuery',{structuredQuery:{from:[{collectionId:'top'}],orderBy:[{field:{fieldPath:(g||game)==='food-truck'?'m':'w'},direction:'DESCENDING'}],limit:100}},true,'/halls/'+(g||game));
  return j.filter(x=>x.document).map(x=>{const o=dec(x.document.fields),uid=x.document.name.split('/').pop();return{uid,me:!!user&&uid===user.uid,name:o.name,wins:o.w,money:o.m,look:jp(o.look,{})}})}
 const inHall=(uid,g)=>/^[A-Za-z0-9]{1,128}$/.test(uid)?getDoc(hpath(uid,g),true).then(d=>d&&{name:d.name,wins:d.w,money:d.m}):Promise.resolve(null);
 async function allRecords(){if(!user)return{};const u=user.uid,j=await fs('batchGet',{documents:Object.keys(GAMES).map(g=>ROOT+'/'+upath(u,g))}),o={};
  j.forEach(x=>{if(!x.found)return;const d=dec(x.found.fields),g=x.found.name.split('/').pop();o[g]={title:GAMES[g],name:d.name,games:d.g,wins:d.w,money:d.m,hist:histIn(jp(d.hist,[])),inHall:qual(g,d.w,d.m),badges:badges(g,{games:d.g,wins:d.w,money:d.m})}});return o}
 async function signUp(id,pw,seed){const j=await auth('signUp',{email:id+DOM,password:pw});signedIn(j,id);seed=seed||{};pf={nick:cutName(seed.name)||cutName(id),photo:'',dirty:1};savePf();if(game){c=blank();c.name=pf.nick;c.look=JSON.stringify(seed.look||{});c.seed={games:seed.games,wins:seed.wins,money:seed.money,hist:seed.hist};save()}await sync()}
 async function signIn(id,pw){signedIn(await auth('signInWithPassword',{email:id+DOM,password:pw}),id);loadAll();await sync()}
 async function changePassword(old,pw){const id=user.id;const j=await auth('signInWithPassword',{email:id+DOM,password:old}),r=await auth('update',{idToken:j.idToken,password:pw});signedIn({localId:j.localId,idToken:r.idToken,refreshToken:r.refreshToken,expiresIn:r.expiresIn},id)}
 async function remove(pw){const id=user.id,u=user.uid,j=await auth('signInWithPassword',{email:id+DOM,password:pw});signedIn(j,id);clearTimeout(timer);clearTimeout(eTimer);await q;clearTimeout(timer);
  try{await fs('commit',{writes:[{delete:ROOT+'/ranks/'+u}]})}catch(e){if(e.status!==403)throw e}
  await fs('commit',{writes:Object.keys(GAMES).flatMap(g=>[{delete:ROOT+'/'+hpath(u,g)},{delete:ROOT+'/'+upath(u,g)}]).concat({delete:ROOT+'/profiles/'+u})});await auth('delete',{idToken:j.idToken});Object.keys(GAMES).forEach(g=>ls.set('bga_'+g+'_'+u,null));ls.set('bga_profile_'+u,null);signOut()}

 /* ---------- 로그인 창 ---------- */
 let box=null,busy=false;
 function close(){if(box){box.remove();box=null;changed()}}
 function dialog(mode,guest){if(!ON)return;if(box)box.remove();
  if(!document.getElementById('bgaCss')){const s=document.createElement('style');s.id='bgaCss';s.textContent=`.bga{position:fixed;inset:0;z-index:9999;background:#0008;overflow:auto;padding:16px;font-size:15px;line-height:1.5}.bga>div{max-width:420px;margin:6vh auto;background:#fffdf7;color:#2b2a33;border-radius:16px;padding:18px;box-sizing:border-box}.bga h2{font-size:22px;margin:0 0 6px;color:inherit}.bga p{margin:8px 0}.bga .s{color:#6d675c;font-size:13px}.bga label{display:block;margin-top:8px}.bga input{display:block;width:100%;box-sizing:border-box;font:inherit;padding:10px 12px;border:2px solid #cfc6ae;border-radius:12px;background:#fff;color:#2b2a33}.bga button{font:inherit;padding:9px 14px;border-radius:12px;border:2px solid #2f8f6b;background:#2f8f6b;color:#fff;box-shadow:none;cursor:pointer;margin:4px 6px 0 0}.bga button.g{background:#fff;color:#24704f}.bga button.r{background:#c2412a;border-color:#c2412a}.bga button:disabled{opacity:.6}.bga .e{color:#b93a22;min-height:22px;margin:8px 0 2px}`;document.head.appendChild(s)}
  const F=(l,n,t,ac,x)=>`<label><span class="s">${l}</span><input name="${n}" type="${t}" autocomplete="${ac}" ${x||''}></label>`,ID=F('아이디 (영문 소문자·숫자·밑줄 4~16자)','aid','text','username','maxlength="16" autocapitalize="none" spellcheck="false"');
  const form=(b,t,r)=>`<form>${b}<p class="e" role="alert"></p><button type="submit" class="${r||''}">${t}</button><button type="button" class="g" data-x="close">닫기</button></form>`;
  const has=guest&&guest.games;
  const H={up:`<h2>계정 만들기</h2><p class="s">계정 하나로 모든 게임의 전적이 저장되고, 어느 기기에서든 이어집니다. 별명, 사진, 게임별 판 수와 승리 수는 순위표에서 다른 사람에게 보입니다.${has?' 이 기기에 쌓인 전적도 함께 옮깁니다(누적 999원, 1등 9회까지).':''}</p>`+form(ID+F('별명 (최대 20자, 다른 사람에게 보입니다)','nick','text','nickname','maxlength="20" value="'+esc((guest&&guest.name)||'')+'"')+F('비밀번호 (6자 이상)','pw','password','new-password')+F('비밀번호 확인','pw2','password','new-password')+'<p class="s">이메일을 받지 않으므로 <b>비밀번호를 잊으면 찾을 수 없습니다.</b> 다른 곳에서 쓰지 않는 비밀번호를 정해 적어 두세요.</p>','계정 만들기')+'<p class="s">이미 계정이 있다면 <button type="button" class="g" data-x="in">로그인</button></p>',
   in:'<h2>로그인</h2>'+form(ID+F('비밀번호','pw','password','current-password'),'로그인')+'<p class="s">계정이 없다면 <button type="button" class="g" data-x="up">계정 만들기</button></p>',
   me:user?`<h2>내 계정</h2><p>아이디 <b>${esc(user.id)}</b></p><button type="button" class="g" data-x="pw">비밀번호 바꾸기</button><button type="button" class="g" data-x="out">로그아웃</button><button type="button" class="g" data-x="del">계정 삭제</button><p><button type="button" data-x="close">닫기</button></p>`:'',
   pw:'<h2>비밀번호 바꾸기</h2>'+form(F('지금 비밀번호','pw','password','current-password')+F('새 비밀번호 (6자 이상)','npw','password','new-password'),'바꾸기'),
   del:'<h2>계정을 삭제할까요?</h2><p>별명, 사진, 모든 게임의 전적, 명예의 전당, 순위 기록이 지워지며 되돌릴 수 없습니다.</p>'+form(F('비밀번호','pw','password','current-password'),'계정 삭제','r')};
  box=document.createElement('div');box.className='bga';box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.innerHTML='<div>'+H[mode]+'</div>';document.body.appendChild(box);
  const say=s=>{const e=box&&box.querySelector('.e');if(e)e.textContent=s},tell=s=>{if(opt.notify)opt.notify(s)};
  box.addEventListener('click',e=>{e.stopPropagation();const b=e.target.closest('[data-x]');if(busy)return;if(!b){if(e.target===box)close();return}const x=b.dataset.x;if(x==='close')return close();if(x==='out'){signOut();close();return tell('로그아웃했습니다.')}dialog(x,guest)});
  box.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'&&!busy)close()});
  const fm=box.querySelector('form');if(!fm)return;fm.querySelector('input').focus();
  fm.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;const v=n=>fm.elements[n]?fm.elements[n].value:'',id=v('aid').trim().toLowerCase(),pw=v('pw');
   if((mode==='up'||mode==='in')&&!/^[a-z0-9_]{4,16}$/.test(id))return say('아이디는 영문 소문자, 숫자, 밑줄로 4~16자입니다.');
   if((mode==='up'?pw:mode==='pw'?v('npw'):'123456').length<6)return say('비밀번호는 6자 이상이어야 합니다.');
   if(mode==='up'&&pw!==v('pw2'))return say('비밀번호 확인이 서로 다릅니다.');
   if(mode==='up'&&!cutName(v('nick')))return say('별명을 입력하세요.');
   busy=true;fm.querySelectorAll('button').forEach(b=>b.disabled=true);say('처리하는 중...');let done='';
   try{if(mode==='up'){await signUp(id,pw,Object.assign({},guest,{name:v('nick')}));if(opt.onsignup)opt.onsignup();done=has?'계정을 만들고 이 기기의 전적을 옮겼습니다.':'계정을 만들었습니다.'}
    else if(mode==='in'){await signIn(id,pw);done='로그인했습니다.'}
    else if(mode==='pw'){await changePassword(pw,v('npw'));done='비밀번호를 바꿨습니다.'}
    else{await remove(pw);done='계정과 기록을 삭제했습니다.'}}
   catch(x){say(errText(x))}
   busy=false;if(done){close();tell(done)}else fm.querySelectorAll('button').forEach(b=>b.disabled=false)})}
 addEventListener('online',sync);
 /* 같은 주소의 다른 탭에서 로그인하거나 로그아웃하면 따라감 */
 addEventListener('storage',e=>{if(e.key!==AK)return;const n=ON?ls.get(AK):null;if((n&&n.uid)===(user&&user.uid)){if(n)user=n;return}clearTimeout(timer);clearTimeout(eTimer);tok=null;wait='';user=n;loadAll();changed();sync()});
 sync();
 return{on:ON,get user(){return user?{uid:user.uid,id:user.id}:null},get wait(){return wait},
  record,get data(){return c?{name:c.name,look:jp(c.look,{}),games:c.g,wins:c.w,money:c.m,hist:c.hist,badges:badges(game,{games:c.g,wins:c.w,money:c.m}),pending:c.pend.length,inHall:qual(game,c.w,c.m)}:null},
  get profile(){return pf?{nick:pf.nick,photo:pf.photo}:null},saveProfile,profileOf,
  setProfile,sync,hall,ranking,inHall,allRecords,dialog,signUp,signIn,signOut,changePassword,remove,errText}}
window.BGAccount={on:ON,games:GAMES,badges,weights:WEIGHTS,cutName,open};
})();

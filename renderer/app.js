{
const $=s=>document.querySelector(s);
const cv=$('#water'),c=cv.getContext('2d'),VB=$('#viewer'),Q=$('#q'),DR=$('#drag'),CA=$('#carry'),PK=$('#peek'),MN=$('#menu'),DG=$('#dlg'),PR=$('#props'),BIN=$('#bin');
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches,TAU=Math.PI*2;
let W=0,H=0,DPR=1;
function size(){DPR=Math.min(devicePixelRatio||1,1.5);W=innerWidth;H=innerHeight;cv.width=W*DPR;cv.height=H*DPR}
size();

/* ---- gerçek dosya sistemi (ana süreç köprüsü) ----
   Ağaç tembel yüklenir: bir klasörün içeriği ilk bakıldığında okunur, açık damlalardaki klasörler izlenir. */
const su=window.su;
var needDraw=true;
const WINOS=su.platform==='win32',SEP=WINOS?'\\':'/';
function sy(op,...a){const r=su.sync(op,...a);if(!r.ok)throw Object.assign(new Error(r.err),{code:r.code});return r.v}
async function ac(op,...a){const r=await su.call(op,...a);if(!r.ok)throw Object.assign(new Error(r.err),{code:r.code});return r.v}
const lcp=s=>WINOS?String(s).toLowerCase():String(s);
const lcn=s=>WINOS?String(s).toUpperCase():String(s);
const join=(a,b)=>a.endsWith(SEP)?a+b:a+SEP+b;
const dirOf=p=>{const i=p.lastIndexOf(SEP);if(i<0)return p;const d=p.slice(0,i);return /^[A-Za-z]:$/.test(d)?d+SEP:(d||SEP)};
const baseOf=p=>{const q=p.replace(/[\\/]+$/,'');return q.slice(q.lastIndexOf(SEP)+1)||p};
const DESK=sy('desktopDir'),PUB=sy('publicDesktopDir');
let META={};try{META=JSON.parse(localStorage.getItem('suMasaMeta')||'{}')}catch(e){}
const saveMeta=()=>{try{localStorage.setItem('suMasaMeta',JSON.stringify(META))}catch(e){}};
function fsPath(n){if(!n||n.virt)return null;if(n.fsPath)return n.fsPath;if(!n.parent||n.search)return null;const pp=fsPath(n.parent);return pp?join(pp,n.name):null}
function lazy(n){Object.defineProperty(n,'kids',{get(){if(!this._k)loadKids(this);else if(!this._w&&!this._p&&performance.now()-(this._t||0)>6000){this._t=performance.now();fetchKids(this)}return this._k},set(v){this._k=v},configurable:true,enumerable:false});return n}
function linkProp(n){Object.defineProperty(n,'link',{get(){return this.linkDir&&this.linkPath?nodeForPath(this.linkPath):null},configurable:true,enumerable:false});return n}
function setEntry(n,e){
  n.size=e.size||0;n.mtime=e.mtime;n.hidden=!!e.hidden;
  if(e.pub){n.pub=true;n.fsPath=e.path}
  if(e.iPath){n.iPath=e.iPath;n.fsPath=e.path;n.fromPath=e.from;n.orig=e.orig;n.delAt=e.delAt;n.origName=e.name}
  n.linkPath=e.link||null;n.linkDir=!!e.linkDir;n.linkBroken=!!e.linkBroken;
  if(e.virt){n.virt=e.virt;n.fsPath=null}
  if(e.drive){n.drive=true;n.fsPath=e.path;n.driveType=e.driveType;n.free=e.free;n.total=e.total}
}
function mkNode(e,parent){const n=linkProp({name:e.name,dir:!!e.dir,parent});setEntry(n,e);if(n.dir)lazy(n);return n}
const PC_ENTRY={name:'This PC',path:'::pc',dir:true,virt:'pc',size:0,mtime:0};
function readDir(n){if(n===ROOT)return sy('listRoot').concat([PC_ENTRY]);if(n.virt==='pc')return sy('drives');if(n===TRASH)return sy('binList');const p=fsPath(n);if(!p)return [];return sy('list',p)}
const keyN=k=>lcp(k.iPath||(k.virt?'::'+k.virt:fsPath(k))||k.name);
function readDirA(n){if(n===ROOT)return ac('listRoot').then(e=>e.concat([PC_ENTRY]));if(n.virt==='pc')return ac('drives');if(n===TRASH)return ac('binList');const p=fsPath(n);if(!p)return Promise.resolve([]);return ac('listA',p)}
/* klasörü arka planda oku (arayüz donmaz); değiştiyse görünen damlaları güncelle */
function fetchKids(n){
  if(n._p)return n._p;
  n._p=readDirA(n).then(e=>{n.err=null;return e},e=>{n.err=e.message;return n._k?null:[]}).then(ents=>{
    n._p=null;if(!ents)return false;const ch=applyEnts(n,ents);if(ch)kidsChanged(n);return ch});
  return n._p;
}
const loaded=n=>!n.dir||!!n._k||!!(n.link&&n.link._k);
function shown(n){for(const p of pools){const st=p===F?stack:p.stack;if(st&&st.includes(n))return true}return false}
let kcT=0;
function kidsChanged(n){
  if(shown(n)){clearTimeout(kcT);kcT=setTimeout(function go(){if(drag||lasso||menu||renaming||dlgOn()){kcT=setTimeout(go,500);return}refreshAll()},30);return}
  if(n===TRASH){$('#binN').textContent=TRASH.kids.length||'';return}
  if(hov&&(hov.node===n||hov.node.link===n))coreText(hov.node);
}
function loadKids(n){
  let ents;try{ents=readDir(n);n.err=null}catch(e){ents=[];n.err=e.message}
  return applyEnts(n,ents);
}
function applyEnts(n,ents){
  n._t=performance.now();
  if(!n._k){n._k=ents.map(e=>mkNode(e,n));applyMeta(n);return true}
  const old=new Map(n._k.map(k=>[keyN(k),k]));let ch=ents.length!==n._k.length;
  const next=ents.map(e=>{const key=lcp(e.iPath||e.path),k=old.get(key);
    if(k&&k.dir===!!e.dir){old.delete(key);if(k.mtime!==e.mtime||k.size!==e.size||k.hidden!==!!e.hidden||k.linkPath!==(e.link||null))ch=true;setEntry(k,e);return k}
    ch=true;return mkNode(e,n)});
  for(const k of old.values())if(k.parent===n)k.parent=null;
  n._k=next;return ch;
}
function applyMeta(n){const p=fsPath(n),m=p&&META[lcp(p)];if(m){n.sort=m.sort;n.spiral=!!m.spiral;n.orderNames=m.order||null}}
function saveNodeMeta(n){const p=fsPath(n);if(!p)return;const k=lcp(p);if(!n.sort)delete META[k];else META[k]={sort:n.sort,spiral:!!n.spiral,order:n.sort==='custom'?n.orderNames:undefined};saveMeta()}
const ROOT=lazy({name:'Desktop',dir:true,fsPath:DESK,root:true});
const TRASH=lazy({name:'Recycle Bin',dir:true,trash:true});TRASH._w=true;
const EXT=new Map();
function walkSegs(root,segs,pub){
  let n=root;
  for(let i=0;i<segs.length;i++){
    if(!n||!n.dir)return null;const s=lcn(segs[i]);
    n=n.kids.find(k=>lcn(k.name)===s&&(i||pub===undefined||!!k.pub===!!pub));
  }
  return n||null;
}
const under=(p,b)=>b&&(lcp(p)===lcp(b)||lcp(p).startsWith(lcp(b.endsWith(SEP)?b:b+SEP)));
const segsOf=(p,b)=>p.slice(b.length).split(/[\\/]/).filter(Boolean);
function nodeForPath(p){
  if(!p)return null;
  if(lcp(p)===lcp(DESK))return ROOT;
  if(under(p,DESK))return walkSegs(ROOT,segsOf(p,DESK),false);
  if(PUB&&under(p,PUB)&&lcp(p)!==lcp(PUB))return walkSegs(ROOT,segsOf(p,PUB),true);
  const key=lcp(p);
  if(!EXT.has(key))EXT.set(key,lazy({name:baseOf(p),dir:true,fsPath:p,ext:true}));
  return EXT.get(key);
}
const hsh=s=>{let h=2166136261;for(const ch of s)h=Math.imul(h^ch.codePointAt(0),16777619);return h>>>0};
const isFolder=n=>n.dir;
const HEXT=/\.(lnk|url)$/i;
const dn=n=>!n.dir&&HEXT.test(n.name)?n.name.replace(HEXT,''):n.name;
const sizeOf=n=>n.size||0;
const pathOf=n=>{const p=[];for(let x=n;x;x=x.parent)p.unshift(x);return p};
const pth=n=>pathOf(n).map(x=>x.name).join('/');
const attached=n=>{const r=pathOf(n)[0];return r===ROOT||r===TRASH||!!r.ext};
const inTrash=n=>pathOf(n)[0]===TRASH;
const fmtSize=b=>b<1024?`${b} B`:b<1048576?`${(b/1024).toFixed(0)} KB`:b<1073741824?`${(b/1048576).toFixed(1).replace('.',',')} MB`:`${(b/1073741824).toFixed(2).replace('.',',')} GB`;
const fmtDate=t=>new Date(t||Date.now()).toLocaleString(undefined,{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'});

/* ---- simgeler ---- */
const TY={pdf:'#e5484d',doc:'#3b82f6',docx:'#3b82f6',xlsx:'#22a06b',pptx:'#f2711c',txt:'#7d8f99',md:'#7d8f99',jpg:'#c43fd8',png:'#c43fd8',svg:'#c43fd8',mp3:'#e0a21b',wav:'#e0a21b',mp4:'#7c5cf0',html:'#0ea5b7',css:'#0ea5b7',js:'#0ea5b7',json:'#0ea5b7',cs:'#0ea5b7',unity:'#475569',zip:'#8a8f98',exe:'#475569',apk:'#22a06b',lnk:'#475569'};
const ext=n=>{const i=n.lastIndexOf('.');return i>0?n.slice(i+1).toLowerCase():''};
const esc=s=>String(s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const FOLDER='<svg viewBox="0 0 48 40"><path d="M3 7a3 3 0 0 1 3-3h11l4 4h21a3 3 0 0 1 3 3v24a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z" fill="#d9952c"/><path d="M3 13a2 2 0 0 1 2-2h38a2 2 0 0 1 2 2v22a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z" fill="#f6c25b"/><path d="M5 13.5h38" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/></svg>';
const ARROW='<svg class="ar" viewBox="0 0 16 16"><rect width="16" height="16" rx="3.5" fill="#fff"/><path d="M5 11l6-6M6.5 5H11v4.5" stroke="#1d6fd6" stroke-width="1.9" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const SYS=new Set(['lnk','url','exe','msi','ico','bat','cmd','appref-ms','scr','cpl','msc']);
const PCICON='<svg viewBox="0 0 52 46"><rect x="4" y="4" width="44" height="29" rx="3" fill="#cfe6ee"/><rect x="7" y="7" width="38" height="23" rx="1.5" fill="#1d6fd6"/><path d="M7 24l12-9 9 7 6-4 11 9v3H7z" fill="#5fb0ff" opacity=".7"/><rect x="21" y="33" width="10" height="5" fill="#9fb7c1"/><rect x="14" y="38" width="24" height="3.5" rx="1.7" fill="#cfe6ee"/></svg>';
const DRIVEICON='<svg viewBox="0 0 52 46"><rect x="4" y="12" width="44" height="22" rx="4" fill="#cfe6ee"/><rect x="4" y="25" width="44" height="9" rx="3" fill="#9fb7c1"/><circle cx="41" cy="29.5" r="2" fill="#22c55e"/><rect x="9" y="28" width="18" height="3" rx="1.5" fill="#6b8792"/></svg>';
const IMG=new Set(['jpg','jpeg','png','gif','bmp','webp','heic','tif','tiff','jfif']),VID=new Set(['mp4','mov','mkv','avi','wmv','webm','m4v']);
function genIcon(e){
  const col=TY[e]||'#64748b',lbl=esc(e.toUpperCase().slice(0,5));
  return `<svg viewBox="0 0 40 48"><path d="M5 2h21l11 11v31a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill="#eef5f8"/><path d="M26 2v9a2 2 0 0 0 2 2h9z" fill="#c4d4db"/><rect x="3" y="29" width="34" height="12" fill="${col}"/><text x="20" y="38.2" font-size="${e.length>3?7.2:8.5}" font-weight="700" text-anchor="middle" fill="#fff" font-family="Outfit,sans-serif">${lbl}</text></svg>`;
}
const PAGERICON=d=>`<svg viewBox="0 0 52 46"><circle cx="26" cy="23" r="17" fill="rgba(246,194,91,.18)" stroke="#f6c25b" stroke-width="2"/><path d="${d>0?'M21 15l9 8-9 8':'M31 15l-9 8 9 8'}" fill="none" stroke="#f6c25b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
function icon(n){
  if(n.pager)return PAGERICON(n.pager);
  if(n.virt==='pc')return PCICON;
  if(n.drive)return WINOS?`<img alt="" data-e="::drive" src="suicon://icon/?p=${encodeURIComponent(n.fsPath)}">`:DRIVEICON;
  if(n.link)return `<span class="lk">${FOLDER}${ARROW}</span>`;
  if(isFolder(n))return FOLDER;
  const e=ext(n.name),p=fsPath(n),t=Math.round(n.mtime||0);
  if(p&&S.thumbs&&(IMG.has(e)||VID.has(e)))return `<img class="th" alt="" decoding="async" data-e="${esc(e)}" src="suicon://thumb/?p=${encodeURIComponent(p)}&t=${t}">`;
  if(p&&(!TY[e]||SYS.has(e)||n.linkPath))return `<img alt="" decoding="async" data-e="${esc(e)}" src="suicon://icon/?p=${encodeURIComponent(p)}&t=${t}">`;
  return genIcon(e);
}
/* simge yüklenemezse çizilmiş genel simgeye dön */
document.addEventListener('error',ev=>{const im=ev.target;if(im&&im.tagName==='IMG'&&im.dataset&&im.dataset.e!==undefined){const sp=document.createElement('span');sp.style.cssText='display:block;width:100%;height:100%';sp.innerHTML=im.dataset.e==='::drive'?DRIVEICON:genIcon(im.dataset.e);im.replaceWith(sp)}},true);
function typeName(n){
  if(n.pager)return 'Page';
  if(n.virt==='pc')return 'This PC';if(n.drive)return n.driveType||'Drive';
  if(n.linkPath)return n.linkDir?'Folder shortcut':'Shortcut';if(isFolder(n))return 'File folder';
  const e=ext(n.name);
  return {pdf:'PDF document',doc:'Word document',docx:'Word document',xls:'Excel spreadsheet',xlsx:'Excel spreadsheet',ppt:'PowerPoint presentation',pptx:'PowerPoint presentation',txt:'Text document',md:'Markdown document',jpg:'JPG image',jpeg:'JPG image',png:'PNG image',gif:'GIF image',webp:'WEBP image',svg:'SVG image',mp3:'MP3 audio',wav:'WAV audio',mp4:'MP4 video',mkv:'MKV video',mov:'MOV video',exe:'Application',msi:'Windows Installer package',zip:'Zip archive',rar:'RAR archive','7z':'7z archive',lnk:'Shortcut',url:'Internet shortcut',ini:'Configuration settings'}[e]||(e?e.toUpperCase()+' file':'File');
}

/* ---- ayarlar ve hafıza ---- */
const S={radius:190,spacing:100,wave:.7,click:true,badges:false,hidden:false,thumbs:true,isz:1,autoOpen:true};
try{Object.assign(S,JSON.parse(localStorage.getItem('suMasaustu2')||'{}'))}catch(e){}
const saveS=()=>{try{localStorage.setItem('suMasaustu2',JSON.stringify(S))}catch(e){}};
document.body.classList.toggle('badges',!!S.badges);
document.body.style.setProperty('--isz',S.isz);
let trail=[ROOT];
try{for(const nm of JSON.parse(localStorage.getItem('suMasaIz')||'[]')){const n=trail[trail.length-1].kids.find(k=>k.dir&&!k.pub&&k.name===nm);if(!n)break;trail.push(n)}}catch(e){}
const saveTrail=()=>{if(trail[0]!==ROOT)return;try{localStorage.setItem('suMasaIz',JSON.stringify(trail.slice(1).map(n=>n.name)))}catch(e){}};

/* ---- sıralama ---- */
const vis=n=>n.kids.filter(k=>S.hidden||!k.hidden);
const nmCmp=(a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'});
const kids=n=>vis(n).sort((a,b)=>(!!b.virt-!!a.virt)||(isFolder(b)-isFolder(a))||nmCmp(a,b));
const SORTS=[['s:name','Name'],['s:date','Date'],['s:type','Type'],['s:size','Size'],['s:ring','Rings']];
function ordered(n){
  if(n.search)return n.kids.slice();
  if(n.trash)return vis(n).sort((a,b)=>(b.delAt||0)-(a.delAt||0));
  const ks=vis(n);
  switch(n.sort){
    case 'name':return ks.sort(nmCmp);
    case 'date':return ks.sort((a,b)=>(b.mtime||0)-(a.mtime||0));
    case 'type':return ks.sort((a,b)=>(isFolder(b)-isFolder(a))||ext(a.name).localeCompare(ext(b.name))||nmCmp(a,b));
    case 'size':return ks.sort((a,b)=>sizeOf(b)-sizeOf(a));
    case 'custom':{const o=[];for(const nm of n.orderNames||[]){const k=ks.find(x=>x.name===nm);if(k&&!o.includes(k))o.push(k)}return o.concat(kids(n).filter(k=>!o.includes(k)))}
    default:return kids(n);
  }
}

/* ---- yerleşim: halkalar ya da sarmal ---- */
function layout(n,spiral){
  const pos=[],rings=[];
  if(spiral){
    const k=S.spacing+6,r0=S.radius;let th=0,r=r0,last=0;
    for(let i=0;i<n;i++){r=r0+k*th/TAU;const a=-Math.PI/2+th;pos.push([Math.cos(a)*r,Math.sin(a)*r,Math.floor(th/TAU),a]);last=th;th+=S.spacing/r}
    return {pos,rings,sp:{r0,k,th:last},maxR:n?r:S.radius};
  }
  let i=0,k=0;
  while(i<n){
    const r=S.radius+k*(S.spacing+6);
    const cap=Math.max(6,Math.floor(TAU*r/S.spacing));
    const m=Math.min(cap,n-i),off=-Math.PI/2+(k%2?Math.PI/m:0);
    for(let j=0;j<m;j++){const a=off+j*TAU/m;pos.push([Math.cos(a)*r,Math.sin(a)*r,k,a])}
    rings.push(r);i+=m;k++;
  }
  return {pos,rings,sp:null,maxR:rings.length?rings[rings.length-1]:S.radius};
}

/* ---- damlalar ---- */
const pools=[];let F=null;
let stage,core,WH,whEls,stack=[],act=null,gho=null,cur,tgt;
let hov=null,srch=null,drag=null,press=null,lasso=null,carry=null,kf=-1,anchor=null,renaming=null,menuXY={x:0,y:0};
const sel=new Set(),mouse={x:W/2,y:H/2,in:false},cpos={x:W/2,y:H/2};
function newPool(){
  const el=document.createElement('div');el.className='pool';
  el.innerHTML='<div class="wheel"></div><div class="core" title="Drag to move this drop"><b></b><span></span></div>';
  document.body.insertBefore(el,DR);
  const p={el,core:el.querySelector('.core'),wh:el.querySelector('.wheel'),whEls:new Map(),stack:[],act:null,gho:null,cur:{x:W/2,y:H/2},tgt:{x:W/2,y:H/2},s:1};
  pools.push(p);return p;
}
function stash(){if(F){F.stack=stack;F.act=act;F.gho=gho}}
function use(p){F=p;stage=p.el;core=p.core;WH=p.wh;whEls=p.whEls;stack=p.stack;act=p.act;gho=p.gho;cur=p.cur;tgt=p.tgt}
function markDims(){pools.forEach(q=>q.el.classList.toggle('dim',q!==F))}
function withPool(p,fn){const f0=F;stash();use(p);fn();stash();use(f0)}
const openPools=()=>(stash(),pools.filter(p=>p.act));
use(newPool());

/* very large folders: shown in pages, so the ring stays readable and the DOM stays small */
const PAGE_MIN=200,PAGE=150;
function pager(node,d){
  node._pg=node._pg||{};
  if(!node._pg[d])node._pg[d]={name:d>0?'More':'Back',pager:d,dir:false,parent:node,kids:[],size:0,mtime:0};
  return node._pg[d];
}
function pageList(node,page){
  const full=ordered(node);
  if(node.search||full.length<=PAGE_MIN)return {list:full,page:0,pages:1};
  const pages=Math.ceil(full.length/PAGE),pg=Math.max(0,Math.min(pages-1,page||0));
  const list=full.slice(pg*PAGE,(pg+1)*PAGE);
  const nx=pager(node,1),pv=pager(node,-1);
  nx.name=`More (${pg+2}/${pages})`;pv.name=`Back (${pg}/${pages})`;
  if(pg>0)list.unshift(pv);
  if(pg<pages-1)list.push(nx);
  return {list,page:pg,pages};
}
const real=n=>!n.pager;
function itemHTML(n,anim){return `<div class="it${n.dir?' dir':''}${n.hidden?' hid':''}${n.pager?' pager':''}" role="button" aria-label="${esc(dn(n))}, ${typeName(n)}" data-path="${esc(pth(n))}"><div class="bob"><div class="pop" style="${anim}"><em class="no"></em><div class="ic">${icon(n)}</div><div class="lb">${esc(dn(n))}</div></div></div></div>`}
function wrapItem(e,n){const it={el:e,no:e.querySelector('.no'),node:n,x:0,y:0};e._it=it;return it}
function build(node,cls,still,page=0){
  const pl=pageList(node,page),list=pl.list,el=document.createElement('div');
  el.className='layer '+cls;if(list.length>60)el.dataset.many='1';
  el.innerHTML=list.map((n,i)=>itemHTML(n,still?'animation:none':`--d:${Math.min(i*.008,.3).toFixed(3)}s`)).join('');
  stage.insertBefore(el,core);
  const L={node,el,page:pl.page,pages:pl.pages,items:[...el.children].map((e,i)=>wrapItem(e,list[i]))};
  place(L,'keep');
  return L;
}
/* yerinde güncelle: gidenler küçülüp kaybolur, gelenler belirir, kalanlar yeni yerlerine kayar */
function patch(L){
  const pl=pageList(L.node,L.page),list=pl.list,old=new Map(L.items.map(it=>[it.node,it])),isAct=L===act;L.page=pl.page;L.pages=pl.pages;
  for(const it of L.items)if(!list.includes(it.node)){
    if(isAct){const s=L.fit;ripple(cur.x+it.x*s,cur.y+it.y*s,.5,48,1.1)}
    it.el.classList.add('gone');setTimeout(()=>it.el.remove(),420);
  }
  L.items=list.map(n=>{
    const it=old.get(n);
    if(it){
      it.el.classList.remove('lift','drop');it.el.classList.toggle('hid',!!n.hidden);
      const lb=it.el.querySelector('.lb');if(lb.textContent!==dn(n))lb.textContent=dn(n);
      it.el.dataset.path=pth(n);return it;
    }
    const tmp=document.createElement('div');tmp.innerHTML=itemHTML(n,'--d:.15s');const e=tmp.firstChild;L.el.appendChild(e);return wrapItem(e,n);
  });
  place(L,'keep');
}
function place(L,mode){
  needDraw=true;
  if(mode!=='keep'&&!L.node.search){const ord=pageList(L.node,L.page).list;L.items.sort((a,b)=>ord.indexOf(a.node)-ord.indexOf(b.node))}
  const n=L.items.length,lay=layout(n,!!L.node.spiral);
  L.rings=lay.rings;L.sp=lay.sp;L.maxR=lay.maxR;
  L.fit=Math.min(1,(Math.min(W,H-130)/2-20)/(L.maxR+60));
  L.el.style.setProperty('--fit',L.fit.toFixed(3));
  L.items.forEach((it,i)=>{
    const p=lay.pos[i];it.x=p[0];it.y=p[1];it.ring=p[2];it.ang=p[3];
    it.el.style.left=it.x+'px';it.el.style.top=it.y+'px';it.no.textContent=i+1;
    it.el.style.setProperty('--sz',L.node.spiral&&n>1?(1-.2*i/(n-1)).toFixed(3):1);
  });
}
function sortAnim(L){
  L.el.classList.add('fadeall');
  setTimeout(()=>{
    if(!L.el.isConnected)return;
    L.el.classList.add('instant');place(L);reflow(L.el);L.el.classList.remove('fadeall');
    const n=L.items.length,step=Math.min(45,1100/Math.max(n,1));
    L.items.forEach((it,i)=>{const pop=it.el.querySelector('.pop');pop.style.animation='none';reflow(pop);pop.style.animation=`spinIn .6s cubic-bezier(.2,.8,.2,1) ${Math.round(i*step)}ms both`});
    reflow(L.el);L.el.classList.remove('instant');
    if(L===act)aim(tgt.x,tgt.y);
  },210);
}
function aim(x,y){
  const cl=(v,lo,hi)=>lo>hi?(lo+hi)/2:Math.max(lo,Math.min(hi,v));
  /* a drop the user placed by hand may hang over the screen edge; only its center has to stay on screen */
  if(F&&F.free){tgt.x=cl(x,60,W-60);tgt.y=cl(y,60,H-60);return}
  const e=act?(act.maxR+70)*act.fit:0;
  tgt.x=cl(x,e+8,W-e-8);tgt.y=cl(y,e+64,H-e-56);
}
const reflow=el=>void el.offsetWidth;
const drop=(L,cls)=>{if(!L)return;const e=L.el;e.className='layer '+cls;setTimeout(()=>e.remove(),500)};
const wpos=it=>({x:cur.x+it.x*act.fit,y:cur.y+it.y*act.fit});
function itemAtPool(p,x,y){
  const A=p===F?act:p.act;if(!A)return null;
  const s=A.fit*p.s,cx=p===F?p.tgt.x:p.cur.x,cy=p===F?p.tgt.y:p.cur.y;let best=null,bd=1e9;
  for(const it of A.items){
    const dx=x-(cx+it.x*s),dy=y-(cy+it.y*s);
    if(Math.abs(dx)<46*s&&dy>-30*s&&dy<54*s){const dd=dx*dx+dy*dy;if(dd<bd){bd=dd;best=it}}
  }
  return best;
}
const itemAt=(x,y)=>F?itemAtPool(F,x,y):null;
const poolR=p=>{const A=p===F?act:p.act;return A?(A.maxR+60)*A.fit*p.s:0};
function poolAt(x,y){
  if(act&&Math.hypot(x-cur.x,y-cur.y)<poolR(F)&&itemAt(x,y))return F;
  let best=null,bd=1e9;
  for(const p of openPools()){const r=poolR(p),dd=Math.hypot(x-p.cur.x,y-p.cur.y)/r;if(dd<1&&dd<bd){bd=dd;best=p}}
  return best;
}
function domHit(t){
  if(!act||!t||!t.closest||t.closest('input'))return null;
  const el=t.closest('.it');
  if(!el||el.parentNode!==act.el)return null;
  return el._it;
}
function slotAt(x,y){
  let b=-1,bd=(40*act.fit)**2;
  act.items.forEach((it,i)=>{const dx=x-(tgt.x+it.x*act.fit),dy=y-(tgt.y+it.y*act.fit),dd=dx*dx+dy*dy;if(dd<bd){bd=dd;b=i}});
  return b;
}
const here=()=>act&&!act.node.search?act.node:null;

/* ---- son konum izi ---- */
const isPre=(a,b)=>a.length<=b.length&&a.every((n,i)=>b[i]===n);
function noteTrail(){if(srch||stack[0]!==ROOT)return;if(!isPre(stack,trail)){trail=stack.slice();saveTrail()}}
function trailNext(){
  if(srch||!act||!isPre(stack,trail)||trail.length<=stack.length)return null;
  const n=trail[stack.length];
  return act.node.kids.includes(n)?n:null;
}

/* ---- gezinme ---- */
function fresh(){sel.clear();kf=-1;hov=null}
function openRoot(x,y){
  fresh();stack=[ROOT];act=build(ROOT,'enter');aim(x,y);cur.x=tgt.x;cur.y=tgt.y;
  reflow(act.el);act.el.className='layer';splash(cur.x,cur.y,1);ui();
}
function setStack(path,k=.7,keepCenter,snap){
  const last=path[path.length-1];
  if(last&&last.dir&&!last._k&&!last.search){const tk=++navTok,P=F;busy(true);fetchKids(last).then(()=>{busy(false);if(tk===navTok){const f0=F;stash();use(P);setStack(path,k,keepCenter,snap);stash();use(f0)}});return}
  const was=!!act;
  drop(act,'sink');drop(gho,'far');act=gho=null;fresh();stack=path;
  if(!path.length){ui();poolClosed();return}
  if(!was&&!keepCenter){cur.x=tgt.x=W/2;cur.y=tgt.y=H/2}
  act=build(path[path.length-1],'enter');aim(tgt.x,tgt.y);
  /* a new drop opens where it will stay (pushed in from the edges, away from other drops), and its ring starts from its own center */
  if(snap){relax(F);cur.x=tgt.x;cur.y=tgt.y}
  reflow(act.el);act.el.className='layer';
  if(path.length>1){gho=build(path[path.length-2],'far');reflow(gho.el);gho.el.className='layer ghost'}
  splash(cur.x,cur.y,k);ui();
}
let navTok=0;
function enter(node){
  if(!node._k&&node.dir&&!node.search){const tk=++navTok,from=act;busy(true);fetchKids(node).then(()=>{busy(false);if(tk===navTok&&act===from)enter(node)});return}
  finishRename(true);
  if(srch){srch=null;hideQ();setStack(pathOf(node),.8);noteTrail();return}
  stack.push(node);fresh();
  drop(gho,'far');
  gho=act;gho.el.className='layer ghost';gho.items.forEach(i=>i.el.classList.remove('sel','drop','kf'));
  act=build(node,'enter');aim(tgt.x,tgt.y);reflow(act.el);act.el.className='layer';
  splash(cur.x,cur.y,.75);noteTrail();ui();
}
function up(){
  finishRename(true);
  if(srch){exitSearch();return}
  if(!act)return;
  drop(act,'sink');stack.pop();fresh();
  if(!stack.length){drop(gho,'far');act=gho=null;ui();poolClosed();return}
  act=gho;act.el.className='layer';place(act);gho=null;
  if(stack.length>1){gho=build(stack[stack.length-2],'far');reflow(gho.el);gho.el.className='layer ghost'}
  aim(tgt.x,tgt.y);splash(cur.x,cur.y,.4);ui();
}
function jumpTo(k){
  if(srch){const p=srch.prev.slice(0,k+1);srch=null;hideQ();setStack(p);return}
  if(k>=stack.length-1)return;
  setStack(stack.slice(0,k+1));
}
function closeAll(){finishRename(false);drop(act,'sink');drop(gho,'far');act=gho=null;stack=[];fresh();ui();poolClosed()}
function goPage(d){
  if(!act||act.pages<2)return;
  const old=act,p=Math.max(0,Math.min(old.pages-1,old.page+d));if(p===old.page)return;
  fresh();act=build(old.node,d>0?'enter':'far',false,p);aim(tgt.x,tgt.y);reflow(act.el);act.el.className='layer';
  drop(old,d>0?'far':'sink');splash(cur.x,cur.y,.4);ui();
}
function activate(n){
  if(n.pager){goPage(n.pager);return}
  if(n.linkDir){
    const t=n.link;
    if(!t||!attached(t)||inTrash(t)){toast('Shortcut target not found',false);return}
    const s=freeSpot();openPoolAt(s.x,s.y,pathOf(t));
    return;
  }
  if(n.dir)enter(n);else view(n);
}
function step(dir,x,y){
  hideMenu();hideProps();finishRename(true);
  if(dir<0){up();return}
  if(!act){openRoot(x,y);return}
  const it=itemAt(x,y);
  if(it){if(it.node.pager){goPage(it.node.pager);return}if(it.node.dir)enter(it.node);else if(it.node.link&&it.node.link.dir)activate(it.node);return}
  const nx=trailNext();
  if(nx)enter(nx);
}

/* ---- damla aç, odakla, kapat ---- */
function openPoolAt(x,y,path){
  if(srch)exitSearch();
  hideMenu();hidePeek();
  hov=null;coreText();stash();const p=newPool();p.cur.x=p.tgt.x=x;p.cur.y=p.tgt.y=y;p.s=.35;
  if(F){F.away=false;F.el.classList.remove('away')}
  use(p);markDims();setStack(path,.9,true,true);noteTrail();
}
function focusPool(p){
  if(!p||p===F)return;
  if(srch)exitSearch();
  finishRename(true);hideMenu();hidePeek();fresh();coreText();
  if(F){F.away=false;F.el.classList.remove('away')}
  stash();use(p);p.away=false;p.el.classList.remove('away');markDims();aim(tgt.x,tgt.y);ui();
  ripple(cur.x,cur.y,.35,160,1.4);
}
function poolClosed(){
  if(pools.length<2)return;
  const p=F,el=p.el;
  pools.splice(pools.indexOf(p),1);setTimeout(()=>el.remove(),520);
  let best=pools[0],bd=1e9;
  for(const q of pools){const dd=Math.hypot(q.cur.x-p.cur.x,q.cur.y-p.cur.y)-(q.act?1e4:0);if(dd<bd){bd=dd;best=q}}
  F=null;use(best);markDims();aim(tgt.x,tgt.y);
  if(act){const over=Math.hypot(mouse.x-cur.x,mouse.y-cur.y)<fullR()*1.03;F.away=!over;F.el.classList.toggle('away',!over)}
  ui();
}
function relax(pin){
  const open=openPools();if(open.length<2)return;
  const P=open.map(p=>({p,x:p.tgt.x,y:p.tgt.y,r:(p.act.maxR+60)*p.act.fit*(p===F?1:.55)}));
  for(let k=0;k<60;k++){
    for(let i=0;i<P.length;i++)for(let j=i+1;j<P.length;j++){
      const a=P[i],b=P[j];let dx=b.x-a.x,dy=b.y-a.y;const dd=Math.hypot(dx,dy)||1,need=(a.r+b.r)*.95;
      if(dd<need){const push=need-dd,wa=a.p===pin?0:b.p===pin?1:a.p===F?.6:b.p===F?.4:.5;dx/=dd;dy/=dd;a.x-=dx*push*wa;a.y-=dy*push*wa;b.x+=dx*push*(1-wa);b.y+=dy*push*(1-wa)}
    }
    for(const q of P){const m=q.p.free?60:Math.min(q.r+8,W/2),mv=q.p.free?60:Math.min(q.r+40,H/2);q.x=Math.max(m,Math.min(W-m,q.x));q.y=Math.max(mv,Math.min(H-mv,q.y))}
  }
  for(const q of P){q.p.tgt.x=q.x;q.p.tgt.y=q.y}
}
function setAway(on){if(!F||!!F.away===on)return;F.away=on;F.el.classList.toggle('away',on);needDraw=true;if(on){hov=null;hidePeek();coreText()}}
/* a drop is only active while the cursor is over it; away from every drop, all of them rest dimmed */
const fullR=()=>act?(act.maxR+60)*act.fit:0;
function hoverFocus(x,y){
  if(!act){setAway(false);return}
  if(Math.hypot(x-cur.x,y-cur.y)<fullR()*1.03){setAway(false);return}
  let best=null,bd=1e9;
  for(const p of openPools()){if(p===F)continue;const dd=Math.hypot(x-p.cur.x,y-p.cur.y)/poolR(p);if(dd<1&&dd<bd){bd=dd;best=p}}
  if(best){focusPool(best);return}
  setAway(true);
}
/* empty desktop (outside every drop): a new Desktop drop appears right there */
function deskDropAt(x,y){
  if(!act&&!openPools().length){openRoot(x,y);return}
  if(srch)exitSearch();
  openPoolAt(x,y,[ROOT]);
}
/* what a wheel notch (or a touch swipe) does at x,y */
function wheelStep(dir,x,y){
  const op=poolAt(x,y);
  if(op&&op!==F){focusPool(op);return}
  if(!op&&act){if(dir>0)deskDropAt(x,y);return}
  if(F)setAway(false);
  step(dir,x,y);
}
/* the ring between the center and the first item ring: sweep-select starts here */
function inGap(x,y){
  if(!act)return false;
  const s=F.s,d=Math.hypot(x-cur.x,y-cur.y),cr=55*s,ir=Math.max(cr+30,(S.radius-36)*act.fit*s);
  return d>cr-1&&d<ir;
}
function freeSpot(){
  let best={x:W*.78,y:H*.3},bs=-1e9;
  const open=openPools();
  for(let gx=1;gx<6;gx++)for(let gy=1;gy<5;gy++){
    const x=W*gx/6,y=H*gy/5;let m=1e9;
    for(const p of open)m=Math.min(m,Math.hypot(x-p.cur.x,y-p.cur.y)-poolR(p)*(p===F?.55:1));
    const sc=m+(x-y)*.04;
    if(sc>bs){bs=sc;best={x,y}}
  }
  return best;
}
function cyclePool(dir){
  const open=openPools();if(open.length<2)return;
  open.sort((a,b)=>a.cur.x-b.cur.x);
  focusPool(open[(open.indexOf(F)+dir+open.length)%open.length]);
}
function openBin(){
  const ex=openPools().find(p=>(p===F?stack:p.stack)[0]===TRASH);
  if(ex){focusPool(ex);return}
  const s=freeSpot();openPoolAt(s.x,s.y,[TRASH]);
}

/* ---- arama ve yol komutu (yazınca: önce bulunduğun klasörde adı öyle başlayanlar) ---- */
const isCmd=v=>v.includes('/')||(S.badges&&/^\d+$/.test(v));
let srchSeq=0;
async function runSearch(raw){
  const q=raw.trim().toLocaleLowerCase();
  if(!q){if(srch)exitSearch();return}
  const my=++srchSeq;
  const h0=srch?srch.prev[srch.prev.length-1]:here();
  let hits=[];try{hits=await ac('search',raw.trim(),!!S.hidden,200)}catch(e){}
  if(my!==srchSeq||Q.value.trim()!==raw.trim()||!Q.classList.contains('on'))return;
  const first=!srch,prev=first?stack.slice():srch.prev,hereN=prev[prev.length-1];
  const res=[];
  if(hereN&&hereN!==ROOT&&!hereN.search&&hereN.dir)for(const k of vis(hereN))if(k.name.toLocaleLowerCase().includes(q))res.push(k);
  for(const h of hits){const n=walkSegs(ROOT,h.segs,h.pub);if(n&&!res.includes(n)&&(S.hidden||!n.hidden))res.push(n)}
  const score=k=>(k.parent===hereN?0:2)+(k.name.toLocaleLowerCase().startsWith(q)?0:1);
  res.sort((a,b)=>score(a)-score(b));
  const node={name:`“${raw.trim()}”`,dir:true,kids:res.slice(0,60),search:true};
  if(first){srch={prev};drop(act,'sink');drop(gho,'far');if(!act){cur.x=tgt.x=W/2;cur.y=tgt.y=H/2}}
  else if(act)act.el.remove();
  gho=null;fresh();
  stack=[...srch.prev,node];
  act=build(node,first?'enter':'',!first);aim(tgt.x,tgt.y);
  if(first){reflow(act.el);act.el.className='layer';splash(cur.x,cur.y,.5)}
  if(act.items.length)kf=0;
  ui();
}
function hideQ(){Q.value='';Q.classList.remove('on');Q.blur()}
function exitSearch(keepQ){if(!srch)return;const p=srch.prev;srch=null;if(!keepQ)hideQ();setStack(p,.35)}
function resolvePath(v){
  let parts=v.split('/').filter(Boolean),n=here()||ROOT;
  if(v.startsWith('/')||parts[0]===ROOT.name){n=ROOT;if(parts[0]===ROOT.name)parts.shift()}
  for(const s of parts){
    if(s==='..'){n=n.parent||n;continue}
    const lo=s.toLocaleLowerCase();
    n=n.dir&&(n.kids.find(k=>k.name===s)||n.kids.find(k=>k.name.toLocaleLowerCase()===lo));
    if(!n)return null;
  }
  return n;
}
function cmdHint(v){
  if(!act)return;
  const b=core.querySelector('b'),s=core.querySelector('span');
  if(/^\d+$/.test(v)){const it=act.items[+v-1];b.textContent=it?it.node.name:'—';s.textContent=it?'Enter: open':'No such number';return}
  const n=resolvePath(v);b.textContent=n?n.name:'—';s.textContent=n?'Enter: go':'Path not found';
}
Q.addEventListener('input',()=>{
  const v=Q.value.trim();
  if(isCmd(v)){if(srch)exitSearch(true);cmdHint(v);return}
  runSearch(Q.value);
});
Q.addEventListener('keydown',e=>{
  if(e.key==='Backspace'&&!Q.value){e.preventDefault();if(srch)exitSearch();else hideQ();coreText();return}
  if(e.key!=='Enter')return;
  const v=Q.value.trim();
  if(isCmd(v)){
    if(/^\d+$/.test(v)){const it=act&&act.items[+v-1];if(it){hideQ();activate(it.node)}return}
    const n=resolvePath(v);
    if(!n){toast('Path not found',false);return}
    hideQ();
    if(n.dir){setStack(pathOf(n));noteTrail()}else{setStack(pathOf(n.parent));view(n)}
    return;
  }
  if(act&&act.items.length)activate(act.items[Math.max(kf,0)].node);
});

/* ---- işlemler (gerçek dosya işlemleri; silme = Geri Dönüşüm Kutusu) ---- */
const hist=[];
let lastErr='';
const fail=e=>{lastErr=(e&&e.message)||String(e);return null};
const inside=(a,b)=>{for(let x=b;x;x=x.parent)if(x===a)return true;return false};
const sameName=(a,b)=>lcn(a)===lcn(b);
function uniq(dest,name,self){
  const has=nm=>dest.kids.some(k=>k!==self&&sameName(k.name,nm));
  if(!has(name))return name;
  const i=name.lastIndexOf('.'),b=i>0?name.slice(0,i):name,e=i>0?name.slice(i):'';
  let k=2;while(has(`${b} (${k})${e}`))k++;
  return `${b} (${k})${e}`;
}
function detach(n){const p=n.parent;if(p&&p._k){const i=p._k.indexOf(n);if(i>=0)p._k.splice(i,1)}n.parent=null}
/* dosya sistemine yeni eklenen öğeyi ağaçta bul */
function nodeAt(dest,p){if(dest._k)loadKids(dest);return dest.kids.find(k=>lcp(fsPath(k))===lcp(p))||null}
const writable=d=>d&&d.dir&&!d.search&&!d.trash&&!inTrash(d)&&!!fsPath(d);
const fixed=n=>!!(n&&(n.virt||n.drive));
async function rawMove(n,dest){
  if(fixed(n))return null;
  if(!writable(dest)||!n.parent||dest===n.parent||inside(n,dest))return null;
  const from=n.parent,old=n.name,src=fsPath(n),nm=uniq(dest,n.name),dst=join(fsPath(dest),nm),wasPub=!!n.pub;
  const fromTrash=from===TRASH;
  try{if(fromTrash)await ac('binRestoreItem',src,n.iPath,dst);else await ac('move',src,dst)}catch(e){return fail(e)}
  detach(n);
  n.name=nm;dest.kids.push(n);n.parent=dest;delete n.fsPath;n.pub=false;
  if(fromTrash){delete n.iPath;delete n.fromPath;delete n.delAt;return {type:'restore',n}}
  return {type:'move',n,from,old,fromPath:src,wasPub};
}
async function rawCopy(n,dest){
  if(!writable(dest))return null;
  const nm=uniq(dest,n.name),dst=join(fsPath(dest),nm);
  try{await ac('copy',fsPath(n),dst)}catch(e){return fail(e)}
  const k=nodeAt(dest,dst);return k?{type:'new',n:k}:null;
}
async function rawNew(dest,name,fn){
  if(!writable(dest))return null;
  const nm=uniq(dest,name),dst=join(fsPath(dest),nm);
  try{await fn(dst)}catch(e){return fail(e)}
  const k=nodeAt(dest,dst);return k?{type:'new',n:k}:null;
}
/* silmek = Windows Geri Dönüşüm Kutusu'na göndermek */
async function rawDel(n){
  if(fixed(n))return fail('This item can’t be deleted');
  const from=n.parent;if(!from||inTrash(n))return null;
  const p=fsPath(n);
  try{await ac('trash',p)}catch(e){return fail(e)}
  detach(n);
  return {type:'del',n,from,old:n.name,orig:p};
}
async function rawPurge(n){
  if(n.parent!==TRASH)return null;
  try{await ac('binPurge',n.fsPath,n.iPath)}catch(e){return fail(e)}
  detach(n);return {type:'purge',n,noUndo:true};
}
async function rawHardDel(n){
  if(fixed(n))return null;
  if(!n.parent||inTrash(n))return null;
  try{await ac('removePermanent',fsPath(n))}catch(e){return fail(e)}
  detach(n);return {type:'purge',n,noUndo:true};
}
function commit(ops,msg){
  ops=ops.filter(Boolean);
  if(!ops.length){toast(lastErr||'Can’t do that here',false);lastErr='';refreshAll();return false}
  const can=!ops.some(o=>o.noUndo);
  if(can)hist.push(ops);
  toast(msg+(lastErr?` · some failed: ${lastErr}`:''),can);lastErr='';
  loadKids(TRASH);refreshAll();return true;
}
async function seqOps(list,fn){lastErr='';const ops=[];for(const n of list)ops.push(await fn(n));return ops}
async function delNodes(list){
  if(!list.length)return;
  sel.clear();
  const ops=await seqOps(list,rawDel);
  commit(ops,`${ITEMS(ops.filter(Boolean).length)} moved to the Recycle Bin`);
}
let undoing=false;
async function undo(){
  if(undoing)return;
  const ops=hist.pop();if(!ops)return;
  undoing=true;let bad=0,err='';
  for(const o of [...ops].reverse()){
    const n=o.n;
    try{
      if(o.type==='ren'){const np=fsPath(n);await ac('move',np,o.oldPath);n.name=o.old;if(n.fsPath)n.fsPath=o.oldPath;continue}
      if(o.type==='move'){await ac('move',fsPath(n),o.fromPath);detach(n);n.name=o.old;if(o.wasPub){n.pub=true;n.fsPath=o.fromPath}o.from.kids.push(n);n.parent=o.from;continue}
      if(o.type==='new'||o.type==='restore'){await ac('trash',fsPath(n));detach(n);continue}
      if(o.type==='del'){await ac('binRestoreOrig',o.orig);if(o.from._k)loadKids(o.from);continue}
    }catch(e){bad++;err=e.message}
  }
  undoing=false;
  loadKids(TRASH);refreshAll();toast(bad?`${bad} step(s) couldn’t be undone: ${err}`:'Undone',false);
}
function refresh(){
  const bad=stack.findIndex(n=>!n.search&&!attached(n));
  if(bad>0){setStack(stack.slice(0,bad));return}
  if(bad===0){closeAll();return}
  if(srch){runSearch(Q.value);return}
  for(const n of [...sel])if(!attached(n)||!act||n.parent!==act.node)sel.delete(n);
  if(carry){carry.nodes=carry.nodes.filter(attached);if(!carry.nodes.length)carry=null}
  if(act)patch(act);
  if(gho)patch(gho);
  aim(tgt.x,tgt.y);ui();
}
function refreshAll(){
  const f0=F;
  for(const p of pools.slice()){
    if(p===f0||!p.act)continue;
    stash();use(p);
    const bad=stack.findIndex(n=>!n.search&&!attached(n));
    if(bad>0)setStack(stack.slice(0,bad),.3);
    else if(bad<0){patch(act);if(gho)patch(gho);coreText();wheelUI()}
    stash();
  }
  use(f0);refresh();
}
/* isim çakışması: Değiştir / İkisini de tut / Atla */
function askConflict(n,dest,left){
  return new Promise(res=>{
    DG.innerHTML=`<p><b>“${esc(dn(n))}”</b> already exists in <b>${esc(dest.name)}</b>.</p><small>Replace sends the old one to the Recycle Bin.</small><div class="db"><button data-c="replace">Replace</button><button data-c="keep">Keep both</button><button data-c="skip">Skip</button></div>${left>1?`<label><input type="checkbox"> Do this for the next ${left-1} conflicts</label>`:''}`;
    DG.classList.add('on');$('#shield2').classList.add('on');
    DG.onclick=e=>{
      const b=e.target.closest('button');if(!b)return;
      const cb=DG.querySelector('input'),all=!!(cb&&cb.checked);
      DG.classList.remove('on');$('#shield2').classList.remove('on');DG.onclick=null;res({c:b.dataset.c,all});
    };
    DG.querySelector('button').focus();
  });
}
function askConfirm(html,ok,danger=true,note=''){
  return new Promise(res=>{
    DG.innerHTML=`<p>${html}</p>${note?`<small>${esc(note)}</small>`:''}<div class="db"><button data-c="ok"${danger?' class="dz"':''}>${esc(ok)}</button><button data-c="skip">Cancel</button></div>`;
    DG.classList.add('on');$('#shield2').classList.add('on');
    DG.onclick=e=>{const b=e.target.closest('button');if(!b)return;DG.classList.remove('on');$('#shield2').classList.remove('on');DG.onclick=null;res(b.dataset.c==='ok')};
    DG.querySelector('[data-c="skip"]').focus();
  });
}
const ITEMS=n=>n+(n===1?' item':' items');
async function transfer(nodes,dest,copy){
  lastErr='';
  const ops=[],keep=[];let rel=0,skip=0,all=null;
  const clash=n=>dest.kids.find(k=>k!==n&&sameName(k.name,n.name));
  let left=nodes.filter(n=>clash(n)&&!(n.parent===dest&&!copy)).length;
  for(const n of nodes){
    if(!attached(n))continue;
    if(!copy&&n.parent===dest){rel++;continue}
    if(!copy&&inside(n,dest)){keep.push(n);continue}
    const ex=clash(n);let how='keep';
    if(ex){how=all||(await(async()=>{const r=await askConflict(n,dest,left);if(r.all)all=r.c;return r.c})());left--}
    if(how==='skip'){skip++;continue}
    if(how==='replace'&&ex&&!inside(ex,n)){const d=await rawDel(ex);if(!d){skip++;continue}ops.push(d)}
    ops.push(copy?await rawCopy(n,dest):await rawMove(n,dest));
  }
  return {ops:ops.filter(Boolean),keep,rel,skip};
}
async function paste(dest,at){
  if(!carry)return;
  dest=dest||here();
  if(!dest)return;
  if(!writable(dest)){toast('Can’t drop here',false);return}
  const copy=carry.copy;
  if(copy)toast('Copying…',false);
  const r=await transfer(carry.nodes,dest,copy);
  if(!copy)carry=r.keep.length?{nodes:r.keep,copy:false}:null;
  const tx=at?at.x:cur.x,ty=at?at.y:cur.y;
  for(let i=0;i<Math.min(Math.max(r.ops.length,r.rel,1),6);i++)throwDrop(cpos.x,cpos.y,null,tx,ty,i*40);
  const moved=r.ops.filter(o=>o.type!=='del').length;
  const extra=(r.rel?` · ${r.rel} left in place`:'')+(r.skip?` · ${r.skip} skipped`:'')+(r.keep.length?` · ${r.keep.length} can’t go inside itself`:'');
  if(r.ops.length)commit(r.ops,`${ITEMS(moved)} ${copy?'copied':'moved'} → ${dest.name}${extra}`);
  else{toast(lastErr||((r.rel?`${ITEMS(r.rel)} left in place`:r.skip?`${ITEMS(r.skip)} skipped`:'A folder can’t go inside itself')+(r.rel&&r.keep.length?` · ${r.keep.length} can’t go inside itself`:'')),false);lastErr='';ui()}
  if(at)setTimeout(()=>{const it=act&&act.items.find(i=>i.node===dest);if(it)hit(it)},300);
  else splash(cur.x,cur.y,.45);
}
async function restore(list){
  const ops=[];lastErr='';
  for(const n of list){
    if(n.parent!==TRASH)continue;
    let to=null;try{to=nodeForPath(n.fromPath)}catch(e){}
    if(!to||!to.dir||!attached(to))to=ROOT;
    const r=await transfer([n],to,false);
    ops.push(...r.ops);
  }
  if(ops.length)commit(ops,`${ITEMS(ops.filter(o=>o.type==='restore').length)} restored`);
  else if(lastErr){toast(lastErr,false);lastErr=''}
}
function setSort(m){
  const n=here();if(!n||n.trash)return;
  if(m==='ring'){n.sort=undefined;n.spiral=false}else{n.sort=m;n.spiral=true}
  saveNodeMeta(n);
  sortAnim(act);ui();
  toast(m==='ring'?'Back to rings':`Spiral, sorted by ${{name:'name',date:'date',type:'type',size:'size'}[m]}`,false);
}

/* ---- yeniden adlandırma (F2) ---- */
function startRename(n){
  if(!act||fixed(n))return;
  const it=act.items.find(i=>i.node===n);if(!it||inTrash(n))return;
  finishRename(true);hidePeek();
  const lb=it.el.querySelector('.lb'),inp=document.createElement('input');
  inp.className='ren';inp.value=dn(n);inp.spellcheck=false;inp.setAttribute('aria-label','New name');
  lb.style.display='none';lb.after(inp);
  renaming={n,it,inp,lb};
  inp.focus();const dot=isFolder(n)||HEXT.test(n.name)?-1:n.name.lastIndexOf('.');inp.setSelectionRange(0,dot>0?dot:inp.value.length);
  inp.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();finishRename(true)}else if(e.key==='Escape'){e.preventDefault();finishRename(false)}});
  inp.addEventListener('blur',()=>finishRename(true));
}
async function finishRename(ok){
  const r=renaming;if(!r)return;renaming=null;
  const v=r.inp.value.trim();r.inp.remove();r.lb.style.display='';
  if(!ok||!v||v===dn(r.n))return;
  if(/[\\/:*?"<>|]/.test(v)){toast('A name can’t contain: \\ / : * ? " < > |',false);return}
  if(/[. ]$/.test(v)){toast('A name can’t end with a dot or space',false);return}
  const hx=!r.n.dir&&r.n.name.match(HEXT);let nv=v;if(hx&&!HEXT.test(v))nv=v+hx[0];
  const sib=r.n.parent&&r.n.parent.kids.find(k=>k!==r.n&&sameName(k.name,nv));
  if(sib){toast(`“${v}” already exists in this folder`,false);hit(r.it);return}
  const oldPath=fsPath(r.n),np=join(dirOf(oldPath),nv);
  try{await ac('move',oldPath,np)}catch(e){toast(`Couldn’t rename: ${e.message}`,false);hit(r.it);return}
  const old=dn(r.n);r.n.name=nv;r.n.mtime=Date.now();if(r.n.fsPath)r.n.fsPath=np;
  commit([{type:'ren',n:r.n,old:oldPath.slice(oldPath.lastIndexOf(SEP)+1),oldPath}],`“${old}” → “${v}”`);
}

/* ---- özellikler ---- */
function showProps(list,x,y){
  if(!list.length)return;
  const one=list.length===1?list[0]:null;let rows,calc=null;
  if(one){
    const t=one.link||one,p=fsPath(one);
    rows=[['Type',typeName(one)],['Location',inTrash(one)?'Recycle Bin':(p?dirOf(p):'—')]];
    if(t.dir&&fsPath(t)){rows.push(['Size','calculating…'],['Contains','calculating…']);calc=[fsPath(t)]}
    else if(!t.dir)rows.push(['Size',fmtSize(sizeOf(one))]);
    if(one.drive&&one.total)rows.push(['Free space',`${fmtSize(one.free)} of ${fmtSize(one.total)}`]);
    if(one.mtime)rows.push(['Modified',fmtDate(one.mtime)]);
    if(one.linkPath)rows.push(['Target',one.linkPath+(one.linkBroken?' (not found)':'')]);
    if(inTrash(one)&&one.fromPath)rows.push(['Original location',one.fromPath],['Deleted',fmtDate(one.delAt)]);
    if(one.hidden)rows.push(['Attributes','Hidden']);
  }else{
    const files=list.filter(n=>!isFolder(n)),fo=list.filter(isFolder);
    rows=[['Selected',`${files.length} files, ${fo.length} folders`],['Total size',fo.length?'calculating…':fmtSize(files.reduce((a,n)=>a+sizeOf(n),0))],['Location',fsPath(list[0])?dirOf(fsPath(list[0])):'—']];
    if(fo.length)calc=fo.map(fsPath);
  }
  PR.innerHTML=`<div class="ph"><div class="pi">${icon(one||list[0])}</div><b>${esc(one?dn(one):ITEMS(list.length))}</b><button aria-label="Close">×</button></div><dl>${rows.map(r=>`<dt>${r[0]}</dt><dd data-k="${r[0]}">${esc(r[1])}</dd>`).join('')}</dl>`;
  PR.classList.add('on');
  const w=PR.offsetWidth,h=PR.offsetHeight;
  PR.style.left=Math.max(12,Math.min(W-w-12,x-w/2))+'px';PR.style.top=Math.max(12,Math.min(H-h-12,y-h/2))+'px';
  PR.querySelector('button').onclick=hideProps;
  if(calc){
    const tok=PR.dataset.tok=String(Math.random());
    Promise.all(calc.filter(Boolean).map(p=>ac('dirStats',p).catch(()=>null))).then(rs=>{
      if(PR.dataset.tok!==tok)return;
      let size=0,files=0,dirs=0,part=false;for(const r of rs)if(r){size+=r.size;files+=r.files;dirs+=r.dirs;part=part||r.partial}
      if(!one)size+=list.filter(n=>!isFolder(n)).reduce((a,n)=>a+sizeOf(n),0);
      const set=(k,v)=>{const d=PR.querySelector(`dd[data-k="${k}"]`);if(d)d.textContent=v};
      set('Size',fmtSize(size)+(part?'+':''));set('Total size',fmtSize(size)+(part?'+':''));set('Contains',`${files} files, ${dirs} folders`);
    });
  }
}
function hideProps(){PR.classList.remove('on')}

/* ---- birlikte aç ---- */
function appsFor(n){
  const e=ext(n.name);
  if(IMG.has(e)||e==='svg')return [['with:paint','Paint'],['with:other','Choose app…']];
  return [['with:notepad','Notepad'],['with:other','Choose app…']];
}

/* Windows' own right-click menu for the selection (7-Zip, Open with, Send to, Git, …). Shift + right-click opens it directly. */
function nativeMenu(){
  const list=[...sel].filter(n=>real(n)&&fsPath(n)&&!inTrash(n)&&!n.virt);if(!list.length)return;
  ac('nativeMenu',list.map(fsPath)).catch(e=>toast(`Couldn’t open the Windows menu: ${e.message}`,false));
}
/* dragging onto another app's window (Explorer, mail, a browser…): hand the files to a real Windows drag */
function dragOut(){
  if(!drag||drag.out)return;
  const ps=drag.nodes.filter(n=>!fixed(n)&&!inTrash(n)).map(fsPath).filter(Boolean);
  if(!ps.length)return;
  drag.out=true;markTarget(null);DR.classList.remove('on','ocean');core.classList.remove('here');
  drag=null;press=null;spring=null;refreshAll();
  su.call('dragOut',ps);
}
async function mkFolder(dest,name='New folder'){
  lastErr='';const o=await rawNew(dest,name,p=>ac('mkdir',p));
  if(commit([o],`Created “${o?o.n.name:name}”`))setTimeout(()=>startRename(o.n),80);
  return o;
}
async function mkShortcut(n,dest){
  lastErr='';const t=n.link||n,o=await rawNew(dest,`${dn(n)} - Shortcut.lnk`,p=>ac('shortcut',p,n.linkPath||fsPath(t)));
  if(commit([o],o?`Created “${dn(o.n)}”`:''))setTimeout(()=>startRename(o.n),80);
  return o;
}
async function mkZip(list,dest){
  lastErr='';toast('Compressing…',false);
  const nm=list.length===1?list[0].name.replace(/\.[^.]+$/,'')+'.zip':'Archive.zip';
  const o=await rawNew(dest,nm,p=>ac('zip',list.map(fsPath),p));
  commit([o],o?`Created “${dn(o.n)}”`:'');return o;
}
async function unZip(one,dest){
  lastErr='';toast('Extracting…',false);
  const o=await rawNew(dest,one.name.replace(/\.zip$/i,''),p=>ac('unzip',fsPath(one),p));
  commit([o],o?`Extracted “${one.name}” to “${o.n.name}”`:'');return o;
}

async function doAct(a){
  const list=[...sel].filter(n=>real(n)&&attached(n)),one=list[0],dest=one&&one.parent&&!inTrash(one)?one.parent:here();
  if(a.startsWith('s:')){setSort(a.slice(2));return}
  if(a.startsWith('with:')){if(one)view(one.link||one,a.slice(5));return}
  if(a==='open'&&one)activate(one);
  if(a==='ren'&&one)startRename(one);
  if((a==='cut'||a==='copy')&&list.length){
    if(list.some(fixed)){toast('Drives and This PC can’t be moved',false);return}
    carry={nodes:list,copy:a==='copy'};sel.clear();ui();
    toast(`${ITEMS(list.length)} ${a==='copy'?'copied':'cut'} · go to a folder and click the center`,false);
  }
  if(a==='del'&&list.length){if(list.some(fixed)){toast('Drives and This PC can’t be deleted',false);return}await delNodes(list)}
  if(a==='hardDel'&&list.length){
    if(!await askConfirm(`Permanently delete <b>${ITEMS(list.length)}</b>?`,'Delete permanently',true,'They won’t go to the Recycle Bin. This can’t be undone.'))return;
    sel.clear();const ops=await seqOps(list,rawHardDel);commit(ops,`${ITEMS(ops.filter(Boolean).length)} permanently deleted`);
  }
  if(a==='purge'&&list.length){
    if(!await askConfirm(`Permanently delete <b>${ITEMS(list.length)}</b> from the Recycle Bin?`,'Delete permanently',true,'This can’t be undone.'))return;
    sel.clear();const ops=await seqOps(list,rawPurge);commit(ops,`${ITEMS(ops.filter(Boolean).length)} permanently deleted`);
  }
  if(a==='restore'&&list.length){sel.clear();await restore(list)}
  if(a==='empty'){
    const all=TRASH.kids.slice();if(!all.length)return;
    if(!await askConfirm(`Empty the Recycle Bin? (<b>${ITEMS(all.length)}</b>)`,'Empty',true,'This can’t be undone.'))return;
    const ops=await seqOps(all,rawPurge);commit(ops,`Recycle Bin emptied (${ITEMS(ops.filter(Boolean).length)})`);
  }
  if(a==='link'&&one&&writable(dest))await mkShortcut(one,dest);
  if(a==='zip'&&list.length&&writable(dest))await mkZip(list,dest);
  if(a==='unzip'&&one&&ext(one.name)==='zip'&&writable(dest))await unZip(one,dest);
  if(a==='props')showProps(list,menuXY.x,menuXY.y);
  if(a==='explorer'){if((one&&one.virt==='pc')||(!one&&here()&&here().virt==='pc')){ac('openThisPC');return}const p=one?fsPath(one):fsPath(here());if(p)ac(one&&!one.drive?'showInFolder':'open',p).catch(e=>toast(e.message,false))}
  if(a==='settings')togglePanel(true);
  if(a==='native')nativeMenu();
  if(a==='clear'){sel.clear();ui()}
  if(a==='paste')paste();
  if(a==='cancel'){carry=null;ui()}
  if(a==='mk'&&writable(here()))await mkFolder(here());
  if(a==='all'&&act){act.items.forEach(i=>{if(real(i.node))sel.add(i.node)});ui()}
  if(a==='find'){Q.classList.add('on');Q.focus()}
  if(a==='closep')closeAll();
}

/* ---- daire menü (cam). Alt seçeneği olan dilim dışa doğru alt dilimler açar ---- */
let menu=null;
function menuRows(kind){
  const rows=[];let title='';
  const list=[...sel].filter(real),one=list.length===1?list[0]:null,trash=act&&act.node.trash;
  if(kind==='sel'&&list.length){
    title=`${list.length} selected`;
    if(list.some(fixed)){if(one)rows.push(['open','Open']);rows.push(['explorer','Show in Explorer'],['props','Properties'],['clear','Cancel']);return {rows,title}}
    if(list.some(inTrash)){rows.push(['restore','Restore'],['props','Properties'],['purge','Delete forever'],['clear','Cancel']);return {rows,title}}
    if(one){
      rows.push(['open','Open']);
      const t=one.link||one;
      if(!t.dir)rows.push(['with','Open with',appsFor(t)]);
      rows.push(['ren','Rename']);
    }
    rows.push(['cut','Cut'],['copy','Copy'],['del','Delete']);
    const more=[];
    if(one)more.push(['link','Create shortcut']);
    if(one&&!one.dir&&ext(one.name)==='zip')more.push(['unzip','Extract']);else more.push(['zip','Compress (zip)']);
    more.push(['props','Properties'],['explorer','Show in Explorer']);
    if(WINOS&&list.every(n=>fsPath(n)&&!inTrash(n)))more.push(['native','More options…']);
    rows.push(['more','More',more],['clear','Cancel']);
  }else{
    title=act?act.node.name:'';
    if(trash){rows.push(['empty','Empty'],['all','Select all'],['closep','Close drop']);return {rows,title}}
    if(carry)rows.push(['paste',`Drop (${carry.nodes.length})`],['cancel','Cancel']);
    if(writable(here()))rows.push(['mk','New folder'],['sort','Sort',SORTS]);
    if(act)rows.push(['all','Select all'],['find','Search']);
    if(here())rows.push(['explorer','Show in Explorer']);
    rows.push(['settings','Settings']);
    if(openPools().length>1)rows.push(['closep','Close drop']);
  }
  return {rows,title};
}
const DANGER=['del','purge','empty','closep'];
function openMenu(x,y,kind){
  stash();hidePeek();hideProps();finishRename(true);
  const {rows,title}=menuRows(kind);
  if(!rows.length)return;
  menuXY={x,y};
  const cl=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const n=rows.length,R1=38,R2=n>6?142:132,RL=(R1+R2)/2+4,st=TAU/n;
  x=cl(x,R2+70,W-R2-70);y=cl(y,R2+70,H-R2-70);
  const di=rows.findIndex(r=>r[0]==='del'||r[0]==='purge'||r[0]==='empty'),base=di>=0?Math.PI/2-di*st:-Math.PI/2;
  const P=(r,a,o=0)=>`${(o+Math.cos(a)*r).toFixed(1)} ${(o+Math.sin(a)*r).toFixed(1)}`;
  const arc=(a0,a1,r1,r2,o=0)=>{const lg=a1-a0>Math.PI?1:0;return `M${P(r2,a0,o)} A${r2} ${r2} 0 ${lg} 1 ${P(r2,a1,o)} L${P(r1,a1,o)} A${r1} ${r1} 0 ${lg} 0 ${P(r1,a0,o)}Z`};
  const lw=Math.min(88,2*RL*Math.sin(st/2)-4);
  let wedges='',lines='',labels='',boxes='',fsvg='';const fans={};
  rows.forEach((r,i)=>{
    const c0=base+i*st,a0=c0-st/2,a1=c0+st/2,dz=DANGER.includes(r[0]);
    wedges+=`<path class="w" fill="url(#${dz?'mred':'mgl'})" d="${arc(a0,a1,R1,R2)}"/>`;
    if(n>1)lines+=`<line x1="${(Math.cos(a0)*R1).toFixed(1)}" y1="${(Math.sin(a0)*R1).toFixed(1)}" x2="${(Math.cos(a0)*R2).toFixed(1)}" y2="${(Math.sin(a0)*R2).toFixed(1)}"/>`;
    labels+=`<span class="ms${dz?' danger':''}" data-a="${r[0]}" style="width:${lw.toFixed(0)}px;left:${(Math.cos(c0)*RL).toFixed(1)}px;top:${(Math.sin(c0)*RL).toFixed(1)}px">${esc(r[1])}</span>`;
    if(r[2]){
      const subs=r[2],m=subs.length,F1=R2+8,F2=R2+76,mid=(F1+F2)/2,longest=Math.max(...subs.map(s=>s[1].length));
      const sp=Math.max(.46,(longest*7.4+18)/mid),f0=c0-m*sp/2;
      const curSort=r[0]==='sort'&&act?(act.node.spiral?'s:'+act.node.sort:'s:ring'):'';
      let gl='',lb='',sv='';
      subs.forEach((s2,j)=>{
        const b0=f0+j*sp+.012,b1=f0+(j+1)*sp-.012,am=f0+(j+.5)*sp,dd=arc(b0,b1,F1,F2);
        gl+=`<div class="fw" style="clip-path:path('${arc(b0,b1,F1,F2,220)}')"></div>`;
        sv+=`<path class="fg" d="${dd}"/><path class="fh" fill="url(#mgl2)" d="${dd}"/>`;
        lb+=`<span class="fs${s2[0]===curSort?' cur':''}" style="left:${(Math.cos(am)*mid).toFixed(1)}px;top:${(Math.sin(am)*mid).toFixed(1)}px">${esc(s2[1])}</span>`;
      });
      boxes+=`<div class="fanbox" data-f="${i}">${gl}${lb}</div>`;
      fsvg+=`<g class="fan" data-f="${i}">${sv}</g>`;
      fans[i]={f0,sp,m,F2,acts:subs.map(s=>s[0])};
    }
  });
  MN.style.left=x+'px';MN.style.top=y+'px';
  MN.innerHTML=`<div class="halo" style="left:${-R2}px;top:${-R2}px;width:${2*R2}px;height:${2*R2}px"></div><div class="ring" style="left:${-R2}px;top:${-R2}px;width:${2*R2}px;height:${2*R2}px;-webkit-mask:radial-gradient(circle,transparent 0 ${R1-1}px,#000 ${R1}px);mask:radial-gradient(circle,transparent 0 ${R1-1}px,#000 ${R1}px)"></div>${boxes}<svg viewBox="-160 -160 320 320" aria-hidden="true"><defs>
<radialGradient id="mgl" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${R2+1}"><stop offset=".27" stop-color="#fff4dc" stop-opacity=".05"/><stop offset=".7" stop-color="#ffe2a8" stop-opacity=".3"/><stop offset="1" stop-color="#ffd27a" stop-opacity=".42"/></radialGradient>
<radialGradient id="mgl2" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="220"><stop offset=".6" stop-color="#ffe2a8" stop-opacity=".12"/><stop offset="1" stop-color="#ffd27a" stop-opacity=".45"/></radialGradient>
<radialGradient id="mred" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${R2+1}"><stop offset=".27" stop-color="#ffdcdc" stop-opacity=".05"/><stop offset=".7" stop-color="#ff9a9a" stop-opacity=".28"/><stop offset="1" stop-color="#ff6b6b" stop-opacity=".42"/></radialGradient>
<radialGradient id="mdiv" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${R2}"><stop offset=".27" stop-color="#fff" stop-opacity=".05"/><stop offset=".6" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity=".05"/></radialGradient>
</defs>${wedges}${lines}${fsvg}</svg><div class="mc" style="left:${-R1}px;top:${-R1}px;width:${2*R1}px;height:${2*R1}px">${esc(title)}</div>${labels}`;
  MN.classList.remove('on');reflow(MN);MN.classList.add('on');
  $('#shield').classList.add('on');
  menu={x,y,n,R2,base,act:-1,sub:-1,fanI:-1,fans,btns:[...MN.querySelectorAll('.ms')],wedges:[...MN.querySelectorAll('path.w')]};
}
function setMenuAct(a){if(!menu)return;menu.act=a;menu.btns.forEach((b,i)=>b.classList.toggle('on',i===a));menu.wedges.forEach((w,i)=>w.classList.toggle('on',i===a))}
function openFan(i){
  if(!menu||menu.fanI===i)return;
  menu.fanI=i;menu.sub=-1;
  MN.querySelectorAll('.fanbox,.fan').forEach(e=>e.classList.toggle('on',+e.dataset.f===i));
  MN.querySelectorAll('.fs.on,.fh.on').forEach(e=>e.classList.remove('on'));
}
function setSub(j){
  if(!menu||menu.fanI<0)return;menu.sub=j;
  const box=MN.querySelector(`.fanbox[data-f="${menu.fanI}"]`),g=MN.querySelector(`.fan[data-f="${menu.fanI}"]`);
  [...box.querySelectorAll('.fs')].forEach((s,k)=>s.classList.toggle('on',k===j));
  [...g.querySelectorAll('.fh')].forEach((s,k)=>s.classList.toggle('on',k===j));
}
function menuHover(px,py){
  if(!menu)return;
  const dx=px-menu.x,dy=py-menu.y,dist=Math.hypot(dx,dy),ang=Math.atan2(dy,dx);
  let inFan=false;
  if(menu.fanI>=0){
    const fz=menu.fans[menu.fanI],rel=((ang-fz.f0)%TAU+TAU)%TAU,j=Math.floor(rel/fz.sp);
    inFan=j>=0&&j<fz.m;
    if(inFan&&dist>menu.R2+2&&dist<fz.F2+10){setMenuAct(menu.fanI);setSub(j);return}
  }
  if(menu.fanI>=0)setSub(-1);
  let a=-1;
  if(dist>26&&dist<=menu.R2+4){let g=ang-menu.base;g=(g%TAU+TAU)%TAU;a=Math.round(g/(TAU/menu.n))%menu.n}
  setMenuAct(a);
  if(a>=0&&menu.fans[a])openFan(a);else if(a>=0&&!inFan)openFan(-1);
}
function hideMenu(){MN.classList.remove('on');$('#shield').classList.remove('on');menu=null}
function runMenu(){
  if(!menu)return;
  if(menu.fanI>=0&&menu.sub>=0){const a=menu.fans[menu.fanI].acts[menu.sub];hideMenu();doAct(a);return}
  if(menu.act>=0&&menu.fans[menu.act]){openFan(menu.act);setSub(0);return}
  const b=menu.btns[menu.act],a=b&&b.dataset.a;
  hideMenu();if(a)doAct(a);
}

/* ---- arayüz ---- */
let toastT=0;
function toast(msg,canUndo){
  const t=$('#toast');t.querySelector('span').textContent=msg;
  t.querySelector('button').style.display=canUndo?'':'none';
  t.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('on'),4500);
}
$('#toast button').onclick=undo;
function ui(){needDraw=true;
  stash();
  const open=!!act,op=pools.filter(p=>p.act);
  document.body.classList.toggle('multi',op.length>1);
  core.classList.toggle('on',open);
  if(act){
    const nx=trailNext(),cut=carry&&!carry.copy?carry.nodes:[];
    act.items.forEach((it,i)=>{const cl=it.el.classList;cl.toggle('trail',it.node===nx);cl.toggle('cut',cut.includes(it.node));cl.toggle('sel',sel.has(it.node));cl.toggle('kf',i===kf)});
  }
  $('#binN').textContent=TRASH.kids.length||'';
  renderCarry();hidePeek();coreText();status();wheelUI();syncWatch();
}
function status(){
  const p=[],open=pools.filter(q=>q.act);
  if(open.length>1)p.push(`Drop ${open.indexOf(F)+1}/${open.length}`);
  const deep=srch||stack.length>1||(stack[0]&&stack[0]!==ROOT);
  if(deep&&stack.length)p.push(stack.filter(n=>!n.search).map(n=>n.name).join('/')||'Search');
  if(act&&deep)p.push(act.node.search?`${act.items.length} results`:ITEMS(act.items.length));
  if(sel.size)p.push(`${sel.size} selected`);
  if(carry)p.push(`${carry.nodes.length} ${carry.copy?'copying':'moving'}`);
  $('#status').textContent=p.join(' · ');
  $('#setBtn').classList.toggle('on',open.length>0);
}
function busy(on){document.body.classList.toggle('busy',!!on);needDraw=true}
const MC=document.createElement('canvas').getContext('2d');
/* ortadaki ad: kelimeyi bölme, uzun adlarda yazıyı küçült */
function fitCore(b){
  const words=b.textContent.split(/\s+/);let f=15;
  const w=()=>{MC.font=`600 ${f}px Outfit,sans-serif`;return Math.max(...words.map(x=>MC.measureText(x).width))};
  while(f>10.5&&w()>86)f-=.5;
  b.style.fontSize=f===15?'':f+'px';
}
function coreText(h){
  if(!act)return;
  const b=core.querySelector('b'),s=core.querySelector('span');
  if(lasso){b.textContent=`${sel.size} selected`;s.textContent=lasso.left&&sel.size?'Back to center: cut':sel.size?'Release: menu':'Sweep over items';return}
  if(drag){b.textContent=act.node.name;s.textContent=drag.ocean?'Release: new drop':act.node.search?'Drop on a folder':'Drop here';return}
  const n=h||act.node;b.textContent=dn(n);fitCore(b);
  if(h&&h.pager){s.textContent=`Page ${act.page+1} of ${act.pages}`;return}
  if(h){
    const t=h.link||h;
    s.textContent=carry&&t.dir?'Click: drop inside':act.node.search?(h.parent?h.parent.name:''):h.drive?(h.total?`${fmtSize(h.free)} free`:h.driveType||''):h.virt==='pc'?'Drives':isFolder(t)?(t._k?ITEMS(vis(t).length):(fetchKids(t),'…')):h.linkPath?'Shortcut':fmtSize(sizeOf(t));
    return;
  }
  if(n.search){s.textContent=n.kids.length?`${n.kids.length} results`:'No results';return}
  if(carry){s.textContent=`Click: paste ${ITEMS(carry.nodes.length)}`;return}
  const c=vis(n).length;
  s.textContent=n.err?'No access':c?ITEMS(c):n.trash?'Empty':'Empty folder';
}
function renderCarry(){
  document.body.classList.toggle('carrying',!!carry);
  if(!carry){CA.classList.remove('on');CA.innerHTML='';return}
  if(CA.dataset.k===String(carry.nodes.length)+carry.copy&&CA.classList.contains('on'))return;
  CA.dataset.k=String(carry.nodes.length)+carry.copy;
  CA.innerHTML=carry.nodes.slice(0,12).map(n=>`<i>${icon(n)}</i>`).join('')+`<b>${carry.nodes.length}${carry.copy?' kopya':''}</b>`;
  CA.classList.add('on');
}

/* ---- konum çarkı ---- */
function slotStyle(el,slot,gone){
  const Y={'-3':-117,'-2':-97,'-1':-75,'0':0,'1':75}[slot],Sc={'-3':.8,'-2':.9,'-1':1,'0':.7,'1':.9}[slot],
        O={'-3':.22,'-2':.45,'-1':.82,'0':0,'1':.5}[slot];
  el.style.transform=`translate(-50%,-50%) translateY(${Y}px) scale(${Sc})`;
  el.style.opacity=gone?0:O;el.style.pointerEvents=gone||slot===0?'none':'';
}
function wheelUI(){
  const want=[];
  if(act&&!srch){
    stack.slice(0,-1).reverse().slice(0,3).forEach((n,i)=>want.push([n,-(i+1)]));
    const nx=trailNext();if(nx)want.push([nx,1]);
  }
  const keep=new Set();
  for(const [n,slot] of want){
    let el=whEls.get(n);
    if(!el){el=document.createElement('button');el.className='wh';WH.appendChild(el);whEls.set(n,el);slotStyle(el,0,true);reflow(el)}
    el.textContent=(slot>0?'↓ ':'')+n.name;el._n=n;el._slot=slot;el.title=slot<0?`Back to ${n.name}`:`Into ${n.name}`;
    slotStyle(el,slot,false);keep.add(n);
  }
  for(const [n,el] of whEls)if(!keep.has(n)){whEls.delete(n);el._n=null;slotStyle(el,0,true);setTimeout(()=>el.remove(),460)}
}

/* ---- önizleme ---- */
let peekT=0;
function hidePeek(){clearTimeout(peekT);PK.classList.remove('on')}
function schedulePeek(it){
  hidePeek();
  const t=it&&(it.node.link||it.node);
  if(!t||!t.dir||renaming)return;
  peekT=setTimeout(async()=>{
    if(!act||!act.items.includes(it)||drag||lasso||menu)return;
    if(!t._k){await fetchKids(t);if(hov!==it||!act||!act.items.includes(it)||drag||lasso||menu)return}
    const ks=ordered(t);
    PK.innerHTML=ks.length?ks.slice(0,4).map(k=>`<i>${icon(k)}</i>`).join('')+(ks.length>4?`<b>+${ks.length-4}</b>`:''):'<b>Empty</b>';
    const p=wpos(it);PK.style.left=p.x+'px';PK.style.top=(p.y-32*act.fit)+'px';PK.classList.add('on');
  },670);
}

/* ---- dalgalar ---- */
const rip=[],drops=[];
const ripple=(x,y,s,R,life,delay=0)=>rip.push({x,y,s,R,life,t:performance.now()+delay});
/* the opening ring spreads about as far as the drop itself, then fades */
function splash(x,y,k){const R=Math.max(120,Math.min(430,act?(act.maxR+90)*act.fit*1.08:200));ripple(x,y,k,R,Math.max(1.3,2.8*R/430))}
function throwDrop(x0,y0,it,x1,y1,delay=0){drops.push({x0,y0,it,x1,y1,t:performance.now()+delay,dur:280})}
function hit(it){const cl=it.el.classList;cl.remove('hit');reflow(it.el);cl.add('hit')}

/* ---- dosya açma: Windows'taki varsayılan programla ---- */
async function view(n,app){
  const p=fsPath(n);if(!p)return;
  try{if(app)await ac('openWith',p,app);else await ac('open',p)}
  catch(e){toast(`Couldn’t open: ${e.message}`,false);return}
  const it=act&&act.items.find(i=>i.node===n);if(it){hit(it);const q=wpos(it);ripple(q.x,q.y,.45,60,1)}
  if(n.parent&&!inTrash(n)&&pathOf(n.parent)[0]===ROOT){trail=pathOf(n.parent);saveTrail();ui()}
}

/* ---- izleme: açık damlalardaki klasörler dışarıdan değişirse (Gezgin, indirme…) animasyonla güncellenir ---- */
let watchKey='',WATCHED=new Map(),pendT=0;
function syncWatch(){
  const nodes=new Map();
  for(const p of pools){const st=p===F?stack:p.stack;for(const n of st||[]){
    if(n.search||n.trash)continue;
    if(n===ROOT){nodes.set(lcp(DESK),n);if(PUB)nodes.set(lcp(PUB),n);continue}
    const fp=fsPath(n);if(fp)nodes.set(lcp(fp),n);
  }}
  for(const n of WATCHED.values())n._w=false;
  for(const n of nodes.values())n._w=true;
  WATCHED=nodes;
  const ps=[...nodes.keys()].map(k=>k===lcp(DESK)?DESK:k===lcp(PUB||'')?PUB:fsPath(nodes.get(k))).filter(Boolean);
  const key=ps.slice().sort().join('|');
  if(key!==watchKey){watchKey=key;su.call('watch',[...ps,'::bin'])}
}
function onFsChange(p){
  if(drag||lasso||menu||renaming||dlgOn()){clearTimeout(pendT);pendT=setTimeout(()=>onFsChange(p),600);return}
  if(p==='::bin'){fetchKids(TRASH).then(ch=>{if(!ch)$('#binN').textContent=TRASH.kids.length||''});return}
  const n=WATCHED.get(lcp(p));
  if(n&&n._k)fetchKids(n);
}
su.on('fs-changed',onFsChange);
/* a drop handed over from another monitor */
su.on('adopt',(key,x,y)=>{
  let path=null;
  if(key==='::root')path=[ROOT];else if(key==='::trash')path=[TRASH];
  else if(key==='::pc'){const pc=ROOT.kids.find(k=>k.virt==='pc');if(pc)path=[ROOT,pc]}
  else{const n=nodeForPath(key);if(n&&n.dir)path=pathOf(n)}
  if(!path)return;
  if(!act&&!openPools().length){F.cur.x=F.tgt.x=x;F.cur.y=F.tgt.y=y;setStack(path,.9,true,true)}
  else openPoolAt(x,y,path);
  F.free=true;aim(x,y);cur.x=tgt.x;cur.y=tgt.y;
});
const closeView=()=>VB.classList.remove('on');
$('#vClose').onclick=closeView;
VB.onclick=e=>{if(e.target===VB)closeView()};

/* ---- tekerlek ---- */
let acc=0,lastW=0,cool=0,clickLock=0;
const dlgOn=()=>DG.classList.contains('on');
addEventListener('wheel',e=>{
  if(e.target.closest&&e.target.closest('#panel'))return;
  e.preventDefault();
  if(VB.classList.contains('on')||lasso||menu||dlgOn())return;
  const now=performance.now(),dy=e.deltaMode?e.deltaY*40:e.deltaY;
  if(e.target.closest&&e.target.closest('#bin')){if(dy>0&&now>cool){cool=now+400;openBin()}return}
  if(now-lastW>180)acc=0;
  lastW=now;
  if(now<cool)return;
  const op=poolAt(e.clientX,e.clientY);
  if(op&&op!==F){focusPool(op);acc=0;cool=now+250;return}
  acc+=dy;
  if(Math.abs(acc)<45)return;
  const dir=Math.sign(acc);acc=0;
  if(Math.abs(dy)<45)cool=now+220;
  if(!op&&act)cool=now+450;
  clickLock=now+250;
  wheelStep(dir,e.clientX,e.clientY);
},{passive:false});

/* ---- işaretçi ---- */
let spring=null,springT=0,lastTgt=null,trailPts=[],trailEnd=0;
function dropTarget(x,y){
  const el=document.elementFromPoint(x,y);
  if(el&&el.closest&&el.closest('#bin'))return drag.nodes.some(inTrash)?null:{type:'bin',el:BIN};
  const cb=el&&el.closest&&el.closest('.wh');
  if(cb&&cb._n&&stage.contains(cb)&&!drag.nodes.includes(cb._n)&&!drag.nodes.some(n=>inside(n,cb._n)))return {type:'crumb',node:cb._n,el:cb};
  const op=poolAt(x,y);
  if(op&&op!==F){
    const it=itemAtPool(op,x,y);
    if(it&&isFolder(it.node)&&writable(it.node)&&!drag.nodes.includes(it.node))return {type:'item',node:it.node,el:it.el,pool:op};
    if(op.act&&op.act.node.trash)return drag.nodes.some(inTrash)?null:{type:'bin',el:op.core};
    if(op.act&&!op.act.node.search&&writable(op.act.node))return {type:'pool',node:op.act.node,el:op.core,pool:op};
    return null;
  }
  if(!act)return null;
  const it=itemAt(x,y),s=act.fit;
  if(it&&isFolder(it.node)&&writable(it.node)&&!drag.nodes.includes(it.node)&&Math.hypot(x-(tgt.x+it.x*s),y-(tgt.y+it.y*s))<34*s)return {type:'item',node:it.node,el:it.el};
  if(drag.nodes.length===1&&act.pages<2&&here()&&!here().trash&&drag.nodes[0].parent===act.node){const r=slotAt(x,y);if(r>=0)return {type:'slot',rank:r}}
  if(it)return null;
  if(Math.hypot(x-cur.x,y-cur.y)>(act.maxR+70)*act.fit)return drag.nodes.length===1&&isFolder(drag.nodes[0])?{type:'ocean'}:null;
  if(here())return {type:'here',node:act.node};
  return null;
}
function markTarget(t){
  if(lastTgt&&lastTgt.el)lastTgt.el.classList.remove('drop','here');
  core.classList.remove('here');
  if(t){
    if(t.type==='here'){if(!drag.nodes.some(n=>n.parent===t.node))core.classList.add('here')}
    else if(t.type==='pool')t.el.classList.add('here');
    else if(t.el)t.el.classList.add('drop');
  }
  if(drag){
    const oc=!!t&&t.type==='ocean';
    if(oc!==!!drag.ocean){
      drag.ocean=oc;DR.classList.toggle('ocean',oc);
      DR.querySelector('.lb').textContent=oc?`Yeni damla: ${drag.nodes[0].name}`:drag.label;
      if(oc)ripple(mouse.x,mouse.y,.8,160,1.6);
      coreText();
    }
  }
  lastTgt=t;
}
function endLasso(){lasso=null;trailEnd=performance.now();core.classList.remove('grab','sweep');clickLock=performance.now()+300}
let mover=null,swipe=null;
function startLasso(x,y){
  lasso={crossed:new Set(),removed:new Set(),last:null,left:false};sel.clear();ui();
  trailPts=[{x,y}];core.classList.add('sweep');coreText();
}
function inPoly(x,y,p){
  let ins=false;
  for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)ins=!ins}
  return ins;
}
function lassoUpdate(){
  const want=new Set(lasso.crossed);
  if(trailPts.length>2)for(const it of act.items){
    if(lasso.removed.has(it.node)||!real(it.node))continue;
    if(inPoly(cur.x+it.x*act.fit,cur.y+it.y*act.fit,trailPts))want.add(it.node);
  }
  for(const it of act.items){
    const had=sel.has(it.node),has=want.has(it.node);
    if(has&&!had){sel.add(it.node);it.el.classList.add('sel');throwDrop(cur.x,cur.y,it)}
    else if(!has&&had){sel.delete(it.node);it.el.classList.remove('sel');const p=wpos(it);ripple(p.x,p.y,.3,28,.6)}
  }
  coreText();status();
}
addEventListener('pointerdown',e=>{
  if(dlgOn())return;
  if(PR.classList.contains('on')&&!e.target.closest('#props'))hideProps();
  if(menu){
    e.preventDefault();e.stopPropagation();
    if(e.button!==0){hideMenu();return}
    menuHover(e.clientX,e.clientY);runMenu();clickLock=performance.now()+300;return;
  }
  if(renaming&&!e.target.closest('input.ren'))finishRename(true);
  if(e.button===0&&!e.target.closest('#panel,#setBtn,#viewer,#toast,#q,#bin,#props')){
    const p=poolAt(e.clientX,e.clientY);
    if(p&&p!==F){e.preventDefault();e.stopPropagation();focusPool(p);clickLock=performance.now()+350}
  }
},true);
addEventListener('mousedown',e=>{
  if(e.button!==1)return;
  e.preventDefault();
  const it=domHit(e.target),t=it&&(it.node.link||it.node);
  if(t&&isFolder(t)){const s=freeSpot();openPoolAt(s.x,s.y,pathOf(t))}
});
document.addEventListener('pointerdown',e=>{
  if(e.button!==0||dlgOn())return;
  const cEl=e.target.closest&&e.target.closest('.core');
  if(cEl&&cEl===core&&act){
    e.preventDefault();setAway(false);
    mover={dx:e.clientX-tgt.x,dy:e.clientY-tgt.y,x0:e.clientX,y0:e.clientY,moved:false};core.classList.add('grab');
    if(WINOS){const m0=mover;const poll=()=>{if(mover!==m0)return;ac('moverPoll').then(r=>{if(mover!==m0||!r)return;
      if(r.down===false){endMover({clientX:r.other?-1:r.x,clientY:r.other?-1:r.y,screenX:0,screenY:0});return}
      F.el.classList.toggle('leaving',!!r.other);if(!r.other&&m0.moved){aim(r.x-m0.dx,r.y-m0.dy);cur.x=tgt.x;cur.y=tgt.y;needDraw=true}
      setTimeout(poll,60)},()=>setTimeout(poll,200))};setTimeout(poll,60)}
    return;
  }
  const ui0=e.target.closest&&e.target.closest('#panel,#setBtn,#viewer,#toast,#q,#bin,#props,#menu,#dlg,.wh,input');
  if(!lasso&&!ui0&&act&&!domHit(e.target)&&inGap(e.clientX,e.clientY)&&poolAt(e.clientX,e.clientY)===F){e.preventDefault();startLasso(e.clientX,e.clientY);return}
  if(e.pointerType==='touch'&&!lasso&&!ui0&&!domHit(e.target))swipe={x:e.clientX,y:e.clientY,t:performance.now()};
  if(lasso||!stage.contains(e.target))return;
  const it=domHit(e.target);
  if(it&&real(it.node))press={it,x:e.clientX,y:e.clientY};
});
addEventListener('pointermove',e=>{
  const x=e.clientX,y=e.clientY,now=performance.now();
  mouse.x=x;mouse.y=y;mouse.in=true;
  if(dlgOn())return;
  if(menu){menuHover(x,y);return}
  if(mover){
    if(!mover.moved&&Math.hypot(x-mover.x0,y-mover.y0)>4){mover.moved=true;hidePeek()}
    if(mover.moved){F.free=true;aim(x-mover.dx,y-mover.dy);cur.x=tgt.x;cur.y=tgt.y;needDraw=true}
    return;
  }
  if(!lasso&&!drag&&!swipe)hoverFocus(x,y);
  if(lasso){
    const lp=trailPts[trailPts.length-1];
    if(Math.hypot(x-lp.x,y-lp.y)>5){trailPts.push({x,y});if(trailPts.length>500)trailPts.splice(1,1)}
    const dc=Math.hypot(x-cur.x,y-cur.y);
    if(dc>80)lasso.left=true;
    const it=itemAt(x,y);
    if(it!==lasso.last){
      if(it&&real(it.node)){
        if(sel.has(it.node)){lasso.crossed.delete(it.node);lasso.removed.add(it.node)}
        else{lasso.crossed.add(it.node);lasso.removed.delete(it.node)}
      }
      lasso.last=it;
    }
    lassoUpdate();
    if(lasso.left&&sel.size&&dc<40){
      carry={nodes:[...sel],copy:false};endLasso();sel.clear();
      ripple(cur.x,cur.y,.55,120,1.6);ui();
      toast(`${ITEMS(carry.nodes.length)} cut · go to a folder and click the center`,false);
    }
    return;
  }
  if(press&&!drag&&Math.hypot(x-press.x,y-press.y)>7){
    const n=press.it.node,nodes=sel.has(n)&&sel.size>1?[...sel]:[n];
    drag={nodes,label:nodes.length>1?ITEMS(nodes.length):dn(n),ocean:false,reordered:false};
    act.items.forEach(i=>{if(nodes.includes(i.node))i.el.classList.add('lift')});
    DR.innerHTML=`<div class="ic">${icon(n)}</div><div class="lb">${esc(drag.label)}</div>`;
    DR.classList.add('on');hidePeek();coreText();
  }
  if(!drag)return;
  if(WINOS&&now-(drag.fq||0)>110){drag.fq=now;const d0=drag;ac('foreignAt').then(f=>{if(f&&drag===d0)dragOut()},()=>{})}
  DR.style.left=x+'px';DR.style.top=y+'px';
  const t=dropTarget(x,y);markTarget(t);
  if(t&&t.type==='slot'){
    const ci=act.items.findIndex(i=>i.node===drag.nodes[0]);
    if(ci>=0&&ci!==t.rank&&now-(drag.swapT||0)>260){const tmp=act.items[ci];act.items[ci]=act.items[t.rank];act.items[t.rank]=tmp;place(act,'keep');drag.reordered=true;drag.swapT=now}
  }
  if(t&&t.type==='item'&&!t.pool){
    if(spring!==t.node){spring=t.node;springT=now}
    else if(now-springT>700){spring=null;markTarget(null);enter(t.node)}
  }else spring=null;
});
function endMover(e){
  const m=mover;mover=null;core.classList.remove('grab');F.el.classList.remove('leaving');clickLock=performance.now()+250;
  if(!m)return;
  if(e&&e.clientX<0&&!m.moved)m.moved=true;
  if(!m.moved){if(carry)paste();return}
  /* released on another monitor: the drop moves to that screen */
  if(e&&(e.clientX<0||e.clientY<0||e.clientX>=W||e.clientY>=H)&&!srch&&act&&!act.node.search){
    const n=act.node,key=n===ROOT?'::root':n===TRASH?'::trash':n.virt==='pc'?'::pc':fsPath(n);
    if(key){const P=F;su.call('handoff',key,e.screenX,e.screenY).then(ok=>{if(ok&&ok.v){const f0=F;stash();use(P);closeAll();stash();if(pools.includes(f0))use(f0)}else{withPool(P,()=>{aim(tgt.x,tgt.y)})}});return}
  }
  relax(F);ripple(cur.x,cur.y,.35,150,1.4);
}
addEventListener('pointercancel',()=>{if(mover)endMover();if(lasso){endLasso();coreText()}swipe=null;press=null});
addEventListener('pointerup',e=>{
  press=null;
  const x=e.clientX,y=e.clientY;
  if(mover){endMover(e);return}
  if(swipe){
    const sw=swipe,dx=x-sw.x,dy=y-sw.y;swipe=null;
    if(Math.abs(dy)>60&&Math.abs(dy)>Math.abs(dx)*1.4&&performance.now()-sw.t<900){clickLock=performance.now()+300;wheelStep(Math.sign(dy),sw.x,sw.y);return}
  }
  if(lasso){
    const n=sel.size;endLasso();
    if(!n){coreText();return}
    openMenu(x,y,'sel');coreText();return;
  }
  if(!drag)return;
  const t=dropTarget(x,y);markTarget(null);
  DR.classList.remove('on','ocean');core.classList.remove('here');
  const nodes=drag.nodes,re=drag.reordered;drag=null;spring=null;clickLock=performance.now()+250;
  if(t&&(t.type==='slot'||(t.type==='here'&&re))){
    act.node.orderNames=act.items.map(i=>i.node.name);act.node.sort='custom';saveNodeMeta(act.node);
    refresh();ripple(x,y,.4,90,1.2);toast('Order changed',false);return;
  }
  if(t&&t.type==='ocean'){refreshAll();openPoolAt(x,y,pathOf(nodes[0]));return}
  if(t&&t.type==='bin'){delNodes(nodes);return}
  if(t&&t.node){
    transfer(nodes,t.node,false).then(r=>{
      const nm=r.ops.filter(o=>o.type==='move').length;
      if(r.ops.length&&commit(r.ops,`${nm>1?ITEMS(nm):'“'+dn(nodes.find(n=>n.parent===t.node)||nodes[0])+'”'} → ${t.node.name}${r.skip?` · ${r.skip} skipped`:''}`)){sel.clear();ripple(x,y,.5,180,1.8)}
      else{refreshAll();if(r.skip)toast(`${ITEMS(r.skip)} skipped`,false)}
    });
    return;
  }
  refreshAll();
});

/* ---- tık, çift tık, sağ tık ---- */
document.addEventListener('click',e=>{
  if(!stage.contains(e.target)||performance.now()<clickLock||e.target.closest('input'))return;
  const it=domHit(e.target);if(!it)return;
  if(it.node.pager){clickLock=performance.now()+300;goPage(it.node.pager);return}
  const t=it.node.link||it.node;
  if(carry&&t.dir&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){const p=wpos(it);clickLock=performance.now()+300;paste(t,p);return}
  if(e.shiftKey&&anchor){
    const a=act.items.findIndex(i=>i.node===anchor),b=act.items.indexOf(it);
    if(a>=0){if(!e.ctrlKey)sel.clear();for(let k=Math.min(a,b);k<=Math.max(a,b);k++)sel.add(act.items[k].node);ui();return}
  }
  if(e.ctrlKey||e.metaKey){sel.has(it.node)?sel.delete(it.node):sel.add(it.node);anchor=it.node;ui();return}
  if(isFolder(it.node)&&S.click&&!inTrash(it.node)){clickLock=performance.now()+400;enter(it.node);return}
  sel.clear();sel.add(it.node);anchor=it.node;ui();
});
document.addEventListener('dblclick',e=>{
  if(!stage.contains(e.target)||performance.now()<clickLock||e.target.closest('input'))return;
  const it=domHit(e.target);if(!it||it.node.pager)return;
  if(inTrash(it.node)){sel.clear();sel.add(it.node);showProps([it.node],e.clientX,e.clientY);return}
  activate(it.node);
});
document.addEventListener('click',e=>{
  const b=e.target.closest&&e.target.closest('.wh');
  if(!b||!WH.contains(b)||!b._n||performance.now()<clickLock)return;
  if(b._slot<0)jumpTo(stack.length-1+b._slot);else enter(b._n);
});
BIN.addEventListener('click',()=>{if(performance.now()>=clickLock)openBin()});
addEventListener('click',e=>{
  if(e.target.closest('#panel,#setBtn,#viewer,.wheel,#toast,#q,#menu,.core,#bin,#props,#dlg')||domHit(e.target))return;
  if(performance.now()<clickLock)return;
  if(act&&poolAt(e.clientX,e.clientY)){if(sel.size){sel.clear();ui()}return}
  if(sel.size){sel.clear();ui()}
  deskDropAt(e.clientX,e.clientY);
});
addEventListener('contextmenu',e=>{
  if(e.target.closest('#panel,#viewer,#q,#menu,#dlg,#props'))return;
  e.preventDefault();
  if(e.target.closest('#bin')){openBin();return}
  const x=e.clientX,y=e.clientY;
  const it=act&&domHit(e.target);
  if(it&&it.node.pager)return;
  if(it){
    if(!sel.has(it.node)){sel.clear();sel.add(it.node);anchor=it.node;ui()}
    if(e.shiftKey&&WINOS){nativeMenu();return}
    openMenu(x,y,'sel');return;
  }
  const p=act&&poolAt(x,y);
  if(p){if(p!==F)focusPool(p);setAway(false);openMenu(x,y,'empty');return}
  /* empty desktop: a Desktop drop opens right here, with the desktop's own menu */
  if(sel.size){sel.clear();ui()}
  deskDropAt(x,y);
  if(act)openMenu(x,y,'empty');
});
document.addEventListener('mouseover',e=>{if(!stage.contains(e.target))return;const it=domHit(e.target);if(it&&it!==hov&&!drag&&!lasso){hov=it;coreText(it.node);schedulePeek(it)}});
document.addEventListener('mouseout',e=>{if(hov&&stage.contains(e.target)&&!domHit(e.relatedTarget)){hov=null;hidePeek();if(!lasso)coreText()}});
document.addEventListener('mouseleave',()=>mouse.in=false);

/* ---- klavye ---- */
function ringStep(key,inward){
  const its=act.items;
  if(kf<0||!its[kf])return 0;
  const me=its[kf],nr=Math.max(...its.map(i=>i.ring))+1;
  if(key!=='Tab'){
    const same=its.map((it,i)=>i).filter(i=>its[i].ring===me.ring),p=same.indexOf(kf);
    return same[(p+(key==='ArrowRight'?1:-1)+same.length)%same.length];
  }
  if(nr<2)return kf;
  const tr=(me.ring+(inward?-1:1)+nr)%nr;let best=kf,bd=9;
  its.forEach((it,i)=>{if(it.ring!==tr)return;let dd=Math.abs(it.ang-me.ang)%TAU;dd=Math.min(dd,TAU-dd);if(dd<bd){bd=dd;best=i}});
  return best;
}
function focusKey(){ui();coreText(act.items[kf].node);schedulePeek(act.items[kf])}
addEventListener('keydown',e=>{
  if(dlgOn()){if(e.key==='Escape'){e.preventDefault();DG.querySelector('[data-c="skip"]').click()}return}
  const inInput=e.target.tagName==='INPUT',vOn=VB.classList.contains('on'),mOn=!!menu,mod=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();
  if(e.key==='Escape'){
    if(PR.classList.contains('on'))hideProps();else if(mOn)hideMenu();else if(vOn)closeView();else if($('#panel').classList.contains('on'))togglePanel(false);
    else if(Q.classList.contains('on')){if(srch)exitSearch();else hideQ();coreText()}
    else if(sel.size){sel.clear();ui()}else if(carry){carry=null;ui()}else if(act)closeAll();
    return;
  }
  if(mOn){
    if(e.key==='Enter'){e.preventDefault();runMenu();return}
    const dir={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];
    if(dir){
      e.preventDefault();
      if(menu.fanI>=0&&menu.sub>=0){const m=menu.fans[menu.fanI].m;setSub((menu.sub+dir+m)%m)}
      else{const a=menu.act<0?0:(menu.act+dir+menu.n)%menu.n;setMenuAct(a);openFan(menu.fans[a]?a:-1)}
    }
    return;
  }
  if(vOn||inInput)return;
  if(mod){
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();cyclePool(e.key==='ArrowRight'?1:-1);return}
    const m={z:()=>undo(),x:()=>doAct('cut'),c:()=>doAct('copy'),v:()=>paste(),a:()=>doAct('all')}[k];
    if(m){e.preventDefault();m()}
    return;
  }
  const focusN=()=>sel.size===1?[...sel][0]:kf>=0&&act&&act.items[kf]?act.items[kf].node:null;
  if(e.key==='F2'){e.preventDefault();const n=focusN();if(n)startRename(n);return}
  if(e.key==='Delete'){
    if(!sel.size&&kf>=0&&act&&act.items[kf])sel.add(act.items[kf].node);
    if(sel.size)doAct([...sel].some(inTrash)?'purge':e.shiftKey?'hardDel':'del');
    return;
  }
  if(e.altKey&&e.key==='Enter'){e.preventDefault();const n=focusN();if(n)showProps([n],W/2,H/2);return}
  if(e.shiftKey&&(e.key==='ArrowUp'||e.key==='ArrowDown')){
    if(!act||!act.items.length)return;
    e.preventDefault();kf=kf<0?0:ringStep('Tab',e.key==='ArrowDown');focusKey();return;
  }
  if(e.key==='Backspace'||e.key==='ArrowUp'){e.preventDefault();up();return}
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'||e.key==='Tab'){
    if(!act||!act.items.length)return;
    e.preventDefault();kf=ringStep(e.key,e.shiftKey);
    if(e.shiftKey&&e.key!=='Tab')sel.add(act.items[kf].node);
    focusKey();return;
  }
  if(e.key==='ArrowDown'||e.key==='Enter'){
    e.preventDefault();
    if(!act){openRoot(W/2,H/2);return}
    if(kf>=0&&act.items[kf]){activate(act.items[kf].node);return}
    if(e.key==='ArrowDown'){const nx=trailNext();if(nx)enter(nx)}
    else if(sel.size===1)activate([...sel][0]);
    return;
  }
  if(e.key===' '){if(act&&kf>=0&&real(act.items[kf].node)){e.preventDefault();const n=act.items[kf].node;sel.has(n)?sel.delete(n):sel.add(n);ui()}return}
  if(e.key.length===1&&!e.altKey){e.preventDefault();Q.classList.add('on');Q.focus();Q.value+=e.key;Q.dispatchEvent(new Event('input'))}
});

/* ---- ayar paneli ---- */
const iR=$('#iR'),iS=$('#iS'),iW=$('#iW'),iC=$('#iC'),iB=$('#iB'),iZ=$('#iZ'),iT=$('#iT'),iH=$('#iH'),iO=$('#iO'),iA=$('#iA');
iO.checked=S.autoOpen;iR.value=S.radius;iS.value=S.spacing;iW.value=S.wave;iC.checked=S.click;iB.checked=S.badges;iZ.value=S.isz;iT.checked=S.thumbs;iH.checked=S.hidden;
function syncOut(){$('#oR').textContent=S.radius+' px';$('#oS').textContent=S.spacing+' px';$('#oW').textContent=Math.round(S.wave*100)+'%';$('#oZ').textContent=Math.round(S.isz*100)+'%'}
syncOut();
function relayoutAll(){for(const p of openPools())withPool(p,()=>{place(act,'keep');if(gho)place(gho,'keep');aim(tgt.x,tgt.y)})}
function rebuildAll(){for(const p of openPools())withPool(p,()=>{if(act.node.search)return;const n=build(act.node,'',true);act.el.remove();act=n;if(gho){const g=build(gho.node,'ghost',true);gho.el.remove();gho=g}});ui()}
function onSet(e){
  const th=S.thumbs,hd=S.hidden;
  S.radius=+iR.value;S.spacing=+iS.value;S.wave=+iW.value;S.click=iC.checked;S.badges=iB.checked;S.isz=+iZ.value;S.thumbs=iT.checked;S.hidden=iH.checked;S.autoOpen=iO.checked;
  document.body.classList.toggle('badges',S.badges);document.body.style.setProperty('--isz',S.isz);
  syncOut();saveS();
  if(th!==S.thumbs)rebuildAll();else if(hd!==S.hidden)refreshAll();else relayoutAll();
}
[iR,iS,iW,iC,iB,iZ,iT,iH,iO].forEach(i=>i.addEventListener('input',onSet));
/* sistem: aç/kapat, Windows ile başlat, masaüstü katmanı */
function sysUI(st){
  if(!st)return;
  iA.checked=!!st.autostart;iA.disabled=!st.packaged||!st.isWin;
  $('#sysNote').textContent=(st.isWin?'':'Not on Windows: desktop icons and Recycle Bin integration are off. ')+(st.isWin&&st.mode==='desktop'&&!st.layerOk?'Couldn’t attach to the desktop, running as a normal window. ':'')+'Turning it off brings your Windows desktop back exactly as it was. Your files are never touched. To turn it back on, click the Ripplefold icon next to the clock. · v'+st.version;
  document.body.classList.toggle('opaque',!(st.isWin&&st.mode==='desktop'));
}
su.sys('state').then(sysUI);
su.on('sys-state',sysUI);
iA.addEventListener('change',()=>su.sys('autostart',iA.checked).then(sysUI));
$('#offBtn').onclick=async()=>{
  togglePanel(false);
  if(await askConfirm('Turn off Ripplefold?','Turn off',false,'Your Windows desktop and icons come back exactly as they were. Your files are not touched. To turn it back on, click the Ripplefold icon next to the clock or open Ripplefold from the Start menu.'))su.sys('disable');
};
function togglePanel(on){$('#panel').classList.toggle('on',on);$('#setBtn').setAttribute('aria-expanded',on);if(on)hideMenu()}
$('#setBtn').onclick=()=>togglePanel(!$('#panel').classList.contains('on'));
addEventListener('resize',()=>{size();relayoutAll()});

/* ---- ajanlar için komut arayüzü ---- */
const abs=p=>resolvePath('/'+String(p||'').replace(/^\/+/,''));
const many=p=>[].concat(p).map(abs);
window.desk={
  state:()=>(stash(),{where:stack.filter(n=>!n.search).map(n=>n.name).join('/'),path:act?fsPath(act.node):null,items:act?act.items.filter(it=>real(it.node)).map((it,i)=>({no:i+1,name:it.node.name,type:typeName(it.node),selected:sel.has(it.node)})):[],carrying:carry?carry.nodes.map(pth):[],drops:pools.filter(p=>p.act).map(p=>({where:p.stack.map(n=>n.name).join('/'),focused:p===F})),bin:TRASH.kids.map(n=>n.name)}),
  ls:p=>{const n=p?abs(p):(here()||ROOT);return n&&n.dir?ordered(n).map(k=>({name:k.name,type:typeName(k),path:pth(k),fsPath:fsPath(k)})):null},
  cd:p=>{const n=abs(p);if(!n||!n.dir)return false;if(srch){srch=null;hideQ()}setStack(pathOf(n),.7,!!act);noteTrail();return pth(n)},
  open:p=>{const n=abs(p);if(!n)return false;if(n.dir)return window.desk.cd(p);if(srch){srch=null;hideQ()}setStack(pathOf(n.parent),.7,!!act);view(n);return true},
  info:p=>{const n=abs(p);return n?{name:n.name,type:typeName(n),size:fmtSize(sizeOf(n)),modified:fmtDate(n.mtime),path:pth(n),fsPath:fsPath(n),hidden:!!n.hidden}:null},
  newDrop:p=>{const n=abs(p);if(!n||!n.dir)return false;const s=freeSpot();openPoolAt(s.x,s.y,pathOf(n));return true},
  focus:i=>{const open=openPools();if(!open[i-1])return false;focusPool(open[i-1]);return true},
  sort:m=>{if(!['name','date','type','size','ring'].includes(m))return false;setSort(m);return true},
  rename:async(p,name)=>{const n=abs(p);if(!n||!name||/[\\/:*?"<>|]/.test(name)||n.parent.kids.some(k=>k!==n&&sameName(k.name,name)))return false;const oldPath=fsPath(n),np=join(dirOf(oldPath),name);try{await ac('move',oldPath,np)}catch(e){return false}const old=n.name;n.name=name;if(n.fsPath)n.fsPath=np;return commit([{type:'ren',n,old,oldPath}],`“${old}” → “${name}”`)},
  move:async(paths,to)=>{const t=abs(to),ns=many(paths);if(!t||!ns.every(Boolean))return false;const r=await transfer(ns,t,false);return r.ops.length?commit(r.ops,`${ITEMS(ns.length)} → ${t.name}`):false},
  copy:async(paths,to)=>{const t=abs(to),ns=many(paths);if(!t||!ns.every(Boolean))return false;const r=await transfer(ns,t,true);return r.ops.length?commit(r.ops,`${ITEMS(ns.length)} copied → ${t.name}`):false},
  del:async paths=>{const ns=many(paths);if(!ns.every(Boolean))return false;await delNodes(ns);return true},
  bin:()=>TRASH.kids.map(n=>({name:n.name,from:n.fromPath||null})),
  restore:async names=>{const ns=[].concat(names).map(nm=>TRASH.kids.find(k=>k.name===nm)).filter(Boolean);await restore(ns);return ns.length},
  emptyBin:()=>{doAct('empty');return true},
  mkdir:async(p,name='New folder')=>{const t=abs(p);return !!(t&&await mkFolder(t,name))},
  shortcut:async(p,to)=>{const n=abs(p),t=to?abs(to):n&&n.parent;if(!n||!t)return false;return !!await mkShortcut(n,t)},
  zip:async paths=>{const ns=many(paths);if(!ns.every(Boolean)||!ns.length)return false;return !!await mkZip(ns,ns[0].parent)},
  find:async q=>(await ac('search',String(q),!!S.hidden,500)).map(h=>'Desktop/'+h.segs.join('/')),
  undo
};

/* ---- çizim döngüsü ---- */
function drawGuides(p){
  const L=p===F?act:p.act;if(!L)return;
  const foc=p===F&&!p.away,s=L.fit*p.s,a=foc?.07:.03;
  c.lineWidth=1;c.strokeStyle=`rgba(190,235,250,${a})`;
  if(L.sp){
    c.beginPath();
    for(let th=0;th<=L.sp.th+.001;th+=.04){const r=(L.sp.r0+L.sp.k*th/TAU)*s,ang=-Math.PI/2+th,x=p.cur.x+Math.cos(ang)*r,y=p.cur.y+Math.sin(ang)*r;th?c.lineTo(x,y):c.moveTo(x,y)}
    c.stroke();
  }else for(const r of L.rings){c.beginPath();c.arc(p.cur.x,p.cur.y,r*s,0,TAU);c.stroke()}
}
let lastAmb=0;
const OPAQUE=()=>document.body.classList.contains('opaque');
let lmx=-1,lmy=-1,lastOpq=0;
function frame(now){
  requestAnimationFrame(frame);
  stash();
  let moving=false;
  for(const p of pools){
    const foc=p===F,ts=foc&&!p.away?1:.6;
    const dx=p.tgt.x-p.cur.x,dy=p.tgt.y-p.cur.y,ds=ts-p.s;
    if(Math.abs(dx)<.05&&Math.abs(dy)<.05&&Math.abs(ds)<.0005){p.cur.x=p.tgt.x;p.cur.y=p.tgt.y;p.s=ts}
    else{p.cur.x+=dx*.14;p.cur.y+=dy*.14;p.s+=ds*.14}
    /* yalnızca değiştiğinde yaz: durgunken tarayıcı hiçbir şeyi yeniden çizmez */
    const tf=`translate(${p.cur.x.toFixed(1)}px,${p.cur.y.toFixed(1)}px) scale(${p.s.toFixed(3)})`;
    if(tf!==p._tf){p._tf=tf;p.el.style.transform=tf;moving=true}
  }
  const t=now/1000,any=pools.some(p=>p.act),fx=act?cur.x:mouse.x,fy=act?cur.y:mouse.y;
  const opq=OPAQUE(),glow=!any&&!srch&&mouse.in,mm=mouse.x!==lmx||mouse.y!==lmy;lmx=mouse.x;lmy=mouse.y;
  if(glow&&now-lastAmb>4200){lastAmb=now;ripple(mouse.x,mouse.y,.4,170,3.2)}
  const dirty=needDraw||moving||rip.length||drops.length||trailPts.length>1||lasso||(drag&&drag.ocean)||carry||(glow&&mm)||(opq&&now-lastOpq>120);
  if(!dirty)return;
  needDraw=false;if(opq)lastOpq=now;
  c.setTransform(DPR,0,0,DPR,0,0);
  if(opq){
    const g=c.createRadialGradient(fx,fy,0,fx,fy,Math.max(W,H)*.9);
    g.addColorStop(0,'#105063');g.addColorStop(.45,'#0a2f3f');g.addColorStop(1,'#03121a');
    c.fillStyle=g;c.fillRect(0,0,W,H);
  }else{
    /* şeffaf: Windows duvar kâğıdı arkada görünür; çok hafif bir su tonu + okunurluk için damla çevresinde koyulaşma */
    c.clearRect(0,0,W,H);
    c.fillStyle='rgba(4,24,34,.06)';c.fillRect(0,0,W,H);
    if(act&&!F.away){const r=(act.maxR+120)*act.fit*F.s,g=c.createRadialGradient(cur.x,cur.y,0,cur.x,cur.y,r);
      g.addColorStop(0,'rgba(3,22,32,.42)');g.addColorStop(.7,'rgba(3,22,32,.26)');g.addColorStop(1,'rgba(3,22,32,0)');
      c.fillStyle=g;c.fillRect(cur.x-r,cur.y-r,r*2,r*2)}
  }
  for(const p of pools)if((p!==F||p.away)&&p.act){
    const r=poolR(p)*1.1,lg=c.createRadialGradient(p.cur.x,p.cur.y,0,p.cur.x,p.cur.y,r);
    lg.addColorStop(0,'rgba(40,120,140,.22)');lg.addColorStop(1,'rgba(40,120,140,0)');
    c.fillStyle=lg;c.fillRect(p.cur.x-r,p.cur.y-r,r*2,r*2);
  }
  if(opq)for(let i=0;i<5;i++){
    const bx=W*(.5+.38*Math.sin(t*.07*(i+1)+i*2)),by=H*(.5+.35*Math.cos(t*.05*(i+2)+i)),br=Math.max(W,H)*(.18+.05*i);
    const bg=c.createRadialGradient(bx,by,0,bx,by,br);
    bg.addColorStop(0,'rgba(120,220,240,.05)');bg.addColorStop(1,'rgba(120,220,240,0)');
    c.fillStyle=bg;c.fillRect(bx-br,by-br,br*2,br*2);
  }
  for(const p of pools)drawGuides(p);
  if(lasso&&trailPts.length>2){
    c.beginPath();c.moveTo(trailPts[0].x,trailPts[0].y);
    for(const p of trailPts)c.lineTo(p.x,p.y);
    c.closePath();c.fillStyle='rgba(150,225,250,.07)';c.fill();
    const lp=trailPts[trailPts.length-1];
    c.setLineDash([4,7]);c.beginPath();c.moveTo(lp.x,lp.y);c.lineTo(trailPts[0].x,trailPts[0].y);
    c.strokeStyle='rgba(200,240,255,.18)';c.lineWidth=1;c.stroke();c.setLineDash([]);
  }
  if(trailPts.length>1){
    const fade=lasso?1:Math.max(0,1-(now-trailEnd)/450);
    if(fade<=0)trailPts=[];
    else{
      c.lineCap='round';c.lineJoin='round';c.beginPath();c.moveTo(trailPts[0].x,trailPts[0].y);
      for(const p of trailPts)c.lineTo(p.x,p.y);
      c.strokeStyle=`rgba(2,18,28,${.3*fade})`;c.lineWidth=9;c.stroke();
      c.strokeStyle=`rgba(200,240,255,${.2*fade})`;c.lineWidth=3;c.stroke();
    }
  }
  if(drag&&drag.ocean){
    const pr=1+.08*Math.sin(t*4),rr=58*pr;
    const og=c.createRadialGradient(mouse.x,mouse.y,0,mouse.x,mouse.y,rr*1.6);
    og.addColorStop(0,'rgba(150,230,255,.16)');og.addColorStop(.6,'rgba(150,230,255,.07)');og.addColorStop(1,'rgba(150,230,255,0)');
    c.fillStyle=og;c.beginPath();c.arc(mouse.x,mouse.y,rr*1.6,0,TAU);c.fill();
    c.setLineDash([3,6]);c.strokeStyle='rgba(200,242,255,.35)';c.lineWidth=1.2;c.beginPath();c.arc(mouse.x,mouse.y,rr,0,TAU);c.stroke();c.setLineDash([]);
    if(act){c.strokeStyle='rgba(200,242,255,.12)';c.lineWidth=1;c.beginPath();c.arc(cur.x,cur.y,(act.maxR+70)*act.fit,0,TAU);c.stroke()}
  }
  const k=RM?.4*S.wave:S.wave;
  for(let i=rip.length-1;i>=0;i--){
    const r=rip[i],p=(now-r.t)/1000/r.life;
    if(p>=1){rip.splice(i,1);continue}
    if(p<0)continue;
    const rad=6+r.R*(1-Math.pow(1-p,3)),w=Math.min(9+18*p,4+r.R*.12),a=r.s*k*Math.pow(1-p,1.4);
    if(a<.004)continue;
    const gr=c.createRadialGradient(r.x,r.y,Math.max(0,rad-w),r.x,r.y,rad+w);
    gr.addColorStop(0,'rgba(2,18,28,0)');
    gr.addColorStop(.38,`rgba(2,18,28,${(a*.32).toFixed(3)})`);
    gr.addColorStop(.6,`rgba(200,242,255,${(a*.2).toFixed(3)})`);
    gr.addColorStop(.7,`rgba(255,255,255,${(a*.16).toFixed(3)})`);
    gr.addColorStop(1,'rgba(200,242,255,0)');
    c.fillStyle=gr;const b=rad+w;c.fillRect(r.x-b,r.y-b,b*2,b*2);
  }
  for(let i=drops.length-1;i>=0;i--){
    const dp=drops[i],p=(now-dp.t)/dp.dur;
    if(p<0)continue;
    let tx=dp.x1,ty=dp.y1;
    if(dp.it){if(!act||!act.items.includes(dp.it)){drops.splice(i,1);continue}const q=wpos(dp.it);tx=q.x;ty=q.y-2}
    if(p>=1){ripple(tx,ty,.55,38,.9);if(dp.it)hit(dp.it);drops.splice(i,1);continue}
    const e1=1-(1-p)**2,q0=Math.max(0,p-.22),e0=1-(1-q0)**2;
    const x=dp.x0+(tx-dp.x0)*e1,y=dp.y0+(ty-dp.y0)*e1,bx=dp.x0+(tx-dp.x0)*e0,by=dp.y0+(ty-dp.y0)*e0;
    const lg=c.createLinearGradient(bx,by,x,y);
    lg.addColorStop(0,'rgba(200,240,255,0)');lg.addColorStop(1,'rgba(220,246,255,.45)');
    c.strokeStyle=lg;c.lineWidth=3;c.lineCap='round';c.beginPath();c.moveTo(bx,by);c.lineTo(x,y);c.stroke();
    const dg=c.createRadialGradient(x,y,0,x,y,7);
    dg.addColorStop(0,'rgba(245,253,255,.95)');dg.addColorStop(1,'rgba(200,240,255,0)');
    c.fillStyle=dg;c.beginPath();c.arc(x,y,7,0,TAU);c.fill();
  }
  if(glow){
    const rr=16;
    const dg=c.createRadialGradient(mouse.x,mouse.y,0,mouse.x,mouse.y,rr);
    dg.addColorStop(0,'rgba(220,250,255,.55)');dg.addColorStop(1,'rgba(220,250,255,0)');
    c.fillStyle=dg;c.beginPath();c.arc(mouse.x,mouse.y,rr,0,TAU);c.fill();
  }
  if(carry){
    cpos.x+=(mouse.x-cpos.x)*.25;cpos.y+=(mouse.y-cpos.y)*.25;
    CA.style.transform=`translate(${cpos.x.toFixed(1)}px,${cpos.y.toFixed(1)}px)`;
    const is=CA.querySelectorAll('i'),m=is.length,r=26+Math.min(m,12)*2.2,base=RM?0:t*.7;
    is.forEach((el,j)=>{const a=base+j*TAU/m;el.style.transform=`translate(${(Math.cos(a)*r).toFixed(1)}px,${(Math.sin(a)*r).toFixed(1)}px)`});
  }else{cpos.x=mouse.x;cpos.y=mouse.y}
}
requestAnimationFrame(frame);
ui();
const PRIMARY=new URLSearchParams(location.search).get('primary')!=='0';
if(S.autoOpen&&PRIMARY)setTimeout(()=>{if(!act&&!openPools().length)openRoot(W/2,H/2)},350);
}

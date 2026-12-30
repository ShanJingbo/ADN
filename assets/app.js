'use strict';
const $=id=>document.getElementById(id), all=(q,root=document)=>Array.from(root.querySelectorAll(q));
const escapeText=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const icons={
  translate:'<path d="M2 5h12M8 2v3m4 0c-1 5-5 10-10 12m2-9c1 3 3 5 6 7m2 6 5-13 5 13m-8-5h6"/>',
  copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V3H4v13h1"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.9"/><path d="m16 16 5 5"/>',
  graph:'<circle cx="12" cy="5" r="2.8"/><circle cx="5" cy="18" r="2.8"/><circle cx="19" cy="18" r="2.8"/><path d="M10.6 7.5l-4.2 8m11.2 0-4.2-8M8 18h8"/>',
  book:'<path d="M12 6c-2-2-7-2-10-1v14c3-1 8-1 10 1 2-2 7-2 10-1V5c-3-1-8-1-10 1v14"/>',
  panel:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  down:'<path d="m6 9 6 6 6-6"/>', up:'<path d="m6 15 6-6 6 6"/>',right:'<path d="m9 6 6 6-6 6"/>',
  fit:'<path d="M3 5v14M21 5v14M6 12h12M9 9l-3 3 3 3m6-6 3 3-3 3"/>',
  external:'<path d="M10 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-5M14 3h7v7m0-7L10 14"/>',
  check:'<path d="m4 12 5 5L20 6"/>',minus:'<path d="M5 12h14"/>',plus:'<path d="M5 12h14M12 5v14"/>',
  x:'<path d="m6 6 12 12M6 18 18 6"/>',help:'<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 4.6 2.5c-1.2.7-1.6 1-1.6 2M12 17h.01"/>',
  pdf:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 12h8m-8 4h6"/>',
  marker:'<path d="m16 3 5 5-9 9-5-5zM8 13l-4 4 3 3 4-4M3 21h16"/>',
  back:'<path d="M21 12H4m7-7-7 7 7 7"/>'
};
function icon(k){return '<i aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">'+icons[k]+'</svg></i>'}
all('[data-ico]').forEach(e=>e.outerHTML=icon(e.dataset.ico));
const platform=navigator.userAgentData?.platform||navigator.platform;
const mac=/^mac/i.test(platform);
const keys=mac
  ? {search:'⌘ K',ask:'⌘ Return',enter:'Return',back:'⇧ Return',prev:'fn ↑',next:'fn ↓',hit:'⌘ G',lastHit:'⇧ ⌘ G'}
  : {search:'Ctrl K',ask:'Ctrl + Enter',enter:'Enter',back:'Shift Enter',prev:'Page Up',next:'Page Down',hit:'F3',lastHit:'Shift F3'};
all('kbd[data-key]').forEach(el=>el.textContent=keys[el.dataset.key]);
$('launchHint').textContent=mac?'双击「启动速查.command」即可打开。':platform.startsWith('Win')?'双击「启动速查.bat」即可打开。':'';
const toolKeys={prev:'prev',bookPrev:'prev',next:'next',bookNext:'next',hitNext:'hit',hitPrev:'lastHit'};
for(const [id,key] of Object.entries(toolKeys))$(id).title+='  '+keys[key];
const {docs,pages}=COURSE,{topics,chapters,hw,boxes,cross}=GUIDE;
const {byId,linkMap,pieces,pin,norm}=Finder;
const label={A:'作业',L:'课件',S:'总结',R:'参考答案'};
const short=ref=>{const p=pages[ref],d=docs[p.doc];return label[d.kind]+' '+d.num+' · '+p.n+' 页'};
const titleOf=ref=>escapeText(docs[pages[ref].doc].name+' · 第 '+pages[ref].n+' 页');
const two=i=>String(i).padStart(2,'0');
const state={tab:'search',query:'',kind:'*',exact:false,doc:'',page:1,mode:'auto',scale:1,marked:true,compare:false,topic:null,graph:'soc',study:0};
const view=$('scroll'),stack=$('paperStack'),query=$('query');
let current,results=[],hitsByRef=new Map(),matches=[],cursor=-1,summaryId='',timer,scanFrame=0,focusEpoch=0;
// Keep one lightweight reading position for each top-level document filter.
// The current search result remains global, while the last PDF and page are
// restored only when the same query context is revisited.
const viewMemory=Object.create(null);
function scrollRatio(){
  if(!state.doc||!stack.childElementCount)return 0;
  const sheet=stack.children[state.page-1];
  if(!sheet)return 0;
  const range=Math.max(1,sheet.offsetHeight-view.clientHeight);
  return Math.max(0,Math.min(1,(view.scrollTop-sheet.offsetTop)/range));
}
function rememberView(kind=state.kind){
  if(!state.doc||!docs[state.doc])return;
  if(kind!=='*'&&docs[state.doc].kind!==kind)return;
  const saved={
    doc:state.doc,
    page:state.page,
    ratio:scrollRatio(),
    query:state.query,
    exact:state.exact,
    topic:state.topic
  };
  viewMemory[kind]=saved;
  if(kind==='*'&&docs[state.doc].kind!=='*')viewMemory[docs[state.doc].kind]={...saved};
}
function rememberedView(kind=state.kind){
  const saved=viewMemory[kind];
  if(!saved||!docs[saved.doc])return null;
  if(kind!=='*'&&docs[saved.doc].kind!==kind)return null;
  if(saved.query!==state.query||saved.exact!==state.exact||saved.topic!==state.topic)return null;
  return {...saved,page:Math.max(1,Math.min(docs[saved.doc].count,Number(saved.page)||1))};
}
function restoreScroll(saved){
  if(!saved||!state.doc)return;
  const sheet=stack.children[state.page-1];
  if(!sheet)return;
  const range=Math.max(0,sheet.offsetHeight-view.clientHeight);
  if(!range)return;
  const top=sheet.offsetTop+range*Math.max(0,Math.min(1,saved.ratio||0));
  view.scrollTop=Math.max(0,Math.min(view.scrollHeight-view.clientHeight,top));
}
const count=Object.keys(pages).length;
$('stat').textContent=Object.keys(docs).length+' 份 PDF · '+count+' 页';
const makeRef=()=>state.doc+'.'+state.page;
function snippet(hit){
  if(hit.why==='译文'){
    const term=state.query,line=hit.line;
    const start=line.indexOf(term);
    return '<em>译文</em>'+escapeText(line.slice(Math.max(0,start-14),start))+'<mark>'+escapeText(term)+'</mark>'+escapeText(line.slice(start+term.length,start+term.length+36));
  }
  const p=pages[hit.ref],r=hit.ranges[0],part=r&&pieces(p,r)[0];
  if(!part){
    const row=p.l.find(x=>/[一-龥]{3}|[A-Za-z]{4}/.test(x[0])&&!/^(课后作业|知识点总结)$/.test(x[0]));
    return escapeText((row?.[0]||'浏览原页').slice(0,80));
  }
  const str=Array.from(p.l[part.line][0]),a=part.first,b=part.last;
  const prev=p.l[part.line-1]?.[0].trim()||'',next=p.l[part.line+1]?.[0].trim()||'';
  const before=(str.length<14&&/[一-龥]{3}|[a-zA-Z]{6}/.test(prev)&&prev.length<28?prev+'  ':'')+str.slice(0,a).join('');
  const after=str.slice(b).join('')+((str.length<30&&/[一-龥]{3}|[a-zA-Z]{5}/.test(next)&&next.length<50)?' '+next:'');
  let body=(before.length>18?'…':'')+escapeText(before.slice(-18))+'<mark>'+escapeText(str.slice(a,b).join(''))+'</mark>'+escapeText(after.slice(0,42))+(after.length>42?'…':'');
  if(hit.why==='关联'&&['soc','socvvo'].includes(hit.t?.id)){
    if(hit.ref==='L7.18')body='支路潮流约束 · <mark>Second-Order Conic</mark>';
    if(hit.ref==='L7.19')body='紧凑矩阵式 · <mark>Power Flow Constraints</mark>';
    if(['L6.36','L11.42'].includes(hit.ref))body='等式与锥约束对照 · <mark>SOCP relaxation</mark>';
    if(hit.ref==='A6.3')body='二阶锥推导 · <mark>将等号放宽为不等号</mark>';
  }
  const why=part.ocr?'图中文字':hit.why==='原文'?'':hit.why;
  return (why?'<em>'+why+'</em>':'')+body;
}
function hitHTML(hit,i){
  return '<button class="hit" data-ref="'+hit.ref+'" data-idx="'+i+'" title="'+titleOf(hit.ref)+'"><span class="pageTag">第 '+pages[hit.ref].n+' 页</span><span class="snip">'+snippet(hit)+'</span></button>';
}
function quick(){
  return '<div class="quick">'+['潮流松弛','前推回代','ADMM','列约束生成法','机会约束','拉普拉斯矩阵'].map(v=>'<button data-quick="'+v+'">'+v+'</button>').join('')+'</div>';
}
function renderList(){
  const library=!norm(state.query);
  $('count').textContent=library?'本地文件（'+current.groups.length+'）':current.groups.length+' 份文件，'+current.total+' 页';
  $('fold').hidden=library||!current.total;
  $('fold').textContent='全部收起';
  let html='',offset=0;
  for(const group of current.groups){
    const d=docs[group.doc];
    html+='<div class="group"><button class="groupHead" data-doc="'+group.doc+'" data-kind="'+d.kind+'" title="'+escapeText(d.name)+'">'+icon('pdf')+'<span>'+escapeText(d.name)+'</span><small>'+(library?d.count+' 页':group.items.length)+'</small>'+icon(library?'right':'down')+'</button>';
    if(!library){
      html+='<div class="rows">'+group.items.map((h,i)=>hitHTML(h,offset+i)).join('');
      if(group.items.length>2)html+='<button class="more" data-n="'+(group.items.length-2)+'">展开其余 '+(group.items.length-2)+' 页</button>';
      html+='</div>';
    }
    html+='</div>';offset+=group.items.length;
  }
  if(!current.groups.length){
    html='<div class="empty"><strong>没有找到匹配页</strong>'+(state.exact||state.kind!=='*'?'<button class="minor" id="resetFilter">恢复全部资料与关联检索</button>':'试试更短的词、英文缩写或作业题号。')+quick()+'</div>';
  }
  $('results').innerHTML=html;$('results').scrollTop=0;
}
function outlineFor(ref,topic){
  let p=pages[ref];
  if(!p?.doc.startsWith('L')){
    const linked=topic?.refs.find(r=>pages[r].doc==='L'+topic.ch);
    if(linked)p=pages[linked];
  }
  if(p?.doc.startsWith('L'))return OUTLINE.find(e=>e.c===docs[p.doc].num&&p.n>=e.start&&p.n<=e.end);
  const ch=topic?.ch||hw.indexOf(docs[p?.doc]?.num)+1;
  return OUTLINE.find(e=>e.c===ch)||OUTLINE[0];
}
function summary(t){
  summaryId=t?.id||'';
  const ref=makeRef(),info=outlineFor(ref,t);
  const button=$('summaryText');
  button.dataset.note=info.i;
  button.querySelector('span').textContent='复习提纲　'+(info.c?'第 '+info.i+' 页':'目录');
  button.title=info.title;
  $('jumpGraph').hidden=!t;
  $('jumpGraph').querySelector('span').textContent=t?'知识图谱　'+t.title:'';
}
let questionData=null,requestNumber=0,loadingQuestion=false;
const ask=$('ask'),suggestions=$('suggestions');
function questionButton(){
  ask.textContent=loadingQuestion?'取消':questionData?'查词':'搜题';
  ask.title=loadingQuestion?'取消本次搜题':questionData?'返回普通关键词检索':'按题意查找知识点和原页  '+keys.ask;
  ask.setAttribute('aria-label',ask.title);
  ask.setAttribute('aria-busy',String(loadingQuestion));
}
function notice(text=''){
  suggestions.hidden=!text;
  suggestions.textContent=text;
}
function cancelQuestion(){
  requestNumber++;loadingQuestion=false;questionData=null;
  notice();questionButton();query.removeAttribute('title');
}
function displayQuestion(topicId){
  current=QuestionSearch.results(questionData,state.kind,topicId);
  state.topic=current.main?.id||null;
  const list=current.candidates;
  query.title=state.query;query.scrollLeft=0;
  suggestions.hidden=false;suggestions.scrollTop=0;
  suggestions.innerHTML='<div class="suggestHead">'+(list.length?'相关知识点':'未找到相近知识点')+
    (current.clipped?' · 长题已截取首尾':'')+
    (list.length?'<button id="brief" aria-expanded="false">查看要点</button>':'')+'</div>'+
    list.map((t,i)=>'<button class="suggest" data-concept="'+t.id+'" aria-pressed="'+(t===current.main)+'"><span>'+(i+1)+'</span>'+escapeText(t.title)+'</button>').join('')+
    (current.main?'<div id="briefText" hidden>'+escapeText(current.main.answer)+'</div>':'');
  questionButton();displayResults();
}
suggestions.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.concept)displayQuestion(b.dataset.concept);
  else if(b.id==='brief'){
    const t=$('briefText');t.hidden=!t.hidden;
    b.textContent=t.hidden?'查看要点':'收起要点';b.setAttribute('aria-expanded',String(!t.hidden));
  }
};
async function findQuestion(){
  const raw=query.value.trim();
  if(!norm(raw)){query.focus();notice('输入或粘贴题目，再点「搜题」或按 '+keys.ask+'。');return}
  if(loadingQuestion)return;
  if(questionData?.raw===raw){displayQuestion();return}
  clearTimeout(timer);changeFilter(state.kind,false);
  const ticket=++requestNumber;
  loadingQuestion=true;questionButton();notice('正在本机检索题目…');
  try{
    const data=await QuestionSearch.run(raw);
    if(ticket!==requestNumber||query.value.trim()!==raw)return;
    questionData=data;loadingQuestion=false;state.query=raw;displayQuestion();
  }catch(e){
    if(ticket!==requestNumber)return;
    console.warn('Local question search:',e);
    search();notice('搜题未能加载，已切回查词。请确认 assets/model 文件完整，并使用新版 Safari、Chrome 或 Edge。');
  }
}
ask.onclick=()=>{if(loadingQuestion||questionData)search();else findQuestion()};
questionButton();
function search(value=query.value,focusRef=null,topic=null){
  clearTimeout(timer);cancelQuestion();
  state.query=value.trim();state.topic=topic;
  if(query.value!==value)query.value=value;
  current=Finder.search(state.query,state.kind,state.exact,topic);
  displayResults(focusRef);
}
function displayResults(focusRef=null){
  results=current.groups.flatMap(g=>g.items);
  hitsByRef=new Map(results.map(h=>[h.ref,h]));
  renderList();

  const saved=!focusRef?rememberedView(state.kind):null;
  let ref=focusRef||(saved?saved.doc+'.'+saved.page:null)||results[0]?.ref;
  if(!ref)ref=!state.doc||!norm(state.query)&&state.kind!=='*'&&!state.doc.startsWith(state.kind)?(current.groups[0]?.doc||'L1')+'.1':makeRef();
  if(state.doc)resetPaper();
  choose(ref,false);
  if(saved&&ref===saved.doc+'.'+saved.page)restoreScroll(saved);
}
function activeItem(reveal=false){
  const ref=makeRef();
  all('.hit.active,.groupHead.active').forEach(b=>b.classList.remove('active'));
  const b=document.querySelector('.hit[data-ref="'+ref+'"]')||(!state.query&&document.querySelector('.groupHead[data-doc="'+state.doc+'"]'));
  if(!b)return;
  b.classList.add('active');
  if(reveal){
    b.closest('.group').classList.remove('closed');
    if(b.classList.contains('hit')&&b.offsetHeight===0)b.closest('.rows')?.querySelector('.more')?.click();
    b.scrollIntoView({block:'nearest'});
  }
}
function choose(ref,reveal=true){
  const p=pages[ref];if(!p)return;
  const hit=hitsByRef.get(ref);
  if(hit?.why==='译文')state.compare=true;
  if(p.doc!==state.doc)loadDoc(p.doc);
  const idx=matches.findIndex(m=>m.ref===ref);
  if(idx>=0)cursor=idx;else cursor=-1;
  
  if(hit&&!state.marked)$('mark').click();
  go(p.n,idx,reveal);
}
function changeFilter(kind=state.kind,exact=state.exact){
  if(kind!==state.kind||exact!==state.exact)rememberView(state.kind);
  state.kind=kind;state.exact=exact;
  all('[data-kind].on').forEach(e=>e.classList.remove('on'));
  document.querySelector('.filters [data-kind="'+kind+'"]').classList.add('on');
  $('exact').setAttribute('aria-pressed',String(exact));
}
$('results').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.ref)choose(b.dataset.ref);
  else if(b.dataset.quick){changeFilter('*',false);search(b.dataset.quick)}
  else if(b.dataset.doc){
    if(!norm(state.query))choose(b.dataset.doc+'.1');else b.closest('.group').classList.toggle('closed');
  }else if(b.classList.contains('more')){
    const expanded=b.parentNode.classList.toggle('expanded');
    b.textContent=expanded?'收起其余结果':'展开其余 '+b.dataset.n+' 页';
  }else if(b.id==='resetFilter'){changeFilter('*',false);search()}
};
$('fold').onclick=()=>{
  const closed=$('fold').textContent==='全部收起';
  all('.group').forEach(g=>g.classList.toggle('closed',closed));
  $('fold').textContent=closed?'全部展开':'全部收起';
};
document.querySelector('.filters').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.id==='exact')changeFilter(state.kind,!state.exact);else changeFilter(b.dataset.kind);
  if(questionData&&!state.exact)displayQuestion(state.topic);else search();
};
$('clear').onclick=()=>{changeFilter('*',false);search('');query.focus()};
function delaySearch(){cancelQuestion();clearTimeout(timer);timer=setTimeout(()=>search(),95)}
query.oncompositionstart=()=>{clearTimeout(timer);cancelQuestion()};
query.oninput=e=>{if(!e.isComposing)delaySearch()};
query.oncompositionend=delaySearch;
query.onfocus=()=>query.select();
// Safari can report isComposing=false for the keystroke committing Chinese text.
const composing=e=>e.isComposing||e.keyCode===229;
query.onkeydown=e=>{
  if(composing(e)||e.key!=='Enter')return;
  e.preventDefault();
  if(e.ctrlKey||e.metaKey){findQuestion();return}
  if(loadingQuestion)return;
  if(query.value.trim()!==state.query){search();return}
  if(!results.length)return;
  const i=results.findIndex(x=>x.ref===makeRef());
  choose(results[(i+(e.shiftKey?-1:1)+results.length)%results.length].ref);
};

$('jumpGraph').onclick=()=>tab('graph',summaryId);


// Keep page positions fixed while the browser decodes nearby previews.
const ctx=document.createElement('canvas').getContext('2d');
const lineFont='Arial,"PingFang SC","Microsoft YaHei",sans-serif';
const observer=new IntersectionObserver(entries=>{
  for(const e of entries){
    if(!e.target.isConnected)continue;
    if(e.isIntersecting)paint(e.target);
    else if(+e.target.dataset.n!==state.page)e.target.replaceChildren();
  }
},{root:view,rootMargin:'850px 500px'});
function resetPaper(){
  observer.disconnect();stack.replaceChildren();state.doc='';matches=[];cursor=-1;
}
function loadDoc(doc){
  resetPaper();state.doc=doc;
  const d=docs[doc];$('filename').textContent=d.name;$('filename').title=d.name;
  $('pageTotal').textContent='/ '+d.count;
  for(let n=1;n<=d.count;n++){
    const ref=doc+'.'+n,sheet=document.createElement('div');
    sheet.className='paper';sheet.dataset.ref=ref;sheet.dataset.n=n;
    sheet.setAttribute('aria-label','第 '+n+' 页');
    const hit=hitsByRef.get(ref);
    if(hit){
      for(const range of hit.ranges){
        const rects=pieces(pages[ref],range);
        if(rects.length)matches.push({ref,rects});
      }
      if(boxes[ref]&&['soc','socvvo'].includes(hit.t?.id)&&!state.exact){
        for(const [x,y,w,h] of boxes[ref])matches.push({ref,rects:[{x,y,w,h}]});
      }
    }
    stack.append(sheet);observer.observe(sheet);
  }
  layout(false);
}
function paint(sheet){
  if(!sheet||sheet.childElementCount)return;
  const ref=sheet.dataset.ref,p=pages[ref],img=new Image();
  img.alt=docs[p.doc].name+' 第 '+p.n+' 页';img.draggable=false;
  img.onerror=()=>sheet.classList.add('error');
  img.src='assets/pages/'+p.doc+'_'+p.n+'.webp';
  sheet.append(img);
  const fragment=document.createDocumentFragment(),W=parseFloat(sheet.style.width),H=parseFloat(sheet.style.height);
  for(const [text,y1,y2,xx] of p.l){
    const span=document.createElement('span'),size=(y2-y1)*H/1e4;
    if(size<=0)continue;
    span.className='line';span.textContent=text;
    ctx.font=size+'px '+lineFont;
    const scale=(xx.at(-1)-xx[0])*W/1e4/Math.max(1,ctx.measureText(text).width);
    span.style.cssText='left:'+xx[0]/100+'%;top:'+y1/100+'%;font-size:'+size+'px;font-family:'+lineFont+';transform:scaleX('+scale+')';
    fragment.append(span);
  }
  matches.forEach((m,i)=>{
    if(m.ref!==ref)return;
    for(const r of m.rects){
      const rect=document.createElement('div');rect.className='glow'+(i===cursor?' current':'');
      rect.dataset.hit=i;rect.style.cssText='left:'+r.x*100+'%;top:'+r.y*100+'%;width:'+r.w*100+'%;height:'+r.h*100+'%';
      fragment.append(rect);
    }
  });
  sheet.append(fragment);
}
// In Split View several pages can fit at once. Let even the last page
// scroll to the top and keep the reading position inside the target page.
function padLastPage(viewport,sheets){
  const space=viewport.clientHeight-sheets.lastElementChild.offsetHeight-18;
  sheets.style.paddingBottom=Math.max(64,space)+'px';
}
function visiblePage(viewport,sheets,ratio){
  const y=viewport.scrollTop+Math.min(viewport.clientHeight*ratio,sheets.firstElementChild.offsetHeight/2);
  let page=0;
  for(const sheet of sheets.children){
    if(sheet.offsetTop>y)break;
    page++;
  }
  return Math.max(1,page);
}
function layout(keep=true){
  if(state.tab!=='search'||!stack.childElementCount)return;
  const sel=stack.children[state.page-1];
  const pct=sel?(view.scrollTop-sel.offsetTop)/Math.max(sel.offsetHeight,1):0;
  const W=Math.max(220,view.clientWidth-49),H=Math.max(200,view.clientHeight-37);
  for(const sheet of stack.children){
    const p=pages[sheet.dataset.ref],base=state.mode==='width'?W:state.mode==='page'?Math.min(W,H/p.r):(p.r>1?Math.min(W,860):Math.min(W,H/p.r));
    const w=Math.round(base*state.scale);
    if(parseFloat(sheet.style.width)!==w){
      sheet.style.width=w+'px';sheet.style.height=Math.round(w*p.r)+'px';
      if(sheet.childElementCount){sheet.replaceChildren();paint(sheet)}
    }
  }
  padLastPage(view,stack);
  $('scale').textContent=Math.round(state.scale*100)+'%';
  $('less').disabled=state.scale<=.55;$('more').disabled=state.scale>=3;
  $('fit').title=state.mode==='width'?'适合整页':'适合宽度';
  if(keep&&sel){
    view.scrollTop=sel.offsetTop+pct*sel.offsetHeight;
    view.scrollLeft=Math.max(0,(view.scrollWidth-view.clientWidth)/2);
  }
}
function updateMatches(){
  $('hitTools').hidden=!matches.length;
  $('hits').textContent=(cursor===-1?'–':cursor+1)+' / '+matches.length+' 处';
  for(const el of all('.glow.current',stack))el.classList.remove('current');
  for(const el of all('.glow[data-hit="'+cursor+'"]',stack))el.classList.add('current');
}
// Keep the slide image as the source of truth for formulae and diagrams.
const translation=$('translation'),translatedText=$('translatedText'),translateButton=$('translate');
let copyTimer;
function renderTranslation(){
  const lecture=docs[state.doc].kind==='L',show=lecture&&state.compare;
  translateButton.hidden=!lecture;
  translateButton.setAttribute('aria-pressed',String(show));
  const wasVisible=!translation.hidden;
  if(wasVisible!==show){
    translation.hidden=!show;
    $('reading').classList.toggle('comparing',show);
    layout(false);
  }
  if(!show)return;
  const ref=makeRef(),lines=window.SLIDE_ZH?.[ref],hit=hitsByRef.get(ref);
  let term='';
  if(hit&&state.marked&&!state.exact){
    term=lines?.some(line=>line.includes(state.query))?state.query:hit.t?.title||'';
  }
  if(translatedText.dataset.ref===ref&&translatedText.dataset.term===term)return;
  translatedText.dataset.ref=ref;
  translatedText.dataset.term=term;
  const label=lines?.length===1?'标题或术语':'中文译文';
  $('translatedPage').textContent=label+' · 第 '+state.page+' 页';
  $('copyText').hidden=!lines;
  clearTimeout(copyTimer);
  $('copyText').querySelector('span').textContent='复制译文';
  translatedText.replaceChildren();
  if(!lines){
    translatedText.textContent=window.SLIDE_ZH?'本页没有单独的译文，请直接查看原页。':'译文文件未加载，请检查 assets/translations.js。';
    return;
  }
  lines.forEach((line,i)=>{
    const el=document.createElement(i?'p':'h2');
    if(term&&line.includes(term)){
      line.split(term).forEach((part,k)=>{
        if(k){const mark=document.createElement('mark');mark.textContent=term;el.append(mark)}
        el.append(part);
      });
    }else el.textContent=line;
    translatedText.append(el);
  });
  translatedText.scrollTop=0;
  if(hit?.why==='译文')translatedText.querySelector('mark')?.scrollIntoView({block:'nearest'});
}
translateButton.onclick=()=>{
  state.compare=!state.compare;
  go(state.page,cursor);
};
$('closeTranslation').onclick=()=>{translateButton.click();translateButton.focus()};
$('copyText').onclick=async()=>{
  const ref=makeRef(),text=window.SLIDE_ZH[ref].join('\n\n'),label=$('copyText').querySelector('span');
  let message='已复制';
  try{await navigator.clipboard.writeText(text)}
  catch{
    if(ref!==makeRef())return;
    const range=document.createRange(),selection=getSelection();
    range.selectNodeContents(translatedText);
    selection.removeAllRanges();selection.addRange(range);
    if(document.execCommand('copy'))selection.removeAllRanges();
    else message=mac?'请按 ⌘ C':'请按 Ctrl C';
  }
  if(ref!==makeRef())return;
  label.textContent=message;
  clearTimeout(copyTimer);copyTimer=setTimeout(()=>label.textContent='复制译文',2000);
};
function updatePage(n,reveal=false){
  state.page=n;renderTranslation();
  if(document.activeElement!==$('num'))$('num').value=n;
  $('prev').disabled=n<=1;$('next').disabled=n>=docs[state.doc].count;
  $('original').href='资料/'+docs[state.doc].path+'#page='+n;
  if(matches[cursor]?.ref!==makeRef())cursor=matches.findIndex(m=>m.ref===makeRef());
  summary(hitsByRef.get(makeRef())?.t||current.main);activeItem(reveal);updateMatches();
}
function go(n,idx=-1,reveal=false){
  n=Math.max(1,Math.min(docs[state.doc].count,n));
  if(!Number.isFinite(n))return;
  const sheet=stack.children[n-1];
  const pos=idx>=0?matches[idx]?.rects[0]:null;
  cursor=idx;updatePage(n,reveal);paint(sheet);
  const h=sheet.offsetHeight,w=sheet.offsetWidth;
  const target=pos?Math.max(0,Math.min(h-view.clientHeight+36,(pos.y+pos.h/2)*h-view.clientHeight*.42)):0;
  view.scrollTop=sheet.offsetTop-18+target;
  view.scrollLeft=Math.max(0,(w-view.clientWidth>0&&pos?sheet.offsetLeft+(pos.x+pos.w/2)*w:view.scrollWidth/2)-view.clientWidth/2);
  const seq=++focusEpoch;
  requestAnimationFrame(()=>{if(seq===focusEpoch)scanVisible()});
}
function scanVisible(){
  if(state.tab!=='search'||!state.doc)return;
  const n=visiblePage(view,stack,.38);
  if(n!==state.page)updatePage(n);
}
view.onscroll=()=>{cancelAnimationFrame(scanFrame);scanFrame=requestAnimationFrame(scanVisible)};
function zoom(dir){
  state.scale=Math.max(.55,Math.min(3,Math.round((state.scale+.15*dir)*100)/100));layout();
  if(cursor!==-1)go(state.page,cursor);
}
function nextMark(dir){
  if(!matches.length)return;
  if(!state.marked)$('mark').click();
  if(cursor<0){
    cursor=dir===1?matches.findIndex(m=>pages[m.ref].n>=state.page):matches.findLastIndex(m=>pages[m.ref].n<=state.page);
    if(cursor===-1)cursor=dir===1?0:matches.length-1;
  }else cursor=(cursor+dir+matches.length)%matches.length;
  go(pages[matches[cursor].ref].n,cursor,true);
}
$('hitPrev').onclick=()=>nextMark(-1);$('hitNext').onclick=()=>nextMark(1);
$('mark').onclick=()=>{state.marked=!state.marked;stack.classList.toggle('unmarked',!state.marked);$('mark').classList.toggle('off',!state.marked);renderTranslation()};
$('less').onclick=()=>zoom(-1);$('more').onclick=()=>zoom(1);
$('scale').onclick=()=>{state.mode='auto';state.scale=1;layout();go(state.page,cursor)};
$('fit').onclick=()=>{state.mode=state.mode==='width'?'page':'width';state.scale=1;layout();go(state.page,cursor)};
$('prev').onclick=()=>go(state.page-1);$('next').onclick=()=>go(state.page+1);
$('num').onfocus=()=>$('num').select();
$('num').onblur=()=>{$('num').value=state.page};
$('num').onkeydown=e=>{
  if(e.key==='Enter'){
    const n=parseInt($('num').value,10);$('num').blur();
    if(n>0)go(n);
  }
};
$('hideSide').onclick=()=>{$('sidebar').hidden=!$('sidebar').hidden;document.body.classList.toggle('narrow', $('sidebar').hidden);layout()};
new ResizeObserver(()=>layout()).observe(view);
view.addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();zoom(e.deltaY>0?-1:1)},{passive:false});

const links=(t,refs=t.refs)=>'<div class="links">'+refs.map(ref=>'<button data-source="'+ref+'" data-for="'+t.id+'" title="'+titleOf(ref)+'">'+short(ref)+'</button>').join('')+'</div>';
const assignment=t=>t.q?'作业 '+hw[t.ch-1]+' · 第 '+t.q+' 题':'课件补充';
function topicList(){
  const q=norm($('mapQuery').value),sel=state.graph;
  const items=q?Finder.rankTopics(q).filter(a=>a.score>=34||a.t.body.includes(q)).map(a=>a.t):topics;
  const row=t=>'<button class="topicBtn '+(t.id===sel?'active':'')+'" data-node="'+t.id+'"><span class="name">'+escapeText(t.title)+'</span><small>'+linkMap[t.id].length+'</small>'+icon('right')+'</button>';
  $('graphCount').textContent=q?'匹配 '+items.length+' 个知识点':topics.length+' 个知识点 · '+GUIDE.edges.length+' 条关系';
  $('nodes').innerHTML=q?items.map(row).join('')||'<div class="empty">试试中文名或英文缩写。</div>':chapters.map(([title],i)=>'<div class="chapterGroup"><button class="chapterBtn" data-section="'+i+'"><b>'+two(i+1)+'</b><span class="name">'+title+'</span>'+icon('down')+'</button><div class="chapterNodes">'+items.filter(t=>t.ch===i+1).map(row).join('')+'</div></div>').join('');
}
const history=[];
function graph(id,record=true){
  if(record&&id!==state.graph)history.push(state.graph);
  state.graph=id;const t=byId[id],near=linkMap[id],rows=Math.ceil(near.length/2);
  const H=Math.max(264,rows*86+18);
  let lines='',buttons='';
  near.forEach(([to,desc],index)=>{
    const side=index%2,left=side===0,num=left?rows:Math.floor(near.length/2);
    const y=50+((Math.floor(index/2)+.5)-num/2)*86/H*100;
    const x=left?15:85;
    lines+='<path d="M50 50 C '+(left?30:70)+' 50 '+(left?39:61)+' '+y+' '+x+' '+y+'"/>';
    buttons+='<button class="branch" data-node="'+to.id+'" style="left:'+x+'%;top:'+y+'%"><small>'+desc+' · '+two(to.ch)+'</small><b>'+escapeText(to.title)+'</b></button>';
  });
  $('map').innerHTML='<div class="read"><div class="graphTop"><button id="graphBack" class="icon" title="返回上一个知识点" '+(!history.length?'disabled':'')+'>'+icon('back')+'</button><span>课件 '+two(t.ch)+'　'+chapters[t.ch-1][0]+'</span><button class="solid" data-see="'+id+'">'+icon('search')+'查看检索结果</button></div><h1>'+escapeText(t.title)+'</h1><p class="concept">'+escapeText(t.answer)+'</p><div class="network" style="height:'+H+'px"><svg viewBox="0 0 100 100" preserveAspectRatio="none">'+lines+'</svg><div class="centerNode"><small>'+near.length+' 个关联知识点</small>'+escapeText(t.title)+'</div>'+buttons+'</div><div class="label">原页定位<span>'+assignment(t)+'</span></div>'+links(t)+'<div class="foot"><button data-note="'+outlineFor(null,t).i+'">查看对应考点 '+icon('right')+'</button><span>点击相邻知识点继续查看</span></div></div>';
  $('map').scrollTop=0;
  if(!document.querySelector('#nodes [data-node="'+id+'"]')){$('mapQuery').value='';topicList()}
  all('#nodes .active').forEach(e=>e.classList.remove('active'));
  const active=document.querySelector('#nodes [data-node="'+id+'"]');
  if(active){active.classList.add('active');active.closest('.chapterGroup')?.classList.remove('closed');active.scrollIntoView({block:'center'})}
  $('graphBack').onclick=()=>{if(history.length)graph(history.pop(),false)};
}
$('mapQuery').oninput=topicList;
$('mapQuery').onkeydown=e=>{if(!composing(e)&&e.key==='Enter')$('nodes').querySelector('[data-node]')?.click()};
$('mapClear').onclick=()=>{$('mapQuery').value='';topicList();$('mapQuery').focus()};
const bookView=$('bookScroll'),bookStack=$('bookStack');
let bookZoom=1,fitBook=false,bookFrame=0;
for(const p of OUTLINE){
  p.str='';p.lines=[];
  for(const [i,line] of p.l.entries()){
    const str=norm(line[0]);if(!str)continue;
    p.lines.push({i,start:p.str.length,end:p.str.length+str.length,str});
    p.str+=str;
  }
}
let noteTerm='';
function outlineList(){
  const term=norm($('outlineQuery').value);
  if(noteTerm!==term){
    noteTerm=term;
    for(const p of OUTLINE){
      const sheet=bookStack.children[p.i-1];
      all('.glow',sheet).forEach(mark=>mark.remove());
      p.hits=term?Finder.positions(p,term):[];
      for(const range of p.hits)for(const r of pieces(p,range)){
        const el=document.createElement('div');el.className='glow';
        el.style.cssText='left:'+r.x*100+'%;top:'+r.y*100+'%;width:'+r.w*100+'%;height:'+r.h*100+'%';
        sheet.append(el);
      }
    }
  }
  const list=OUTLINE.filter(x=>!term||x.hits?.length);
  $('outlineCount').textContent=term?'匹配 '+list.length+' 页':'提纲目录';
  $('toc').innerHTML=list.map(p=>'<button class="tocBtn" data-note="'+p.i+'" data-study="'+p.c+'"><span>'+two(p.i)+'</span><div>'+escapeText(p.title)+'<small>'+(p.c?'课件 '+two(p.c)+'　原页 '+p.start+'–'+p.end:'13 份课件　跨章索引')+(term?'　'+p.hits.length+' 处':'')+'</small></div></button>').join('')||'<div class="empty">提纲中未找到该词，可在“搜索”里查全部原文。</div>';
  if(term) $('toc').scrollTop=0;
  highlightTOC(false);
}
function highlightTOC(reveal){
  for(const item of all('.tocBtn',$('toc'))){
    item.classList.toggle('active',Number(item.dataset.note)===state.study);
    if(reveal&&item.classList.contains('active'))item.scrollIntoView({block:'nearest'});
  }
}
function prepareBook(){
  if(bookStack.childElementCount)return;
  for(const p of OUTLINE){
    const sheet=document.createElement('div'),img=new Image();
    sheet.className='paper';sheet.dataset.book=p.i;
    img.alt=p.title;img.loading='lazy';img.src='assets/outline/'+p.i+'.webp';img.draggable=false;
    sheet.append(img);
    for(const [x,y,x2,y2,dest] of p.anchors){
      const b=document.createElement('button');
      b.className='jump';
      if(typeof dest==='string'){
        b.dataset.slide=dest;b.title='打开'+short(dest);
      }else{
        b.dataset.note=dest;b.title=OUTLINE[dest-1].title;
      }
      b.setAttribute('aria-label',b.title);
      b.style.cssText='left:'+x/5.95+'%;top:'+y/8.42+'%;width:'+(x2-x)/5.95+'%;height:'+(y2-y)/8.42+'%';
      sheet.append(b);
    }
    bookStack.append(sheet);
  }
}
function arrangeBook(keep=true){
  if(state.tab!=='study'||!bookStack.childElementCount)return;
  const sheet=bookStack.children[Math.max(0,state.study-1)];
  const pct=(bookView.scrollTop-sheet.offsetTop)/Math.max(1,sheet.offsetHeight);
  const avail=Math.max(200,bookView.clientWidth-49);
  const w=Math.round((fitBook?Math.min(avail,(bookView.clientHeight-37)*595/842):Math.min(avail,860))*bookZoom);
  bookStack.style.setProperty('--book',w+'px');
  padLastPage(bookView,bookStack);
  $('bookScale').textContent=Math.round(bookZoom*100)+'%';
  $('bookLess').disabled=bookZoom<=.6;$('bookMore').disabled=bookZoom>=2.5;
  if(keep)bookView.scrollTop=sheet.offsetTop+sheet.offsetHeight*pct;
  bookView.scrollLeft=Math.max(0,(bookView.scrollWidth-bookView.clientWidth)/2);
}
function bookPage(n){
  state.study=n;
  const p=OUTLINE[n-1];
  if(document.activeElement!==$('bookNum'))$('bookNum').value=n;
  $('bookPrev').disabled=n===1;$('bookNext').disabled=n===OUTLINE.length;
  $('bookOriginal').href='主动配电网复习提纲.pdf#page='+n;
  $('bookInfo').innerHTML=p.c?'<button data-slide="L'+p.c+'.'+p.start+'">'+icon('pdf')+'课件 '+p.c+'　原页 '+p.start+'–'+p.end+'</button>'+
    (hw[p.c-1]?'<button data-slide="A'+hw[p.c-1]+'.1">'+icon('pdf')+'作业 '+hw[p.c-1]+'</button>':'')+'<button data-note="1">返回目录</button>':'点击目录中的篇名或课件页码跳转';
  highlightTOC(true);
}
function study(n){
  n=Math.max(1,Math.min(OUTLINE.length,n||1));
  prepareBook();outlineList();arrangeBook(false);bookPage(n);
  const sheet=bookStack.children[n-1],first=sheet.querySelector('.glow');
  const offset=first?Math.max(0,Math.min(sheet.offsetHeight-bookView.clientHeight+36,first.offsetTop-bookView.clientHeight*.28)):0;
  bookView.scrollTop=sheet.offsetTop-18+offset;
}
function flip(d){study(state.study+d)}
function resizeBook(d){bookZoom=Math.max(.6,Math.min(2.5,Math.round(100*bookZoom+15*d)/100));arrangeBook()}
$('bookPrev').onclick=()=>flip(-1);$('bookNext').onclick=()=>flip(1);
$('bookMore').onclick=()=>resizeBook(1);$('bookLess').onclick=()=>resizeBook(-1);
$('bookFit').onclick=()=>{fitBook=!fitBook;bookZoom=1;study(state.study)};
$('bookScale').onclick=()=>{fitBook=false;bookZoom=1;study(state.study)};
$('bookNum').onfocus=()=>$('bookNum').select();
$('bookNum').onblur=()=>{$('bookNum').value=state.study};
$('bookNum').onkeydown=e=>{if(e.key==='Enter'){const n=parseInt(e.target.value,10);e.target.blur();if(n>0)study(n)}};
$('outlineQuery').oninput=outlineList;
$('outlineQuery').onkeydown=e=>{if(!composing(e)&&e.key==='Enter')$('toc').querySelector('button')?.click()};
$('outlineClear').onclick=()=>{$('outlineQuery').value='';outlineList();$('outlineQuery').focus()};
$('outlineHome').onclick=()=>{$('outlineQuery').value='';study(1)};
$('study').addEventListener('click',e=>{
  const b=e.target.closest('[data-slide]');if(!b)return;
  const ref=b.dataset.slide;
  if(!pages[ref])return;
  tab('search');
  if(hitsByRef.has(ref)){choose(ref,true);return}
  changeFilter('*',false);search('',ref);activeItem(true);
});
bookView.addEventListener('scroll',()=>{
  cancelAnimationFrame(bookFrame);
  bookFrame=requestAnimationFrame(()=>{
    if(state.tab!=='study')return;
    const n=visiblePage(bookView,bookStack,.35);
    if(n!==state.study)bookPage(n);
  });
});
new ResizeObserver(()=>arrangeBook()).observe(bookView);
bookView.addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();resizeBook(e.deltaY>0?-1:1)},{passive:false});

function tab(name,id){
  clearTimeout(timer);
  if(loadingQuestion)search();
  if(state.tab==='search'&&name!=='search')rememberView();
  state.tab=name;
  for(const [key,a,b] of [['search','sidebar','viewer'],['graph','mapMenu','map'],['study','studyMenu','study']]){
    $(a).hidden=$(b).hidden=name!==key;
    document.querySelector('[data-tab="'+key+'"]').classList.toggle('chosen',name===key);
  }
  document.body.classList.remove('narrow');
  if(name==='graph'){topicList();graph(id||state.graph)}
  if(name==='study')study(id==null?state.study||1:Number(id));
  if(name==='search'){layout(false);if(state.doc)go(state.page,cursor,true)}
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  const d=b.dataset;
  if(d.tab)tab(d.tab,d.tab==='graph'&&state.tab==='search'?summaryId:null);
  if(d.node){if(state.tab==='graph')graph(d.node);else tab('graph',d.node)}
  if(d.section!=null)b.parentNode.classList.toggle('closed');
  if(d.note!=null){if(state.tab!=='study')$('outlineQuery').value='';tab('study',+d.note)}
  if(d.source||d.see){
    let t=byId[d.for||d.see];
    if(d.source&&!t.refs.includes(d.source))t=topics.find(a=>a.refs.includes(d.source))||t;
    tab('search');changeFilter('*',false);search(t.title,d.source,t.id);activeItem(true);
  }
});
$('help').onclick=()=>$('helpBox').showModal();
$('closeHelp').onclick=()=>$('helpBox').close();
document.addEventListener('keydown',e=>{
  if(composing(e)||$('helpBox').open)return;
  const input=e.target.tagName==='INPUT';
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'&&state.tab!=='search'){
    e.preventDefault();
    const field=state.tab==='study'?$('outlineQuery'):$('mapQuery');
    field.focus();field.select();return;
  }
  if((e.ctrlKey||e.metaKey)&&['k','f'].includes(e.key.toLowerCase())||!input&&e.key==='/'){
    e.preventDefault();if(state.tab!=='search'||$('sidebar').hidden)tab('search');
    query.focus();query.select();return;
  }
  if(e.key==='Escape'){
    if(state.tab!=='search')tab('search');else if(!translation.hidden)translateButton.click();else if($('sidebar').hidden)$('hideSide').click();else $('clear').click();
    return;
  }
  const canFlip=(!input||e.key.startsWith('Page'))&&!e.metaKey&&!e.ctrlKey&&!e.altKey;
  if(state.tab==='study'&&canFlip){
    if(['PageDown','ArrowRight'].includes(e.key)){e.preventDefault();flip(1)}
    if(['PageUp','ArrowLeft'].includes(e.key)){e.preventDefault();flip(-1)}
  }
  if(state.tab!=='search')return;
  if(e.key==='F3'||(mac&&e.metaKey&&e.key.toLowerCase()==='g'&&matches.length)){
    e.preventDefault();nextMark(e.shiftKey?-1:1);return;
  }
  if(canFlip){
    if(e.key==='PageUp'||e.key==='ArrowLeft'){e.preventDefault();go(state.page-1)}
    if(e.key==='PageDown'||e.key==='ArrowRight'){e.preventDefault();go(state.page+1)}
  }
});
search('','L1.1');query.focus();


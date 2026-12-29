'use strict';
const Finder=(()=>{
  const {docs,pages}=COURSE, {topics,edges,hw}=GUIDE;
  const byId=Object.fromEntries(topics.map(t=>[t.id,t]));
  const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[^a-z0-9一-龥α-ω]/g,'');
  const linkMap={};
  for(const t of topics){
    t.terms=[...new Set([t.title,...t.aliases].map(norm))].filter(x=>x.length>=2);
    t.body=norm(t.answer);
    linkMap[t.id]=[];
  }
  for(const [a,label,b] of edges){
    linkMap[a].push([byId[b],label]);linkMap[b].push([byId[a],label]);
  }
  const refs=Object.keys(pages);
  const cmp=(a,b)=>docs[a].num-docs[b].num||a.localeCompare(b);
  const keys=Object.keys(docs).sort(cmp);
  for(const [ref,p] of Object.entries(pages)){
    p.ref=ref;[p.doc,p.n]=ref.split('.');p.n=+p.n;p.str='';p.lines=[];
    for (const [i,line] of p.l.entries()){
      const str=norm(line[0]);
      if(!str)continue;
      p.lines.push({i,start:p.str.length,end:p.str.length+str.length,str});p.str+=str;
    }
  }
  function section(p,x){return p.lines.find(l=>l.start<=x && x<l.end)}
  // Short acronyms have to be whole tokens (e.g. DR in a slide about demand response).
  function positions(p,q,max=200){
    if(!q)return [];
    const hits=[];let a=0,word=/^[a-z]{1,5}$/.test(q)||q==='n1';
    while(hits.length<max&&(a=p.str.indexOf(q,a))>=0){
      const end=a+q.length,l=section(p,a);
      if(word && l){
        if(!l.words){
          const words=new Set();
          for(const m of p.l[l.i][0].normalize('NFKC').toLowerCase().matchAll(/[a-z]+/g))words.add(m[0]);
          l.words=words;
        }
        if(!l.words.has(q)&&l.str!==q&&!p.l[l.i][0].toLowerCase().match(new RegExp('\\b'+[...q].join('[\\s-]*')+'\\b'))&&!(q==='bigm'&&/big\s*m/i.test(p.l[l.i][0]))&&!(q==='n1'&&/n\s*[-–−]?\s*1\b/i.test(p.l[l.i][0]))){a=end;continue}
      }
      if(!l||end<=l.end||p.lines.some(o=>o.start===l.end&&Math.abs(p.l[o.i][1]-p.l[l.i][1])<1300))
        hits.push([a,end]);
      a=end;
    }
    return hits;
  }
  function pieces(p,range){
    const [a,b]=range,res=[];
    for(const l of p.lines){
      if(l.end<=a)continue;if(l.start>=b)break;
      const [text,y,y2,x,ocr]=p.l[l.i];
      if(!l.map){
        l.map=[];let j=0;
        for(const c of text){for(const _ of norm(c))l.map.push(j);j++}
      }
      const first=l.map[Math.max(0,a-l.start)],last=l.map[Math.min(l.str.length,b-l.start)-1]+1;
      if(first==null||!last)continue;
      const x1=x[first],x2=x[last];
      res.push({line:l.i,first,last,x:x1/1e4,y:y/1e4,w:Math.max(5,x2-x1)/1e4,h:(y2-y)/1e4,ocr:!!ocr});
    }
    return res;
  }
  const noise=/请问|简述|试述|请说明|说明|什么是|是什么|为什么|怎么|怎样|如何|一下|哪些|到底|作用|之间|区别|联系|和|与|的|以及|有关|相比|哪个|关于|比较|分别|有何|如何|怎样|如何理解|主要|基本|简要|原理|计算方法|步骤|公式|含义|在哪|位置|求解过程|有什么|请|做法|多少|为啥|可以|举例|写出|分析/g;
  function grams(q){
    const g=[];for(let i=0;i<q.length-1;i++)g.push(q.slice(i,i+2));return [...new Set(g)];
  }
  function close(a,b){
    if(a.length<3||b.length<3||Math.abs(a.length-b.length)>1)return false;
    if(a.length>b.length)[a,b]=[b,a];
    let i=0;while(i<a.length&&a[i]===b[i])i++;
    return a.slice(i+(a.length===b.length?1:0))===b.slice(i+1)||
      (a.length===b.length&&a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2));
  }
  function semantic(s){
    const weights={};
    for(let i=0;i<s.length;i++){
      for(let n=Math.min(12,s.length-i);n>=2;n--){
        const w=s.slice(i,i+n),ls=SIMILAR[w];if(!Array.isArray(ls))continue;
        for(const [id,sim] of ls)if(sim>=48){
          weights[id]=(weights[id]||0)+(sim-40)*Math.min(n,5)*.064;
        }
        i+=n-1;break;
      }
    }
    return weights;
  }
  function rankTopics(q){
    if(!q)return [];
    const clean=q.replace(noise,'')||q, gs=grams(clean), sem=semantic(clean);
    let related='';
    if(/松[弛驰]|二阶锥|socp/.test(q)&&/精确|紧性|准确|一定|可行解/.test(q))related='recover';
    if(/上界|下界|上下界/.test(q)&&/主问题|子问题/.test(q))related=/gbd|割|bender/.test(q)?'cuts':/复电|恢复|rrom/.test(q)?'restore':'ccg';
    if(/备用/.test(q)&&/风|光|新能源|出力|不够|不足|误差|调度/.test(q))related='dispatch';
    if(/原始残差/.test(q)&&/对偶|远大|调整/.test(q))related='residual';
    if(/松[弛驰]|二阶锥|socp/.test(q)&&/鲁棒/.test(q))related='soc';
    if(/网损/.test(q)&&/复电量/.test(q))related='ccg';
    return topics.map(t=>{
      let score=0;
      for(const w of t.terms){
        if(w===q){score=110;break}
        if(w===clean){score=Math.max(104,score);continue}
        if((clean.includes(w)||q.includes(w))&&(w.length>=3||!/[a-z]/.test(w)||q.startsWith(w))){
          score=Math.max(score,69+20*w.length/Math.max(w.length,clean.length)+Math.min(9,w.length));
        }else if(w.includes(clean)&&clean.length>=2){
          score=Math.max(score,(clean.length===2?38:54)+22*clean.length/w.length);
        }else if(clean.length<22&&close(clean,w))score=Math.max(score,79);
        else if(gs.length>1){
          const cnt=gs.filter(g=>w.includes(g)).length;
          if(cnt>=2)score=Math.max(score,70*2*cnt/(gs.length+w.length-1));
        }
      }
      if(score<92)score+=Math.min(9,sem[t.id]||0);
      if(gs.length>1&&score<75){
        const hit=gs.filter(g=>t.body.includes(g)).length;
        if(hit>=2)score=Math.max(score,56*hit/gs.length+Math.min(8,sem[t.id]||0));
      }
      if(t.id===related)score=114;
      return {t,score};
    }).sort((a,b)=>b.score-a.score);
  }
  function number(s){
    if(!s)return 0;if(+s)return +s;
    const d='零一二三四五六七八九十';
    return s.startsWith('十')?10+Math.max(d.indexOf(s[1]),0):d.indexOf(s);
  }
  // Verified first lines of the 45 questions in the answer PDFs (page, row).
  const questionRows={
    A1:[[1,1],[1,9],[1,13],[1,17],[1,25],[1,31]],
    A2:[[1,0],[1,10],[1,20],[1,30],[2,9],[2,16]],
    A3:[[1,0],[1,8],[1,17],[2,9],[3,4]],
    A4:[[1,1],[1,15],[2,12],[4,0]],
    A6:[[1,3],[1,14],[2,0],[2,16],[3,21]],
    A7:[[1,2],[1,11],[2,5],[3,12]],
    A8:[[1,2],[1,14],[2,0],[3,0]],
    A9:[[1,2]],A11:[[1,2],[1,17],[2,0]],
    A12:[[1,2],[1,13],[2,0]],A13:[[1,2],[1,17],[2,1],[2,11]]
  };
  function questionStart(doc,n){
    const row=questionRows[doc]?.[n-1];
    if(!row)return null;
    const ref=doc+'.'+row[0],l=pages[ref].lines.find(l=>l.i===row[1]);
    return l?{ref,lo:l.start,hi:l.end}:null;
  }
  function request(raw){
    const str=raw.replace(/\s+/g,'');
    const m=str.match(/^(作业|课件|ppt|第|总结|解答)(?:第)?([一二三四五六七八九十\d]+)(次作业|章作业|章|次|讲|作业)?(?:第?([一二三四五六七八九十\d]+)(?:题|问|页)?)?$/i);
    if(!m)return null;
    const index=number(m[2]), n=number(m[4]),lecture=/^(课件|ppt)$/i.test(m[1])||m[3]==='讲',summary=m[1]==='总结';
    const doc=(lecture?'L':summary?'S':'A')+index;
    if(!docs[doc])return null;
    if(n&&!lecture&&!summary&&!str.endsWith('页')){
      const ts=topics.filter(t=>hw[t.ch-1]===index&&t.q&&t.q.replace(/[a-z]/g,'').split('–').includes(String(n)));
      const start=questionStart(doc,n);
      if(start)return {doc,n,ts,start};
      return {doc,n:-1,ts:[]};
    }
    return {doc,n,ts:[]};
  }
  function pin(t,ref){
    const p=pages[ref];let ranges=[];
    for(const w of t?.pins[ref]||[])ranges.push(...positions(p,norm(w),8));
    return ranges.sort((a,b)=>a[0]-b[0]);
  }
  function textHits(p,gs){
    const ranges=[];
    for(const g of gs){
      const a=p.str.indexOf(g);
      if(a>=0)ranges.push([a,a+g.length]);
    }
    ranges.sort((a,b)=>a[0]-b[0]);
    const merged=[];
    for(const r of ranges){
      const prev=merged.at(-1);
      if(prev&&prev[1]>=r[0])prev[1]=Math.max(prev[1],r[1]);else merged.push(r);
    }
    return merged;
  }
  function search(raw,filter='*',exact=false,topicId=null){
    const q=norm(raw),req=topicId?null:request(raw),results=[],special=new Map();
    const list=topicId?[{t:byId[topicId],score:110}]:req?req.ts.map(t=>({t,score:110})):exact?[]:rankTopics(q);
    const best=list[0]?.score||0,main=best>=57?list[0].t:null;
    const clean=q.replace(noise,'')||q,gs=grams(clean).slice(0,90);
    const phrase=raw.trim();
    const translations=!exact&&!req&&window.SLIDE_ZH;
    const inTranslation=phrase.length>=2&&/[一-龥]/.test(phrase);
    const definition=/什么是|是什么|定义|definition of|what (?:is|are)/i.test(phrase);
    const matches=list.filter(({score})=>score>=Math.max(54,best-16)).slice(0,3);
    for(const {t,score} of matches){
      for(const [i,ref] of t.refs.entries()){
        const p=pages[ref],v=(t.id==='residual'&&/大于|远大|调整/.test(q)&&ref==='L11.49'?35:0)+score*1.7+(i===0?36:30-4*i)+(req?.doc===p.doc?100:0);
        if(!special.has(ref)||v>special.get(ref).score)special.set(ref,{t,score:v});
      }
    }
    const linked=main?linkMap[main.id]:[];
    const boost=new Set(linked.flatMap(([t])=>t.refs));
    const allowed=k=>filter==='*'||k[0]===filter;
    if(!q&&!topicId)return {groups:keys.filter(allowed).map(doc=>({doc,items:[],library:true})),main:null,linked:[],total:0};
    for(const ref of refs){
      const p=pages[ref];if(!allowed(p.doc))continue;
      if(req&&!req.ts.length){
        if(req.doc===p.doc&&(!req.n||req.n===p.n))results.push({ref,score:1,ranges:[],why:'页码'});
        continue;
      }
      const x=special.get(ref);
      if(req?.start?.ref===ref){
        results.push({ref,score:500,ranges:[[req.start.lo,req.start.hi]],why:'第 '+req.n+' 题',t:main});
        continue;
      }
      const direct=req?[]:positions(p,q);
      let ranges=direct,score=0,t=x?.t,why='原文';
      if(direct.length){
        score=100+Math.min(direct.length,7)*4+(p.doc[0]==='A'?23:p.doc[0]==='S'?11:0)+(direct[0][0]<35?6:0)+(boost.has(ref)?9:0);
      }
      if(x){
        score=Math.max(score,x.score+(direct.length?6:0));
        if((/电压时间|时限/.test(q)&&ref==='L2.33')||
           (/过流脉冲/.test(q)&&ref==='L2.31')||
           (/二阶锥|socp/.test(q)&&/等价|推导/.test(q)&&ref==='A6.3')||
           (/鲁棒|调压/.test(q)&&/潮流松[弛驰]/.test(q)&&ref==='L7.18'))score+=42;
        if(!direct.length){ranges=pin(t,ref);why='关联'}
        if(p.doc[0]==='A'&&t.q&&hw[t.ch-1]===docs[p.doc].num){
          const start=questionStart(p.doc,parseInt(t.q,10));
          if(start?.ref===ref&&ranges.length>1){
            const prefer=ranges.findIndex(([a])=>a>=start.lo);
            if(prefer>0)ranges.push(...ranges.splice(0,prefer));
          }
        }
      }
      const lines=translations?.[ref];
      // Retain the original English highlights when a question asks for a definition.
      if(definition&&t&&lines?.[0]===t.title+'的定义')score+=45;
      if(!score&&inTranslation&&lines){
        const line=lines.find(line=>line.includes(phrase));
        if(line){
          results.push({ref,score:line===lines[0]?96:72,ranges:[],why:'译文',line});
          continue;
        }
      }
      if(!score&&!exact&&!req&&gs.length>1&&/[一-龥]/.test(clean)&&(!/[a-z]/.test(clean)||p.str.includes(clean.match(/[a-z]+/)[0]))){
        const count=gs.filter(g=>p.str.includes(g)).length;
        if(count>=2&&count/gs.length>=(main?0.65:0.46)){
          ranges=textHits(p,gs);
          const longest=Math.max(0,...ranges.map(([a,b])=>b-a));
          if(longest>=3||count>=3||count===gs.length||gs.length<=4){
            score=38*count/gs.length+Math.min(18,longest*2)+(p.doc[0]==='A'?10:0)+(boost.has(ref)?5:0);
            why='近似';
          }
        }
      }
      if(!score&&!exact&&!req&&p.n===1&&q.length>2&&norm(docs[p.doc].name).includes(q)){
        score=24;why='文件名';
      }
      if(score)results.push({ref,score,t,why,ranges});
    }
    if(!results.length&&!exact&&!req&&q.length>=2){
      const sem=semantic(clean);const bestPair=Object.entries(sem).sort((a,b)=>b[1]-a[1])[0];
      if(bestPair&&bestPair[1]>=6&&/^[一-龥]+$/.test(clean)){
        const t=byId[bestPair[0]];
        for(const ref of t.refs)if(allowed(pages[ref].doc))results.push({ref,t,score:1,ranges:pin(t,ref),why:'语义'});
      }
    }
    results.sort((a,b)=>b.score-a.score||pages[a.ref].n-pages[b.ref].n);
    const groups=new Map();
    for(const hit of results){
      const doc=pages[hit.ref].doc;if(!groups.has(doc))groups.set(doc,{doc,items:[]});
      groups.get(doc).items.push(hit);
    }
    return {groups:[...groups.values()],main,linked,total:results.length};
  }
  return {search,rankTopics,byId,linkMap,pieces,positions,pin,norm};
})();

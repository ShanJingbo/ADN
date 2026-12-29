'use strict';
// File URLs cannot be fetched from a local PDF reader. Load only packaged scripts,
// transfer their binary contents once, and run the encoder off the UI thread.
const QuestionEncoder=(()=>{
  const root='assets/model/';
  const bytes=s=>{
    if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s);
    const b=atob(s),v=new Uint8Array(b.length);
    for(let i=0;i<b.length;i++)v[i]=b.charCodeAt(i);
    return v;
  };
  function load(file,key){
    return new Promise((resolve,reject)=>{
      const el=document.createElement('script');
      el.onload=()=>{
        el.remove();
        const data=window[key];delete window[key];
        if(data)resolve(data);else reject(Error(file+' invalid'));
      };
      el.onerror=()=>{el.remove();reject(Error(file+' unavailable'))};
      el.src=root+file+'.js';document.head.appendChild(el);
    });
  }
  // On file: URLs WebKit blocks import() and blob fetches inside workers.
  // Both packaged modules are self-contained and end in one named export list.
  // Wrap them in separate scopes so the worker needs no additional requests.
  function inlineModule(source){
    const exports=source.match(/\bexport\s*\{([^}]+)\};/);
    if(!exports)throw Error('Unexpected bundled module format');
    const members=exports[1].replace(/([\w$]+)\s+as\s+([\w$]+)/g,'$2:$1');
    // ORT resolves a relative WASM name even with wasmBinary supplied. Give
    // the classic worker a hierarchical base instead of its opaque blob URL.
    const body=source.slice(0,exports.index).replaceAll('import.meta.url','"blob:/runtime.js"');
    return '(()=>{\n'+body+'\nreturn {'+members+'};\n})()';
  }
  function workerMain(ort,{Tokenizer}){
    async function unzip(buffer){
      const stream=new Response(buffer).body.pipeThrough(new DecompressionStream('gzip'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    }
    let tokenizer,session;
    self.onmessage=async({data})=>{
      try{
        if(data.model){
          ort.env.logLevel='error';
          ort.env.wasm.numThreads=1;
          ort.env.wasm.proxy=false;
          ort.env.wasm.wasmBinary=await unzip(data.wasm);
          tokenizer=new Tokenizer(data.spec,data.config);
          session=await ort.InferenceSession.create(await unzip(data.model),{executionProviders:['wasm'],graphOptimizationLevel:'all'});
          self.postMessage({ready:true});
          return;
        }
        let {ids}=tokenizer.encode(data.text.normalize('NFKC').toLowerCase());
        const clipped=ids.length>512;
        if(clipped)ids=ids.slice(0,256).concat(ids.slice(-256));
        const n=ids.length,tensor=v=>new ort.Tensor('int64',v,[1,n]);
        const feeds={input_ids:tensor(BigInt64Array.from(ids,BigInt)),attention_mask:tensor(new BigInt64Array(n).fill(1n)),token_type_ids:tensor(new BigInt64Array(n))};
        const result=await session.run(feeds),out=result.last_hidden_state;
        const vector=out.data.slice(0,out.dims[2]);
        const len=Math.hypot(...vector)||1;
        for(let i=0;i<vector.length;i++)vector[i]/=len;
        self.postMessage({vector,clipped},[vector.buffer]);
      }catch(e){self.postMessage({error:String(e)})}
    };
  }
  let runner=null,ready=null,idle,timer,pending=null;
  function close(){
    clearTimeout(idle);clearTimeout(timer);
    runner?.terminate();runner=ready=null;
  }
  function error(e){
    const req=pending;pending=null;close();
    req?.reject(Error(e));
  }
  function transact(payload,transfer=[]){
    return new Promise((resolve,reject)=>{
      pending={resolve,reject};
      timer=setTimeout(()=>error('Encoder timed out'),20000);
      runner.postMessage(payload,transfer);
    });
  }
  async function init(){
    let url;
    try{
      const {js,library,spec,config,wasm}=await load('runtime','QuestionRuntime');
      const source=`'use strict';\n(${workerMain})(${inlineModule(js)},${inlineModule(library)});`;
      const model=bytes(await load('weights','QuestionModel')),binary=bytes(wasm);
      url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
      runner=new Worker(url,{name:'BGE'});
      runner.onmessage=({data})=>{
        if(data.error){error(data.error);return}
        clearTimeout(timer);const req=pending;pending=null;req?.resolve(data);
      };
      runner.onerror=e=>error(e.message||'Web Worker unavailable');
      await transact({model,spec,config,wasm:binary},[model.buffer,binary.buffer]);
    }catch(e){close();throw e}
    finally{if(url)URL.revokeObjectURL(url)}
  }
  let queue=Promise.resolve();
  function encode(text){
    const work=queue.then(async()=>{
      clearTimeout(idle);
      if(!ready)ready=init();
      await ready;
      const result=await transact({text});
      idle=setTimeout(close,90000);
      return result;
    });
    queue=work.catch(()=>{});return work;
  }
  return {encode,load,bytes};
})();

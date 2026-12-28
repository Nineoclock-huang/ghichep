'use strict';
(() => {
  const byId=id=>document.getElementById(id);
  const message=byId('message'), state=byId('state'), enter=byId('enter'), retry=byId('retry');
  const pair=byId('pair'), code=byId('code'), shell=byId('shell'), frame=byId('view'), connection=byId('connection');
  const target=/^https:\/\/[a-z0-9-]{8,56}\.(?:app\.)?lhr\.life\/$/;
  const directory='https://api.github.com/repos/Nineoclock-huang/ghichep';
  const allowed=['/','/women','/model','/access'];
  const encode=new TextEncoder();
  let route='',offset=0,device=null,checking=null,paired=false,busy=false,lastPage='/',channel=null,stars='[]',requestNumber=0;
  const active=new Map();
  // Some embedded browsers give opaque frames a physical-pixel viewport.
  // The parent sends only the visible frame size. The child stays sandboxed.
  const viewportBridge=String.raw`(()=>{
    const sheets=Array.from(document.querySelectorAll('style'),s=>[s,s.textContent]);
    const correction=document.createElement('style');
    document.head.appendChild(correction);
    let previous='';
    window.addEventListener('message',event=>{
      if(event.origin!=='https://nineoclock-huang.github.io'||event.source!==window.parent||event.data?.kind!=='ghichep-size')return;
      const {w,h}=event.data;
      if(!Number.isInteger(w)||!Number.isInteger(h)||w<120||h<100||!innerWidth)return;
      const ratio=innerWidth/w;
      const adjust=ratio>1.2&&innerHeight>h*1.2&&Math.abs(innerHeight/h-ratio)<0.12;
      const size=adjust?w+'x'+h+'x'+ratio:'';
      if(size===previous)return;
      previous=size;
      for(const [s,css] of sheets){
        s.textContent=adjust?css.replace(/((?:min|max)-width\s*:\s*)(\d+)px(?=\s*\))/gi,
          (_,prefix,num)=>prefix+Math.round(Number(num)*ratio)+'px'):css;
      }
      correction.textContent=adjust?'html{width:'+w+'px!important;height:'+h+'px!important;overflow:hidden!important}body{box-sizing:border-box;width:100%!important;max-height:100%!important;min-height:0!important;overflow:auto!important}':'';
    });
  })()`;
  function syncSize(){
    if(paired&&!shell.hidden&&frame.clientWidth>0)
      frame.contentWindow.postMessage({kind:'ghichep-size',w:frame.clientWidth,h:frame.clientHeight},'*');
  }
  if(typeof ResizeObserver==='function')new ResizeObserver(syncSize).observe(frame);
  window.addEventListener('resize',syncSize);
  try{stars=localStorage.getItem('ghichep-invited-stars')||'[]'}catch{}
  function show(kind, text, button=false){
    state.dataset.state=kind;
    message.textContent=text;
    enter.hidden=!button;
    enter.disabled=kind==='pending';
    retry.disabled=kind==='pending';
    retry.className=button||retry.disabled?'retry':'go';
  }
  function connectionNotice(text){
    connection.hidden=!text;
    connection.textContent=text;
  }
  async function get(url, options={}, limit=11500, consume){
    const ctl=new AbortController(), timeout=setTimeout(()=>ctl.abort(),limit);
    const abort=()=>ctl.abort();
    if(options.signal?.aborted)abort();
    options.signal?.addEventListener('abort',abort,{once:true});
    try{
      const result=await fetch(url,{cache:'no-store',...options,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:ctl.signal});
      return consume?await consume(result):result;
    }finally{
      clearTimeout(timeout);
      options.signal?.removeEventListener('abort',abort);
    }
  }
  async function read(url,asset=false) {
    return get(url,asset?{cache:'force-cache'}:{},asset?18000:9500,async response=>{
      if(!response.ok||!/^application\/json\b/i.test(response.headers.get('content-type')||''))throw Error('未读取到连接信息。');
      return response.json();
    });
  }
  async function probe(url){
    if(typeof url!=='string'||url.length>92||!target.test(url)||/\s/.test(url))throw Error('没有有效服务地址。');
    const [response,checked]=await get(url+'ready',{},13500,async result=>{
      if(!result.ok||result.headers.get('X-Ghichep-Ready')!=='1')throw Error('主机未就绪。');
      return [result,await result.json()];
    });
    if(checked.service!=='Ghichep'||checked.origin!==url||checked.version!==1)throw Error('主机核验失败。');
    const time=Date.parse(response.headers.get('Date')||'');
    if(Number.isFinite(time))offset=time-Date.now();
    route=url;
    try{localStorage.setItem('ghichep-last-relay',url)}catch{}
    return route;
  }
  async function locate(){
    if(checking)return checking;
    checking=(async()=>{
      for(let attempt=0;attempt<2;attempt++){
        try{
          const repo=await read(directory+'?ghichep='+Date.now());
          if(repo.id!==1515451424||repo.full_name!=='Nineoclock-huang/ghichep'||repo.private!==false)throw Error('项目不匹配。');
          if(repo.homepage)return await probe(repo.homepage);
        }catch{}
        if(!attempt){
          let cached;
          try{cached=localStorage.getItem('ghichep-last-relay')}catch{}
          if(cached&&cached!==route){try{return await probe(cached)}catch{}}
          try{
            const config=await read('./route.json?t='+Date.now());
            if(config.version===1&&config.target!==cached&&config.target!==route)return await probe(config.target);
          }catch{}
        }
      }
      throw Error('暂时无法连接主机，请稍后重新检测。');
    })();
    try{return await checking}finally{checking=null}
  }
  function openStore(){
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open('ghichep-browser-v1',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('key');
      request.onerror=()=>reject(request.error);
      request.onblocked=()=>reject(Error('浏览器存储被占用。'));
      request.onsuccess=()=>resolve(request.result);
    });
  }
  async function getKey(){
    if(device)return device;
    if(!window.isSecureContext||!crypto.subtle)throw Error('请使用支持安全连接的系统浏览器。');
    const generate=()=>crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
    try{
      const db=await openStore();
      try{
        const key=await new Promise((resolve,reject)=>{
          const r=db.transaction('key').objectStore('key').get('browser');
          r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
        });
        if(key?.privateKey?.extractable===false&&key.publicKey)device=key;
        else{
          const fresh=await generate();
          await new Promise((resolve,reject)=>{
            const tx=db.transaction('key','readwrite');
            tx.objectStore('key').put(fresh,'browser');
            tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
          });
          device=fresh;
        }
      }finally{db.close()}
    }catch{
      device=await generate();
      byId('temporary').hidden=false;
    }
    return device;
  }
  const b64=buf=>btoa(String.fromCharCode(...new Uint8Array(buf)));
  const un64=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
  let wrapping, bundle, bundleVersion='';
  async function deliveryKey(){
    if(typeof DecompressionStream!=='function')return null;
    if(!wrapping){
      const keys=await crypto.subtle.generateKey({name:'RSA-OAEP',hash:'SHA-256',modulusLength:2048,
        publicExponent:new Uint8Array([1,0,1])},false,['encrypt','decrypt']);
      wrapping={key:keys.privateKey,offer:'view1.'+b64(await crypto.subtle.exportKey('spki',keys.publicKey))};
    }
    return wrapping;
  }
  async function unpack(ticket,wrap){
    if(!wrap||!/^([a-f0-9]{64})$/.test(ticket.version)||!/^[a-f0-9]{64}$/.test(ticket.asset))throw Error('界面版本无效。');
    if(!bundle||bundleVersion!==ticket.version){
      bundle=await read('./views.json?v='+ticket.version.slice(0,16),true);
      bundleVersion=ticket.version;
    }
    if(bundle.version!==1||!bundle.views?.[ticket.asset])throw Error('界面包未更新。');
    const raw=await crypto.subtle.decrypt({name:'RSA-OAEP'},wrap.key,un64(ticket.wrapped));
    const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
    new Uint8Array(raw).fill(0);
    const sealed=un64(bundle.views[ticket.asset]);
    const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',sealed)),v=>v.toString(16).padStart(2,'0')).join('');
    if(id!==ticket.asset)throw Error('界面包校验失败。');
    const out=await crypto.subtle.decrypt({name:'AES-GCM',iv:sealed.subarray(0,12),
      additionalData:encode.encode('Ghichep invited view v1')},key,sealed.subarray(12));
    return new Response(new Blob([out]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  async function envelope(url,path,body){
    const keys=await getKey();
    const nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
    const text=JSON.stringify({app:'Ghichep/1',target:url,nonce,at:Math.floor((Date.now()+offset)/1000),path,body});
    const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,encode.encode(text));
    return JSON.stringify({device:b64(await crypto.subtle.exportKey('raw',keys.publicKey)),message:text,signature:b64(signature)});
  }
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function request(path, body=null, signal){
    if(!allowed.includes(path)&&path!=='/search')throw Error('未知页面。');
    const view=path!=='/search';
    const wantsLive=!view&&/"stream"\s*:\s*true/.test(body)&&/"online"\s*:\s*true/.test(body);
    const exporting=!view&&/"operation"\s*:\s*"reach_csv"/.test(body);
    for(let i=0;i<3;i++){
      if(signal?.aborted)throw new DOMException('停止','AbortError');
      const dest=route;
      try{
        const data=await envelope(dest,path,body);
        const timeout=view?(body?20000:60000):exporting?180000:wantsLive?35000:75000;
        const response=await get(dest+'device',{method:'POST',body:data,headers:{'Content-Type':'text/plain;charset=UTF-8'},signal},timeout,
          wantsLive?null:async r=>{
            if(r.headers.get('X-Ghichep-Ready')!=='1')throw Error('主机连接已更换。');
            // Retry interrupted read-only requests before handing bytes to the embedded page.
            const bytes=await r.arrayBuffer();
            return new Response(bytes,{status:r.status,headers:r.headers});
          });
        if(response.headers.get('X-Ghichep-Ready')!=='1')throw Error('主机连接已更换。');
        if(view)connectionNotice('正在验证页面…');
        else if(!busy&&active.size<=1)connectionNotice('');
        return response;
      }catch(e){
        if(signal?.aborted)throw e;
        if(i===2||exporting&&i===1)break;
        if(shell.hidden)show('pending','正在重新连接邀请人的主机…');
        else connectionNotice('连接中断，正在重试第 '+(i+1)+' 次…');
        await delay([600,2400][i]);
        if(route===dest){try{await locate()}catch{}}
      }
    }
    connectionNotice('');
    throw Error('主机连接暂时中断，请稍后重试。');
  }
  function routeOf(path){
    if(typeof path!=='string'||path.length>500)return null;
    const base=path.split('#')[0];
    if(!allowed.includes(base))return null;
    return {path:base,hash:path.slice(base.length)};
  }
  function change(path,replace){
    if(!routeOf(path))return;
    const next=location.pathname+'#'+path;
    if(next===location.pathname+location.hash)return;
    history[replace?'replaceState':'pushState'](null,'',next);
  }
  function leave(text){
    ++requestNumber;
    wrapping=null;
    if(channel)channel.close();channel=null;
    for(const controller of active.values())controller.abort();
    active.clear();frame.srcdoc='';shell.hidden=true;byId('main').hidden=false;
    pair.hidden=true;code.textContent='';paired=false;
    enter.textContent='重新验证';
    show('error',text,true);
  }
  async function search(m,port){
    const id=m.id;
    if(!Number.isSafeInteger(id)||id<1||active.has(id)||typeof m.body!=='string'||m.body.length>55000)return;
    const ctl=new AbortController();active.set(id,ctl);
    let hint,reader;
    const notifySlow=()=>{
      if(!busy&&channel===port&&active.get(id)===ctl)connectionNotice('主机正在处理，网络较慢时请稍候。');
    };
    hint=setTimeout(notifySlow,7500);
    const readBlock=async()=>{
      let guard;
      try{
        return await Promise.race([reader.read(),new Promise((_,reject)=>{
          guard=setTimeout(()=>reject(Error('网络响应超时。')),35000);
        })]);
      }finally{clearTimeout(guard)}
    };
    try{
      const response=await request('/search',m.body,ctl.signal);
      if(response.status===403){leave('授权已失效，请重新配对。');return}
      const headers={'Content-Type':response.headers.get('Content-Type')||'application/json'};
      if(response.headers.get('Retry-After')==='5')headers['Retry-After']='5';
      port.postMessage({kind:'start',id,status:response.status,headers});
      if(response.body?.getReader){
        reader=response.body.getReader();
        ctl.signal.addEventListener('abort',()=>{reader.cancel().catch(()=>{})},{once:true});
        while(true){
          const block=await readBlock();
          if(block.done)break;
          if(ctl.signal.aborted){await reader.cancel();return}
          port.postMessage({kind:'data',id,body:block.value});
        }
      }else port.postMessage({kind:'data',id,body:new Uint8Array(await response.arrayBuffer())});
      port.postMessage({kind:'done',id});
    }catch(e){
      reader?.cancel().catch(()=>{});
      port.postMessage({kind:'error',id,error:e.message==='网络响应超时。'?'网络响应超时，请重试。':'连接中断，请重试。'});
    }finally{
      clearTimeout(hint);
      if(active.get(id)===ctl)active.delete(id);
      if(channel===port&&!busy&&!active.size)connectionNotice('');
    }
  }
  window.addEventListener('message',e=>{
    if(e.source!==frame.contentWindow||e.origin!=='null'||e.data?.kind!=='ghichep-frame'||!paired||channel)return;
    const ports=new MessageChannel();
    const port=channel=ports.port1;
    const current=routeOf(lastPage);
    port.onmessage=({data:m})=>{
      if(port!==channel||!m)return;
      if(m.kind==='search')return search(m,port);
      if(m.kind==='abort')active.get(m.id)?.abort();
      if(m.kind==='stars'&&typeof m.value==='string'&&m.value.length<=3000000){
        stars=m.value;
        try{localStorage.setItem('ghichep-invited-stars',stars)}catch{}
      }
      if(m.kind==='go'&&routeOf(m.value))return open(m.value);
      if(['replace','push'].includes(m.kind)&&routeOf(m.value)?.path===current.path){
        lastPage=m.value;change(lastPage,m.kind==='replace');
      }
    };
    frame.contentWindow.postMessage({kind:'ghichep-init',...current,stars},'*',[ports.port2]);
    syncSize();
    connectionNotice('');
  });
  async function open(value='/',replace=false){
    const incoming=routeOf(value);
    if(!incoming||busy)return;
    busy=true;
    const ticket=++requestNumber;
    if(shell.hidden)show('pending','正在验证此浏览器…');
    else{
      connectionNotice('正在打开页面…');
      for(const controller of active.values())controller.abort();
    }
    try{
      const wrap=await deliveryKey().catch(()=>null);
      let response=await request(incoming.path,wrap?.offer||null),bytes;
      if(wrap&&response.status===403)response=await request(incoming.path);
      if(ticket!==requestNumber)return;
      if((response.headers.get('Content-Type')||'').startsWith('application/json')){
        const data=await response.json();
        if(response.ok&&/^[A-F0-9]{10}$/.test(data.pair)){
          if(!shell.hidden)leave('');
          code.textContent=data.pair;pair.hidden=false;
          enter.textContent='已获批准，进入 Ghichep';
          show('on','配对码 10 分钟内有效。请勿公开。',true);
          return;
        }
        if(response.ok&&data.sealed===1){
          try{bytes=await unpack(data,wrap)}
          catch{bundle=null;response=await request(incoming.path)}
        }else throw Error(data.error||'访问未获批准。');
      }
      if(!bytes){
        if(!response.ok||!(response.headers.get('Content-Type')||'').startsWith('text/html'))throw Error('没有读取到网页。');
        bytes=await response.arrayBuffer();
      }
      if(ticket!==requestNumber)return;
      const page=new TextDecoder().decode(bytes);
      const scripts=page.match(/<script>([\s\S]*?)<\/script>/g);
      if(!scripts||scripts.length!==1)throw Error('页面版本不符，请刷新。');
      const digest=b64(await crypto.subtle.digest('SHA-256',encode.encode(scripts[0].slice(8,-9).replace(/\r\n/g,'\n'))));
      const policy=document.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
      if(!policy.includes("'sha256-"+digest+"'"))throw Error('页面版本已更新，请刷新邀请页。');
      if(channel)channel.close();channel=null;
      for(const controller of active.values())controller.abort();
      active.clear();lastPage=value;paired=true;
      byId('main').hidden=true;shell.hidden=false;pair.hidden=true;code.textContent='';
      change(lastPage,replace);connectionNotice('正在打开页面…');
      frame.srcdoc=page.replace('<script>',()=>'<script>'+viewportBridge+'</scr'+'ipt><script>');
    }catch(e){
      if(!shell.hidden)connectionNotice(e.message||'请重试。');
      else show('error',e.message||'连接中断，请重试。',true);
    }finally{busy=false}
  }
  async function check(){
    if(busy)return;
    busy=true;show('pending','正在检查主机连接…');
    try{
      await locate();
      show('on','主机已连接 · 经 localhost.run 转发',true);
    }catch{show('error','当前未连到邀请人的主机，请稍后重新检测。')}
    finally{busy=false}
  }
  function desired(){return routeOf(location.hash.slice(1))?location.hash.slice(1):'/'}
  enter.addEventListener('click',()=>open(desired(),true));
  retry.addEventListener('click',check);
  byId('back').addEventListener('click',()=>{change('/',true);leave('已返回邀请页。');check()});
  window.addEventListener('popstate',()=>{
    if(!paired)return;
    const value=desired(), item=routeOf(value);
    if(channel&&routeOf(lastPage).path===item.path){lastPage=value;channel.postMessage({kind:'hash',value:item.hash})}
    else open(value,true);
  });
  window.addEventListener('pageshow',e=>{if(e.persisted&&!paired)check()});
  check();
})();

// HP-108 LCP measurement (Design). Usage: node serve-gzip.cjs <apps/web/out> 4310 & then RUNS=5 [ONLY=<case regex>] [BLOCK=<url regex>] node measure.cjs > result.json
// Needs Playwright + Chromium (preinstalled in the cloud container; not a repo dependency). Applied CDP throttling, cold cache, median of RUNS.
const { chromium } = require('playwright');
const BASE='http://127.0.0.1:4310/';
const NET={
  slow4g:{latency:562.5,downloadThroughput:1474.56*1024/8,uploadThroughput:675*1024/8,cpu:4},
  desktop:{latency:40,downloadThroughput:10240*1024/8,uploadThroughput:10240*1024/8,cpu:1},
};
const CASES=[
  ['mobile-390-dpr1.75','slow4g',390,844,1.75,true],
  ['mobile-390-dpr3','slow4g',390,844,3,true],
  ['desktop-1440-dpr1','slow4g',1440,900,1,false],
  ['desktop-1440-dpr2','slow4g',1440,900,2,false],
  ['desktop-1440-dpr1-desktopnet','desktop',1440,900,1,false],
];
const RUNS=+process.env.RUNS||5;
const med=a=>{const s=[...a].sort((x,y)=>x-y);return s[Math.floor(s.length/2)];};
(async()=>{
  const b=await chromium.launch();
  const out={};
  for(const [name,net,w,h,dpr,mobile] of CASES.filter(c=>!process.env.ONLY||new RegExp(process.env.ONLY).test(c[0]))){
    const runs=[];
    for(let i=0;i<RUNS;i++){
      const ctx=await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:dpr,isMobile:mobile,hasTouch:mobile});
      const p=await ctx.newPage(); if(process.env.BLOCK){const re=new RegExp(process.env.BLOCK); await p.route(u=>re.test(u.toString()),r=>r.abort());} const c=await ctx.newCDPSession(p);
      await c.send('Network.enable'); await c.send('Network.setCacheDisabled',{cacheDisabled:true});
      const n=NET[net]; await c.send('Network.emulateNetworkConditions',{offline:false,latency:n.latency,downloadThroughput:n.downloadThroughput,uploadThroughput:n.uploadThroughput});
      await c.send('Emulation.setCPUThrottlingRate',{rate:n.cpu});
      const res={}; 
      c.on('Network.responseReceived',e=>{res[e.requestId]={url:e.response.url,type:e.type,mime:e.response.mimeType};});
      c.on('Network.loadingFinished',e=>{if(res[e.requestId])res[e.requestId].bytes=e.encodedDataLength;});
      await p.addInitScript(()=>{window.__lcp=[];window.__cls=0;
        new PerformanceObserver(l=>{for(const e of l.getEntries())window.__lcp.push({t:e.startTime,size:e.size,url:e.url,tag:e.element&&e.element.tagName,cls:e.element&&e.element.className});}).observe({type:'largest-contentful-paint',buffered:true});
        new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)window.__cls+=e.value;}).observe({type:'layout-shift',buffered:true});});
      await p.goto(BASE,{waitUntil:'load',timeout:120000});
      await p.waitForTimeout(3000);
      const m=await p.evaluate(()=>{const fcp=performance.getEntriesByName('first-contentful-paint')[0];const lcp=window.__lcp[window.__lcp.length-1];
        const img=document.querySelector('.title-screen__keyart img');return {fcp:fcp&&fcp.startTime,lcp,cls:window.__cls,current:img&&img.currentSrc};});
      const rs=Object.values(res).filter(r=>r.bytes!=null);
      const sum=f=>rs.filter(f).reduce((a,r)=>a+r.bytes,0);
      runs.push({fcp:m.fcp,lcp:m.lcp&&m.lcp.t,lcpEl:m.lcp&&(m.lcp.tag+' '+(m.lcp.url||m.lcp.cls||'')),cls:m.cls,current:m.current,
        total:sum(()=>true),img:sum(r=>r.type==='Image'),js:sum(r=>r.type==='Script'),css:sum(r=>r.type==='Stylesheet'),font:sum(r=>r.type==='Font'),doc:sum(r=>r.type==='Document'),
        keyart:sum(r=>/keyart/.test(r.url)),reqs:rs.length,imgs:rs.filter(r=>r.type==='Image').map(r=>r.url.split('/').pop()+':'+(r.bytes/1024).toFixed(1))});
      await ctx.close();
    }
    const k=x=>med(runs.map(r=>r[x]));
    out[name]={net,lcp_med:k('lcp'),lcp_all:runs.map(r=>Math.round(r.lcp)),fcp_med:k('fcp'),cls_max:Math.max(...runs.map(r=>r.cls)),
      lcpEl:runs[0].lcpEl,current:runs[0].current,kb:{total:k('total')/1024,img:k('img')/1024,keyart:k('keyart')/1024,js:k('js')/1024,css:k('css')/1024,font:k('font')/1024,doc:k('doc')/1024},reqs:k('reqs'),imgs:runs[0].imgs};
    console.error(name, JSON.stringify(out[name]));
  }
  console.log(JSON.stringify(out,null,1));
  await b.close();
})();

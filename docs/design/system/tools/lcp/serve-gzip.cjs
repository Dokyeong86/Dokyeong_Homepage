// Measurement-only server for docs/design/system/tools/lcp/measure.cjs — not used in CI or production.
// Measurement-only static server: serves apps/web/out with gzip for text types (approximates Cloudflare edge compression).
const http=require('http'),fs=require('fs'),path=require('path'),zlib=require('zlib');
const ROOT=process.argv[2], PORT=+process.argv[3];
const T={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.txt':'text/plain','.avif':'image/avif','.webp':'image/webp','.woff2':'font/woff2','.jpg':'image/jpeg','.png':'image/png'};
const TEXT=new Set(['.html','.js','.css','.svg','.json','.txt']);
http.createServer((q,r)=>{let u=decodeURIComponent(q.url.split('?')[0]);let f=path.join(ROOT,u);
 if(u.endsWith('/'))f=path.join(f,'index.html'); else if(!path.extname(f)&&fs.existsSync(f+'.html'))f+='.html';
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end();}
 const ext=path.extname(f),b=fs.readFileSync(f);const h={'content-type':T[ext]||'application/octet-stream','cache-control':'no-store'};
 if(TEXT.has(ext)&&/gzip/.test(q.headers['accept-encoding']||'')){h['content-encoding']='gzip';r.writeHead(200,h);return r.end(zlib.gzipSync(b,{level:6}));}
 r.writeHead(200,h);r.end(b);}).listen(PORT,'127.0.0.1');

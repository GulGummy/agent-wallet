// Mirror dapp injected-only ke localhost, API diteruskan ke origin asli.
const http=require('http');
const origin=process.argv[2]; // https://example.com
http.createServer(async(req,res)=>{
 try{
  const url=origin+req.url;
  let body=null; if(req.method!=='GET'){body=await new Promise(r=>{let b=[];req.on('data',c=>b.push(c));req.on('end',()=>r(Buffer.concat(b)));});}
  const r=await fetch(url,{method:req.method,headers:{'content-type':req.headers['content-type']||'application/json'},body});
  const buf=Buffer.from(await r.arrayBuffer());
  res.writeHead(r.status,{'content-type':r.headers.get('content-type')||'text/html'});
  res.end(buf);
 }catch(e){res.writeHead(502);res.end(e.message);}
}).listen(8792,'127.0.0.1',()=>console.log('mirror',origin,'di 8792'));

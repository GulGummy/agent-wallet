// Local proxy relay: Chromium -> sini (tanpa auth) -> egress proxy (auth dari env)
const http=require('http'),net=require('net');
const u=new URL(process.env.https_proxy);
const auth='Basic '+Buffer.from(decodeURIComponent(u.username)+':'+decodeURIComponent(u.password)).toString('base64');
const srv=http.createServer((req,res)=>{
 let r;try{r=http.request({host:u.hostname,port:u.port,path:req.url,method:req.method,headers:{'proxy-authorization':auth}},x=>{res.writeHead(x.statusCode,x.headers);x.pipe(res);});
 }catch(e){res.writeHead(502);res.end(e.message);return;}r.on('error',e=>{try{res.writeHead(502);res.end(e.message);}catch{}});req.pipe(r);
});
srv.on('connect',(req,client,head)=>{client.on('error',()=>{});
 const s=net.connect(u.port,u.hostname,()=>{s.on('error',()=>client.end());
  s.write(`CONNECT ${req.url} HTTP/1.1\r\nHost: ${req.url}\r\nProxy-Authorization: ${auth}\r\n\r\n`);
  let buf='';
  s.on('data',function on(d){buf+=d;if(buf.includes('\r\n\r\n')){s.removeListener('data',on);
    if(buf.includes(' 200')){client.write('HTTP/1.1 200 Connection Established\r\n\r\n');if(head.length)s.write(head);s.pipe(client);client.pipe(s);}
    else{client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');s.end();}
  }});
 });
 s.on('error',()=>client.end());
});
srv.listen(8793,'127.0.0.1',()=>console.log('proxy relay 8793'));

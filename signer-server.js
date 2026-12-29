// Local signer for extension. Tx gate: approve.json cocok, value default 0.
const http=require('http'),fs=require('fs');
const {ethers}=require('ethers');
const RPCS={57073:'https://rpc-gel.inkonchain.com',8453:'https://mainnet.base.org',1:'https://ethereum-rpc.publicnode.com',56:'https://bsc-dataseed.bnbchain.org',763373:'https://rpc-gel-sepolia.inkonchain.com'};
let chainId=57073;const history=[];const pending=new Map();let seq=0;
const key=fs.readFileSync(process.env.AGENT_WALLET_KEY_FILE||'./evm.key','utf8').trim();
const base=new ethers.Wallet(key);
console.log('signer',base.address);
http.createServer(async(req,res)=>{
 res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','Content-Type');
 if(req.method==='OPTIONS'){res.end('{}');return;}
 let b='';req.on('data',c=>b+=c);req.on('end',async()=>{
  const send=o=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(o));};
  try{
   if(req.url==='/history'){send({result:history});return;}
   if(req.url==='/solana-address'){send({address:process.env.AGENT_SOLANA_ADDRESS||''});return;}
   if(req.url==='/solana-sign'){send({error:'solana sign butuh approval user'});return;}
   if(req.url==='/pending'){send({result:[...pending.values()]});return;}
   const{method,params}=JSON.parse(b);console.log(method,JSON.stringify(params).slice(0,300));
   const provider=new ethers.JsonRpcProvider(RPCS[chainId],chainId);
   const wallet=base.connect(provider);let result;
   if(method==='eth_requestAccounts'||method==='eth_accounts')result=[base.address];
   else if(method==='eth_chainId')result='0x'+chainId.toString(16);
   else if(method==='net_version')result=String(chainId);
   else if(method==='wallet_switchEthereumChain'){chainId=parseInt(params[0].chainId,16);if(!RPCS[chainId])throw new Error('chain tidak didukung');result=null;}
   else if(method==='wallet_addEthereumChain'){const c=params[0];const id=parseInt(c.chainId,16);if(c.rpcUrls&&c.rpcUrls[0])RPCS[id]=c.rpcUrls[0];result=null;}
   else if(method==='wallet_requestPermissions'||method==='wallet_getPermissions')result=[{parentCapability:'eth_accounts',caveats:[{type:'restrictReturnedAccounts',value:[base.address]}]}];
   else if(method==='personal_sign'){const m=Buffer.from(ethers.getBytes(params[0])).toString('utf8').toLowerCase();if(!/sign in|login|claim|verify/.test(m)&&!fs.existsSync('/tmp/wallet-direct/approve-sign.json'))throw new Error('STOP personal_sign butuh approval user');if(fs.existsSync('/tmp/wallet-direct/approve-sign.json'))fs.unlinkSync('/tmp/wallet-direct/approve-sign.json');result=await wallet.signMessage(ethers.getBytes(params[0]));}
   else if(method==='eth_signTypedData_v4'){if(!require('fs').existsSync('/tmp/wallet-direct/approve-typed.json'))throw new Error('STOP typed-data butuh approval user');require('fs').unlinkSync('/tmp/wallet-direct/approve-typed.json');{const t=JSON.parse(params[1]);delete t.types.EIP712Domain;result=await wallet.signTypedData(t.domain,t.types,t.message);}}
   else if(method==='eth_sendTransaction'){
     const tx=params[0],value=BigInt(tx.value||'0x0');const cc=require('./contract-check').check(tx);if(cc.block&&!fs.existsSync('/tmp/wallet-direct/approve-danger.json'))throw new Error('STOP fungsi bahaya '+cc.danger+' butuh approval user');
     let ap=null;try{ap=JSON.parse(fs.readFileSync('/tmp/wallet-direct/approve.json','utf8'));}catch{}
     if(!(ap&&(!ap.chainId||ap.chainId===chainId)&&ap.to.toLowerCase()===tx.to.toLowerCase()&&(ap.data||'0x')===(tx.data||'0x')&&BigInt(ap.value||0)===value))throw new Error('STOP belum approval user: '+tx.to+' value '+value);
     fs.renameSync('/tmp/wallet-direct/approve.json','/tmp/wallet-direct/approve.claimed.json');await provider.call({from:base.address,to:tx.to,data:tx.data,value});
     const sent=await wallet.sendTransaction({to:tx.to,data:tx.data,value});console.log('tx',sent.hash);
     fs.unlinkSync('/tmp/wallet-direct/approve.claimed.json');history.unshift({time:new Date().toISOString(),chainId,to:tx.to,value:value.toString(),hash:sent.hash});result=sent.hash;
   }
   else result=await provider.send(method,params);
   send({result});
  }catch(e){console.log('ERR',e.message);send({error:{code:4001,message:e.message}});}
 });
}).listen(8791,'127.0.0.1',()=>console.log('listening 8791'));

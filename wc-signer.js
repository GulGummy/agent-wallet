// WalletConnect signer wallet agent. Pair URI dari $WALLET_APPROVAL_DIR/wc-uri.txt
// (dihapus setelah dibaca). Sesi TIDAK auto-approve: butuh approve-wc.json
// {origin,expiresAt} cocok dengan url proposer. Semua sign/tx lewat gate.js
// terikat origin peer. Lihat gate.js untuk format approval.
process.env.GLOBAL_AGENT_HTTPS_PROXY=process.env.https_proxy||process.env.HTTPS_PROXY||'';
process.env.GLOBAL_AGENT_HTTP_PROXY=process.env.http_proxy||process.env.HTTP_PROXY||'';
try{require('global-agent').bootstrap();}catch{}
const fs=require('fs'),path=require('path');
const SignClient=require('@walletconnect/sign-client').default;
const {ethers}=require('ethers');
const gate=require('./gate');
const validate=require('./validate');
const CHAINS={'eip155:57073':'https://rpc-gel.inkonchain.com','eip155:8453':'https://mainnet.base.org','eip155:1':'https://ethereum-rpc.publicnode.com','eip155:56':'https://bsc-dataseed.bnbchain.org','eip155:763373':'https://rpc-gel-sepolia.inkonchain.com'};
for(const u of Object.values(CHAINS))validate.validateRpcUrl(u);
const key=fs.readFileSync(process.env.AGENT_WALLET_KEY_FILE||'./evm.key','utf8').trim();
const baseWallet=new ethers.Wallet(key);
console.log('wallet',baseWallet.address);
(async()=>{
 const uriPath=path.join(gate.DIR,'wc-uri.txt');
 const uri=gate.safeRead('wc-uri.txt').trim(); try{fs.unlinkSync(uriPath);}catch{} // URI sekali pakai, file 0600 di folder privat
 const client=await SignClient.init({projectId:process.env.WALLETCONNECT_PROJECT_ID||'',metadata:{name:process.env.AGENT_WALLET_METADATA_NAME||'Agent Wallet',description:'Agent-held wallet with approval gates',url:process.env.AGENT_WALLET_METADATA_URL||'https://agent-wallet.local',icons:[]}});
 const approvedSessions=new Map(); // topic -> canonical origin, this process only
 const METHODS=['personal_sign','eth_signTypedData_v4','eth_sendTransaction','eth_accounts','eth_requestAccounts','wallet_requestPermissions','wallet_getPermissions','wallet_switchEthereumChain','wallet_addEthereumChain'];
 const EVENTS=['accountsChanged','chainChanged'];
 client.on('session_proposal',async(p)=>{
  const meta=p.params.proposer.metadata||{};
  console.log('proposal',JSON.stringify(meta));
  let wcOrigin; try{wcOrigin=gate.normalizeWcOrigin(meta.url);gate.checkWcSession(meta.url);}catch(e){await client.reject({id:p.id,reason:{code:5000,message:e.message}});console.log('rejected',e.message);return;}
  const namespaces={};
  const add=src=>{for(const[k,ns]of Object.entries(src||{})){const chains=(ns.chains||[]).filter(c=>CHAINS[c]);if(!chains.length)continue;namespaces[k]={chains,methods:(ns.methods||[]).filter(m=>METHODS.includes(m)),events:(ns.events||[]).filter(e=>EVENTS.includes(e)),accounts:chains.map(c=>c+':'+baseWallet.address)};}};
  add(p.params.requiredNamespaces);add(p.params.optionalNamespaces);
  if(!Object.keys(namespaces).length){await client.reject({id:p.id,reason:{code:5100,message:'chain tidak didukung'}});console.log('rejected');return;}
  const{acknowledged}=await client.approve({id:p.id,namespaces});
  const s=await acknowledged();approvedSessions.set(s.topic,wcOrigin);console.log('SESSION APPROVED',s.topic,wcOrigin);
 });
 client.on('session_request',async(ev)=>{
  const{topic,params,id}=ev;const{request,chainId}=params;
  console.log('request',chainId,request.method,JSON.stringify(request.params).slice(0,500));
  try{
   if(!CHAINS[chainId])throw new Error('chain tidak didukung '+chainId);
   const provider=new ethers.JsonRpcProvider(CHAINS[chainId],Number(chainId.split(':')[1]));
   const wallet=baseWallet.connect(provider);
   let result;
   const cid=Number(chainId.split(':')[1]);
   // Only sessions approved in THIS process, bound to the origin approved
   // at pairing. Restored/unknown topics and peer-metadata changes after
   // pairing are rejected instead of re-trusting self-claimed metadata.
   const origin=approvedSessions.get(topic);
   if(!origin)throw new Error('STOP sesi WalletConnect tidak dikenal/belum disetujui di proses ini, pairing ulang');
   if(gate.normalizeWcOrigin((client.session.get(topic).peer.metadata||{}).url)!==origin)throw new Error('STOP origin peer WalletConnect berubah dari yang disetujui');
   if(request.method==='personal_sign'){if(request.params[1]&&String(request.params[1]).toLowerCase()!==wallet.address.toLowerCase())throw new Error('STOP personal_sign untuk alamat lain');const bytes=ethers.getBytes(request.params[0]);gate.checkSign(bytes,origin);result=await wallet.signMessage(bytes);}
   else if(request.method==='eth_signTypedData_v4'){if(request.params[0]&&String(request.params[0]).toLowerCase()!==wallet.address.toLowerCase())throw new Error('STOP typed-data untuk alamat lain');const t=typeof request.params[1]==='string'?JSON.parse(request.params[1]):request.params[1];gate.checkTyped(t,cid,origin);delete t.types.EIP712Domain;result=await wallet.signTypedData(t.domain,t.types,t.message);}
   else if(request.method==='eth_sendTransaction'){
     const norm=validate.validateTx(request.params[0],{from:wallet.address});
     const tx={...request.params[0],to:norm.to,data:norm.data,value:norm.value};const value=tx.value;
     const net=await provider.getNetwork();if(Number(net.chainId)!==cid)throw new Error('STOP RPC chain tidak cocok');
     validate.assertContractTarget(await provider.getCode(tx.to),tx.data);
     await provider.call({from:wallet.address,to:tx.to,data:tx.data,value});
     const est=await provider.estimateGas({from:wallet.address,to:tx.to,data:tx.data,value});
     const gasLimit=tx.gas!=null?BigInt(tx.gas):(tx.gasLimit!=null?BigInt(tx.gasLimit):est*12n/10n);
     const fee=await provider.getFeeData();const netFee=fee.maxFeePerGas||fee.gasPrice||0n;
     const g=gate.checkTx({...tx,gas:gasLimit,maxFeePerGas:netFee},cid,origin); // maxGas + fee caps
     const feeFields=fee.maxFeePerGas?{maxFeePerGas:g.feePerGas,maxPriorityFeePerGas:(fee.maxPriorityFeePerGas||0n)>g.feePerGas?g.feePerGas:(fee.maxPriorityFeePerGas||0n)}:{gasPrice:g.feePerGas};
     const sent=await wallet.sendTransaction({to:tx.to,data:tx.data,value,gasLimit:g.gasLimit,...feeFields});
     console.log('tx sent',sent.hash);const rc=await sent.wait();console.log('tx status',rc.status);
     result=sent.hash;
   }
   else if(request.method==='wallet_requestPermissions'||request.method==='wallet_getPermissions'){result=[{parentCapability:'eth_accounts',caveats:[{type:'restrictReturnedAccounts',value:[wallet.address]}]}];}
   else if(request.method==='eth_accounts'||request.method==='eth_requestAccounts'){result=[wallet.address];}
   else if(request.method==='wallet_switchEthereumChain'||request.method==='wallet_addEthereumChain'){result=null;}
   else throw new Error('unsupported '+request.method);
   await client.respond({topic,response:{id,jsonrpc:'2.0',result}});
   console.log('responded',request.method,String(result).slice(0,80));
  }catch(e){
   console.log('ERROR',e.message);
   await client.respond({topic,response:{id,jsonrpc:'2.0',error:{code:4001,message:e.message}}});
  }
 });
 await client.pair({uri});
 console.log('paired listening');
})();

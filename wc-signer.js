// "MetaMask kita" - WalletConnect signer wallet agent. Pair dari /tmp/wallet-direct/wc-uri.txt
// Tx hanya jalan kalau ada file approval cocok: /tmp/wallet-direct/approve.json {to,data,value} dibuat setelah user approve di chat. Value default harus 0.
process.env.GLOBAL_AGENT_HTTPS_PROXY=process.env.https_proxy||process.env.HTTPS_PROXY||'';
process.env.GLOBAL_AGENT_HTTP_PROXY=process.env.http_proxy||process.env.HTTP_PROXY||'';
try{require('/home/hatch/workspace/tools/ammora/node_modules/global-agent').bootstrap();}catch(e){try{require('global-agent').bootstrap();}catch{}}
const fs=require('fs');
const SignClient=require('@walletconnect/sign-client').default;
const {ethers}=require('ethers');
const CHAINS={'eip155:57073':'https://rpc-gel.inkonchain.com','eip155:8453':'https://mainnet.base.org','eip155:1':'https://ethereum-rpc.publicnode.com','eip155:56':'https://bsc-dataseed.bnbchain.org','eip155:763373':'https://rpc-gel-sepolia.inkonchain.com'};
const key=fs.readFileSync(process.env.AGENT_WALLET_KEY_FILE||'./evm.key','utf8').trim();
const baseWallet=new ethers.Wallet(key);
console.log('wallet',baseWallet.address);
(async()=>{
 const uri=fs.readFileSync('/tmp/wallet-direct/wc-uri.txt','utf8').trim();
 const client=await SignClient.init({projectId:process.env.WALLETCONNECT_PROJECT_ID||'',metadata:{name:'Gula Agent Wallet',description:'Muse-held agent wallet',url:'https://muse.ai',icons:[]}});
 client.on('session_proposal',async(p)=>{
  console.log('proposal',JSON.stringify(p.params.proposer.metadata));
  const namespaces={};
  const add=src=>{for(const[k,ns]of Object.entries(src||{})){const chains=(ns.chains||[]).filter(c=>CHAINS[c]);if(!chains.length)continue;namespaces[k]={chains,methods:ns.methods,events:ns.events,accounts:chains.map(c=>c+':'+baseWallet.address)};}};
  add(p.params.requiredNamespaces);add(p.params.optionalNamespaces);
  if(!Object.keys(namespaces).length){await client.reject({id:p.id,reason:{code:5100,message:'chain tidak didukung'}});console.log('rejected');return;}
  const{acknowledged}=await client.approve({id:p.id,namespaces});
  const s=await acknowledged();console.log('SESSION APPROVED',s.topic);
 });
 client.on('session_request',async(ev)=>{
  const{topic,params,id}=ev;const{request,chainId}=params;
  console.log('request',chainId,request.method,JSON.stringify(request.params).slice(0,500));
  try{
   if(!CHAINS[chainId])throw new Error('chain tidak didukung '+chainId);
   const provider=new ethers.JsonRpcProvider(CHAINS[chainId],Number(chainId.split(':')[1]));
   const wallet=baseWallet.connect(provider);
   let result;
   if(request.method==='personal_sign'){result=await wallet.signMessage(ethers.getBytes(request.params[0]));}
   else if(request.method==='eth_signTypedData_v4'){if(!fs.existsSync('/tmp/wallet-direct/approve-typed.json'))throw new Error('STOP typed-data butuh approval user');fs.unlinkSync('/tmp/wallet-direct/approve-typed.json');const t=JSON.parse(request.params[1]);delete t.types.EIP712Domain;result=await wallet.signTypedData(t.domain,t.types,t.message);}
   else if(request.method==='eth_sendTransaction'){
     const tx=request.params[0];const value=BigInt(tx.value||'0x0');
     let ap=null;try{ap=JSON.parse(fs.readFileSync('/tmp/wallet-direct/approve.json','utf8'));}catch{}
     const ok=ap&&ap.to.toLowerCase()===tx.to.toLowerCase()&&(ap.data||'0x')===(tx.data||'0x')&&BigInt(ap.value||0)===value;
     if(!ok)throw new Error('STOP belum ada approval user untuk tx ini: to='+tx.to+' value='+value+' data='+(tx.data||'').slice(0,42));
     fs.renameSync('/tmp/wallet-direct/approve.json','/tmp/wallet-direct/approve.claimed.json');await provider.call({from:wallet.address,to:tx.to,data:tx.data,value});
     const sent=await wallet.sendTransaction({to:tx.to,data:tx.data,value,gasLimit:tx.gas?BigInt(tx.gas):undefined});
     console.log('tx sent',sent.hash);const rc=await sent.wait();console.log('tx status',rc.status);
     fs.unlinkSync('/tmp/wallet-direct/approve.claimed.json');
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

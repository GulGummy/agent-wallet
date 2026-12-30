(function(){
 const listeners={}, pending=new Map(); let seq=0;
 // Relay via content script + background SW: page CSP connect-src blocks
 // direct fetch to the local signer on strict-CSP dapps.
 function relay(path,body){
   return new Promise((resolve,reject)=>{
     const id=++seq;
     const timer=setTimeout(()=>{pending.delete(id);reject(Object.assign(new Error('signer timeout'),{code:4001}));},120000);
     pending.set(id,{resolve,reject,timer});
     window.postMessage({__agentWallet:'request',id,path,body},window.location.origin);
   });
 }
 window.addEventListener('message',(ev)=>{
   if(ev.source!==window||!ev.data||ev.data.__agentWallet!=='response')return;
   const p=pending.get(ev.data.id); if(!p)return;
   pending.delete(ev.data.id); clearTimeout(p.timer); p.resolve(ev.data.resp);
 });
 async function rpc(method,params){
   const j=await relay('/rpc',{method,params});
   if(j.error) throw Object.assign(new Error(j.error.message),{code:j.error.code}); return j.result;
 }
 const provider={isMetaMask:true,isAgentWallet:true,
  request:({method,params})=>rpc(method,params||[]),
  on:(e,f)=>{(listeners[e]=listeners[e]||[]).push(f);},
  removeListener:(e,f)=>{listeners[e]=(listeners[e]||[]).filter(x=>x!==f);},
  enable:()=>rpc('eth_requestAccounts',[]),
 };
 window.ethereum=provider;
 window.dispatchEvent(new Event('ethereum#initialized'));
 const info={uuid:'agent-wallet',name:'MetaMask',icon:'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjwvc3ZnPg==',rdns:'io.metamask'};
 const announce=()=>window.dispatchEvent(new CustomEvent('eip6963:announceProvider',{detail:Object.freeze({info,provider})}));
 window.addEventListener('eip6963:requestProvider',announce); announce();
 window.solana={isPhantom:true,isConnected:false,publicKey:null,
  connect:async()=>{const r=await relay('/solana-address');if(r.error||!r.address)throw new Error((r.error&&r.error.message)||'solana address kosong');window.solana.isConnected=true;window.solana.publicKey={toString:()=>r.address,toBase58:()=>r.address};return{publicKey:window.solana.publicKey};},
  disconnect:async()=>{window.solana.isConnected=false;window.solana.publicKey=null;},
  signMessage:async(msg)=>{const r=await relay('/solana-sign',{message:Array.from(msg)});if(r.error||!r.signature)throw new Error((r.error&&r.error.message)||'solana sign ditolak');return{signature:new Uint8Array(r.signature),publicKey:window.solana.publicKey};}};
})();

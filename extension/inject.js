(function(){
 const listeners={};
 async function rpc(method,params){
   const r=await fetch('http://127.0.0.1:8791/rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({method,params})});
   const j=await r.json(); if(j.error) throw Object.assign(new Error(j.error.message),{code:j.error.code}); return j.result;
 }
 const provider={isMetaMask:true,isAgentWallet:true,
  request:({method,params})=>rpc(method,params||[]),
  on:(e,f)=>{(listeners[e]=listeners[e]||[]).push(f);},
  removeListener:(e,f)=>{listeners[e]=(listeners[e]||[]).filter(x=>x!==f);},
  enable:()=>rpc('eth_requestAccounts',[]),
 };
 window.ethereum=provider;
 window.dispatchEvent(new Event('ethereum#initialized'));
 // EIP-6963 announce
 const info={uuid:'agent-wallet',name:'MetaMask',icon:'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjwvc3ZnPg==',rdns:'io.metamask'};
 const announce=()=>window.dispatchEvent(new CustomEvent('eip6963:announceProvider',{detail:Object.freeze({info,provider})}));
 window.addEventListener('eip6963:requestProvider',announce); announce();
})();
// Solana provider (Phantom-like minimal)
window.solana={isPhantom:true,isConnected:false,publicKey:null,
 connect:async()=>{const r=await fetch('http://127.0.0.1:8791/solana-address').then(x=>x.json());window.solana.isConnected=true;window.solana.publicKey={toString:()=>r.address};return{publicKey:window.solana.publicKey};},
 signMessage:async(msg)=>{const r=await fetch('http://127.0.0.1:8791/solana-sign',{method:'POST',body:JSON.stringify({message:Array.from(msg)})}).then(x=>x.json());return{signature:new Uint8Array(r.signature)};}};

// MetaMask-like direct signer for agent wallet. Dry-run default.
// Usage: node sign.js --chain ink --to 0x.. --data 0x.. [--value 0] [--send --approved]
const fs=require('fs');
const {ethers}=require('./node_modules/ethers');
const CHAINS={ink:{id:57073,rpc:'https://rpc-gel.inkonchain.com',sym:'ETH'},base:{id:8453,rpc:'https://mainnet.base.org',sym:'ETH'},eth:{id:1,rpc:'https://ethereum-rpc.publicnode.com',sym:'ETH'},bsc:{id:56,rpc:'https://bsc-dataseed.bnbchain.org',sym:'BNB'},inksep:{id:763373,rpc:'https://rpc-gel-sepolia.inkonchain.com',sym:'ETH'}};
const a={};process.argv.slice(2).forEach((v,i,arr)=>{if(v.startsWith('--'))a[v.slice(2)]=arr[i+1]&&!arr[i+1].startsWith('--')?arr[i+1]:true;});
(async()=>{
 const c=CHAINS[a.chain||'ink']; if(!c)throw new Error('chain?');
 const provider=new ethers.JsonRpcProvider(c.rpc,c.id);
 const wallet=new ethers.Wallet(fs.readFileSync(process.env.AGENT_WALLET_KEY_FILE||'./evm.key','utf8').trim(),provider);
 const to=a.to, data=a.data||'0x', value=ethers.parseEther(String(a.value||'0'));
 console.log('wallet',wallet.address,'chain',a.chain||'ink','to',to,'value',ethers.formatEther(value),c.sym,'selector',data.slice(0,10));
 if(value>0n && !a['allow-value'])throw new Error('STOP value>0 tanpa --allow-value (approval khusus)');
 const bal=await provider.getBalance(wallet.address);
 console.log('saldo',ethers.formatEther(bal),c.sym);
 // simulate
 try{const r=await provider.call({from:wallet.address,to,data,value});console.log('simulasi OK',r.slice(0,66));}
 catch(e){console.log('simulasi REVERT',e.shortMessage||e.message);process.exit(2);}
 const gas=await provider.estimateGas({from:wallet.address,to,data,value});
 const fee=await provider.getFeeData();
 const cost=gas*(fee.maxFeePerGas||fee.gasPrice||0n);
 console.log('gas',gas.toString(),'est fee',ethers.formatEther(cost),c.sym);
 if(bal<value+cost)throw new Error('STOP saldo kurang untuk value+gas');
 if(!a.send){console.log('DRY-RUN saja. Kirim: tambah --send --approved');return;}
 if(!a.approved)throw new Error('STOP butuh --approved (persetujuan user)');
 const tx=await wallet.sendTransaction({to,data,value,gasLimit:gas*12n/10n});
 console.log('tx',tx.hash);
 const rc=await tx.wait();console.log('status',rc.status,'block',rc.blockNumber,'fee',ethers.formatEther(rc.gasUsed*rc.gasPrice),c.sym);
})();

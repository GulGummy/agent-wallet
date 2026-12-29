// Fast pre-sign check (<2s target): selector, value, dangerous functions. No network.
const DANGER={'0x095ea7b3':'approve token','0xa22cb465':'setApprovalForAll','0x23b872dd':'transferFrom','0x42842e0e':'safeTransferFrom','0x2e1a7d4d':'withdraw','0x853828b6':'burnFrom','0xd505accf':'permit','0x39509351':'increaseAllowance'};
function check(tx){const sel=(tx.data||'0x').slice(0,10).toLowerCase();const value=BigInt(tx.value||0);
 return {selector:sel,value:value.toString(),danger:DANGER[sel]||null,block:!!DANGER[sel]};}
if(require.main===module)console.log(check({data:process.argv[2]||'0x',value:process.argv[3]||0}));
module.exports={check};

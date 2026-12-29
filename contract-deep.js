// Deep contract check (parallel, not blocking mint): bytecode flags.
async function deep(provider,to){const code=await provider.getCode(to);
 const flags=[];if(code==='0x')flags.push('bukan kontrak');
 if(code.includes('40c10f19'))flags.push('ada mint()');
 if(code.includes('f2fde38b'))flags.push('ada transferOwnership');
 if(code.includes('8456cb59'))flags.push('ada pause');
 if(code.includes('095ea7b3'))flags.push('ada approve');
 return {to,codeBytes:(code.length-2)/2,flags};}
module.exports={deep};

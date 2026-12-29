// Fast pre-sign check: selector, value, dangerous functions, including
// danger wrapped inside multicall/aggregate batches. No network.
// Returns every danger selector found (outer + nested); gate.js requires
// allowDanger to list ALL of them.
const DANGER = {
  '0x095ea7b3': 'approve token', '0xa22cb465': 'setApprovalForAll',
  '0x23b872dd': 'transferFrom', '0x42842e0e': 'safeTransferFrom',
  '0xb88d4fde': 'safeTransferFrom(data)', '0xa9059cbb': 'transfer',
  '0x2e1a7d4d': 'withdraw', '0x853828b6': 'burnFrom',
  '0xd505accf': 'permit', '0x39509351': 'increaseAllowance',
  '0x87517c45': 'permit2 approve',
  '0xac9650d8': 'multicall(bytes[])', '0x5ae401dc': 'multicall(uint256,bytes[])',
  '0x252dba42': 'aggregate((address,bytes)[])', '0xbce38bd7': 'tryAggregate(bool,(address,bytes)[])',
  '0x82ad56cb': 'aggregate3((address,bool,bytes)[])', '0x174dea71': 'aggregate3Value((address,bool,uint256,bytes)[])',
};
const word = (hex, byteOff) => { const s = hex.slice(byteOff * 2, byteOff * 2 + 64); return s.length === 64 ? BigInt('0x' + s) : null; };
function decodeBytesArray(hex, headOff) {
  const out = [], rel = word(hex, headOff); if (rel == null) return out;
  const base = 4 + Number(rel), len = word(hex, base); if (len == null || len > 256n) return out;
  for (let i = 0; i < Number(len); i++) {
    const off = word(hex, base + 32 + i * 32); if (off == null) continue;
    const at = base + 32 + Number(off), n = word(hex, at); if (n == null || n > 1000000n) continue;
    out.push('0x' + hex.slice((at + 32) * 2, (at + 32 + Number(n)) * 2));
  }
  return out;
}
function decodeTupleBytesArray(hex, headOff, bytesField) {
  const out = [], rel = word(hex, headOff); if (rel == null) return out;
  const base = 4 + Number(rel), len = word(hex, base); if (len == null || len > 256n) return out;
  for (let i = 0; i < Number(len); i++) {
    const off = word(hex, base + 32 + i * 32); if (off == null) continue;
    const tuple = base + 32 + Number(off);
    const boff = word(hex, tuple + bytesField * 32); if (boff == null) continue;
    const at = tuple + Number(boff), n = word(hex, at); if (n == null || n > 1000000n) continue;
    out.push('0x' + hex.slice((at + 32) * 2, (at + 32 + Number(n)) * 2));
  }
  return out;
}
function innerCalls(sel, hex) {
  if (sel === '0xac9650d8') return decodeBytesArray(hex, 4);
  if (sel === '0x5ae401dc') return decodeBytesArray(hex, 36);
  if (sel === '0x252dba42') return decodeTupleBytesArray(hex, 4, 1);
  if (sel === '0xbce38bd7') return decodeTupleBytesArray(hex, 36, 1);
  if (sel === '0x82ad56cb') return decodeTupleBytesArray(hex, 4, 2);
  if (sel === '0x174dea71') return decodeTupleBytesArray(hex, 4, 3);
  return [];
}
function collect(data, depth, out) {
  const hex = String(data || '0x').replace(/^0x/, '').toLowerCase();
  const sel = '0x' + hex.slice(0, 8);
  if (DANGER[sel]) out.push({ selector: sel, name: DANGER[sel] });
  if (depth < 3) for (const inner of innerCalls(sel, hex)) collect(inner, depth + 1, out);
  return sel;
}
function check(tx) {
  const dangers = [], sel = collect(tx.data || '0x', 0, dangers);
  const value = BigInt(tx.value || 0);
  return { selector: sel, value: value.toString(), dangers,
    danger: dangers.length ? dangers.map(d => d.name).join(', ') : null, block: dangers.length > 0 };
}
if (require.main === module) console.log(check({ data: process.argv[2] || '0x', value: process.argv[3] || 0 }));
module.exports = { check, DANGER };

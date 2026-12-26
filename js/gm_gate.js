// AoA Instant Render: access gate. [2026-11-22] OPEN TO EVERYONE for now (owner's call): no wallet, no holder check,
// any Alien # 1..3333. To switch the holder gate on later: set GATE.holdersOnly = true and implement connect() +
// owns() below with the shared Glyph + WalletConnect login (js/wallet.js, Reown project 8d346f95…) and
// balanceOf / ownerOf on ApeChain (chain 33139, contract below). Nothing else in gm_tool.js has to change: it only
// calls access(id). The daily quota (js/gm_quota.js + api/quota.js) can then key on the signed wallet instead of IP.
export const GATE = {
  holdersOnly: false,
  chainId: 33139,
  contract: '0xf32af230cb32db30e81dcc8fc88b88dbe989cae6',
  rpc: 'https://rpc.apechain.com/http',
};

// -> { ok: true } or { ok: false, reason: 'connect' | 'not-holder' | 'not-owner', msg }
export async function access(/* id */) {
  if (!GATE.holdersOnly) return { ok: true, open: true };
  return { ok: false, reason: 'connect', msg: 'Holder login is not switched on yet.' };
}

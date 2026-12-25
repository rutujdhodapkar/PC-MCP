import { createHash, timingSafeEqual } from 'node:crypto';
export function validRedirect(value) {
 try { const u=new URL(value); return u.protocol==='https:' || (u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)); } catch { return false; }
}
export function pkceChallenge(verifier) { return createHash('sha256').update(String(verifier)).digest('base64url'); }
export function verifyPkce(verifier,challenge) {
 const a=Buffer.from(pkceChallenge(verifier)),b=Buffer.from(String(challenge||''));
 return verifier.length>=43&&verifier.length<=128&&a.length===b.length&&timingSafeEqual(a,b);
}
export function parseScopes(value='pc:read') {
 const allowed=new Set(['pc:read','pc:command','pc:admin']);
 const scopes=String(value).split(/\s+/).filter(Boolean);
 return [...new Set(scopes)].filter(x=>allowed.has(x));
}

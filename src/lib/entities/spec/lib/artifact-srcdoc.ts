const CDNS = 'https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com';

// A URL can carry data out, so nothing loads from outside these CDNs. CSP cannot stop the frame navigating itself.
const CSP = `default-src 'none'; script-src 'unsafe-inline' ${CDNS}; style-src 'unsafe-inline' ${CDNS}; font-src data: ${CDNS}; img-src data: blob:; media-src data: blob:`;

export const ARTIFACT_MESSAGE = 'briefline';

const BRIDGE = `(()=>{const w=new Map();let n=0;
addEventListener('message',e=>{const m=e.data;if(!m||m.${ARTIFACT_MESSAGE}!=='reply')return;const p=w.get(m.id);if(!p)return;w.delete(m.id);m.ok?p.res(m.result):p.rej(new Error(m.message))});
const call=(op,a)=>new Promise((res,rej)=>{const id=++n;w.set(id,{res,rej});parent.postMessage({${ARTIFACT_MESSAGE}:'call',id,op,...a},'*')});
window.briefline={db:{
get:(collection,doc)=>call('get',{collection,doc}),
set:(collection,doc,data)=>call('set',{collection,doc,data}),
list:(collection)=>call('list',{collection}),
delete:(collection,doc)=>call('delete',{collection,doc})}};})();`;

const HEAD = `<meta http-equiv="Content-Security-Policy" content="${CSP}"><script>${BRIDGE}</script>`;

/** Puts the policy and the bridge first in the head, so the page's own scripts can use them. */
export function artifactSrcdoc(html: string): string {
	const afterHead = html.match(/<head(\s[^>]*)?>/i);
	if (afterHead) return html.replace(afterHead[0], afterHead[0] + HEAD);
	const afterHtml = html.match(/<html(\s[^>]*)?>/i);
	if (afterHtml) return html.replace(afterHtml[0], `${afterHtml[0]}<head>${HEAD}</head>`);
	return `<!doctype html><head>${HEAD}</head>${html}`;
}

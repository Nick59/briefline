const CDNS = 'https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com';

// A URL can carry data out, so nothing loads from outside these CDNs. CSP cannot stop the frame navigating itself.
// The frame keeps allow-forms so submit handlers fire; form-action stops a native submit from leaving.
const CSP = `default-src 'none'; script-src 'unsafe-inline' ${CDNS}; style-src 'unsafe-inline' ${CDNS}; font-src data: ${CDNS}; img-src data: blob:; media-src data: blob:; form-action 'none'`;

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

// A meta policy covers only what follows it, so it goes before anything the page wrote.
// The parser moves it into the head; only the doctype may precede it, to keep standards mode.
export function artifactSrcdoc(html: string): string {
	const doctype = html.match(/^\s*<!doctype[^>]*>/i)?.[0] ?? '';
	return `${doctype.trim() || '<!doctype html>'}${HEAD}${html.slice(doctype.length)}`;
}

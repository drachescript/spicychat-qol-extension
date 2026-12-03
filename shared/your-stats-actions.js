/* Strict, body-free classification of known native mutation routes. */
(()=>{'use strict';const id='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}',rx=s=>new RegExp('^'+s+'/?$','i');
const rules=[['DELETE',rx('/conversations/'+id+'/messages'),'conversation-clear'],['PATCH',rx('/conversation/'+id),'conversation-update'],['POST',rx('/lorebooks/'+id+'/entries'),'lorebook-entry-create'],['DELETE',rx('/lorebooks/'+id+'/entries/'+id),'lorebook-entry-delete'],['PATCH',rx('/v2/characters/'+id),'character-update'],['POST',rx('/rulebooks'),'rulebook-create'],['POST',rx('/rulebooks/'+id+'/attach'),'rulebook-attach']];
const kinds=new Set(rules.map(x=>x[2]));function classify(method,url){try{const u=new URL(url);if(u.protocol!=='https:'||!['prod.nd-api.com','ts-lb.nd-api.com'].includes(u.hostname))return null;return rules.find(([m,p])=>m===method&&p.test(u.pathname))?.[2]||null;}catch{return null;}}
const api={classify,kinds};if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.DSQStatsActions=api;
})();

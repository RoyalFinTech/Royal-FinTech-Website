/* Royal FinTech shared CMS browser client. Public methods expose published content/settings only. */
(function(window){
"use strict";
const C=Object.freeze({url:"https://lqpfyanfbyafnfmexmuu.supabase.co",key:"sb_publishable_H06Z3HcJ1A2NYmHDMn7qZQ_5JH_-9mT",fn:"cms"});
const endpoint=q=>C.url+"/functions/v1/"+C.fn+"?"+new URLSearchParams(q).toString();
const headers=t=>{const h={"Content-Type":"application/json",apikey:C.key};if(t)h.Authorization="Bearer "+t;return h;};
async function parse(r){const b=await r.json().catch(()=>({}));if(!r.ok){const e=new Error(b.error||"CMS request failed");e.status=r.status;throw e;}return b;}
async function get(q,t){return parse(await fetch(endpoint(q),{headers:headers(t)}));}
async function post(a,p,t){if(!t)throw new Error("Sign in with an authorized administrator account.");return parse(await fetch(endpoint({action:a}),{method:"POST",headers:headers(t),body:JSON.stringify(p||{})}));}
window.RFCMS=Object.freeze({
 publicContent:o=>get({action:"public_content",key:o&&o.key||"",type:o&&o.type||"",locale:o&&o.locale||"en"}),
 publicSettings:()=>get({action:"public_settings"}),
 list:(o,t)=>get({action:"list",type:o&&o.type||"all",status:o&&o.status||"all",locale:o&&o.locale||"",q:o&&o.q||"",page:String(o&&o.page||0),page_size:String(o&&o.pageSize||50)},t),
 history:(key,locale,t)=>get({action:"history",key,locale:locale||"en"},t),
 settings:t=>get({action:"settings"},t),
 save:(p,t)=>post("save",p,t),publish:(id,t)=>post("publish",{id},t),
 unpublish:(id,t)=>post("unpublish",{id},t),archive:(id,t)=>post("archive",{id},t),
 saveSetting:(p,t)=>post("save_setting",p,t)
});
})(window);

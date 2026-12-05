(function(window,document){
"use strict";
var selectedId=null;
function token(){try{return sessionStorage.getItem("rft_admin_access_token")||"";}catch(e){return "";}}
function byId(id){return document.getElementById(id);}
function val(id){var n=byId(id);return n?n.value:"";}
function set(id,v){var n=byId(id);if(n)n.value=v==null?"":String(v);}
function status(message,isError){var n=byId("rftCmsStatus");if(n){n.textContent=message;n.style.color=isError?"#d97757":"var(--muted)";}}
function reset(){selectedId=null;["rftCmsKey","rftCmsTitle","rftCmsSlug"].forEach(function(id){set(id,"");});set("rftCmsType","page");set("rftCmsLocale","en");set("rftCmsJson","{}");if(byId("rftCmsPublishBtn"))byId("rftCmsPublishBtn").disabled=true;}
window.rftCmsNew=reset;
window.rftCmsRefresh=async function(){
 if(!window.RFCMS){status("CMS client did not load. Refresh the page.",true);return;}
 if(!token()){status("Sign in with an authorized administrator account.",true);return;}
 status("Loading shared content…");
 try{
  var result=await window.RFCMS.list({page:0,pageSize:100},token()),host=byId("rftCmsList");
  if(!host)return;host.replaceChildren();
  (result.data||[]).forEach(function(item){
   var row=document.createElement("div");row.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:10px;border:1px solid var(--gborder);border-radius:10px";
   var info=document.createElement("div"),title=document.createElement("strong"),meta=document.createElement("div");
   title.textContent=item.title||item.content_key;meta.textContent=item.content_key+" · "+item.content_type+" · "+item.locale+" · "+item.status+" · v"+item.version;meta.style.cssText="font-size:.8rem;color:var(--muted);margin-top:3px";info.append(title,meta);
   var edit=document.createElement("button");edit.type="button";edit.className="btn btn-outline btn-sm";edit.textContent="Edit";
   edit.addEventListener("click",function(){selectedId=item.id;set("rftCmsKey",item.content_key);set("rftCmsType",item.content_type);set("rftCmsLocale",item.locale);set("rftCmsTitle",item.title);set("rftCmsSlug",item.slug||"");set("rftCmsJson",JSON.stringify(item.content||{},null,2));if(byId("rftCmsPublishBtn"))byId("rftCmsPublishBtn").disabled=false;status("Editing "+item.content_key+" · "+item.status);});
   row.append(info,edit);host.append(row);
  });
  if(!(result.data||[]).length){var empty=document.createElement("p");empty.textContent="No CMS records yet. Create the first draft above.";empty.style.color="var(--muted)";host.append(empty);}
  status("Connected · "+(result.count||0)+" CMS record(s) loaded from Supabase.");
  await window.rftCmsLoadCompany();
 }catch(error){status(error.message||"Could not load CMS records.",true);}
};
window.rftCmsSave=async function(){
 try{
  if(!token())throw new Error("Administrator sign-in is required.");
  var content=JSON.parse(val("rftCmsJson")||"{}");
  var result=await window.RFCMS.save({content_key:val("rftCmsKey"),content_type:val("rftCmsType"),locale:val("rftCmsLocale")||"en",title:val("rftCmsTitle"),slug:val("rftCmsSlug")||null,content:content},token());
  selectedId=result.data.id;if(byId("rftCmsPublishBtn"))byId("rftCmsPublishBtn").disabled=false;
  status("Draft saved to Supabase · "+result.data.content_key+" · v"+result.data.version);await window.rftCmsRefresh();
 }catch(error){status(error.message||"Could not save CMS draft.",true);}
};
window.rftCmsPublish=async function(){
 try{if(!token()||!selectedId)throw new Error("Select and save a draft before publishing.");var result=await window.RFCMS.publish(selectedId,token());status(result.message+" · version "+result.data.version);await window.rftCmsRefresh();}
 catch(error){status(error.message||"Could not publish content.",true);}
};
window.rftCmsLoadCompany=async function(){
 try{var result=await window.RFCMS.settings(token()),item=(result.data||[]).find(function(x){return x.setting_key==="company.profile";});if(item){set("rftCmsCompanyJson",JSON.stringify(item.setting_value||{},null,2));if(byId("rftCmsCompanyPublic"))byId("rftCmsCompanyPublic").checked=!!item.is_public;}}
 catch(error){console.warn("[Royal FinTech] Company profile load:",error.message);}
};
window.rftCmsSaveCompany=async function(){
 try{if(!token())throw new Error("Administrator sign-in is required.");var value=JSON.parse(val("rftCmsCompanyJson")||"{}");if(!value||Array.isArray(value)||typeof value!=="object")throw new Error("Company profile must be a JSON object.");var result=await window.RFCMS.saveSetting({setting_key:"company.profile",setting_value:value,is_public:!!byId("rftCmsCompanyPublic").checked,description:"Official Royal FinTech company profile and public contact links"},token());status(result.message+" · company.profile");}
 catch(error){status(error.message||"Could not save company profile.",true);}
};
document.addEventListener("click",function(event){var target=event.target;if(target&&target.closest&&target.closest("#adminNavWebsite"))setTimeout(function(){window.rftCmsRefresh();},100);});
})(window,document);

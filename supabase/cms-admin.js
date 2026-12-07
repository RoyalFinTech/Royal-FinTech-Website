(function(window,document){
"use strict";
var selectedId=null;
function token(){try{return sessionStorage.getItem("rft_admin_access_token")||"";}catch(e){return "";}}
function byId(id){return document.getElementById(id);}
function val(id){var n=byId(id);return n?n.value:"";}
function set(id,v){var n=byId(id);if(n)n.value=v==null?"":String(v);}
function status(message,isError){var n=byId("rftCmsStatus");if(n){n.textContent=message;n.style.color=isError?"#d97757":"var(--muted)";}}
function button(label,handler){var b=document.createElement("button");b.type="button";b.className="btn btn-outline btn-sm";b.textContent=label;b.addEventListener("click",handler);return b;}
function reset(){selectedId=null;["rftCmsKey","rftCmsTitle","rftCmsSlug","rftCmsVisualHeading","rftCmsVisualDescription","rftCmsVisualIcon","rftCmsVisualImageUrl","rftCmsVisualAlt","rftCmsVisualVideoUrl","rftCmsVisualButtonLabel","rftCmsVisualButtonUrl"].forEach(function(id){set(id,"");});set("rftCmsType","page");set("rftCmsLocale","en");set("rftCmsJson","{}");if(byId("rftCmsPublishBtn"))byId("rftCmsPublishBtn").disabled=true;window.rftCmsPreview&&window.rftCmsPreview();}
window.rftCmsNew=reset;
window.rftCmsPreview=function(){
 var host=byId("rftCmsVisualPreview");if(!host)return;host.replaceChildren();
 var icon=document.createElement("span");icon.textContent=val("rftCmsVisualIcon")||"✨";
 var body=document.createElement("div"),heading=document.createElement("strong"),description=document.createElement("small");
 heading.textContent=val("rftCmsVisualHeading")||"Your content preview";description.textContent=val("rftCmsVisualDescription")||"Your image, video and wording will appear here as you prepare the draft.";
 body.append(heading,description);host.append(icon,body);
 function safePreview(value){try{var u=new URL(value);return ["https:","http:"].includes(u.protocol)?u.href:"";}catch(e){return "";}}
 var imageUrl=safePreview(val("rftCmsVisualImageUrl")),videoUrl=safePreview(val("rftCmsVisualVideoUrl"));
 if(videoUrl){var video=document.createElement("video");video.src=videoUrl;video.controls=true;video.playsInline=true;video.preload="metadata";if(imageUrl)video.poster=imageUrl;video.className="rft-cms-preview-media";host.appendChild(video);}
 else if(imageUrl){var image=document.createElement("img");image.src=imageUrl;image.alt=val("rftCmsVisualAlt")||"Content image preview";image.loading="lazy";image.className="rft-cms-preview-media";host.appendChild(image);}
};
window.rftCmsAttachMedia=async function(asset,destination){
 if(!asset||asset.visibility!=="public"||!asset.public_url){status("Make this file public before adding it to a public page.",true);throw new Error("This file is still private.");}
 if(destination!=="showcase")throw new Error("Please choose a supported public page destination.");
 if(!window.RFCMS)throw new Error("The website content editor is not available.");
 var isVideo=String(asset.mime_type||"").indexOf("video/")===0;
 if(!isVideo&&String(asset.mime_type||"").indexOf("image/")!==0)throw new Error("Only images and videos can be added to the public Showcase.");
 var base=String(asset.file_name||"media").replace(/\\.[^.]+$/,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,72)||"media";
 var key="showcase."+base+"-"+String(asset.id||"").replace(/-/g,"").slice(0,8);
 var heading=asset.alt_text||base.replace(/-/g," ").replace(/\\b\\w/g,function(x){return x.toUpperCase();});
 var content={title:heading,image_alt:asset.alt_text||heading,media_category:asset.category||"general"};
 if(isVideo)content.video_url=asset.public_url;else content.image_url=asset.public_url;
 set("rftCmsKey",key);set("rftCmsType","section");set("rftCmsLocale","en");set("rftCmsTitle",heading);set("rftCmsSlug","showcase/"+base);
 set("rftCmsVisualHeading",heading);set("rftCmsVisualDescription","");set("rftCmsVisualIcon","✨");
 set(isVideo?"rftCmsVisualVideoUrl":"rftCmsVisualImageUrl",asset.public_url);
 if(!isVideo)set("rftCmsVisualAlt",asset.alt_text||heading);
 set("rftCmsJson",JSON.stringify(content,null,2));window.rftCmsPreview();
 var saved=await window.RFCMS.save({content_key:key,content_type:"section",locale:"en",title:heading,slug:"showcase/"+base,content:content},token());
 selectedId=saved.data.id;if(byId("rftCmsPublishBtn"))byId("rftCmsPublishBtn").disabled=false;
 if(typeof window.showPanel==="function")window.showPanel("website");
 await window.rftCmsRefresh();
 status("Showcase draft saved to Supabase. Review the heading and details, then choose Publish selected draft to make it visible on the public website.");
};
document.addEventListener("input",function(event){if(event.target&&/^rftCmsVisual/.test(event.target.id||""))window.rftCmsPreview();});

async function changeState(action,id){
 if(!token())throw new Error("Administrator sign-in is required.");
 var result=action==="publish"?await window.RFCMS.publish(id,token()):action==="unpublish"?await window.RFCMS.unpublish(id,token()):await window.RFCMS.archive(id,token());
 status((result.message||"Content updated")+" · version "+(result.data&&result.data.version||""));
 await window.rftCmsRefresh();
}
async function showHistory(item,host){
 var old=host.querySelector(".rft-cms-history");if(old){old.remove();return;}
 var wrap=document.createElement("div");wrap.className="rft-cms-history";wrap.style.cssText="grid-column:1/-1;padding:10px;border-radius:8px;background:var(--bg2);font-size:.82rem";
 var loading=document.createElement("span");loading.textContent="Loading publication history…";wrap.appendChild(loading);host.appendChild(wrap);
 try{
  var result=await window.RFCMS.history(item.content_key,item.locale,token());wrap.replaceChildren();
  var heading=document.createElement("strong");heading.textContent="Publication history";wrap.appendChild(heading);
  (result.data||[]).forEach(function(entry){var p=document.createElement("p");p.style.cssText="margin:6px 0;color:var(--muted)";p.textContent=entry.action+" · v"+entry.version+" · "+new Date(entry.created_at).toLocaleString();wrap.appendChild(p);});
  if(!(result.data||[]).length){var empty=document.createElement("p");empty.textContent="No publication history recorded yet.";wrap.appendChild(empty);}
 }catch(error){wrap.textContent=error.message||"Could not load publication history.";}
}
window.rftCmsRefresh=async function(){
 if(!window.RFCMS){status("CMS client did not load. Refresh the page.",true);return;}
 if(!token()){status("Sign in with an authorized administrator account.",true);return;}
 status("Loading shared content…");
 try{
  var result=await window.RFCMS.list({page:0,pageSize:100},token()),host=byId("rftCmsList");
  if(!host)return;host.replaceChildren();
  (result.data||[]).forEach(function(item){
   var row=document.createElement("div");row.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:10px;border:1px solid var(--gborder);border-radius:10px";
   var info=document.createElement("div"),title=document.createElement("strong"),meta=document.createElement("div"),actions=document.createElement("div");
   actions.style.cssText="display:flex;gap:6px;flex-wrap:wrap";
   title.textContent=item.title||item.content_key;meta.textContent=item.content_key+" · "+item.content_type+" · "+item.locale+" · "+item.status+" · v"+item.version;meta.style.cssText="font-size:.8rem;color:var(--muted);margin-top:3px";info.append(title,meta);
   var edit=button("Edit",function(){var content=item.content||{};selectedId=item.id;set("rftCmsKey",item.content_key);set("rftCmsType",item.content_type);set("rftCmsLocale",item.locale);set("rftCmsTitle",item.title);set("rftCmsSlug",item.slug||"");set("rftCmsVisualHeading",content.title||content.name||item.title||"");set("rftCmsVisualDescription",content.description||content.desc||content.subtitle||"");set("rftCmsVisualIcon",content.icon||"");set("rftCmsVisualImageUrl",content.image_url||content.logo||"");set("rftCmsVisualAlt",content.image_alt||content.alt||"");set("rftCmsVisualVideoUrl",content.video_url||"");set("rftCmsVisualButtonLabel",content.button_text||"");set("rftCmsVisualButtonUrl",content.button_url||content.link||"");set("rftCmsJson",JSON.stringify(content,null,2));if(byId("rftCmsPublishBtn"))byId("rftCmsPublishBtn").disabled=false;window.rftCmsPreview&&window.rftCmsPreview();status("Editing "+item.content_key+" · "+item.status);});
   actions.appendChild(edit);
   if(item.status!=="published")actions.appendChild(button("Publish",function(){if(window.confirm("Publish "+(item.title||item.content_key)+" to the public website?"))changeState("publish",item.id).catch(function(e){status(e.message,true);});}));
   if(item.status==="published")actions.appendChild(button("Unpublish",function(){if(window.confirm("Unpublish this content from the public website?"))changeState("unpublish",item.id).catch(function(e){status(e.message,true);});}));
   if(item.status!=="archived")actions.appendChild(button("Archive",function(){if(window.confirm("Archive this content? It will no longer appear publicly."))changeState("archive",item.id).catch(function(e){status(e.message,true);});}));
   actions.appendChild(button("History",function(){showHistory(item,row);}));
   row.append(info,actions);host.append(row);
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
  if(!content||typeof content!=="object"||Array.isArray(content))throw new Error("Advanced content must be a JSON object.");
  var heading=val("rftCmsVisualHeading").trim(),description=val("rftCmsVisualDescription").trim(),icon=val("rftCmsVisualIcon").trim(),image=val("rftCmsVisualImageUrl").trim(),imageAlt=val("rftCmsVisualAlt").trim(),video=val("rftCmsVisualVideoUrl").trim(),buttonText=val("rftCmsVisualButtonLabel").trim(),buttonUrl=val("rftCmsVisualButtonUrl").trim();
  if(heading){content.title=heading;if(["service","product"].includes(val("rftCmsType")))content.name=heading;}
  if(description)content.description=description;
  if(icon)content.icon=icon;
  if(image){var imageUrl=new URL(image);if(!["https:","http:"].includes(imageUrl.protocol))throw new Error("Image address must use https:// or http://.");content.image_url=imageUrl.href;}
  if(imageAlt)content.image_alt=imageAlt;
  if(video){var videoUrl=new URL(video);if(!["https:","http:"].includes(videoUrl.protocol))throw new Error("Video address must use https:// or http://.");content.video_url=videoUrl.href;}
  if(buttonText)content.button_text=buttonText;
  if(buttonUrl){var destination=new URL(buttonUrl);if(!["https:","http:"].includes(destination.protocol))throw new Error("Button destination must use https:// or http://.");content.button_url=destination.href;}
  var result=await window.RFCMS.save({content_key:val("rftCmsKey"),content_type:val("rftCmsType"),locale:val("rftCmsLocale")||"en",title:heading||val("rftCmsTitle"),slug:val("rftCmsSlug")||null,content:content},token());
  selectedId=result.data.id;if(byId("rftCmsPublishBtn"))byId("rftCmsPublishBtn").disabled=false;
  status("Draft saved to Supabase · "+result.data.content_key+" · v"+result.data.version);await window.rftCmsRefresh();
 }catch(error){status(error.message||"Could not save CMS draft.",true);}
};
window.rftCmsPublish=async function(){try{if(!token()||!selectedId)throw new Error("Select and save a draft before publishing.");await changeState("publish",selectedId);}catch(error){status(error.message||"Could not publish content.",true);}};
var rftCompanyCache={name:"Royal FinTech Company",email:"royalfintechcompany@gmail.com",phone:"+220 87 407 1510",address:"98M4+25R Royal Africa Holdings, OIC Rd, Old Yundum, The Gambia",website:"https://royalfintech.github.io",socials:{}};
function rftCompanyStatus(message,isError){["rftSocialStatus","rftCmsStatus"].forEach(function(id){var n=byId(id);if(n){n.textContent=message;n.style.color=isError?"#d97757":"var(--muted)";}});}
function rftSetCompanyFields(value){rftCompanyCache=value||rftCompanyCache;set("rftCompanyName",rftCompanyCache.name||"");set("rftCompanyEmail",rftCompanyCache.email||"");set("rftCompanyPhone",rftCompanyCache.phone||"");set("rftCompanyWebsite",rftCompanyCache.website||"");set("rftCompanyAddress",rftCompanyCache.address||"");set("rftCompanyDescription",rftCompanyCache.description||rftCompanyCache.about||"");set("rftCompanyTagline",rftCompanyCache.tagline||"");var s=rftCompanyCache.socials||{};Object.keys({facebook:1,instagram:1,linkedin:1,tiktok:1,youtube:1,x:1}).forEach(function(k){set("rftSocial"+k.charAt(0).toUpperCase()+k.slice(1),s[k]||"");});}
window.rftCmsLoadCompany=async function(){
 try{var result=await window.RFCMS.settings(token()),item=(result.data||[]).find(function(x){return x.setting_key==="company.profile";});if(item){rftCompanyCache=item.setting_value||{};rftSetCompanyFields(rftCompanyCache);if(byId("rftCmsCompanyPublic"))byId("rftCmsCompanyPublic").checked=!!item.is_public;rftCompanyStatus("Your shared company details are connected.");}else{rftSetCompanyFields(rftCompanyCache);rftCompanyStatus("No saved company profile yet. Add your details and save them once.");}}
 catch(error){rftCompanyStatus(error.message||"Could not load company details.",true);}
};
window.rftCmsSaveCompany=async function(){
 try{if(!token())throw new Error("Administrator sign-in is required.");var value=Object.assign({},rftCompanyCache,{name:val("rftCompanyName").trim(),email:val("rftCompanyEmail").trim(),phone:val("rftCompanyPhone").trim(),website:val("rftCompanyWebsite").trim(),address:val("rftCompanyAddress").trim(),description:val("rftCompanyDescription").trim(),tagline:val("rftCompanyTagline").trim()});if(!value.name)throw new Error("Please enter the company name.");if(value.email&&(!value.email.includes("@")||value.email.lastIndexOf(".")<value.email.indexOf("@")+2))throw new Error("Please enter a valid company email address.");if(value.website){var siteUrl;try{siteUrl=new URL(value.website);}catch(_){throw new Error("Please enter a complete website address.");}if(!["https:","http:"].includes(siteUrl.protocol))throw new Error("Website address must start with https:// or http://.");value.website=siteUrl.href;}var result=await window.RFCMS.saveSetting({setting_key:"company.profile",setting_value:value,is_public:!!byId("rftCmsCompanyPublic").checked,description:"Official Royal FinTech company profile and public contact links"},token());rftCompanyCache=value;rftCompanyStatus("Company details saved. The public website has been refreshed.");status(result.message+" · company.profile");if(window.RFT_PUBLIC_CMS)await window.RFT_PUBLIC_CMS.refresh();}
 catch(error){rftCompanyStatus(error.message||"Could not save company details.",true);}
};
window.rftSocialRefresh=async function(){await window.rftCmsLoadCompany();};
window.rftSocialSave=async function(){
 try{if(!token())throw new Error("Administrator sign-in is required.");var socials={};["facebook","instagram","linkedin","tiktok","youtube","x"].forEach(function(k){var value=val("rftSocial"+k.charAt(0).toUpperCase()+k.slice(1)).trim();if(value){var u=new URL(value);if(!["https:","http:"].includes(u.protocol))throw new Error("Use a valid web address for "+k+".");socials[k]=u.href;}});var value=Object.assign({},rftCompanyCache,{socials:socials});var result=await window.RFCMS.saveSetting({setting_key:"company.profile",setting_value:value,is_public:!!(byId("rftCmsCompanyPublic")?byId("rftCmsCompanyPublic").checked:true),description:"Official Royal FinTech company profile and public social links"},token());rftCompanyCache=value;rftCompanyStatus("Social links saved. The public website has been refreshed.");status(result.message+" · company.profile");if(window.RFT_PUBLIC_CMS)await window.RFT_PUBLIC_CMS.refresh();}
 catch(error){rftCompanyStatus(error.message||"Could not save social links.",true);}
};
var selectedCampaignId=null;
function campaignStatus(message,isError){var n=byId("rftCampaignStatus");if(n){n.textContent=message;n.style.color=isError?"#d97757":"var(--muted)";}}
function campaignDate(value){if(!value)return "";var d=new Date(value);if(isNaN(d.getTime()))return "";var local=new Date(d.getTime()-d.getTimezoneOffset()*60000);return local.toISOString().slice(0,16);}
window.rftMarketingCampaignNew=function(){selectedCampaignId=null;set("rftCampaignKey","");set("rftCampaignTitle","");set("rftCampaignMessage","");set("rftCampaignStart","");set("rftCampaignEnd","");campaignStatus("New campaign draft.");};
window.rftMarketingCampaignRefresh=async function(){
 if(!window.RFCMS||!token()){campaignStatus("Sign in with an authorized administrator account.",true);return;}
 campaignStatus("Loading shared campaigns…");
 try{
  var result=await window.RFCMS.list({type:"announcement",page:0,pageSize:100},token()),host=byId("rftCampaignList");if(!host)return;host.replaceChildren();
  (result.data||[]).forEach(function(item){
   var row=document.createElement("div");row.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:10px;border:1px solid var(--gborder);border-radius:10px";
   var info=document.createElement("div"),title=document.createElement("strong"),meta=document.createElement("div"),actions=document.createElement("div");
   actions.style.cssText="display:flex;gap:6px;flex-wrap:wrap";title.textContent=item.title||item.content_key;
   var c=item.content||{};meta.textContent=item.content_key+" · "+item.status+" · "+(c.placement||"ticker")+" · v"+item.version;meta.style.cssText="font-size:.8rem;color:var(--muted);margin-top:3px";info.append(title,meta);
   actions.appendChild(button("Edit",function(){selectedCampaignId=item.id;set("rftCampaignKey",item.content_key);set("rftCampaignTitle",item.title);set("rftCampaignMessage",c.message||c.text||"");set("rftCampaignStart",campaignDate(c.start_at));set("rftCampaignEnd",campaignDate(c.end_at));campaignStatus("Editing "+item.content_key+" · "+item.status);}));
   if(item.status!=="published")actions.appendChild(button("Publish",function(){if(window.confirm("Publish this campaign? It will appear publicly only during its active window."))window.RFCMS.publish(item.id,token()).then(function(r){campaignStatus(r.message);window.rftMarketingCampaignRefresh();}).catch(function(e){campaignStatus(e.message,true);});}));
   if(item.status==="published")actions.appendChild(button("Unpublish",function(){if(window.confirm("Unpublish this campaign?"))window.RFCMS.unpublish(item.id,token()).then(function(r){campaignStatus(r.message);window.rftMarketingCampaignRefresh();}).catch(function(e){campaignStatus(e.message,true);});}));
   if(item.status!=="archived")actions.appendChild(button("Archive",function(){if(window.confirm("Archive this campaign?"))window.RFCMS.archive(item.id,token()).then(function(r){campaignStatus(r.message);window.rftMarketingCampaignRefresh();}).catch(function(e){campaignStatus(e.message,true);});}));
   row.append(info,actions);host.append(row);
  });
  if(!(result.data||[]).length){var empty=document.createElement("p");empty.textContent="No campaigns yet. Create your first campaign draft.";empty.style.color="var(--muted)";host.append(empty);}
  campaignStatus("Connected · "+(result.count||0)+" campaign(s) loaded from Supabase.");
 }catch(error){campaignStatus(error.message||"Could not load campaigns.",true);}
};
window.rftMarketingCampaignSave=async function(){
 try{
  if(!token())throw new Error("Administrator sign-in is required.");
  var key=val("rftCampaignKey").trim().toLowerCase(),title=val("rftCampaignTitle").trim(),message=val("rftCampaignMessage").trim();
  if(!/^campaign\.[a-z0-9][a-z0-9._-]{1,100}$/.test(key))throw new Error("Use a unique key such as campaign.year-end.");
  if(!title||!message)throw new Error("Campaign title and public message are required.");
  var start=val("rftCampaignStart")?new Date(val("rftCampaignStart")).toISOString():null;
  var end=val("rftCampaignEnd")?new Date(val("rftCampaignEnd")).toISOString():null;
  if(start&&end&&new Date(end)<=new Date(start))throw new Error("Campaign end must be later than its start.");
  var result=await window.RFCMS.save({content_key:key,content_type:"announcement",locale:"en",title:title,content:{message:message,placement:"ticker",start_at:start,end_at:end}},token());
  selectedCampaignId=result.data.id;campaignStatus("Campaign draft saved to Supabase · "+key+" · v"+result.data.version);
  await window.rftMarketingCampaignRefresh();
 }catch(error){campaignStatus(error.message||"Could not save campaign.",true);}
};
document.addEventListener("click",function(event){
 var target=event.target;if(!target||!target.closest)return;
 if(target.closest("#adminNavWebsite"))setTimeout(function(){window.rftCmsRefresh();},100);
 var link=target.closest("a");
 if(link&&/showPanel\(['"]marketing['"]\)/.test(link.getAttribute("onclick")||""))setTimeout(function(){window.rftMarketingCampaignRefresh();},100);
 if(link&&String(link.getAttribute("onclick")||"").indexOf("showPanel('social')")>=0)setTimeout(function(){window.rftCmsLoadCompany();},100);
});
})(window,document);

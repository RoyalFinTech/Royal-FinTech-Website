(function(window,document){
"use strict";
function node(selector,root){return (root||document).querySelector(selector);}
function txt(value,fallback){return typeof value==="string"&&value.trim()?value.trim():fallback||"";}
function safeUrl(value){try{var u=new URL(String(value||""));return (u.protocol==="https:"||u.protocol==="http:")?u.href:"";}catch(e){return "";}}
function setText(el,value){if(el&&typeof value==="string"&&value.trim())el.textContent=value.trim();}
function applyHero(item){
 var c=item.content||{},root=node("#hero");if(!root)return;
 var badge=node(".hero-badge",root),title=node(".hero-title",root),sub=node(".hero-sub",root);
 if(badge&&typeof c.badge==="string"&&c.badge.trim()){var dot=node(".bdot",badge);badge.replaceChildren();if(dot)badge.appendChild(dot);badge.appendChild(document.createTextNode(c.badge.trim()));}
 var heading=txt(c.title,item.title||"");
 if(title&&(heading||c.highlight||c.ending)){
  title.replaceChildren();
  if(heading){title.appendChild(document.createTextNode(heading));}
  if(c.highlight){title.appendChild(document.createElement("br"));var hi=document.createElement("span");hi.className="hi";hi.textContent=c.highlight;title.appendChild(hi);}
  if(c.ending){title.appendChild(document.createElement("br"));var go=document.createElement("span");go.className="go";go.textContent=c.ending;title.appendChild(go);}
 }
 setText(sub,c.subtitle||c.description||"");
}
function applyServices(items){
 var grid=node("#services .svc-grid");if(!grid||!items.length)return;
 var frag=document.createDocumentFragment();
 items.forEach(function(item){var c=item.content||{},card=document.createElement("div");card.className="svc-card rev";
 var imageUrl=safeUrl(c.image_url||c.image||"");
 if(imageUrl){var image=document.createElement("img");image.src=imageUrl;image.alt=txt(c.image_alt,item.title||"Royal FinTech service");image.loading="lazy";image.decoding="async";image.style.cssText="width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:12px;margin-bottom:12px";card.appendChild(image);}
 var ico=document.createElement("div");ico.className="svc-ico";ico.textContent=txt(c.icon,"⚙️");
 var body=document.createElement("div");body.className="svc-body";
 var h=document.createElement("h3");h.textContent=txt(c.name||c.title,item.title||item.content_key);
 var p=document.createElement("p");p.textContent=txt(c.description||c.desc,"");
 body.append(h,p);card.append(ico,body);frag.appendChild(card);
 });
 grid.replaceChildren(frag);
}
function applyProducts(items){
 if(!items.length)return;
 var products=items.map(function(item,index){var c=item.content||{};return {
 id:txt(c.id,item.content_key.replace(/[^a-z0-9_-]/gi,"-")),name:txt(c.name||c.title,item.title||item.content_key),
 desc:txt(c.description||c.desc,""),tag:txt(c.tag||c.category,""),logo:safeUrl(c.image_url||c.logo)||"",
 status:["live","beta","soon","dev"].includes(c.status)?c.status:"live",
 features:Array.isArray(c.features)?c.features.filter(function(x){return typeof x==="string";}):[],
 link:safeUrl(c.link||c.website)||"",downloadLink:safeUrl(c.downloadLink)||""
 };});
 window._RFT_CMS_PRODUCTS=products;window._RFT_DEFAULT_PRODUCTS=products;
 if(typeof window.renderPublicProducts==="function")window.renderPublicProducts();
}
function applyShowcase(items){
 var section=node("#showcase"),grid=node("#rftPublicShowcaseGrid"),nav=node("#navShowcaseLink");
 if(!section||!grid)return;
 var entries=items.filter(function(item){return item.content_type==="section"&&/^showcase\./.test(item.content_key||"");});
 if(!entries.length){section.style.display="none";if(nav)nav.style.display="none";grid.replaceChildren();return;}
 var frag=document.createDocumentFragment();
 entries.forEach(function(item){
  var c=item.content||{},imageUrl=safeUrl(c.image_url||c.image||""),videoUrl=safeUrl(c.video_url||""),link=safeUrl(c.button_url||c.link||"");
  if(!imageUrl&&!videoUrl)return;
  var card=document.createElement("article");card.className="rft-showcase-card";
  if(videoUrl){var video=document.createElement("video");video.className="rft-showcase-media";video.controls=true;video.playsInline=true;video.preload="metadata";video.src=videoUrl;if(imageUrl)video.poster=imageUrl;video.setAttribute("aria-label",txt(c.image_alt,item.title||"Royal FinTech presentation video"));card.appendChild(video);}
  else{var image=document.createElement("img");image.className="rft-showcase-media";image.src=imageUrl;image.alt=txt(c.image_alt,item.title||"Royal FinTech showcase");image.loading="lazy";image.decoding="async";card.appendChild(image);}
  var copy=document.createElement("div");copy.className="rft-showcase-copy";
  var heading=document.createElement("h3");heading.textContent=txt(c.title||c.name,item.title||"Royal FinTech showcase");
  copy.appendChild(heading);
  var description=txt(c.description||c.caption,"");if(description){var para=document.createElement("p");para.textContent=description;copy.appendChild(para);}
  if(link){var button=document.createElement("a");button.href=link;button.textContent=txt(c.button_text,"Learn more");button.rel="noopener noreferrer";if(/^https?:/.test(link))button.target="_blank";copy.appendChild(button);}
  card.appendChild(copy);frag.appendChild(card);
 });
 grid.replaceChildren(frag);
 if(grid.children.length){section.style.display="block";if(nav)nav.style.display="";}
 else{section.style.display="none";if(nav)nav.style.display="none";}
}
function applyCompany(value){
 if(!value||typeof value!=="object")return;
 var about=node("#about .section-desc");setText(about,value.description||value.about);
 var foot=node(".foot-desc");setText(foot,value.tagline);
 var phone=txt(value.phone,""),email=txt(value.email,""),address=txt(value.address,"");
 if(phone)document.querySelectorAll('a[href^="tel:"]').forEach(function(a){a.href="tel:"+phone.replace(/[^+0-9]/g,"");if(a.textContent.indexOf("📞")>=0)a.textContent="📞 "+phone;});
 if(phone){var digits=phone.replace(/\D/g,"");var message=encodeURIComponent("Hello Royal FinTech Team, I’d like to request an app or website. I have an idea I’d love to discuss and would appreciate your guidance on the process, requirements, and next steps. Thank you.");document.querySelectorAll('a[href*="wa.me/"]').forEach(function(a){a.href="https://wa.me/"+digits+"?text="+message;});}
 if(email)document.querySelectorAll('a[href^="mailto:"]').forEach(function(a){a.href="mailto:"+email;if(a.textContent.indexOf("@")>=0)a.textContent="📧 "+email;});
 if(address){var map="https://maps.google.com/?q="+encodeURIComponent(address);document.querySelectorAll('a[href*="maps.google.com"]').forEach(function(a){a.href=map;if(a.textContent.indexOf("📍")>=0)a.textContent="📍 "+address;});}
 var socials=value.socials&&typeof value.socials==="object"?value.socials:{};
 ["facebook","instagram","linkedin","tiktok","youtube","x"].forEach(function(key){
  var url=safeUrl(socials[key]);
  document.querySelectorAll('[data-social="'+key+'"]').forEach(function(a){
   if(url){a.href=url;a.style.display="";a.removeAttribute("aria-hidden");}
   else{a.style.display="none";a.setAttribute("aria-hidden","true");a.removeAttribute("href");}
  });
 });
}
function applySeo(item){
 var c=item.content||{},title=txt(c.title,item.title);if(title)document.title=title;
 var description=txt(c.description||c.meta_description,"");if(description){var meta=node('meta[name="description"]');if(!meta){meta=document.createElement("meta");meta.name="description";document.head.appendChild(meta);}meta.content=description;}
 var og=node('meta[property="og:title"]');if(og&&title)og.content=title;
 var ogd=node('meta[property="og:description"]');if(ogd&&description)ogd.content=description;
}
function applyAnnouncements(items){
 var bar=node("#tickerBar"),inner=node("#tickerInner");if(!bar||!inner)return;
 if(!items.length){bar.classList.remove("active");inner.replaceChildren();return;}
 var now=Date.now(),messages=items.filter(function(item){var c=item.content||{};if(c.placement&&c.placement!=="ticker")return false;if(c.active===false)return false;var start=c.start_at?new Date(c.start_at).getTime():0,end=c.end_at?new Date(c.end_at).getTime():Infinity;return (!start||start<=now)&&(!end||end>=now);}).map(function(item){var c=item.content||{};return txt(c.message||c.text,item.title||"");}).filter(Boolean);
 if(messages.length){inner.replaceChildren();messages.concat(messages).forEach(function(message){var span=document.createElement("span");span.className="ticker-item";span.textContent=message;inner.appendChild(span);});bar.classList.add("active");}
 else{bar.classList.remove("active");inner.replaceChildren();}
}
async function hydrate(){
 if(!window.RFCMS||typeof window.RFCMS.publicContent!=="function")return;
 try{
  var results=await Promise.all([window.RFCMS.publicContent({locale:"en"}),window.RFCMS.publicSettings()]);
  var items=results[0].data||[],settings=results[1].data||[];
  var hero=items.find(function(x){return x.content_key==="homepage.hero";});
  if(hero)applyHero(hero);
  applyServices(items.filter(function(x){return x.content_type==="service";}));
  applyProducts(items.filter(function(x){return x.content_type==="product";}));
  applyShowcase(items);
  applyAnnouncements(items.filter(function(x){return x.content_type==="announcement";}));
  var company=settings.find(function(x){return x.setting_key==="company.profile";});
  applyCompany(company?company.setting_value:{});
  var seo=items.find(function(x){return x.content_type==="seo"&&(x.content_key==="site.seo"||x.content_key==="homepage.seo");});
  if(seo)applySeo(seo);
  window.dispatchEvent(new CustomEvent("rft:cms-hydrated",{detail:{contentCount:items.length,settingsCount:settings.length}}));
 }catch(error){console.warn("[Royal FinTech] Public CMS hydration unavailable; keeping existing website content.",error&&error.message?error.message:"");}
}
window.RFT_PUBLIC_CMS=Object.freeze({refresh:hydrate});
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",hydrate,{once:true});else hydrate();
// Refresh published notices periodically so visitors see admin announcements without reloading.
window.setInterval(hydrate,60000);
})(window,document);

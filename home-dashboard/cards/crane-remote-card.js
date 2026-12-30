(()=>{
const ST={teal:["#14594f","#fff"],navy:["#1a2350","#fff"],yellow:["#f3b93c","#1b2440"],peach:["#f2a7a0","#1b2440"],blue:["#2f6f8f","#fff"],sky:["#c9dbe8","#1b2440"],coral:["#bf736d","#fff"],green:["#5f9e6e","#fff"]};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const AND={up:"DPAD_UP",down:"DPAD_DOWN",left:"DPAD_LEFT",right:"DPAD_RIGHT",ok:"DPAD_CENTER",back:"BACK",home:"HOME",menu:"MENU",volup:"VOLUME_UP",voldown:"VOLUME_DOWN",mute:"MUTE",play:"MEDIA_PLAY_PAUSE",power:"POWER",next:"MEDIA_NEXT",prev:"MEDIA_PREVIOUS"};
const WEB={up:"UP",down:"DOWN",left:"LEFT",right:"RIGHT",ok:"ENTER",back:"BACK",home:"HOME",menu:"MENU",mute:"MUTE"};
const IC={up:"M12 8l-5 6h10z",down:"M12 16l5-6H7z",left:"M8 12l6-5v10z",right:"M16 12l-6 5V7z",back:"M12 4v4l-7-5 7-5v4a8 8 0 1 1-8 8h2a6 6 0 1 0 6-6z",home:"M12 3l9 8h-3v9h-5v-6h-2v6H6v-9H3z",menu:"M4 6h16v2H4zm0 5h16v2H4zm0 5h16v2H4z",volup:"M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z",voldown:"M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4z",mute:"M3 9v6h4l5 5V4L7 9zm13.6 3l2.2-2.2-1.4-1.4-2.2 2.2-2.2-2.2-1.4 1.4 2.2 2.2-2.2 2.2 1.4 1.4 2.2-2.2 2.2 2.2 1.4-1.4z",play:"M8 5v14l11-7zM3 5h3v14H3z",power:"M11 3h2v10h-2zM6.3 5.9l1.4 1.4a7 7 0 1 0 8.6 0l1.4-1.4A9 9 0 1 1 6.3 5.9z",next:"M6 6l9 6-9 6zM16 6h2v12h-2z",prev:"M18 6l-9 6 9 6zM6 6h2v12H6z"};
const fmt=s=>{s=Math.max(0,Math.floor(s));const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;return(h?h+":"+String(m).padStart(2,"0"):m)+":"+String(x).padStart(2,"0")};
class CraneRemote extends HTMLElement{
setConfig(c){if(!c||!c.entity)throw new Error("Paper Cranes: add an entity");if(c.kind==="androidtv"&&!c.remote)throw new Error("Paper Cranes: androidtv needs a remote entity");this.c=c;if(!this.shadowRoot)this.attachShadow({mode:"open"});this._last=null;this.render();}
set hass(h){this._h=h;this.render();}
connectedCallback(){this._t=setInterval(()=>this.tick(),1000)}
disconnectedCallback(){clearInterval(this._t)}
getCardSize(){return 8}
getGridOptions(){return{columns:12,rows:this.c?.rows||8}}
src(){const h=this._h,c=this.c,i=c.info&&h.states[c.info];return i&&(i.state==="playing"||i.state==="paused")?i:h.states[c.entity]}
pos(){const h=this._h,s=h&&this.src();if(!s)return null;const a=s.attributes,d=Number(a.media_duration);if(!d||a.media_position==null)return null;let p=Number(a.media_position);if(s.state==="playing"&&a.media_position_updated_at)p+=(Date.now()-new Date(a.media_position_updated_at).getTime())/1000;return{p:Math.min(d,Math.max(0,p)),d}}
tick(){const r=this.shadowRoot,x=this.pos();if(!r||!x)return;const f=r.querySelector(".fill"),t=r.querySelector(".tm");if(f)f.style.width=(x.p/x.d*100)+"%";if(t)t.textContent=fmt(x.p)+" / "+fmt(x.d)}
press(k){const c=this.c,h=this._h;if(c.kind==="androidtv"){if(AND[k])h.callService("remote","send_command",{entity_id:c.remote,command:[AND[k]]});return;}
if(k==="power"){const on=h.states[c.entity]?.state!=="off";h.callService("media_player",on?"turn_off":"turn_on",{entity_id:c.entity});return;}
if(k==="volup")return h.callService("media_player","volume_up",{entity_id:c.entity});
if(k==="voldown")return h.callService("media_player","volume_down",{entity_id:c.entity});
if(k==="play")return h.callService("media_player","media_play_pause",{entity_id:c.entity});
if(k==="next")return h.callService("media_player","media_next_track",{entity_id:c.entity});
if(k==="prev")return h.callService("media_player","media_previous_track",{entity_id:c.entity});
if(WEB[k])h.callService("webostv","button",{entity_id:c.entity,button:WEB[k]});}
btn(k,cls){return`<button class="b ${cls||""}" data-k="${k}" aria-label="${k}"><svg viewBox="0 0 24 24"><path d="${IC[k]}"/></svg></button>`}
render(){const c=this.c,h=this._h;if(!c||!h||!this.shadowRoot)return;const [stock,on]=ST[c.stock||"navy"]||ST.navy;const s=h.states[c.entity];const st=s?s.state:"n/a";const a=(s&&s.attributes)||{};
const isOn=st!=="off"&&st!=="unavailable"&&st!=="n/a";
const ii=c.info&&h.states[c.info];const ai=ii&&(ii.state==="playing"||ii.state==="paused")?ii:null;const A=ai?Object.assign({},a,ai.attributes):a;
const NM={"org.jellyfin.androidtv":"Jellyfin","com.netflix.ninja":"Netflix","com.google.android.youtube.tv":"YouTube","com.amazon.amazonvideo.livingroom":"Prime Video","com.disney.disneyplus":"Disney+"};
const rawApp=A.app_name||A.source||"";const app=ai?(c.info_name||ai.attributes.friendly_name||"Now playing"):(NM[rawApp]||rawApp);
const title=A.media_title||A.title_name||"";
const sub=[A.media_series_title,A.media_artist,A.media_album_name].filter(Boolean).join(" · ");
const ps=ai?ii.state:st;const label=!s?"Not found":st==="unavailable"?"Offline":st==="off"?"Off":ps==="playing"?"Playing":ps==="paused"?"Paused":ps==="idle"?"Idle":"On";
const big=title||(isOn?(app||"Nothing playing"):(st==="unavailable"?"Off or offline":"Screen off"));
const art=A.entity_picture&&isOn?(h.hassUrl?h.hassUrl(A.entity_picture):A.entity_picture):"";
const vol=a.volume_level!=null?Math.round(a.volume_level*100):null;
const x=this.pos();
const srcs=(c.sources||[]).map(v=>`<button class="chip${a.source===v?" cur":""}" data-s="${esc(v)}">${esc(v)}</button>`).join("");
const html=`<style>:host{display:block;height:100%;border-radius:20px;background:${stock};--ha-card-background:${stock};--card-background-color:${stock};--cut:"Crane Cut",var(--ha-font-family-body,system-ui),sans-serif;--ink:#1b2440;--paper:#fffdf8;--under:rgba(20,24,48,.28);--lift:.035em .055em 0 var(--under)}*{box-sizing:border-box}
ha-card{height:100%;display:flex;flex-direction:column;gap:8px;overflow:hidden;border:0;border-radius:var(--ha-card-border-radius,20px);background:${stock}!important;background-color:${stock}!important;backdrop-filter:none!important;color:${on};box-shadow:0 2px 0 rgba(20,24,48,.16);padding:10px 12px 12px;container-type:inline-size;font-family:var(--ha-font-family-body,system-ui,sans-serif)}
.hd{display:flex;justify-content:space-between;align-items:center;gap:10px}h2{margin:0;font:400 clamp(18px,3.4cqi,24px)/1.05 var(--cut);text-shadow:var(--lift)}.st{font-size:11px;letter-spacing:.08em;text-transform:uppercase;opacity:.85;margin-top:2px}
.main{flex:1;min-height:0;display:grid;grid-template-columns:1fr auto;gap:10px;align-items:center}
@container (max-width:520px){.main{grid-template-columns:1fr}}
.scr{background:#0e1428;color:#fff;border-radius:16px;box-shadow:var(--lift);padding:8px;display:flex;gap:10px;align-items:center;min-height:0;overflow:hidden;align-self:stretch}
.pic{flex:none;width:58px;aspect-ratio:2/3;border-radius:10px;background:#232c52 center/cover no-repeat;display:grid;place-items:center;font:400 20px var(--cut);color:#6b79b8}
.inf{min-width:0;flex:1;display:flex;flex-direction:column;gap:3px}.app{font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:#9fb0ff}
.ttl{font:400 clamp(16px,2.8cqi,20px)/1.1 var(--cut);overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}.sb{font-size:12px;opacity:.75}
.bar{height:4px;border-radius:4px;background:rgba(255,255,255,.18);overflow:hidden;margin-top:3px}.fill{height:100%;background:#5fe3b0;border-radius:5px}.tm{font-size:11px;opacity:.7;font-variant-numeric:tabular-nums}
.vl{font-size:12px;opacity:.75;margin-top:auto}
.ctl{display:flex;align-items:center;gap:8px}
button{font:inherit;border:0;cursor:pointer;color:var(--ink);background:var(--paper);box-shadow:var(--lift)}button:active{transform:translate(1px,1px);box-shadow:none}
.b{width:34px;height:34px;border-radius:11px;display:grid;place-items:center}.b svg{width:18px;height:18px;fill:currentColor}
.pw{width:38px;height:38px;border-radius:50%;background:${isOn?"#5fe3b0":"var(--paper)"}}
.ring{position:relative;width:112px;height:112px;border-radius:50%;background:var(--paper);box-shadow:var(--lift);flex:none}
.ring .b{position:absolute;width:32px;height:32px;border-radius:50%;background:transparent;box-shadow:none}.ring .up{top:3px;left:40px}.ring .dn{bottom:3px;left:40px}.ring .lf{left:3px;top:40px}.ring .rt{right:3px;top:40px}
.ring .ok{left:33px;top:33px;width:46px;height:46px;background:${stock};color:${on};font:400 16px var(--cut);box-shadow:var(--lift)}
.keys{display:grid;grid-template-columns:repeat(3,34px);gap:5px}.rock{display:flex;flex-direction:column;gap:5px}.rock .b{border-radius:17px;height:40px}
.src{display:flex;flex-wrap:wrap;gap:5px}.chip{padding:4px 10px;border-radius:999px;font-size:12px;font-weight:600}.chip.cur{background:var(--ink);color:#fff}
</style><ha-card><div class="hd"><div><h2>${esc(c.title||a.friendly_name||c.entity)}</h2><div class="st">${esc(label)}${vol!=null&&isOn?" · vol "+vol+"%":""}</div></div>${this.btn("power","pw")}</div>
<div class="main"><div class="scr"><div class="pic"${art?` style="background-image:url('${esc(art)}')"`:""}>${art?"":"TV"}</div><div class="inf"><div class="app">${esc(app||(isOn?"":label))}</div><div class="ttl">${esc(big)}</div>${sub?`<div class="sb">${esc(sub)}</div>`:""}${x?`<div class="bar"><div class="fill" style="width:${x.p/x.d*100}%"></div></div><div class="tm">${fmt(x.p)} / ${fmt(x.d)}</div>`:""}</div></div>
<div class="ctl"><div class="ring">${this.btn("up","up")}${this.btn("left","lf")}${this.btn("right","rt")}${this.btn("down","dn")}<button class="b ok" data-k="ok">OK</button></div>
<div class="keys">${this.btn("back")}${this.btn("home")}${this.btn("menu")}${this.btn("prev")}${this.btn("play")}${this.btn("next")}${this.btn("mute")}<span></span><span></span></div>
<div class="rock">${this.btn("volup")}${this.btn("voldown")}</div></div></div>${srcs?`<div class="src">${srcs}</div>`:""}</ha-card>`;
if(html===this._last)return;this._last=html;this.shadowRoot.innerHTML=html;
this.shadowRoot.querySelectorAll("[data-k]").forEach(b=>b.addEventListener("click",()=>this.press(b.dataset.k)));
this.shadowRoot.querySelectorAll("[data-s]").forEach(b=>b.addEventListener("click",()=>this._h.callService("media_player","select_source",{entity_id:c.entity,source:b.dataset.s})));}
}
customElements.define("crane-remote-card",CraneRemote);
window.customCards=window.customCards||[];window.customCards.push({type:"crane-remote-card",name:"Crane remote",description:"Paper Cranes style TV remote with now-playing display (LG webOS or Android TV)"});
})();

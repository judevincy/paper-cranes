(()=>{
class CraneTabs extends HTMLElement{
setConfig(c){if(!c||!Array.isArray(c.tabs)||!c.tabs.length)throw new Error("Paper Cranes: add tabs");this.c=c;this.i=this.i||0;if(!this.shadowRoot)this.attachShadow({mode:"open"});this.frame();this.show();}
set hass(h){this._h=h;if(this.el)this.el.hass=h;}
getCardSize(){return 8}
getGridOptions(){return{columns:12,rows:this.c?.rows||8}}
frame(){const c=this.c;this.shadowRoot.innerHTML=`<style>:host{display:block;height:100%;--cut:"Crane Cut",var(--ha-font-family-body,system-ui),sans-serif}*{box-sizing:border-box}
ha-card{height:100%;display:flex;flex-direction:column;overflow:hidden;border:0;border-radius:var(--ha-card-border-radius,20px);background:#fffdf8;color:#1b2440;box-shadow:0 2px 0 rgba(20,24,48,.16);padding:12px 12px 8px;gap:8px}
.bar{display:flex;gap:8px;align-items:center}.ti{font:400 22px/1 var(--cut);margin-right:auto;padding-left:6px}
button{font:inherit;font-weight:600;font-size:14px;border:0;border-radius:999px;padding:7px 16px;background:#e9edf3;color:#1b2440;cursor:pointer}button.on{background:#1b2440;color:#fff}
.body{flex:1;min-height:0;overflow:hidden;--ha-card-background:transparent;--ha-card-box-shadow:none;--ha-card-border-width:0px}.body>*{display:block;height:100%}</style><ha-card><div class="bar"><span class="ti">${c.title||""}</span>${c.tabs.map((t,i)=>`<button data-i="${i}">${t.name}</button>`).join("")}</div><div class="body"></div></ha-card>`;
this.shadowRoot.querySelectorAll("button").forEach(b=>b.addEventListener("click",()=>{this.i=+b.dataset.i;this.show();}));}
async show(){const sr=this.shadowRoot;sr.querySelectorAll("button").forEach(b=>b.classList.toggle("on",+b.dataset.i===this.i));const n=++this._n||(this._n=1);const helpers=await window.loadCardHelpers();if(n!==this._n)return;const el=helpers.createCardElement(this.c.tabs[this.i].card);el.style.height="100%";if(this._h)el.hass=this._h;this.el=el;const body=sr.querySelector(".body");body.replaceChildren(el);}
}
customElements.define("crane-tabs-card",CraneTabs);
window.customCards=window.customCards||[];window.customCards.push({type:"crane-tabs-card",name:"Crane tabs",description:"Paper Cranes style card that switches between other cards"});
})();

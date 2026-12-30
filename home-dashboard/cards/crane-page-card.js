(()=>{
const F="Crane Cut";
if(![...document.fonts].some(f=>f.family.replace(/"/g,"")===F)){try{const f=new FontFace(F,"url(https://cdn.jsdelivr.net/npm/@fontsource/sansita-swashed@6.0.0/files/sansita-swashed-latin-700-normal.woff2)");f.load().then(x=>document.fonts.add(x))}catch(e){}}
const TAB={teal:"#14594f",navy:"#1a2350",yellow:"#f3b93c",peach:"#f2a7a0",blue:"#2f6f8f",coral:"#bf736d",green:"#5f9e6e"};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const ROW=56,GAP=8;
class CranePage extends HTMLElement{
setConfig(c){if(!c||!Array.isArray(c.groups))throw new Error("Paper Cranes: add groups");this.c=c;if(!this.shadowRoot)this.attachShadow({mode:"open"});this.kids=[];this.build();}
set hass(h){this._h=h;this.kids.forEach(k=>{try{k.hass=h}catch(e){}});}
getCardSize(){return 20}
async build(){
const c=this.c,min=c.min||440;
const root=this.shadowRoot;
root.innerHTML=`<style>:host{display:block;--cut:"Crane Cut",var(--ha-font-family-body,system-ui),sans-serif;--ink:#1b2440;--paper:#fffdf8}
*{box-sizing:border-box}
.page{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,${min}px),1fr));gap:18px;padding:16px;align-items:stretch;max-width:1500px;margin:0 auto}
.g{display:flex;flex-direction:column;border-radius:26px;padding:14px 14px 16px;background:rgba(255,253,248,.55);box-shadow:.035em .055em 0 rgba(20,24,48,.22);backdrop-filter:blur(6px)}
.g.full{grid-column:1/-1}
.t{display:flex;align-items:center;gap:10px;margin:0 4px 12px}.t i{width:14px;height:14px;border-radius:5px;background:var(--c);box-shadow:.12em .16em 0 rgba(20,24,48,.28);transform:rotate(-8deg)}
.t h2{margin:0;font:400 26px/1 var(--cut);color:var(--ink);text-shadow:.035em .055em 0 rgba(20,24,48,.18)}.t span{font-size:12px;color:var(--ink);opacity:.65;margin-left:auto}
.k{flex:1;align-content:center;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,${c.cell||300}px),1fr));gap:${GAP+4}px}
.k>div{min-width:0}
</style><div class="page"></div>`;
const page=root.querySelector(".page");
const H=await window.loadCardHelpers();
for(const g of c.groups){
const el=document.createElement("section");el.className="g"+(g.full?" full":"");el.style.setProperty("--c",TAB[g.stock]||"#14594f");
el.innerHTML=`<div class="t"><i></i><h2>${esc(g.title)}</h2>${g.note?`<span>${esc(g.note)}</span>`:""}</div><div class="k"></div>`;
const k=el.querySelector(".k");
if(g.stack)k.style.gridTemplateColumns="1fr";
for(const cc of g.cards){
const w=document.createElement("div");const r=cc.grid_options&&cc.grid_options.rows;
if(typeof r==="number")w.style.height=(r*ROW+(r-1)*GAP)+"px";
let card;try{card=H.createCardElement(cc)}catch(e){card=document.createElement("div");card.textContent="Card error"}
w.appendChild(card);k.appendChild(w);this.kids.push(card);
}
page.appendChild(el);
}
if(this._h)this.hass=this._h;
}
}
customElements.define("crane-page-card",CranePage);
window.customCards=window.customCards||[];window.customCards.push({type:"crane-page-card",name:"Crane page",description:"Paper Cranes CSS-grid page of labelled paper sheets holding other cards"});
})();

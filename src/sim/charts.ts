/**
 * Charts shared by the replay (view.ts) and the runs page (runs.ts), as text put into their pages:
 * a line chart with a hover crosshair, and a network on a circle. Plain SVG, no library, no network.
 *
 * Colours: the dataviz reference palette, validated for colour-blind separation in light and dark
 * (its eight hues in a fixed order, each mode with its own steps). Past eight series a chart greys
 * the rest and names one, and every chart's numbers are also in a table, since four of the light
 * hues sit under 3:1 against the surface.
 */

export const CHART_CSS = `
.chart{position:relative}.chart svg{display:block;width:100%;height:auto;overflow:visible}
.chart .ttl{font-size:12px;color:var(--ink);margin:0 0 2px}
.axis{font-size:10px;fill:var(--muted)}.grid{stroke:var(--line)}.mark{stroke:var(--muted);stroke-dasharray:3 3;stroke-opacity:.6}
.legend{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px;color:var(--ink);margin:4px 0}.legend i{display:inline-block;width:14px;height:3px;border-radius:2px;margin-right:5px;vertical-align:middle}
#tip{position:fixed;pointer-events:none;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:6px;padding:5px 8px;font-size:12px;box-shadow:0 2px 8px rgba(0,0,0,.15);display:none;z-index:9;max-width:320px}
#tip b{font-weight:600}#tip .sw{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:5px}
`;

export const CHART_JS = `
const PALETTE_LIGHT=["#257de0","#f47230","#00b894","#f2a600","#ee7fac","#008a17","#6a4ce2","#ec4647"];
const PALETTE_DARK=["#338ced","#e76624","#00a888","#d28e05","#e24d8b","#0aac23","#9887ef","#eb6263"];
const DARK=matchMedia("(prefers-color-scheme: dark)").matches;
const PALETTE=DARK?PALETTE_DARK:PALETTE_LIGHT;
const MUTED=DARK?"#6b6b70":"#b8b8bd";
const INK=DARK?"#ececef":"#1d1d1f";
const SVGNS="http://www.w3.org/2000/svg";
const mk=(tag,attrs,parent)=>{const e=document.createElementNS(SVGNS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);if(parent)parent.appendChild(e);return e};
const tip=(()=>{let t=document.getElementById("tip");if(!t){t=document.createElement("div");t.id="tip";document.body.appendChild(t)}return t})();
const esc=(s)=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const num=(v)=>v===null||v===undefined?"–":Math.abs(v)>=100||Number.isInteger(v)?String(Math.round(v*100)/100):String(Math.round(v*1000)/1000);
function niceMax(v){if(v<=0)return 1;const p=10**Math.floor(Math.log10(v));for(const m of [1,2,2.5,5,10])if(m*p>=v)return m*p;return 10*p}
/** opt: {title, x:[numbers], xMin, xMax, ticks:[{x,label}], marks:[{x,label}], series:[{name,values,color,width,alpha,quiet}], dots,
 *  at:(i)=>label for the hover, width (when the box has none), height}. Drawn at the box's width, so text keeps its size. One y axis, from 0 (or the lowest value, when negative). */
function lineChart(box,opt){
 box.classList.add("chart");box.innerHTML="";
 if(opt.title){const t=document.createElement("div");t.className="ttl";t.textContent=opt.title;box.appendChild(t)}
 const W=Math.max(240,Math.round(box.clientWidth||opt.width||320)),H=opt.height||130,L=38,R=10,T=6,B=20;
 const svg=mk("svg",{viewBox:"0 0 "+W+" "+H,role:"img","aria-label":opt.title||"chart"},box);
 let lo=0,hi=0;for(const s of opt.series)for(const v of s.values)if(v!==null&&v!==undefined){if(v<lo)lo=v;if(v>hi)hi=v}
 hi=niceMax(hi);if(lo<0)lo=-niceMax(-lo);
 const x0=opt.xMin??opt.x[0]??0,x1=opt.xMax??opt.x[opt.x.length-1]??1;
 const X=(x)=>L+(x-x0)/((x1-x0)||1)*(W-L-R),Y=(v)=>T+(hi-v)/((hi-lo)||1)*(H-T-B);
 for(let k=0;k<=2;k++){const v=lo+(hi-lo)*k/2;mk("line",{x1:L,x2:W-R,y1:Y(v),y2:Y(v),class:"grid"},svg);mk("text",{x:L-4,y:Y(v)+3,"text-anchor":"end",class:"axis"},svg).textContent=num(v)}
 for(const t of opt.ticks||[])mk("text",{x:X(t.x),y:H-5,"text-anchor":"middle",class:"axis"},svg).textContent=t.label;
 for(const m of opt.marks||[]){const l=mk("line",{x1:X(m.x),x2:X(m.x),y1:T,y2:H-B,class:"mark"},svg);mk("title",{},l).textContent=m.label}
 const order=[...opt.series].sort((a,b)=>(a.quiet?0:1)-(b.quiet?0:1));
 for(const s of order){let d="",pen=false;s.values.forEach((v,i)=>{if(v===null||v===undefined){pen=false;return}d+=(pen?"L":"M")+X(opt.x[i]).toFixed(1)+" "+Y(v).toFixed(1);pen=true});
  if(!d)continue;mk("path",{d,fill:"none",stroke:s.color,"stroke-width":s.width||2,"stroke-opacity":s.alpha??1,"stroke-linejoin":"round","stroke-linecap":"round"},svg);
  if(opt.dots)s.values.forEach((v,i)=>{if(v!==null&&v!==undefined)mk("circle",{cx:X(opt.x[i]),cy:Y(v),r:3.5,fill:s.color,stroke:DARK?"#18181a":"#fff","stroke-width":1.5},svg)});
  else if(s.values.filter(v=>v!==null&&v!==undefined).length===1){const i=s.values.findIndex(v=>v!==null&&v!==undefined);mk("circle",{cx:X(opt.x[i]),cy:Y(s.values[i]),r:3,fill:s.color},svg)}}
 const cross=mk("line",{y1:T,y2:H-B,stroke:INK,"stroke-opacity":0,"stroke-width":1},svg);
 const hit=mk("rect",{x:L,y:0,width:W-L-R,height:H,fill:"transparent"},svg);
 hit.addEventListener("mousemove",(ev)=>{const r=svg.getBoundingClientRect(),px=(ev.clientX-r.left)/r.width*W;let best=0,bd=Infinity;
  opt.x.forEach((x,i)=>{const dd=Math.abs(X(x)-px);if(dd<bd){bd=dd;best=i}});
  cross.setAttribute("x1",X(opt.x[best]));cross.setAttribute("x2",X(opt.x[best]));cross.setAttribute("stroke-opacity",.35);
  const named=opt.series.filter(s=>!s.quiet&&s.values[best]!==null&&s.values[best]!==undefined).sort((a,b)=>b.values[best]-a.values[best]).slice(0,10);
  const quiet=opt.series.filter(s=>s.quiet&&s.values[best]!==null&&s.values[best]!==undefined).length;
  tip.innerHTML="<b>"+esc(opt.at?opt.at(best):opt.x[best])+"</b>"+named.map(s=>"<br><span class=sw style='background:"+s.color+"'></span>"+esc(s.name)+": "+num(s.values[best])).join("")+(quiet?"<br><span style='opacity:.7'>"+quiet+" more in grey</span>":"");
  tip.style.display="block";tip.style.left=Math.min(ev.clientX+14,innerWidth-330)+"px";tip.style.top=(ev.clientY+12)+"px"});
 hit.addEventListener("mouseleave",()=>{tip.style.display="none";cross.setAttribute("stroke-opacity",0)});
}
function legend(box,items){box.className="legend";box.innerHTML=items.map(it=>"<span><i style='background:"+it.color+"'></i>"+esc(it.name)+"</span>").join("")}
/** Nodes on a circle, an edge's width and opacity by its count. Names show up to 16 nodes; past that only the
 *  focused node's, and any node's on hover, which also lights its edges, dims the rest and lists its strongest links. */
function networkChart(svg,nodes,edges,colorOf,unit,focus){
 svg.innerHTML="";const W=400,H=320,cx=200,cy=160,many=nodes.length>16,rad=many?135:115;svg.setAttribute("viewBox","0 0 "+W+" "+H);
 const at={},links={};nodes.forEach((a,i)=>{const g=2*Math.PI*i/nodes.length-Math.PI/2;at[a]={x:cx+rad*Math.cos(g),y:cy+rad*Math.sin(g)};links[a]=[]});
 let max=1;for(const e of edges)if(e[2]>max)max=e[2];
 const lines=[];
 for(const [a,b,n] of edges){if(!at[a]||!at[b])continue;const o=.12+.55*n/max,l=mk("line",{x1:at[a].x,y1:at[a].y,x2:at[b].x,y2:at[b].y,stroke:INK,"stroke-opacity":o,"stroke-width":.8+5*n/max},svg);
  mk("title",{},l).textContent=a+" – "+b+": "+n+" "+unit;l.o=o;lines.push(l);links[a].push([l,b,n]);links[b].push([l,a,n])}
 const r=nodes.length>40?3:many?4.5:8,bg=DARK?"#232326":"#fff";
 const label=(a,bold)=>{const t=mk("text",{x:at[a].x,y:at[a].y-(r+5),"text-anchor":"middle","font-size":11,"font-weight":bold?600:400,fill:INK,stroke:bg,"stroke-width":3,"paint-order":"stroke","pointer-events":"none"},svg);t.textContent=a;return t};
 for(const a of nodes)mk("circle",{cx:at[a].x,cy:at[a].y,r:a===focus?r+2:r,fill:colorOf(a),stroke:a===focus?INK:bg,"stroke-width":1.5},svg);
 for(const a of nodes)if(!many||a===focus)label(a,a===focus);
 let shown=null;
 for(const a of nodes){const h=mk("circle",{cx:at[a].x,cy:at[a].y,r:Math.max(r,7),fill:"transparent"},svg);
  h.addEventListener("mouseenter",()=>{for(const l of lines)l.setAttribute("stroke-opacity",.04);for(const [l] of links[a])l.setAttribute("stroke-opacity",.9);if(many&&a!==focus)shown=label(a,true);
   const top=[...links[a]].sort((p,q)=>q[2]-p[2]).slice(0,8);
   tip.innerHTML="<b>"+esc(a)+"</b>: "+links[a].length+" linked"+top.map(([,b,n])=>"<br>"+esc(b)+": "+num(n)+" "+esc(unit)).join("")+(links[a].length>8?"<br><span style='opacity:.7'>"+(links[a].length-8)+" more</span>":"");tip.style.display="block"});
  h.addEventListener("mousemove",(ev)=>{tip.style.left=Math.min(ev.clientX+14,innerWidth-330)+"px";tip.style.top=(ev.clientY+12)+"px"});
  h.addEventListener("mouseleave",()=>{for(const l of lines)l.setAttribute("stroke-opacity",l.o);if(shown){shown.remove();shown=null}tip.style.display="none"})}
}
`;

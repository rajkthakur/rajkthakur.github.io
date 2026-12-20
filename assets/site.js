
(function(){
"use strict";
var reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
var state={density:0.35,speed:1};
var $=function(id){return document.getElementById(id)};
function fmt(n,d){return n.toLocaleString('en-US',{maximumFractionDigits:d||0,minimumFractionDigits:d||0})}
function ctxLabel(n){return n>=1024?fmt(n/1024)+'K tokens':fmt(n)+' tokens'}
/* deterministic estimator: input events only, no timers, no jitter */
function estimate(){
 if(!$('shape'))return;
 var shape=$('shape').value.split(',').map(Number);
 var ctx=+$('ctx').value,batch=+$('batch').value,bytes=+$('prec').value;
 $('ctxOut').textContent=ctxLabel(ctx);
 $('batchOut').textContent=batch+(batch===1?' request':' requests');
 var kvGB=2*shape[1]*shape[2]*shape[3]*ctx*batch*bytes/1e9;
 var weightGB=shape[0]*2; /* BF16 weights, 2 bytes per parameter */
 var stepBytes=(weightGB+kvGB)*1e9;
 var flops=2*shape[0]*1e9*batch;
 var intensity=flops/stepBytes;
 var BW=3e12,PEAK=989e12,ridge=PEAK/BW;
 var tStep=Math.max(stepBytes/BW,flops/PEAK);
 var bound=intensity<ridge?'bandwidth':'compute';
 $('kvOut').textContent=fmt(kvGB,1)+' GB';
 $('stepOut').textContent=fmt(tStep*1000,2)+' ms';
 $('tokOut').textContent=fmt(batch/tStep);
 $('intOut').textContent=fmt(intensity,1)+' FLOP/B';
 $('boundOut').textContent=bound==='bandwidth'
   ?'Memory speed is the limit (bandwidth-bound)'
   :'Compute is the limit (compute-bound)';
 $('boundNote').textContent=bound==='bandwidth'
   ?'Each step re-reads the weights plus '+fmt(kvGB,1)+' GB of KV cache from memory, and the maths units wait on that. Bigger batches reuse each weight read for more requests, which is why serving batches.'
   :'At this batch the maths units are saturated; adding requests now mostly adds queueing delay, not throughput.';
 $('assump').textContent='Assumptions, stated plainly: weights in BF16 ('+fmt(weightGB)+' GB), memory bandwidth 3 TB/s, peak 989 TFLOP/s, ridge point '+fmt(ridge)+' FLOP/B. Illustrative accelerator, deterministic roofline math — not a benchmark of any specific chip.';
 document.querySelector('#tool .card').classList.toggle('capacity',bound==='compute');
 state.density=Math.min(1,0.12+kvGB/220);
 state.speed=0.5+Math.min(2.2,batch/48);
}
['shape','ctx','batch','prec'].forEach(function(id){var el=$(id);if(el)el.addEventListener('input',estimate)});
estimate();
/* one canvas: cyan prefill pool -> FP8 stream -> amber decode pool */
var cv=$('stream');
if(cv&&!reduced){
 var g=cv.getContext('2d'),W=0,H=0,parts=[],running=false,visible=true;
 var mobile=matchMedia('(max-width:720px)').matches,MAX=mobile?300:1200;
 function resize(){var dpr=Math.min(devicePixelRatio||1,mobile?1:1.5);
  W=cv.clientWidth;H=cv.clientHeight;cv.width=W*dpr;cv.height=H*dpr;g.setTransform(dpr,0,0,dpr,0,0)}
 function spawn(p){p.x=Math.random()*W*0.22;p.y=H*0.12+Math.random()*H*0.76;
  p.v=0.6+Math.random()*1.4;p.r=1+Math.random()*1.8;return p}
 function frame(){
  if(!running)return;
  g.clearRect(0,0,W,H);
  var want=Math.floor(MAX*state.density);
  while(parts.length<want)parts.push(spawn({}));
  if(parts.length>want)parts.length=want;
  for(var i=0;i<parts.length;i++){var p=parts[i];
   p.x+=p.v*state.speed*(p.x>W*0.75?0.55:1.6);
   p.y+=Math.sin((p.x+i*37)*0.01)*0.35;
   if(p.x>W+4)spawn(p);
   var t=p.x/W;
   g.fillStyle=t<0.45?'rgba(34,211,238,.8)':(t<0.72?'rgba(165,243,252,.85)':'rgba(245,158,11,.85)');
   g.beginPath();g.arc(p.x,p.y,p.r,0,6.283);g.fill();}
  requestAnimationFrame(frame);}
 function setRun(){var on=visible&&!document.hidden;
  if(on&&!running){running=true;requestAnimationFrame(frame)}else if(!on)running=false}
 resize();addEventListener('resize',resize);
 new IntersectionObserver(function(e){visible=e[0].isIntersecting;setRun()}).observe(cv);
 document.addEventListener('visibilitychange',setRun);setRun();
}
/* article filter with live count */
var countEl=$('filterCount');
document.querySelectorAll('.pill').forEach(function(p){p.addEventListener('click',function(){
 document.querySelectorAll('.pill').forEach(function(q){q.setAttribute('aria-pressed','false')});
 p.setAttribute('aria-pressed','true');
 var f=p.dataset.filter,shown=0;
 document.querySelectorAll('.article-card').forEach(function(c){
  var ok=(f==='all'||c.dataset.topics.split(' ').indexOf(f)>-1);
  c.style.display=ok?'':'none';if(ok)shown++;});
 if(countEl)countEl.textContent='Showing '+shown+(shown===1?' article':' articles')+
  (f==='all'?'':' about '+p.textContent)+'. Tap a card to read it here.';
 var empty=$('filterEmpty');if(empty)empty.hidden=shown>0;
});});
/* in-file article reader: delegation (in-article links work), backdrop + Esc + browser Back close */
var dlg=$('reader'),lastFocus=null;
function openArticle(slug,push){
 var t=document.getElementById('tpl-'+slug);if(!t||!dlg)return false;
 var body=$('readerBody');body.innerHTML='';body.appendChild(t.content.cloneNode(true));
 var h=body.querySelector('h1');
 $('readerTitle').textContent=h?h.textContent:'Article';
 if(!dlg.open){lastFocus=document.activeElement;dlg.showModal();}
 dlg.scrollTop=0;
 if(push!==false)history.pushState({reader:slug},'','#article-'+slug);
 var c=dlg.querySelector('.close');if(c)c.focus();
 return true;
}
document.addEventListener('click',function(e){
 var b=e.target.closest?e.target.closest('[data-open]'):null;
 if(b){e.preventDefault();openArticle(b.dataset.open);}
});
function closeReader(fromPop){
 if(!dlg||!dlg.open)return;
 dlg.close();
 if(!fromPop&&history.state&&history.state.reader)history.back();
 if(lastFocus&&lastFocus.focus)lastFocus.focus();
}
if(dlg){
 dlg.querySelectorAll('.close').forEach(function(b){b.addEventListener('click',function(){closeReader(false)})});
 dlg.addEventListener('click',function(e){if(e.target===dlg)closeReader(false)});
 dlg.addEventListener('cancel',function(){if(history.state&&history.state.reader)history.back();});
}
addEventListener('popstate',function(e){
 if(e.state&&e.state.reader)openArticle(e.state.reader,false);
 else if(dlg&&dlg.open)closeReader(true);
});
if(location.hash.indexOf('#article-')===0)openArticle(location.hash.slice(9),false);
/* nav: mark the section in view */
var navLinks={};
document.querySelectorAll('nav .links a[href^="#"]').forEach(function(a){navLinks[a.getAttribute('href').slice(1)]=a});
if('IntersectionObserver' in window){
 ['writing','tool','experience','contact'].forEach(function(id){var el=$(id);
  if(el)new IntersectionObserver(function(es){es.forEach(function(en){
   if(en.isIntersecting){Object.keys(navLinks).forEach(function(k){navLinks[k].removeAttribute('aria-current')});
    var a=navLinks[en.target.id];if(a)a.setAttribute('aria-current','true');}});},
   {rootMargin:'-40% 0px -55% 0px'}).observe(el);});
}
})();

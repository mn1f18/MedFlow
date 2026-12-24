import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../demo/atlas.html',import.meta.url),'utf8');
const src=html.match(/<script id="analytics">([\s\S]*?)<\/script>/)[1];
const {towers,total,allFloors,replay,extraBeds,forecast,train,cal,hold,mae,reference,future,samples,plans,fit}=
 vm.runInNewContext(src+';({towers,total,allFloors,replay,extraBeds,forecast,train,cal,hold,mae,reference,future,samples,plans,fit})');
test('汇报文件内嵌三维引擎与示例数据，应用不读取外部资源',()=>{
 assert.ok(html.includes('Permission is hereby granted'));
 assert.doesNotMatch(html,/<script[^>]+src=|<iframe|<link[^>]+href=/i);
 assert.doesNotMatch(html.slice(html.indexOf('<script id="analytics">')),/fetch\(|XMLHttpRequest|localStorage|sendBeacon/);
 for(const [,s] of html.matchAll(/<script[^>]*>([\s\S]+?)<\/script>/g))new vm.Script(s);
});
test('病房每四床一组，楼层和讲稿汇总一致',()=>{
 assert.equal(total(towers.A).capacity,480);assert.equal(total(towers.B).capacity,240);
 assert.deepEqual({...total(allFloors)},{capacity:720,used:644,free:60,turn:16});
 assert.deepEqual({...total([towers.A[7]])},{capacity:48,used:44,free:3,turn:1});
 for(const f of allFloors)assert.equal(f.states.length%4,0);
});
test('每批模拟事件逐床核对，时间倒退可还原，空床不可直接转成周转状态',()=>{
 for(let i=0;i<6;i++){
  const snap=replay(i);
  for(const [j,row] of snap.entries()){
   const f=allFloors[j],copy=f.states.slice();
   assert.equal(row.used+row.free+row.turn,f.capacity);
   for(const e of row.events){
     assert.equal(copy[e.idx],e.from);
     assert.ok(['02','21','10'].includes(''+e.from+e.to));
     assert.ok(e.at<=i);
     copy[e.idx]=e.to;
   }
   assert.deepEqual(copy,row.states);
  }
 }
 assert.equal(replay(1)[7].used,41);
 assert.equal(replay(0)[7].used,44);
});
test('三种方案和年度测算默认参数一致',()=>{
 const old=readFileSync(new URL('../demo/index.html',import.meta.url),'utf8').match(/<script id="model">([\s\S]*?)<\/script>/)[1];
 const x=vm.runInNewContext(old+';solve(defaults())');
 [0,4,3].forEach((mask,i)=>{
  const p=x.plans.find(r=>r.mask===mask);
  assert.equal(p.annual,plans[i].annual);assert.equal(p.cost,plans[i].fee);
 });
});
test('历史按时间划分，未来无目标值，重新拟合可以改变预测',()=>{
 assert.deepEqual([train.length,cal.length,hold.length,future.length],[336,56,28,28]);
 assert.ok(train.at(-1).i<cal[0].i&&cal.at(-1).i<hold[0].i&&hold.at(-1).i<future[0].i);
 assert.ok(future.every(r=>r.y===null));
 assert.equal(mae(hold),1.6);assert.equal(reference,2.7);
 const f=future[0].features;
 assert.ok(Math.abs(fit(train.map(r=>({...r,y:r.y+2})))(f)-fit(train)(f)-2)<1e-8);
 assert.equal(samples.length,500);assert.ok(samples.every(path=>path.length===28));
});
test('模拟周期含上周期未出院床日，分日只改变分布',()=>{
 for(let stay=3;stay<=10;stay++)for(const phase of [false,true]){
  const inc=extraBeds(2,phase,stay);
  assert.equal(inc.reduce((a,b)=>a+b,0),8*stay);
  assert.ok(extraBeds(1,phase,stay).every(x=>x===0));
 }
});
test('同路径对照与汇报数字一致，协作床不重复计入固定床',()=>{
 const cases=[[0,false,0,.9],[1,false,0,.9],[2,false,0,5.1],[2,true,0,4.6],[2,true,2,.9]];
 for(const [p,s,f,target] of cases){
  const z=forecast(p,s,6,f);
  assert.equal(z.gap,target);assert.equal(z.cap,48+f);
  for(const q of z.curve)assert.ok(q.mid<=q.top&&q.risk>=0&&q.risk<=100);
 }
 assert.equal(forecast(2,false,6,0).peak,52);
 assert.equal(total(allFloors).capacity,720);
});
const {optimize,evidence,periods}=vm.runInNewContext(src+';({optimize,evidence,periods})');
test('五年成果由明细汇总，取消手术、仅预约和在研项目不计入相应指标',()=>{
 assert.deepEqual(Array.from(periods,y=>evidence(y).surgery),[156,173,189,205,226]);
 for(const year of periods){
  const e=evidence(year),c=e.counts;
  assert.equal(new Set(e.entries.map(r=>r.key)).size,e.entries.length);
  assert.equal(c.cancel,3);
  assert.equal(e.surgery,e.entries.length-c.cancel);
  assert.equal(Object.values(c).reduce((x,y)=>x+y),e.entries.length);
  assert.equal(c.included,e.entries.filter(x=>x.d>=76&&x.d<=104&&x.status==='已匹配').length);
  assert.equal(e.projects,e.register.filter(r=>r.finished).length);
  assert.ok(e.entries.filter(r=>r.status==='仅预约').every(r=>r.group==='appointment'));
 }
 const e=evidence(2026);
 assert.deepEqual([e.counts.included,e.coverage,e.projects,e.counts.appointment],[190,84.1,3,9]);
});
test('核对和观察窗可单独调整，不改动原始样例和分母',()=>{
 const base=evidence(2026),ok=evidence(2026,false,'match'),no=evidence(2026,false,'reject');
 assert.deepEqual([ok.coverage,ok.counts.included,no.coverage,no.counts.rejected],[84.5,191,84.1,1]);
 for(const how of ['pending','match','reject']){
  const narrow=evidence(2026,false,how),wide=evidence(2026,true,how);
  assert.equal(wide.surgery,226);
  assert.equal(wide.counts.outside,0);
  assert.equal(wide.counts.included-narrow.counts.included,7);
 }
 assert.deepEqual(evidence(2026),base);
});
const weekdays=[0,1,2,3,4];
test('默认 75 个不重复组合，优先达标，再以最低协作床数和平均缺口排序',()=>{
 const {best,count,candidates}=optimize(6,weekdays,4,2);
 assert.equal(new Set(candidates.map(x=>[...x.pair,x.flex].join())).size,75);
 assert.equal(candidates.length,75);
 assert.equal(count,50);
 assert.deepEqual([...best.pair,best.flex,best.gap,best.p90],[2,2,1,.4,2]);
 assert.ok(candidates.filter(c=>c.ok).every(c=>c.flex>best.flex||c.flex===best.flex&&c.raw>=best.raw));
});
test('限制可选工作日或禁止借床时，给出有效边界与未达标结果',()=>{
 const {best,count,candidates}=optimize(6,weekdays,0,2);
 assert.equal(candidates.length,15);
 assert.equal(count,0);
 assert.equal(best.ok,false);
 assert.equal(best.p90,4);
 assert.equal(best.p90,Math.min(...candidates.map(c=>c.p90)));
 const noWed=optimize(6,[0,1,3,4],4,2);
 assert.deepEqual([noWed.candidates.length,noWed.count,noWed.best.flex,...noWed.best.pair],[50,30,2,0,3]);
 assert.ok(noWed.candidates.every(c=>!c.pair.includes(2)));
 assert.throws(()=>optimize(6,[],3,1),/工作日/);
 const only=optimize(6,[1],2,5);
 assert.equal(only.candidates.length,3);
 assert.ok(only.candidates.every(c=>c.pair.every(i=>i===1)));
});
test('逐组合验证床日守恒、500 次达标条件、排序与病区回放数值',()=>{
 for(const stay of [3,6,10]){
  const {candidates}=optimize(stay,[0,2,4],2,3);
  assert.equal(candidates.length,18);
  for(const c of candidates){
   const f=forecast(2,c.pair,stay,c.flex);
   assert.deepEqual([c.p90,c.days,c.gap],[f.p90,f.days,f.gap]);
   assert.equal(f.inc.reduce((a,b)=>a+b),stay*8);
   const ok=samples.filter(path=>path.reduce((lack,v,i)=>lack+Math.max(0,v+f.inc[i]-f.cap),0)<=3);
   assert.equal(c.ok,ok.length>=450);
  }
 }
});
// 只取不依赖浏览器和 WebGL 的状态与摘要生成函数。
function sampleReport(settings=''){
 const block=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
 const script=[src,block('let page=0,tower=', 'const inReport='),
  block('let time=0,timer=', 'function stop(){'),
  block('function resultText(r){','function changeText('),
  block('function optionText(opt){','function optionInfo(){'),
  block('let external=false;', 'function summary(){'),
  'setClock(0);',settings,'[statement(false),statement(true)]'];
 return vm.runInNewContext(script.join('\n'));
}
test('默认摘要与实际下载的两份 Markdown 逐字一致，对外版不包含院内资源明细',()=>{
 const [inside,outside]=sampleReport();
 for(const [file,data] of [['internal',inside],['external',outside]]){
  assert.equal(data.md,readFileSync(new URL(`../demo/${file}.md`,import.meta.url),'utf8'));
  assert.doesNotMatch(data.md+data.html,/[SR]20\d\d-\d/);
  assert.match(data.md,/84.1%/);
 }
 assert.match(inside.md,/54 万元/);
 assert.doesNotMatch(outside.md+outside.html,/在床|周转中|万元|协作床|待核对|缺口|P90/);
});
test('两版摘要同步核对与观察窗，当前模拟和未达标的比选分别表述',()=>{
 const [inside,outside]=sampleReport('wide=true;reviews[2026]="match";ceiling=0;customPair=[1,3];flex=1;setClock(2);');
 for(const doc of [inside,outside]){
  assert.match(doc.md,/198 例在术后第 60 至 120 天/);
  assert.match(doc.html,/87.6%/);
 }
 assert.match(inside.md,/周二、周四入院/);
 assert.match(inside.md,/没有达标方案/);
 assert.match(inside.md,/暂不据此安排扩容/);
 assert.doesNotMatch(outside.md,/周二|达标方案|预留/);
});

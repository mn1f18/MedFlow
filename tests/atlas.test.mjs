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
test('病房记录和六个回放时点逐床一致，可直接定位 808 室十点的两次状态变动',()=>{
 const {bedHistory,replay}=vm.runInNewContext(src+';({bedHistory,replay})');
 assert.equal(bedHistory.length,6);
 bedHistory.forEach((snapshot,i)=>assert.deepEqual(snapshot,replay(i)));
 const snapshots=bedHistory.map(rows=>rows[7]);
 assert.deepEqual([...snapshots[0].states.slice(29,31)],[2,0]);
 assert.deepEqual([...snapshots[1].states.slice(29,31)],[1,2]);
 assert.equal(snapshots[5].events.filter(e=>e.at===1&&Math.floor(e.idx/4)===7).length,2);
});
test('每日需求分布与 500 条路径逐条相符，协作床仅在日历开放日计入',()=>{
 const {demandDistribution}=vm.runInNewContext(src+';({demandDistribution})');
 const availability=Array.from({length:28},(_,i)=>i%3!==1);
 const run=forecast(2,false,6,3,availability);
 for(const [i,d] of run.curve.entries()){
   const {cap,rows,over,total,shortage}=demandDistribution(run,i);
   assert.equal(total,500);
   assert.equal(cap,availability[i]?51:48);
   const needs=samples.map(path=>path[i]+run.inc[i]);
   assert.deepEqual(Array.from(rows,r=>r.beds),[...new Set(needs)].sort((a,b)=>a-b));
   for(const row of rows)assert.equal(row.count,needs.filter(n=>n===row.beds).length);
   assert.equal(over,needs.filter(n=>n>cap).length);
   assert.equal(d.risk,over/5);
   assert.equal(shortage,needs.reduce((n,x)=>n+Math.max(0,x-cap),0)/total);
 }
 assert.equal(demandDistribution(run,1).over,375);
 assert.equal(demandDistribution(forecast(2,false,6,2),1).over,133);
});
test('连续调整镜头只保留最新目标，楼层与镜头在同一帧绘制，减少动态效果时直接到位',()=>{
 const motion=html.slice(html.indexOf('function later(){'),html.indexOf('function resetView(){'));
 let now=0,scheduled=null,draws=0;
 const animator=vm.runInNewContext(motion+`
   const motions=new Map(),inReport=()=>false,stageReady=true,reduceMotion={matches:false};
   let frameId=0,viewGoal=null,yaw=0,pitch=0,zoom=1,panX=0,panZ=0;
   ({motions,animate,toView,cameraPose,reduceMotion})`,{
   performance:{now:()=>now},
   draw:()=>draws++,
   requestAnimationFrame:fn=>{assert.equal(scheduled,null);scheduled=fn;return 1}
 });
 function frame(t){now=t;const fn=scheduled;scheduled=null;fn(t)}
 let lift=0;
 animator.animate('floors',400,k=>lift=k);
 animator.toView({...animator.cameraPose(),zoom:2},400);
 frame(200);
 assert.equal(draws,1);
 assert.equal(lift,.5);
 assert.equal(animator.cameraPose().zoom,1.5);
 animator.toView({...animator.cameraPose(),zoom:1.2},200);
 assert.equal(animator.motions.size,2);
 assert.equal(animator.cameraPose().zoom,1.5);
 frame(400);
 assert.equal(animator.cameraPose().zoom,1.2);
 assert.equal(lift,1);
 assert.equal(animator.motions.size,0);
 assert.equal(scheduled,null);
 animator.reduceMotion.matches=true;
 animator.toView({...animator.cameraPose(),zoom:1},400);
 assert.equal(animator.cameraPose().zoom,1);
 frame(410);
 assert.equal(scheduled,null);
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
test('仅保留有协作需求的日期，默认方案减少预留 18 床日且每条路径缺口不变',()=>{
 const p=optimize(6,weekdays,4,2).best;
 const full=forecast(2,p.pair,6,p.flex);
 const dates=full.curve.map(d=>d.need>0);
 assert.equal(dates.filter(Boolean).length,10);
 const reduced=optimize(6,weekdays,4,2,dates).best;
 assert.deepEqual(reduced,p);
 assert.equal(reduced.passed,493);
 assert.equal(reduced.withGap,114);
 const partial=forecast(2,reduced.pair,6,reduced.flex,dates);
 for(const [i,d] of partial.curve.entries()){
  assert.equal(d.cap,dates[i]?49:48);
  for(const path of samples){
   const demand=path[i]+partial.inc[i];
   assert.equal(Math.max(0,demand-d.cap),Math.max(0,demand-full.curve[i].cap));
  }
 }
 assert.deepEqual(Array.from(partial.curve,(d,i)=>d.top>d.cap?i:null).filter(i=>i!==null),[1,23]);
});
test('两天停用会改变比选结果，缺口按各日实际可用量独立复算',()=>{
 const dates=Array.from({length:28},(_,i)=>![1,23].includes(i));
 const {best,candidates,count}=optimize(6,weekdays,4,2,dates);
 assert.deepEqual([count,candidates.length,best.p90,best.passed],[0,75,3,425]);
 for(const c of candidates){
  const f=forecast(2,c.pair,6,c.flex,dates);
  const gaps=Array.from(samples,path=>path.reduce((n,v,i)=>n+Math.max(0,v+f.inc[i]-48-(dates[i]?c.flex:0)),0));
  assert.equal(c.passed,gaps.filter(n=>n<=2).length);
  assert.equal(c.withGap,gaps.filter(n=>n>0).length);
  assert.equal(f.p90,gaps.sort((a,b)=>a-b)[449]);
  assert.equal(f.p90,c.p90);
  assert.equal(f.curve[23].cap,48);
  assert.equal(f.curve[24].cap,48+c.flex);
 }
 const none=optimize(6,weekdays,4,2,dates.map(()=>false));
 assert.equal(none.candidates.length,15);
 assert.ok(none.candidates.every(c=>c.flex===0));
 assert.equal(total(allFloors).capacity,720);
});
// 只取不依赖浏览器和 WebGL 的状态与摘要生成函数。
function sampleReport(settings=''){
 const block=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
 const script=[src,block('let page=0,tower=', 'const inReport='),
  block('let time=0,timer=', 'function stop(){'),
  block('function resultText(r){','function changeText('),
  block('function bedRequirement(n){','function optionInfo(){'),
  block('let external=false;', 'function summary(){'),
  'setClock(0);',settings,'[statement(false),statement(true)]'];
 return vm.runInNewContext(script.join('\n'));
}
test('三种建设方案共用床位预测标题，年手术上限与 28 天需求分别表述',()=>{
 const block=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
 const views=vm.runInNewContext([src,
   block('let page=0,tower=', 'const inReport='),
   block('const when=i=>','let time=0,timer='),
   block('function forecastInfo(){','function fallback(){'),
   'let header; const heading=(...args)=>header=args, goLink=()=>"", icon=()=>"";',
   '[0,1,2].map(n=>{plan=n;day=null;const panel=forecastInfo();return {header,panel}})'
 ].join('\n'));
 for(const [i,{header,panel}] of views.entries()){
  assert.equal(header[0],'预测期 28 天');
  assert.equal(header[1],'手外科床位需求预测');
  assert.match(header[2],/床位需求（P90）\d+ 张/);
  assert.match(panel,i===2?/年手术上限由 240 例增至 312 例。满负荷期按每周新增 2 例入院测算/:/年手术上限维持 240 例，入院量不变/);
 }
 assert.doesNotMatch(html,/接得住|最少需要几张|让听众看到|？/);
});
test('无需协作床和无达标方案分别说明',()=>{
 const [enough]=sampleReport('ceiling=0;limit=12;');
 const [short]=sampleReport('ceiling=0;limit=2;');
 assert.match(enough.md,/无需预留协作床/);
 assert.doesNotMatch(enough.md,/没有达标方案|至少预留 0 张/);
 assert.match(short.md,/没有达标方案/);
 assert.doesNotMatch(short.md,/无需预留协作床/);
});
test('协作日期与超限次数仅列入院内摘要，对外交流稿不随日期调整',()=>{
 const [inside,outside]=sampleReport('coverage=fullCoverage.map((_,i)=>i!==1&&i!==23);');
 assert.match(inside.md,/不可用日为 4\/6、4\/28/);
 assert.match(inside.md,/共 26 床日/);
 assert.match(inside.md,/75 次超限/);
 assert.match(inside.md,/没有达标方案/);
 assert.equal(outside.md,sampleReport()[1].md);
});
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
const {opsHistory,stations,operations,alarm,opsTime}=vm.runInNewContext(
 src+';({opsHistory,stations,operations,alarm,opsTime})'
);
test('运行回放的新增、处理与结余逐刻守恒，原方案投影与对应快照一致',()=>{
 assert.equal(stations.length,5);
 assert.equal(opsTime(0),'08:00');assert.equal(opsTime(16),'12:00');assert.equal(opsTime(20),'13:00');
 for(let t=1;t<=20;t++)opsHistory[t].forEach((row,i)=>{
   const prev=opsHistory[t-1][i];
   assert.equal(row.q,prev.q+row.arrivals-row.done);
   assert.equal(row.done,Math.min(prev.q+row.arrivals,row.cap));
   assert.equal(row.total-row.incoming+row.q,stations[i].start);
   const share=i===1?.1:i===2?.5:0;
   assert.equal(row.linked,Math.round(opsHistory[t-1][0].done*share));
 });
 for(let t=0;t<=16;t++)operations(t).forEach((d,i)=>{
  for(let j=0;j<=4;j++)assert.equal(d.path[j],opsHistory[t+j][i].q);
 });
});
test('预警含边界，触发和恢复跟随历史，预测与回放独立',()=>{
 stations.forEach((s,i)=>{
  const [a,b]=s.line;
  assert.deepEqual([a-1,a,b-1,b].map(x=>alarm(x,i)),[0,1,1,2]);
 });
 const snap=operations(8);
 assert.deepEqual(Array.from(snap,r=>r.q),[56,13,11,3,3]);
 assert.deepEqual(Array.from(snap,r=>r.level),[2,1,0,0,1]);
 assert.equal(snap[1].since,7);assert.equal(snap[3].cross,1);
 assert.equal(operations(16)[0].level,0);
 assert.deepEqual(Array.from(operations(8),d=>d.q),[56,13,11,3,3]);
});
test('门诊加开后 CT 和药房隔一拍才受影响，转运及手术周转独立',()=>{
 const current=operations(8),only=operations(8,[0]),both=operations(8,[0,1,2]);
 assert.deepEqual(Array.from(current,d=>d.end),[63,16,13,9,4]);
 assert.deepEqual(Array.from(only,d=>d.end),[27,18,25,9,4]);
 assert.deepEqual(Array.from(both,d=>d.end),[27,9,0,9,4]);
 assert.equal(only[0].path[1],current[0].path[1]);
 for(const i of [1,2]){
  assert.deepEqual(only[i].path.slice(0,3),current[i].path.slice(0,3));
  assert.ok(only[i].path[3]>current[i].path[3]);
 }
 assert.deepEqual(only.slice(3),current.slice(3));
 assert.deepEqual(Array.from(operations(8,[0,1,2],2),d=>d.end),[39,11,0,9,4]);
});
test('17 个时点、32 种支援组合和三种就绪时间不超出容量且保持非负整数',()=>{
 for(let t=0;t<=16;t++)for(let mask=0;mask<32;mask++)for(let lag=0;lag<3;lag++){
  const on=stations.map((_,i)=>i).filter(i=>mask&(1<<i));
  operations(t,on,lag).forEach((r,i)=>{
   assert.equal(r.q+r.arrivals-r.impact,r.end);
   assert.equal(r.available,4*stations[i].cap+(on.includes(i)?(4-lag)*stations[i].plus:0));
   assert.ok(r.path.every(n=>Number.isInteger(n)&&n>=0));
   assert.ok(r.impact<=r.available);
   assert.equal(r.next,alarm(r.end,i));
  });
 }
});
test('运行简报按当前假设生成，样稿与地图的原方案和协同方案数值一致',()=>{
 const block=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
 const report=vm.runInNewContext([src,
   block('let tickOps=','const T=window.THREE'),
   block('const levelNames=', 'const flag='),
   block('function opsImpact(', 'function planTable()'),
   block('function shiftNote(){','function opsReport()'),
   'relief=[0,1,2];previewOps=true;const on=displayOps();baseOps=true;const off=displayOps();',
   '({on,off,...shiftNote()})'
 ].join('\n'));
 assert.equal(report.md,readFileSync(new URL('../demo/operations.md',import.meta.url),'utf8'));
 assert.equal(report.on.filter(d=>d.level).length,2);
 assert.equal(report.off.filter(d=>d.level).length,4);
 assert.match(report.html,/期末预警由 4 处减至 2 处/);
 assert.match(report.md,/CT 待检 \| 关注 \| 13人 \| 16人 \| 9人 \| 平稳/);
});

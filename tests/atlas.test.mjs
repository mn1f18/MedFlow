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

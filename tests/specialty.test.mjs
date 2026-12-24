import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const page = readFileSync(new URL('../demo/index.html',import.meta.url),'utf8');
const model = page.match(/<script id="model">([\s\S]+?)<\/script>/)[1];
const {defaults,solve,evaluate,effective,requirements,scopeTest,sharingOption,scenarios,thresholds,insight,frontier} =
  vm.runInNewContext(model+'\n;({defaults,solve,evaluate,effective,requirements,scopeTest,sharingOption,scenarios,thresholds,insight,frontier})');

test('离线单页不包含患者流程、外部请求或原有工作区数据',()=>{
  assert.doesNotMatch(page,/医生工作台|督办|接手|交班|随访|患者姓名|localStorage|fetch\(|XMLHttpRequest|https?:\/\//);
  for(const [,script] of page.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(script);
});
test('原计划按投用月份合并时段，单买显微镜无增量',()=>{
  const s=defaults(),x=solve(s);
  assert.equal(x.base.annual,240);
  assert.equal(x.plans.length,16);
  assert.equal(x.best.mask,3);
  assert.equal(x.enough.cost,54);
  assert.equal(x.current.annual,312);
  assert.deepEqual(Array.from(x.current.phases,p=>[p.start,p.end,p.limit]),[[1,1,20],[2,3,20],[4,12,28]]);
  for(const [mask,result] of [[1,258],[2,240],[4,240],[8,240]])assert.equal(evaluate(x.e,mask).annual,result);
});
test('最低投入口径、零追加、手选超支与预算边界',()=>{
  const s=defaults();
  for(const [budget,mask] of [[0,0],[35,0],[36,1],[53,1],[54,3],[126,3]]){
    const x=solve({...s,budget});
    assert.equal(x.best.mask,mask);
    assert.equal(x.enough.cost,54);
  }
  assert.equal(solve({...s,goal:240}).best.mask,0);
  assert.equal(solve({...s,goal:258}).best.mask,1);
  const m={...s,budget:0,mask:15},x=solve(m);
  assert.equal(x.best.mask,0);
  assert.equal(x.current.cost,126);
  assert.match(insight(m,x),/超出预算 126/);
  assert.equal(solve({...s,goal:350}).enough,undefined);
});
test('共享设备受限会改变优选，同时展示原组合和较低基线',()=>{
  const x=solve({...defaults(),scenario:'share',mask:3});
  assert.equal(x.e.items[2].base,72);
  assert.equal(x.base.annual,216);
  assert.equal(x.current.annual,216);
  assert.equal(x.best.mask,4);
  assert.equal(x.best.annual,236);
  assert.equal(x.enough.cost,114);
  assert.equal(x.enough.annual,308);
  assert.equal(x.enough.mask,7);
});
test('原有设备可用机时的达标边界按整数小时求解',()=>{
  const s=defaults();
  const test=scopeTest(s,solve(s));
  assert.equal(test.minimum,108);
  for(const [h,result] of [[108,303],[107,294]]){
    s.items[2].base=h;
    assert.equal(evaluate(effective(s),3).annual,result);
  }
  const c={...s,mask:0};
  assert.equal(scopeTest(c,solve(c)).minimum,null);
});
test('借用时段可协调时给出最低回拨量，未确认前不计入可用资源',()=>{
  const s={...defaults(),scenario:'share'};
  const x=solve(s), option=sharingOption(s,x);
  assert.equal(option.minimum,108);
  assert.equal(option.extra,36);
  assert.match(option.title,/每月需增加 36 小时可用机时/);
  assert.doesNotMatch(page,/还值得投吗|协调回|单买显微镜|？/);
  assert.equal(option.plan.cost,54);
  assert.equal(option.plan.mask,3);
  assert.equal(x.best.annual,236);
  assert.equal(x.e.items[2].base,72);
  s.budget=53;
  assert.equal(sharingOption(s,solve(s)),null);
  s.budget=114;
  assert.equal(sharingOption(s,solve(s)),null);
});
test('到位月份和每月增量只能分别放宽',()=>{
  const s=defaults(),x=solve(s);
  const bounds=requirements(s,x);
  assert.deepEqual(Array.from(bounds,v=>[v.month,v.minimum,v.loss]),[[5,28,72],[6,20,54]]);
  for(const r of bounds)for(const [key,value,direction] of [['month',r.month,1],['add',r.minimum,-1]]){
    const d=defaults();
    d.items[r.i][key]=value;
    assert.ok(evaluate(effective(d),3).annual>=300);
    d.items[r.i][key]+=direction;
    assert.ok(evaluate(effective(d),3).annual<300);
  }
  s.items[0].month=5;
  s.items[1].month=6;
  assert.ok(evaluate(effective(s),3).annual<300);
});
test('时段未批不能参与择优，跨年到岗不计入当年',()=>{
  const s={...defaults(),scenario:'or'};
  const x=solve(s);
  assert.equal(x.plans.length,8);
  assert.ok(x.plans.every(p=>!(p.mask&2)));
  assert.equal(x.best.annual,258);
  assert.throws(()=>evaluate(x.e,2),/不允许/);
  s.scenario='delay';
  assert.equal(solve(s).best.annual,288);
  s.items[0].month=11;
  assert.equal(solve(s).best.cost,0);
  assert.equal(solve(s).best.annual,240);
});
test('需求、零机时与小数时长独立约束，每月向下取整',()=>{
  const s={...defaults(),scenario:'low'};
  assert.equal(solve(s).best.annual,276);
  s.demand=0;
  assert.equal(solve(s).best.cost,0);
  assert.equal(solve(s).peak,0);
  s.demand=30;
  s.scenario='share';
  s.items[2].base=23;
  assert.equal(effective(s).items[2].base,0);
  s.scenario='base';
  s.items[2].base=3;
  s.items[2].each=0.3;
  assert.equal(solve(s).base.annual,120);
});
test('160 组可复现参数逐月独立核算，验证最优性和机时临界值',()=>{
  let seed=718;
  const next=n=>((seed=Math.imul(seed,1664525)+1013904223>>>0)%n);
  for(let k=0;k<160;k++){
    const s={...defaults(),scenario:scenarios[k%5][0],goal:1+next(450),demand:next(55),budget:next(160)};
    for(const r of s.items)Object.assign(r,{cost:next(75),base:next(260),add:next(120),month:1+next(12),each:(1+next(80))/10});
    const x=solve(s);
    assert.ok(x.best.cost<=s.budget);
    for(const p of x.plans){
      let total=0;
      for(let m=1;m<=12;m++){
        const limits=x.e.items.map((r,i)=>Math.floor((r.base+((p.mask&(1<<i))&&m>=r.month?r.add:0))/r.each+1e-8));
        total+=Math.min(...limits,x.e.demand);
      }
      assert.equal(p.annual,total);
      if(p.cost<=s.budget)assert.ok(Math.min(total,s.goal)<=Math.min(x.best.annual,s.goal));
      if(total>=s.goal)assert.ok(x.enough.cost<=p.cost);
      const d={...s,mask:p.mask},z={...x,current:p};
      const {minimum}=scopeTest(d,z);
      const at=base=>evaluate({...x.e,items:x.e.items.map((r,i)=>i===2?{...r,base}:r)},p.mask).annual;
      if(minimum!==null){
        assert.ok(at(minimum)>=s.goal);
        if(minimum>0)assert.ok(at(minimum-1)<s.goal);
      }else assert.ok(at(9999)<s.goal);
      assert.doesNotMatch([thresholds(d,z),insight(d,z),frontier(d,z)].join(''),/NaN|undefined/);
    }
  }
});

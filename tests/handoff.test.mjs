// Run with node --test tests/handoff.test.mjs. Keep the browser artifact dependency-free.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../demo/index.html',import.meta.url),'utf8');
const script = html.split('<script>')[1].split('</script>')[0];
// Execute the application's own state and transition functions without mounting the view.
function workspace(storage = new Map()) {
  const element={addEventListener(){}};
  const context=vm.createContext({
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    document:{querySelector:()=>element,addEventListener(){}},
    window:element
  });
  vm.runInContext(script.replace(/\broute\(\);\s*$/, ''),context);
  return expression=>vm.runInContext(expression,context);
}

test('initial queue, observation window and separate denominators',()=>{
  const run=workspace();
  assert.equal(run('totals().active'),4);
  assert.equal(run('totals().transfer'),2);
  assert.equal(run('totals().late'),1);
  assert.equal(run('caseInfo().due'),4);
  assert.equal(run('caseInfo().ratio'),'50%');
  assert.equal(run('caseInfo().count("early")'),4);
});

test('recipient has to accept before ownership changes, original deadline survives transfer',()=>{
  const run=workspace();
  const due=run("follow('A08').by");
  run("applyHandoff('A08','transfer',{target:'rehab',memo:'核实回传'},'nurse')");
  assert.equal(run("follow('A08').owner"),'nurse');
  assert.throws(()=>run("applyHandoff('A08','take',{},'doc')"));
  run("applyHandoff('A08','take',{},'rehab')");
  assert.equal(run("follow('A08').owner"),'rehab');
  assert.equal(run("follow('A08').by"),due);
  assert.throws(()=>run("applyHandoff('A08','progress',{memo:'测试'},'nurse')"));
});

test('declined and withdrawn handoffs stay with the original owner',()=>{
  const run=workspace();
  assert.throws(()=>run("applyHandoff('A09','decline',{},'nurse')"));
  run("applyHandoff('A09','decline',{memo:'退回原因'},'nurse')");
  assert.equal(run("follow('A09').owner"),'doc');
  assert.equal(run("follow('A09').to"),'');
  run("applyHandoff('A03','withdraw',{},'nurse')");
  assert.equal(run("follow('A03').owner"),'nurse');
  assert.equal(run("canBind(follow('A03'))"),false);
});

test('booking cannot be archived as evidence, notes alone cannot change the numerator',()=>{
  const run=workspace();
  run("applyHandoff('A08','progress',{memo:'仅见预约单'},'nurse')");
  assert.throws(()=>run("applyHandoff('A08','finish',{verified:true,memo:'已预约'},'nurse')"));
  assert.equal(run("followEvidence(follow('A08')).matches.length"),0);
  assert.equal(run("caseInfo().found"),2);
});

test('negative review stays missing and reopening restores the work item',()=>{
  const run=workspace();
  assert.throws(()=>run("applyHandoff('A04','finish',{verified:true},'rehab')"));
  run("applyHandoff('A04','finish',{verified:true,memo:'已查原件'},'rehab')");
  assert.equal(run("totals().active"),3);
  assert.equal(run("evidence(person('A04')).key"),'missing');
  assert.match(run("evidence(person('A04')).reason"),/已核对/);
  assert.equal(run("caseInfo().ratio"),'50%');
  run("clinic.window=30");
  assert.equal(run("evidence(person('A04')).key"),'found');
  assert.equal(run("followEvidence(follow('A04')).matches.length"),0);
  run("applyHandoff('A04','reopen',{},'rehab')");
  assert.equal(run("totals().active"),4);
});

test('verified scan stops reminders, persists, and undo restores the queue',()=>{
  const storage=new Map();
  let run=workspace(storage);
  run("applyHandoff('A03','take',{},'doc'); clinic.linked=true;syncScan();saveClinic()");
  run=workspace(storage);
  assert.equal(run("totals().late"),0);
  assert.equal(run("caseInfo().ratio"),'75%');
  assert.doesNotMatch(run('shiftText()'),/A03/);
  run("clinic.linked=false;syncScan()");
  assert.equal(run("caseInfo().ratio"),'50%');
  assert.equal(run("totals().late"),1);
});

test('duty notes, identifiers and recipients stay out of both administrative report formats',()=>{
  const run=workspace();
  run("applyHandoff('A08','progress',{memo:'私有内容-235'},'nurse')");
  for (const page of ['brief','summary']) for(const format of ['html','text']){
    const s=run(page+'().'+format);
    assert.match(s,/随访交班/);
    assert.doesNotMatch(s,/私有内容-235|A0[1-9]|叶雯|方静|陈文|林某|余某/);
  }
});

test('new work items are unique and cancelled procedures cannot create follow-ups',()=>{
  const run=workspace();
  const request=id=>"applyHandoff('"+id+"','new',{by:clinic.asOf,target:'nurse',memo:'核实来源'},'doc')";
  run(request('A05'));
  assert.throws(()=>run(request('A05')));
  assert.throws(()=>run(request('A02')));
  assert.equal(run("totals().active"),5);
});

test('upgrading a saved clinic does not lose manual matches',()=>{
  const storage=new Map();
  workspace(storage)("clinic.linked=true;delete clinic.handoffs;saveClinic()");
  const run=workspace(storage);
  assert.equal(run('caseInfo().ratio'),'75%');
  assert.equal(run('totals().active'),3);
  assert.equal(run("follow('A03').owner"),'doc');
});

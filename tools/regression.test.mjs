import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const calc = createRequire(import.meta.url)('../matcher.js');

const options = { mode: 'exact', ignoreKeywords: 'Amy', colA: '1', colB: '1' };
test('exact lines preserve punctuation, spaces, emoji and case', () => {
  const r = calc.reconcileLists('A-B\r\n甲 乙\nAmy\n👩‍💻', 'AB\n甲乙\namy\n👩‍💻', options);
  assert.deepEqual([r.stats.totalA,r.stats.totalB,r.stats.both],[4,4,1]);
  assert.equal(r.both[0].a.raw,'👩‍💻');
  assert.equal(r.both[0].a.lineNo,4);
});
test('exact lines skip blank lines only, keep duplicate order, width and Unicode', () => {
  const r = calc.reconcileLists('\n  A\n\t\nＡ\né\nA\n---\nA\nx\ty', 'A\né\n---\ny',options);
  assert.deepEqual([r.stats.totalA,r.stats.totalB,r.stats.both],[7,4,2]);
  assert.deepEqual(r.both.map(x=>x.a.lineNo),[6,7]);
  assert.equal(r.onlyA[0].raw,'  A');
  assert.equal(r.stats.dupeGroupsA,1);
  assert.equal(r.stats.both+r.stats.onlyA,7);
  assert.equal(r.stats.both+r.stats.onlyB,4);
});
test('smart mode, source line numbers and CSV injection guards', () => {
  const r = calc.reconcileLists('王甲\n王甲\n李乙\n陳丙','王甲\n李乙\n趙丁');
  assert.deepEqual(r.both.map(pair=>pair.a.lineNo),[1,3]);
  assert.equal(r.stats.dupeGroupsA,1);
  const csv = calc.buildResultCsv(r);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv,/"3","李乙"/);
  for(const raw of ['=A1','+1','-3','@x','  =A1','\tA']) assert.ok(calc.csvSafeCell(raw).startsWith('"\''));
});
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const merge=runInNewContext('('+source.match(/function mergeDrafts[\s\S]*?\n\}/)[0]+')');
test('independent fields merge, same-field drafts require an explicit decision', () => {
  for(const n of [0,1200]) {
    const seed=Array.from({length:n},(_,i)=>'QA-'+i).join('\n');
    const base={rawA:seed,rawB:seed}, left={...base,rawA:seed+'a'}, right={...base,rawB:seed+'b'};
    for(const [a,b] of [[left,right],[right,left]]) {
      const combined=merge(base,a,b,()=>assert.fail());
      assert.equal(combined.rawA,left.rawA);assert.equal(combined.rawB,right.rawB);
    }
    for(const keep of [true,false]){
      const merged=merge(base,left,{...right,rawA:'other'},()=>keep);
      assert.equal(merged.rawA,keep?left.rawA:'other');assert.equal(merged.rawB,right.rawB);
    }
  }
});

// Quick tests of finding a test by name and reading its place: node places.mjs
import assert from 'assert';import{guess,testsIn,readEntry,goodRule,hitFields}from'../extension/places.js';import{parseHit}from'../extension/hits.js';
const say=l=>l.map(t=>`${t.name||''}#${t.id}=${t.vname}`),text=(value,q,kind='hit')=>{const g=guess({kind,path:['eVar50'],value},q);return say(testsIn({...g,label:'x'},[{value}]))};
assert.deepEqual(text('Winter_217022:B|AA test_31882:Control','AA test'),['Winter#217022=B','AA test#31882=Control']);
assert.deepEqual(text('217022-B|31882-A','31882'),['#217022=B','#31882=A']);
assert.deepEqual(text('AA-PLP-GB=variant 1;Hero=control','AA-PLP-GB'),['AA-PLP-GB#=variant 1','Hero#=control']);
assert.deepEqual(text('AA_PLP~B','AA_PLP'),['AA_PLP#=Seen, version not named','B#=Seen, version not named']);// the person corrects this one in the preview
assert.deepEqual(text('My test','my test'),['My test#=Seen, version not named']);
// objects: a list of tests, a group per test, a plain name-to-version list
const v={x:{tests:[{id:'5001',name:'AA list',group:'B'},{id:'5002',name:'Two',group:'A'}],by:{t77:{variant:'on'},t78:{variant:'off'}},map:{'aa-uk':'1',hero:'0'}}};
const at=(path,value,more)=>{const g=guess({kind:'layer',path,value,...more},'aa');return say(testsIn({...g,label:'x'},readEntry(g.path,v)))};
assert.deepEqual(at(['x','tests','0','name'],'AA list',{near:v.x.tests[0]}),['AA list#=B','Two#=A']);assert.deepEqual(at(['x','by','t77'],'',{key:true,inside:{variant:'on'}}),['t77#=on','t78#=off']);assert.deepEqual(at(['x','map','aa-uk'],'1',{key:true,near:v.x.map}),['aa-uk#=1','hero#=0']);
for(const b of[null,{},{kind:'hit'},{kind:'x',mode:'text',path:['a'],host:'h'},{kind:'hit',mode:'text',path:[],host:'h'}])assert.equal(goodRule(b),null);assert.equal(goodRule({kind:'hit',mode:'text',path:['a'],host:'h',evil:1}).evil,undefined);
const[h]=parseHit('https://a.co/b/ss/a/1/J/s1?AQB=1&pageName=p&l1=AA_31882%3AB&tnta=5%3A1%3A0&AQE=1'),f=hitFields(h);assert.equal(f.list1,'AA_31882:B');assert.equal(f['tnta (as sent)'],'5:1:0');
console.log('PASS finding a test and reading its place');

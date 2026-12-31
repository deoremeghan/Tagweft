import assert from 'assert';import{parseHit,table,check}from'../extension/hits.js';import{added,changes,flatten}from'../extension/layer.js';
const q=new URLSearchParams({AQB:'1',pageName:'PDP|SAMBA',ch:'ORIGINALS',c3:'shoes',c4:'D=ch',v1:'D=pageName',v2:'D=ch',v3:'D=c3',v4:'D=c4',v5:'D=c5',v6:'D=c3+":"+ch',c64:'D=mid',mid:'777',v7:'D=User-Agent',v8:'D=X-Forwarded-For',v9:'plain D=',g:'https://x.co/a',c9:'D=g',events:'prodView',products:';B75807',AQE:'1'});
const[h]=parseHit('https://a.d3.sc.omtrdc.net/b/ss/a,b,c/1/JS/s1?'+q);
const v=h.vars;assert.equal(v.eVar1,'PDP|SAMBA');assert.equal(v.eVar2,'ORIGINALS');assert.equal(v.eVar3,'shoes');assert.equal(v.eVar4,'ORIGINALS');assert.equal(v.eVar5,undefined);assert.equal(v.eVar6,'shoes:ORIGINALS');assert.equal(v.prop64,'777');assert(/Node/.test(v.eVar7));assert.equal(v.eVar8,'(filled in by Adobe: X-Forwarded-For)');assert.equal(v.eVar9,'plain D=');assert.equal(v.prop9,'https://x.co/a');assert.equal(h.sentAs.eVar3,'D=c3');assert.equal(h.sentAs.eVar9,undefined);
assert(table([h]).some(r=>r[1]==='eVar5'&&r[2][0]==null));assert.deepEqual(check([{...h,n:1,at:0}]),[]);
const[c]=parseHit('https://a/b/ss/a/1/J/s1?D=..&v1=x&v2=..v1');assert.equal(c.vars.eVar2,'x');
assert.deepEqual(added([],['a','b']),['a','b']);assert.deepEqual(added(['a','b'],['a','b','c']),['c']);assert.deepEqual(added(['a','b','c'],['b','c','d']),['d']);assert.deepEqual(added(['a','a'],['a','a','a']),['a']);assert.deepEqual(flatten({a:[{b:1}],c:{}}),{'a.0.b':'1',c:'(empty)'});
assert.deepEqual(added(['{"a":1}'],['{"a":1,"gtm.uniqueEventId":5}','{"b":1}']),['{"b":1}']);assert.deepEqual(changes('{"a":1,"b":{"c":2},"d":1}','{"a":1,"b":{"c":3}}'),{'b.c':'3',d:'(removed)'});
{const long='a'.repeat(200000),t=Date.now(),[x]=parseHit('https://a/b/ss/a/1/J/s1?pageName=p&c1='+long+'&v1=D%3Dconstructor&AQE=1');check([{...x,n:1,at:0}]);assert(Date.now()-t<500,'a very long value must not be slow')}
console.log('PASS Adobe copies and data layer rules');

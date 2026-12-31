// Quick tests of the tag plan rules: node plan.mjs
import assert from 'assert';import{readPlan,judge,fits,saysWrong}from'../extension/plan.js';import{parseHit,check}from'../extension/hits.js';
for(const[v,r,ok]of[['a','',1],['','',0],['5','number',1],['5a','number',0],['0','>0',0],['2.5','>0',1],['INR','INR',1],['inr','INR',0],['list','home | list',1],['x','home|list',0],['/shop/a','/shop/*',1],['prodView,event12','*event12*',1],['6500.00','6500',1],['007','7',0],['a.b','a*b',1],['axb','a.b',0]])assert.equal(fits(v,r),!!ok,v+' ~ '+r);
let n=0;const g=q=>parseHit('https://a.com/g/collect?tid=G-A1&'+q).map(h=>({...h,n:++n}));
const hits=[...g('en=page_view&ep.page_type=home&dl=https://x.com/'),...g('en=page_view&dl=https://x.com/product/1'),...g('en=add_to_cart&cu=USD&epn.value=0&pr1=idA~nmB&pr2=nmC'),...g('en=addToWishlist'),...g('en=purchase&ep.transaction_id=1')];
const plan=readPlan([['My plan'],[],['Tool','Page','Event name','Parameter','Expected','Required','Notes'],['GA4','','page_view','page_type','home|list','yes',''],['Google','/product','page_view','page_title','','no',''],['','','add_to_cart','currency','INR','',''],['','','','value','>0','',''],['','','','item_id','','','each'],['','','','coupon','','no',''],['','','add_to_wishlist','','','',''],['Adobe','','purchase','','','',''],['','','pur*','transaction_id','number','','']]);
const r=judge(plan,hits),of=(e,t='')=>r.events.find(x=>x.event===e&&(!t||x.tool===t||x.page===t));
assert.deepEqual(of('page_view').wrong.map(saysWrong),['page_type is missing']);assert.deepEqual(of('page_view').wrong[0].ns,[2]);
assert.deepEqual(of('page_view','/product').seen,[2]);assert.equal(of('page_view','/product').wrong.length,0);
assert.deepEqual(of('add_to_cart').wrong.map(saysWrong),['currency is “USD”, expected INR','value is “0”, expected more than 0','item_id is missing']);
assert.equal(of('add_to_wishlist').near,'addToWishlist');assert.equal(of('purchase','Adobe').seen.length,0);assert.equal(of('pur*').wrong.length,0);assert.deepEqual(r.extra.map(x=>x.event),['addToWishlist']);
assert.throws(()=>readPlan([['a','b'],['c']]),/Event/);
const dbl=l=>{let k=0;return check(l.flatMap(([q,first])=>parseHit('https://a.com/g/collect?tid=G-A1&'+q).map(h=>({...h,n:++k,at:k*3000,first})))).filter(x=>/page view was sent twice/.test(x.title)).map(x=>x.n)};
const A='en=page_view&dl=https://x.com/',B=A+'&ep.page_type=home',C='en=page_view&dl=https://x.com/p';
assert.deepEqual(dbl([[A],[B]]),[2]);assert.deepEqual(dbl([[A],[B,true]]),[]);assert.deepEqual(dbl([[A],[C],[B]]),[]);
console.log('PASS tag plan rules');

// Test the actual server page and stale action while the feature is closed.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {loadPortalDictionary} from './lib/portal-dictionary.mjs';
const portalDictionary=loadPortalDictionary();
const jsx=createRequire(import.meta.url)('react/jsx-runtime');
function load(path,mocks){
 const js=ts.transpileModule(readFileSync(new URL(`../${path}`,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const module={exports:{}};
 vm.runInNewContext(js,{module,exports:module.exports,console,Date,Intl,FormData,Set,Map,Promise,require(id){assert.ok(id in mocks,`Unexpected ${id}`);return mocks[id];}});
 return module.exports;
}
let access={supplier:{id:'s1'}},approved=true, reads=0, gate='ok', gateReads=[];
const forbiddenRead=()=>{reads++;throw Error('Locked page must not read or write package data');};
const store=new Proxy({mode:'supabase'},{get(target,key){return key in target?target[key]:forbiddenRead;}});
const page=load('app/supplier/portal/boost/page.tsx',{
 'react/jsx-runtime':jsx,'next/link':{default:({children})=>React.createElement('span',null,children)},
 'next/navigation':{redirect:(url)=>{throw Error(`redirect:${url}`)}},
 'lucide-react':new Proxy({},{get:()=>()=>null}),
 '@/components/page-header':{PageHeader:({title})=>React.createElement('h1',null,title)},
 '@/lib/supplier-portal/access':{supplierPortalAccess:async()=>access},
 '@/lib/supplier-portal/onboarding':{portalApproved:()=>approved},
 '@/components/guides/guide-hint':{GuideHint:()=>null},
 '@/lib/sponsored/admin':{},'@/lib/sponsored/requests':{sponsoredRequestStore:()=>store,eligibleSupplierPushProducts:forbiddenRead,
  // Trang đóng chỉ được đọc điều kiện xác thực của chính nhà cung cấp.
  supplierSponsoredGate:async(_store,id)=>{gateReads.push(id);if(gate instanceof Error)throw gate;return gate;}},
 '@/lib/sponsored/supplier-view':{},'@/lib/public/display-name':{},'@/lib/public/product-selection':{},
 '@/lib/sponsored/offer-settings':{readOfferSettings:forbiddenRead},'./request-form':{RequestForm:()=>{throw Error('Form must not render');}},
 '@/lib/i18n/server':{getPortalMessages:async()=>({locale:'vi',intl:'vi-VN',m:portalDictionary.vi})},
 '@/lib/i18n/format':{fill:(template,values)=>String(template).replace(/\{(\w+)\}/g,(all,key)=>key in values?String(values[key]):all)},
});
const html=renderToStaticMarkup(await page.default());
assert.match(html,/chưa mở/i);assert.match(html,/chưa thể đăng ký hoặc mua gói/);
assert.doesNotMatch(html,/<form|<button|Gửi yêu cầu|Chọn sản phẩm|Giá chưa được cấu hình/);
assert.match(html,/Điều kiện mua gói đẩy sản phẩm/,'Trang đóng vẫn báo trước điều kiện');
// Điều kiện 08/12/2026: chỉ cần xác thực doanh nghiệp; sản phẩm cần giá công khai và MOQ.
assert.match(html,/Doanh nghiệp đã được xác thực\. Sản phẩm muốn đẩy đã được duyệt, có ảnh, giá công khai và MOQ\./);
assert.doesNotMatch(html,/nhà máy|lịch sử xuất khẩu|L1|L2|L3|xác minh/,'Không còn đòi xác thực nhà máy hay xuất khẩu; không có nhãn cấp');
assert.match(html,/Doanh nghiệp của bạn đã đạt điều kiện/);assert.match(html,/Kiểm tra sản phẩm/);
assert.deepEqual(gateReads,['s1'],'Only the signed-in supplier gate is read');
gate='needs_l1';
const needsHtml=renderToStaticMarkup(await page.default());
assert.match(needsHtml,/Hoàn tất xác thực doanh nghiệp để mua gói đẩy sản phẩm\./);assert.match(needsHtml,/Đi tới xác thực/);
assert.doesNotMatch(needsHtml,/đã đạt điều kiện/);
gate=Error('network');
const unknownHtml=renderToStaticMarkup(await page.default());
assert.doesNotMatch(unknownHtml,/đã đạt điều kiện|Hoàn tất xác thực/,'A read error never claims either status');
assert.match(unknownHtml,/Điều kiện mua gói đẩy sản phẩm/);
gate='ok';
assert.equal(reads,0,'No offer, products, historical package or request read while locked');
access=null;await assert.rejects(page.default(),/redirect:\/login/);
access={supplier:{id:'s1'}};approved=false;await assert.rejects(page.default(),/redirect:\/supplier\/portal/);
let session=null;
const action=load('app/supplier/portal/boost/actions.ts',{'@/lib/auth/session':{getSession:async()=>session},'@/lib/i18n/server':{getPortalMessages:async()=>({locale:'vi',intl:'vi-VN',m:portalDictionary.vi})}});
const form=new FormData();form.set('product','forged');
for(const role of [null,'admin','supplier']){
 session=role?{role}:null;
 const result=await action.submitSponsoredRequestAction({ok:false,message:''},form);
 assert.equal(result.ok,false,`Stale submission must be rejected: ${role}`);
}
assert.equal(reads,0);
const sidebar=readFileSync(new URL('../components/supplier-sidebar.tsx',import.meta.url),'utf8');
// Menu có lối vào để NCC xem điều kiện; khóa mua gói nằm ở trang và action, không ở menu.
assert.match(sidebar,/href:\s*"\/supplier\/portal\/boost", labelKey: "boost", icon: Megaphone, group: "grow", needsApproval: true/);
console.log('✅ Supplier boost setup lock: menu entry, page closed, business verification is the only verification condition, real gate shown, stale submission rejected (SSR/action mocks).');

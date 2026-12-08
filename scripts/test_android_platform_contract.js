'use strict';
const assert=require('node:assert/strict');
const contract=require('../compatibility/android-platform-contract.json');
const {assessPlatformContract:assess}=require('../scripts/android_platform_contract');
const copy=x=>JSON.parse(JSON.stringify(x));
const request={protocol:1,document:'disposable-test-document',required:Object.keys(contract.capabilities)};
const evidence={protocol:1,document:request.document,capabilities:copy(contract.capabilities)};
const pass=assess(contract,request,evidence);
assert.equal(pass.status,'candidate');assert.equal(pass.granted.length,9);assert.equal(pass.runtimeAuthorized,false);
const reject=(r,e,c=contract)=>{const x=assess(c,r,e);assert.equal(x.status,'blocked');assert.deepEqual(x.granted,[]);assert.equal(x.runtimeAuthorized,false)};
reject({...request,protocol:2},evidence);
reject(request,{...evidence,protocol:2});
reject(request,{...evidence,document:'old-document'});
reject({...request,document:''},{...evidence,document:''});
reject(request,null);
reject({...request,required:['unknown']},evidence);
reject({...request,required:['storage.restore','storage.restore']},evidence);
for (const id of request.required) {
  let e=copy(evidence);delete e.capabilities[id];reject(request,e);
  e=copy(evidence);e.capabilities[id].revision++;reject(request,e);
  e=copy(evidence);e.capabilities[id].requirements.pop();reject(request,e);
  e=copy(evidence);e.capabilities[id].requirements.push('unknown');reject(request,e);
}
reject(request,evidence,{...contract,protocol:2});
reject(request,evidence,{...contract,schema:'unknown'});
// In particular, removing strict reads or ownership cannot silently negotiate.
console.log('PASS: nine proposed feature contracts; 45 negative negotiation cases; no runtime authority');

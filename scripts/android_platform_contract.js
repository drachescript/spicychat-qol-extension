'use strict';
// Prototype for conformance testing only. Not loaded by the extension manifest.
// This is not an authorization mechanism. Native handlers must separately verify
// origin, session/document ownership, account scope and request type.
function assessPlatformContract(contract, request, nativeEvidence) {
  const blocked = (reason) => ({status:'blocked',granted:[],reason,runtimeAuthorized:false});
  if (!contract || contract.schema !== 'qol-android-platform-contract/v1' || contract.protocol !== 1)
    return blocked('unknown contract');
  if (!request || request.protocol !== contract.protocol || !Array.isArray(request.required))
    return blocked('unknown protocol or malformed request');
  if (!nativeEvidence || nativeEvidence.protocol !== contract.protocol ||
      nativeEvidence.document !== request.document || typeof request.document !== 'string' ||
      !request.document || !nativeEvidence.capabilities ||
      typeof nativeEvidence.capabilities !== 'object' || Array.isArray(nativeEvidence.capabilities))
    return blocked('missing or stale native evidence');
  const granted=[];
  for (const id of request.required) {
    if (typeof id !== 'string' || !Object.hasOwn(contract.capabilities,id) || granted.includes(id))
      return blocked('unknown or duplicate requested capability');
    const expected=contract.capabilities[id];
    if (!Object.hasOwn(nativeEvidence.capabilities,id)) return blocked('missing capability');
    const offered=nativeEvidence.capabilities[id];
    if (!offered || offered.revision !== expected.revision || !Array.isArray(offered.requirements) ||
        offered.requirements.length !== expected.requirements.length ||
        new Set(offered.requirements).size !== offered.requirements.length ||
        !expected.requirements.every(x=>offered.requirements.includes(x)))
      return blocked('capability revision or behavior mismatch');
    granted.push(id);
  }
  return {status:'candidate',granted,runtimeAuthorized:false};
}
module.exports={assessPlatformContract};

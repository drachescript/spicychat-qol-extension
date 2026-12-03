// Offline regression against the actual QoL allocation API, not a reimplementation.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const fixturePath = path.join(__dirname,'fixtures','lorebook-context-fixtures.json');
const bytes = fs.readFileSync(fixturePath);
// Git blob pin: Archive commit f9249d7677624db6244f0a24c67d02813a9c5328
assert.equal(crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),'d68dc886d5ee8a96f3c4f5f0ca36743140650f61');
const fixtures = JSON.parse(bytes);
const window = {DragonScriptQoL:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../content/character-token-optimizer.js'),'utf8'),{window});
function run(api, fixtures, assert) {
  const json = x => JSON.parse(JSON.stringify(x));
  assert.equal(fixtures.contract, 'spicychat-lorebook-context-fixtures-v1');
  assert.equal(fixtures.schemaVersion, 1);
  assert.equal(fixtures.fixtureVersion, 1);
  assert.equal(fixtures.synthetic, true);
  assert.equal(fixtures.allocationCases.length + fixtures.errorCases.length +
    fixtures.placeholderCases.length + fixtures.lexicalCases.length, 32);
  const ids = [...fixtures.allocationCases, ...fixtures.errorCases,
    ...fixtures.placeholderCases, ...fixtures.lexicalCases].map(c => c.id);
  assert.equal(new Set(ids).size, ids.length);

  // Translate only contract field names. Unreliable IDs must never be
  // promoted to native identities, even if they look like UUIDs.
  const adapt = attachments => attachments.map(a => ({
    ...a, entries: a.entries.map(e => {
      if (e.identityReliable !== false && a.identityReliable !== false) return {...e};
      const row = {...e};
      if (typeof row.id === 'string' && /^(editor|index):\d+$/.test(row.id))
        row.localEntryId = row.id;
      for (const key of ['id','entryId','entry_id','lorebookId','lorebook_id']) delete row[key];
      return row;
    })
  }));
  function options(o) {
    const map = {budget:'budget',separator_overhead:'separatorOverhead',
      identity_dedup:'identityDedup',overflow_policy:'overflowPolicy'};
    const out = {};
    for (const [key,value] of Object.entries(o)) {
      if (key === 'precedence') continue; // production returns all three scenarios
      assert.ok(Object.hasOwn(map,key), 'unmapped option: '+key);
      out[map[key]] = value;
    }
    return out;
  }
  function check(c, attachments=c.attachments) {
    const result = api.combinedContextEstimate(adapt(attachments), options(c.options));
    const scenario = result.scenarios[c.options.precedence ?? 'unknown'];
    assert.ok(scenario, c.id+' missing scenario');
    const actual = json({...result,...scenario});
    for (const [key,value] of Object.entries({...fixtures.commonExpected,...c.expected}))
      assert.deepEqual(actual[key],value,c.id+' / '+key);
    return result;
  }

  let allocation = 0, errors = 0, placeholders = 0, deviations = 0;
  for (const c of fixtures.allocationCases) {
    if (c.id === 'conflicting-creation-aliases') {
      // QoL intentionally rejects ambiguous aliases at input validation.
      // Archive returns unknown precedence instead. Do not turn this into
      // a claimed parity pass or silently normalize the conflicting evidence.
      assert.throws(() => check(c), /Conflicting or invalid native timestamp aliases/,c.id);
      deviations++;
      continue;
    }
    check(c);
    allocation++;
  }
  const categories = {'conflicting-observations': /Conflicting observations of the same native entry/,
    'invalid-scenario': /Invalid (budget|candidate estimated tokens)/};
  for (const c of fixtures.errorCases) {
    assert.ok(categories[c.expectedError],c.id+' unmapped error category');
    assert.throws(() => api.combinedContextEstimate(adapt(c.attachments),options(c.options)),
      categories[c.expectedError],c.id);
    errors++;
  }

  // Allocation consumes already-resolved content. The fixture whitespace
  // counter tests data flow only, not the QoL estimator or native tokenizers.
  // Do not implement a second placeholder resolver or lexical matcher here.
  for (const c of fixtures.placeholderCases) {
    const count = x => x.trim().split(/\s+/u).filter(Boolean).length;
    assert.equal(count(c.template),c.expectedLiteralTokens);
    assert.equal(count(c.expectedRendered),c.expectedRenderedTokens);
    const attachment = {origin:c.origin,lorebookId:c.lorebookId,entries:[{
      id:c.entryId,content:c.template,resolvedContent:c.expectedRendered,
      estimatedTokens:c.expectedRenderedTokens,estimateSource:'resolved-content-estimate',
      createdAt:'2026-01-01T00:00:00Z'
    }]};
    // Fixture needs an orderable timestamp to exercise its explicit precedence
    // scenario; synthetic timestamp is not a native observation.
    const result = check(c,[attachment]);
    assert.equal(result.unresolvedPlaceholderEntries,0);
    const input = json([attachment]);
    delete input[0].entries[0].estimatedTokens;
    const actual = api.combinedContextEstimate(input,options(c.options));
    assert.equal(actual.entryPayloadTokens,api.estimate(c.expectedRendered));
    assert.equal(actual.entries[0].source,'resolved-content-estimate');
    delete input[0].entries[0].resolvedContent;
    const literal = api.combinedContextEstimate(input,options(c.options));
    assert.equal(literal.entryPayloadTokens,api.estimate(c.template));
    assert.equal(literal.unresolvedPlaceholderEntries,1);
    placeholders++;
  }

  const evidence = fixtures.evidenceAssertions;
  const defaults = api.combinedContextEstimate([]);
  assert.equal(defaults.status,'provisional-estimate');
  assert.equal(defaults.nativeVerifiedTokens,evidence.estimateContract.nativeVerifiedTokens);
  assert.equal(defaults.budget,evidence.estimateContract.sharedBudgetDefault);
  assert.equal(defaults.separatorOverhead,evidence.estimateContract.separatorOverheadDefault);
  assert.equal(defaults.estimatedTotalTokens,null);
  assert.equal(defaults.scenarios[evidence.estimateContract.precedenceDefault].selectedEntries,null);
  assert.equal(defaults.identityDeduplicationAssumed,true);
  assert.equal(api.combinedContextEstimate([],{identityDedup:false}).identityDeduplicationAssumed,false);
  assert.deepEqual(Object.keys(defaults.originPayloadTokens).sort(),[...evidence.estimateContract.originBuckets].sort());
  assert.deepEqual(evidence.estimateContract.deduplicateBy,['lorebookId','entryId']);
  assert.equal(evidence.estimateContract.independentIdenticalTextDeduplicated,false);
  assert.equal(evidence.estimateContract.identityDeduplicationDefault,'provisional-enabled-configurable');
  assert.ok(evidence.reported.length && evidence.provisional.length && evidence.unknown.length);
  // The Archive lexical vector is intentionally not a production matcher test.
  assert.equal(fixtures.lexicalCases.length,1);
  return {allocation,errors,placeholders,deviations,archiveOnlyLexical:fixtures.lexicalCases.length};
}
console.log('Shared Lorebook fixture coverage:',run(window.DragonScriptQoL.characterTokenOptimizer,fixtures,assert));

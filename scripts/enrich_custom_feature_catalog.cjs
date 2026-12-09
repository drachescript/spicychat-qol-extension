'use strict';
// Metadata is descriptive; build contracts still own assets and dependencies.
// Only reviewed aliases map different registry and module IDs.
function enrich(catalog,registry,owners,platform,guideText,reviewed){
  const unique=values=>[...new Set(values.filter(x=>typeof x==='string'&&x.trim()))];
  const human=s=>String(s).replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/[-_]/g,' ');
  const byId=new Map(registry.map(row=>[row.id,row]));
  if(byId.size!==registry.length)throw Error('Duplicate registry IDs');
  const ids=new Set(catalog.features.map(f=>f.id)),assigned=new Set();
  const headings=new Set(guideText.split(/\r?\n/).filter(s=>s.startsWith('## ')).map(s=>s.slice(3).toLowerCase().replace(/[^a-z0-9 -]/g,'').replace(/ /g,'-')));
  for(const [id,names] of Object.entries(reviewed.mapping)){
    if(!ids.has(id))throw Error('Unknown module '+id);
    for(const name of names){
      if(!byId.has(name)||byId.get(name).planned||assigned.has(name)||(ids.has(name)&&name!==id))throw Error('Invalid or conflicting registry mapping '+name);
      assigned.add(name);
    }
  }
  for(const id of Object.keys(reviewed.overrides))if(!ids.has(id))throw Error('Unknown reviewed exception '+id);
  const guides={chat:'chat-tools',chatList:'chat-tools',listings:'card-and-listing-tools',creator:'creation-tools',lorebook:'creation-tools',personas:'chat-tools',profiles:'saved-lists-and-bot-discovery',interface:'interface-cleanup',core:'setup-and-compatibility'};
  const areas={chat:'Chat and writing tools',chatList:'Chat list',listings:'Discovery and bot listings',creator:'My Creations and editors',lorebook:'Lorebook pages and editors',personas:'My Personas and Persona picker',profiles:'Profiles and saved lists',interface:'Appearance and interface',core:'Setup and compatibility'};
  for(const f of catalog.features){
    const ex=reviewed.overrides[f.id]||{},direct=byId.get(f.id);
    const rows=[...(direct&&!direct.planned?[direct]:[]),...(reviewed.mapping[f.id]||[]).map(id=>byId.get(id))];
    const description=ex.description||rows[0]?.description||(!/^Adds the .* tools\.$/.test(f.description)?f.description:'');
    if(!description||description.length<25||/^Adds the .* tools\.$/.test(description))throw Error('Missing useful description '+f.id);
    const settings=unique([...(f.settingKeys||[]),...(owners[f.id]||[])]);
    const capabilities=rows.map(r=>{
      const keys=unique([r.setting,...(r.settings||[]),...(r.searchSettings||[])]);
      const requires=unique([...(platform.features[r.id]?.requires||[]),...keys.flatMap(k=>platform.settings[k]||[])]);
      return {id:r.id,name:r.name,description:r.description,aliases:unique(r.aliases||[]),settings:keys.map(human),category:r.category,target:r.target||null,platform:r.platform||null,requires:requires.map(k=>platform.labels[k]||k),maturity:r.maturity||null};
    });
    for(const row of ex.extra||[])capabilities.push({id:null,name:row.name,description:row.description,aliases:[],settings:[],category:rows[0]?.category||areas[f.group]||f.section,target:null,platform:null,requires:[],maturity:null});
    if(!capabilities.length)capabilities.push({id:null,name:f.label,description,aliases:[],settings:settings.map(human),category:areas[f.group]||f.section,target:null,platform:null,requires:[],maturity:null});
    const anchor=ex.guide||guides[f.group]||'setup-and-compatibility';
    if(!headings.has(anchor))throw Error('Missing guide heading '+anchor+' for '+f.id);
    const related=unique(ex.related||[]).filter(id=>!f.requiredFeatures.includes(id));
    if(related.some(id=>!ids.has(id)||id===f.id))throw Error('Invalid optional integration '+f.id);
    f.description=description;
    f.details={capabilities,settingsSections:unique(capabilities.map(x=>x.category)),settingsNames:unique([...settings.map(human),...capabilities.flatMap(x=>x.settings)]),where:areas[f.group]||f.section,guide:{path:'features.md',anchor},optionalRelated:related,nativeRequirements:ex.native||'Specific native controls and account access may be required; no subscription entitlement is promised.',platformNotes:unique([...capabilities.map(x=>x.platform),...capabilities.flatMap(x=>x.requires),...settings.flatMap(k=>(platform.settings[k]||[]).map(v=>platform.labels[v]||v))]),limitations:unique([...(ex.limitations||[]),...(f.blockers||[])]),examples:unique(ex.goals||[]),dependencyReasons:f.id==='persona-full-backup'?{'persona-organizer':'Provides the live editor reader; the Organizer interface does not need to be enabled.'}:f.id==='persona-organizer'?{'personas':'Owns the rendered Persona editor snapshot and approved avatar-fetch background message routes.'}:f.id==='mobile-bot-organizer'?{'bot-organizer':'Provides the toolbar which the narrow-screen launcher compacts.'}:{},metadataSource:rows.length?'feature-registry + reviewed package mapping':'reviewed source/guide exception'};
    f.searchTerms=unique([f.id,f.label,f.section,description,...settings.map(human),...settings,...capabilities.flatMap(x=>[x.name,x.description,x.category,...x.aliases,...x.settings]),...(ex.goals||[]),...f.requiredFeatures,...f.requiredFeatures.map(id=>catalog.features.find(v=>v.id===id)?.label)]);
  }
  const seen=new Set(),active=new Set(),lookup=new Map(catalog.features.map(f=>[f.id,f]));
  function visit(id){if(active.has(id))throw Error('Circular dependency '+id);if(seen.has(id))return;const f=lookup.get(id);if(!f)throw Error('Unknown dependency '+id);active.add(id);for(const dep of f.requiredFeatures)visit(dep);active.delete(id);seen.add(id);}
  for(const id of ids)visit(id);
  catalog.metadata={schema:'sqol-custom-feature-details/v1',sourceVersion:catalog.version,packagePlatforms:['Chrome','Brave'],guidePath:'features.md',browserStatus:'experimental-unverified',registryCount:registry.length,descriptionCount:catalog.features.length,sharedCore:'Shared settings, storage, lifecycle and safety infrastructure plus other not-yet-isolated assets. Included does not mean enabled.'};
  return catalog;
}
module.exports={enrich};
if(require.main===module){
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
  const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
  const src=read('shared/feature-registry.js'),start=src.indexOf('window.SpicyChatQoLFeatureRegistry = ['),end=src.indexOf('];',start);
  if(start<0||end<0)throw Error('Feature registry declarative block changed');
  const sandbox={window:{}};vm.runInNewContext('const F=(id,name,category,description,extra={})=>({id,name,category,description,...extra});\n'+src.slice(start,end+2),sandbox,{timeout:1000});
  const own={window:{}};vm.runInNewContext(read('settings/feature-setting-owners.js'),own,{timeout:1000});
  const pt=read('shared/platform-capabilities.js');
  function frozen(name){const p='const '+name+' = Object.freeze(',i=pt.indexOf(p),j=pt.indexOf('\n  });',i);if(i<0||j<0)throw Error('Platform metadata block changed '+name);return vm.runInNewContext('('+pt.slice(i+p.length,j+4)+')',{}, {timeout:1000});}
  const result=enrich(JSON.parse(fs.readFileSync(0,'utf8')),sandbox.window.SpicyChatQoLFeatureRegistry,own.window.__DSQ_FEATURE_SETTING_OWNERS__,{labels:frozen('CAPABILITY_LABELS'),settings:frozen('EXPLICIT_SETTING_RULES'),features:frozen('EXPLICIT_FEATURE_RULES')},read('features.md'),JSON.parse(read('scripts/custom-feature-description-exceptions.json')));
  process.stdout.write(JSON.stringify(result));
}

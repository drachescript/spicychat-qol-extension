// tags-nsfw: feature-owned Settings panel and persistence. Omitted packages do not mount this panel.
(() => {
  "use strict";
  const profile = window.__DSQ_BUILD_PROFILE__;
  if (profile?.generated && Array.isArray(profile.features) && !profile.features.includes("tags-nsfw")) return;
  const host = document.getElementById("ds-feature-panel-tags-nsfw");
  if (!host) return;
  const make = entry => {
    if (typeof entry === 'string') return document.createTextNode(entry);
    const [tag, attrs, ...children] = entry;
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
    for (const child of children) element.appendChild(make(child));
    return element;
  };
  host.replaceWith(make(["section",{"class":"card"},"\n",["h2",{},"Tag defaults"],["label",{"class":"row"},["input",{"id":"groupExcludedTags","type":"checkbox"}],["span",{},"On older native layouts, group excluded tags and show included tags first"]],["p",{"class":"hint"},"Collapse excluded tags in the native Narrow by tag list. Expand the group to change them. Search also reveals matching excluded tags; when native search is unavailable, QoL searches the loaded tags. This changes presentation only."],"\n",["label",{"class":"row"},["input",{"id":"autoTags","type":"checkbox"}],["span",{},"Automatically apply saved discovery defaults"]],"\n",["label",{"class":"row"},["input",{"id":"showTagTemplateButton","type":"checkbox"}],["span",{},"Show Apply defaults and Save defaults beside native tag Reset"]],"\n",["p",{"class":"hint"},"Exact spelling matters. Leave empty unless you really want tags preselected. The in-page Apply defaults button uses this saved template on demand."],"\n",["label",{},"Include tags, one per line",["textarea",{"id":"includeTags","placeholder":"English\nFantasy","spellcheck":"false"}]],"\n",["label",{},"Exclude tags, one per line",["textarea",{"id":"excludeTags","placeholder":"Low Quality","spellcheck":"false"}]],"\n"]));
  const card = document.getElementById('autoTags')?.closest('section');
  if (card) {
    card.querySelector('h2').textContent = 'Default discovery filters & card menu';
    card.append(make(['p',{'class':'hint'},'Use these defaults on fresh Home discovery visits. Explicit native filters take precedence. The in-page Save defaults button captures the selected native tags, definition sizes and features.']));
    for (const [key,label,placeholder] of [['defaultDefinitionSizes','Definition size defaults (one per line)','mid\nhigh\nvery'],['defaultFeatureIncludes','Include features (one per line)','lorebook\nrulebook'],['defaultFeatureExcludes','Exclude features (one per line)','voice\ncustom_voice']]) card.append(make(['label',{},label,['textarea',{id:key,placeholder,spellcheck:'false'}]]));
    card.append(make(['p',{'class':'hint'},'Definition sizes: minimal, low, mid, high, very. Features: lorebook, rulebook, voice, custom_voice. Blank means no default.']));
    card.append(make(['label',{'class':'row'},['input',{id:'favoriteOnlyCardMenu',type:'checkbox'}],['span',{},'Show native chatbot three-dot menu only in Favorites']]));
  }
  const readers = window.__DSQ_FEATURE_SETTINGS_READERS__ ||= Object.create(null);
  const loaders = window.__DSQ_FEATURE_SETTINGS_LOADERS__ ||= Object.create(null);
  for(const key of ['defaultDefinitionSizes','defaultFeatureIncludes','defaultFeatureExcludes']) {
    readers[key]=()=>linesToArray(value(key)); loaders[key]=settings=>setValue(key,arrayToLines(settings[key]));
  }
  readers.favoriteOnlyCardMenu=()=>checked('favoriteOnlyCardMenu');
  loaders.favoriteOnlyCardMenu=settings=>setChecked('favoriteOnlyCardMenu',!!settings.favoriteOnlyCardMenu);
  readers["groupExcludedTags"] = () => checked("groupExcludedTags");
  loaders["groupExcludedTags"] = settings => { setChecked("groupExcludedTags", !!settings.groupExcludedTags); };
  readers["autoTags"] = () => checked("autoTags");
  loaders["autoTags"] = settings => { setChecked("autoTags", settings.autoTags); };
  readers["showTagTemplateButton"] = () => checked("showTagTemplateButton");
  loaders["showTagTemplateButton"] = settings => { setChecked("showTagTemplateButton", !!settings.showTagTemplateButton); };
  readers["includeTags"] = () => linesToArray(value("includeTags"));
  loaders["includeTags"] = settings => { setValue("includeTags", arrayToLines(settings.includeTags)); };
  readers["excludeTags"] = () => linesToArray(value("excludeTags"));
  loaders["excludeTags"] = settings => { setValue("excludeTags", arrayToLines(settings.excludeTags)); };
})();

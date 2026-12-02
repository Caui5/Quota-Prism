const PROVIDER_IDS=Object.freeze(['codex','antigravity']);
function displayProviders(settings={}){
 const stored=settings.visibleProviders;
 if(!Array.isArray(stored))return [...PROVIDER_IDS];
 const ids=PROVIDER_IDS.filter(id=>stored.includes(id));
 return ids.length?ids:[...PROVIDER_IDS];
}
function validateProviderSelection(value){
 if(!Array.isArray(value)||!value.length||value.some(id=>!PROVIDER_IDS.includes(id)))throw Error('请至少选择一个有效的 AI 服务');
 return PROVIDER_IDS.filter(id=>value.includes(id));
}
module.exports={PROVIDER_IDS,displayProviders,validateProviderSelection};

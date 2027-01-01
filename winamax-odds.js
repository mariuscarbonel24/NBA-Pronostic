(()=>{
'use strict';
const DATA_URL='https://raw.githubusercontent.com/mariuscarbonel24/NBA-Pronostic/odds-data/winamax-odds.json';
const REFRESH_MS=5*60*1000;
let lastSuccess=0,busy=false,payload=null,expanded=new Set();
const $=id=>document.getElementById(id);
const norm=value=>String(value||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
function teamName(value){return typeof value==='string'?value:(value&&(value.name||value.displayName||value.shortName))||'';}
function sameTeam(a,b){
 const x=norm(a),y=norm(b);
 if(!x||!y)return false;
 if(x===y||x.includes(y)||y.includes(x))return true;
 const aliases={
  losangelesclippers:['laclippers','lac','losangelesclips'],
  losangeleslakers:['lalakers','lal','losangeleslakers'],
  goldenstatewarriors:['gswarriors','gsw','goldenstate'],
  newyorkknicks:['nyknicks','nyk'],
  oklahomacitythunder:['okcthunder','okc'],
  portlandtrailblazers:['portlandblazers','por'],
  sanantoniospurs:['saspurs','sas'],
  philadelphia76ers:['sixers','phi'],
  phoenixsuns:['phxsuns','phx'],
  brooklynnets:['bknets','bkn']
 };
 for(const [canonical,variants] of Object.entries(aliases)){
  const ax=x===canonical||variants.includes(x),by=y===canonical||variants.includes(y);
  if(ax&&by)return true;
 }
 return false;
}
function ensureStatus(){
 let el=$('winamaxOddsStatus');const matches=$('matches');
 if(!el&&matches&&matches.parentNode){el=document.createElement('div');el.id='winamaxOddsStatus';el.className='winamax-odds-status';matches.parentNode.insertBefore(el,matches);}
 return el;
}
function setStatus(message,kind){const el=ensureStatus();if(!el)return;el.className='winamax-odds-status '+(kind||'');el.textContent=message;}
function priority(m){
 const key=String(m.canonicalMarket||'').toUpperCase();
 if(/PLAYER_POINTS|PLAYER_REBOUNDS|PLAYER_ASSISTS|PLAYER_THREES|PLAYER_3/.test(key))return 0;
 if(/TOTAL|OVER_UNDER|MATCH_TOTAL/.test(key))return 1;
 if(/MATCH_RESULT|MONEYLINE|HANDICAP|SPREAD/.test(key))return 2;
 return 3;
}
function activeSelections(m){
 return (Array.isArray(m.selections)?m.selections:[]).filter(s=>s&&s.isActive!==false&&Number.isFinite(Number(s.odds))&&Number(s.odds)>0);
}
function marketText(m){
 const player=m.moreInfo&&m.moreInfo.player?m.moreInfo.player+' · ':'';
 return player+String(m.rawName||m.canonicalMarket||'Marché');
}
function searchTokens(value){return String(value||'').trim().split(/\s+/).map(norm).filter(Boolean);}
function searchCorpus(m){
 return norm([marketText(m),m.canonicalMarket,m.rawName,m.period,m.line,JSON.stringify(m.moreInfo||{}),...(Array.isArray(m.selections)?m.selections.map(s=>[s.rawName,s.canonicalOutcome,s.line,s.odds].join(' ')):[])].join(' '));
}
function relevance(m,tokens){
 const player=norm(m.moreInfo&&m.moreInfo.player);
 const raw=norm(m.rawName||'');
 const picks=norm(activeSelections(m).map(s=>s.rawName+' '+s.canonicalOutcome).join(' '));
 if(player&&tokens.every(t=>player.includes(t)))return 0;
 if(tokens.every(t=>raw.includes(t)))return 1;
 if(tokens.every(t=>picks.includes(t)))return 2;
 return 3;
}
function renderMarketList(container,counter,markets,query,showAll){
 const tokens=searchTokens(query);
 let filtered=markets.filter(m=>!tokens.length||tokens.every(t=>searchCorpus(m).includes(t)));
 if(tokens.length)filtered.sort((a,b)=>relevance(a,tokens)-relevance(b,tokens)||priority(a)-priority(b));
 const limit=tokens.length||showAll?filtered.length:Math.min(18,filtered.length);
 const shown=filtered.slice(0,limit);
 container.replaceChildren();
 if(counter)counter.textContent=tokens.length?(filtered.length+' résultat(s) pour « '+query.trim()+' » · tous les marchés correspondants sont affichés'):(filtered.length+' marchés actifs disponibles · '+shown.length+' affichés');
 shown.forEach(m=>{
  const row=document.createElement('div');row.className='winamax-market-row';
  const heading=document.createElement('div');heading.className='winamax-market-name';heading.textContent=marketText(m);
  row.appendChild(heading);
  const picks=document.createElement('div');picks.className='winamax-market-picks';
  activeSelections(m).forEach(s=>{
   const pick=document.createElement('span');pick.className='winamax-pick';
   const label=document.createElement('span');label.textContent=String(s.rawName||s.canonicalOutcome||'Sélection');
   const odds=document.createElement('b');odds.textContent=Number(s.odds).toFixed(2);
   pick.append(label,odds);picks.appendChild(pick);
  });
  row.appendChild(picks);container.appendChild(row);
 });
 if(!filtered.length){const empty=document.createElement('p');empty.className='winamax-empty';empty.textContent='Aucun marché ne correspond à cette recherche. Essaie un nom de joueur, un type de pari ou une ligne.';container.appendChild(empty);}
 return filtered.length;
}
function decorate(){
 if(!payload||!Array.isArray(payload.events))return;
 const cards=document.querySelectorAll('#matches .game-card[data-match-id]');
 cards.forEach(card=>{
  const text=norm(card.querySelector('.match')?.innerText||card.innerText||'');
  const event=payload.events.find(item=>sameTeam(text,teamName(item.home))&&sameTeam(text,teamName(item.away)));
  const old=card.querySelector('.winamax-market-panel');
  if(!event){if(old)old.remove();return;}
  if(old&&old.dataset.eventId===String(event.eventId)&&old.dataset.updatedAt===String(payload.updatedAt||''))return;
  if(old)old.remove();
  const markets=(event.markets||[]).filter(m=>m&&m.isActive!==false&&activeSelections(m).length).slice().sort((a,b)=>priority(a)-priority(b));
  const panel=document.createElement('details');panel.className='winamax-market-panel';
  panel.dataset.eventId=String(event.eventId);panel.dataset.updatedAt=String(payload.updatedAt||'');
  const summary=document.createElement('summary');
  const staleEvent=event.marketStatus==='cached_fallback';
  const eventStamp=event.marketsUpdatedAt?new Date(event.marketsUpdatedAt).toLocaleTimeString('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'}):'dernière synchro complète';
  summary.textContent='🎯 Cotes Winamax France · '+markets.length+' marchés'+(staleEvent?' · ⚠️ relevé complet '+eventStamp:' disponibles');
  if(staleEvent)summary.title='PulseScore a renvoyé un relevé incomplet. Les dernières cotes complètes sont conservées depuis '+eventStamp+'. Vérifier les prix sur Winamax.';
  panel.appendChild(summary);
  const content=document.createElement('div');content.className='winamax-market-content';
  const search=document.createElement('input');search.type='search';search.className='winamax-market-search';search.placeholder='Rechercher un joueur, un marché ou une sélection…';search.setAttribute('aria-label','Rechercher un marché ou un joueur Winamax');search.setAttribute('enterkeyhint','search');search.autocomplete='off';search.spellcheck=false;
  const counter=document.createElement('div');counter.className='winamax-market-count';counter.setAttribute('aria-live','polite');
  const list=document.createElement('div');list.className='winamax-market-list';
  const more=document.createElement('button');more.type='button';more.className='winamax-market-more';
  let showAll=expanded.has(String(event.eventId));
  const refreshList=()=>{
   const count=renderMarketList(list,counter,markets,search.value,showAll);
   more.hidden=!!search.value.trim()||count<=18;
   more.textContent=showAll?'Réduire la liste':'Afficher les '+count+' marchés';
  };
  search.addEventListener('input',refreshList);
  more.addEventListener('click',()=>{showAll=!showAll;if(showAll)expanded.add(String(event.eventId));else expanded.delete(String(event.eventId));refreshList();});
  refreshList();content.append(search,counter,list,more);panel.appendChild(content);card.appendChild(panel);
 });
}
const style=document.createElement('style');
style.textContent='.winamax-odds-status{margin:8px 0 12px;padding:10px 12px;border:1px solid #dfe6ee;border-radius:12px;background:#fff;color:#526174;font-size:11px;font-weight:700}.winamax-odds-status.ok{border-color:#b9e2cd;background:#f0faf5;color:#187449}.winamax-odds-status.error{border-color:#f0c6c6;background:#fff4f4;color:#a52d35}.winamax-market-panel{margin-top:12px;border:1px solid #dfe6ee;border-radius:13px;background:#f9fbfd;overflow:hidden}.winamax-market-panel summary{padding:11px 12px;cursor:pointer;font-size:12px;font-weight:850;color:#a35413}.winamax-market-content{padding:0 10px 11px}.winamax-market-search{display:block;width:100%;min-height:44px;box-sizing:border-box;padding:10px 12px;border:1px solid #dce3eb;border-radius:9px;background:#fff;font-family:inherit;font-size:16px!important;line-height:1.35;margin:4px 0 8px;-webkit-appearance:none;appearance:none}.winamax-market-search:focus{outline:2px solid rgba(240,120,25,.25);border-color:#f07819}.winamax-market-count{font-size:10px;color:#687386;margin:0 0 5px;line-height:1.4}.winamax-market-row{padding:9px 0;border-top:1px solid #e8edf2}.winamax-market-name{font-size:11px;font-weight:800;color:#344054;margin-bottom:6px}.winamax-market-picks{display:flex;flex-wrap:wrap;gap:6px}.winamax-pick{display:inline-flex;align-items:center;gap:8px;padding:6px 8px;border:1px solid #e2e8f0;border-radius:8px;background:#fff;font-size:10px;color:#536174}.winamax-pick b{color:#16834b;font-size:11px}.winamax-market-more{margin-top:9px;border:1px solid #dfe5ed;border-radius:9px;background:#fff;padding:8px 10px;font-size:11px;font-weight:750;color:#344054}.winamax-market-more[hidden]{display:none}.winamax-empty{font-size:11px;color:#687386}@media(prefers-color-scheme:dark){body.dark-mode .winamax-market-panel{background:#151f2b;border-color:#344355}body.dark-mode .winamax-market-name{color:#e5edf6}body.dark-mode .winamax-pick,body.dark-mode .winamax-market-search,body.dark-mode .winamax-market-more{background:#1b2735;border-color:#344355;color:#e5edf6}body.dark-mode .winamax-market-count{color:#aab8ca}body.dark-mode .winamax-odds-status{background:#192431;color:#c5d2e2;border-color:#344355}}';
document.head.appendChild(style);
async function refresh(){
 if(busy||document.visibilityState==='hidden')return;
 busy=true;setStatus('⏳ Récupération des cotes Winamax…','');
 try{
  const response=await fetch(DATA_URL+'?v='+Date.now(),{cache:'no-store',headers:{Accept:'application/json'}});
  if(!response.ok)throw new Error('Données Winamax pas encore publiées (HTTP '+response.status+').');
  const data=await response.json();
  if(!Array.isArray(data.events))throw new Error('Fichier de cotes invalide.');
  payload=data;lastSuccess=Date.now();
  const total=data.events.reduce((sum,e)=>sum+(Array.isArray(e.markets)?e.markets.length:0),0);
  const stamp=data.updatedAt?new Date(data.updatedAt).toLocaleString('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit'}):'heure inconnue';
  const fallbackCount=data.events.filter(e=>e.marketStatus==='cached_fallback').length;
  setStatus('✓ Winamax France connecté · '+data.events.length+' matchs · '+total+' marchés · actualisé '+stamp+(fallbackCount?' · '+fallbackCount+' tableau(x) conservé(s) temporairement':'') ,'ok');
  decorate();
 }catch(error){setStatus('⚠️ Cotes Winamax : '+error.message,'error');console.warn('Winamax odds sync:',error);}
 finally{busy=false;}
}
const target=$('matches');
if(target)new MutationObserver(()=>{if(payload)decorate();}).observe(target,{childList:true,subtree:true});
refresh();window.setInterval(refresh,REFRESH_MS);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&Date.now()-lastSuccess>60000)refresh();});
})();
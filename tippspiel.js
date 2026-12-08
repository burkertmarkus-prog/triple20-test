(() => {
  'use strict';
  const rounds = [[3,1,2],[3,2,3],[4,3,4],[4,4,5],[5,5,7],[6,6,8],[7,7,9]];
  const labels = ['1. Runde','2. Runde','3. Runde','Achtelfinale','Viertelfinale','Halbfinale','Finale'];
  const add = (parent, tag, value) => {
    const el = document.createElement(tag); if (value != null) el.textContent = value; parent.append(el); return el;
  };
  const input = (parent, label, type, value='') => {
    const box = add(parent,'label',label), el = add(box,'input'); el.type=type; el.value=value; el.required=true; return el;
  };
  const select = (parent, label, options, selected='') => {
    const el=add(add(parent,'label',label),'select');
    for (const [value,name] of options) {const option=add(el,'option',name);option.value=value;}
    if(selected!=='')el.value=selected;
    return el;
  };
  const action=(parent,text,fn)=>{const b=add(parent,'button',text);b.type='button';b.className='secondary';b.onclick=fn;return b;};
  const run=async query=>{const {data,error}=await query;if(error)throw error;return data;};
  const possibilities=target=>Array.from({length:target},(_,i)=>[[target,i],[i,target]]).flat()
    .map(pair=>[pair.join(':'),pair.join(':')]);
  function form(parent,label,save,after,status){
    const f=add(parent,'form');f.className='t20-tip-form';
    const submit=add(f,'button',label);submit.type='submit';submit.className='primary';
    f.onsubmit=async ev=>{ev.preventDefault();submit.disabled=true;
      try{await save();status.textContent='Online gespeichert.';await after();}
      catch(e){status.textContent=e.message||'Nicht gespeichert.';}finally{submit.disabled=false;}
    };return f;
  }
  const prepare=(f,fn)=>{const button=f.firstElementChild;fn(f);f.append(button);};
  function stamp(value){return new Date(value).toLocaleString('de-AT',{timeZone:'Europe/Vienna',dateStyle:'short',timeStyle:'short'});}
  const button=add(document.querySelector('#showLoginBtn').parentElement,'button','WM-Tippspiel');
  button.type='button';button.className='ghost';
  const dialog=add(document.body,'dialog');dialog.id='t20-tip-dialog';
  const heading=add(dialog,'h2','Darts-Tippspiel');heading.id='t20-tip-title';dialog.setAttribute('aria-labelledby',heading.id);
  let canLeave=()=>true;
  action(dialog,'Schließen',()=>{if(canLeave())dialog.close();});
  dialog.addEventListener('cancel',e=>{if(!canLeave())e.preventDefault();});
  const status=add(dialog,'p');status.setAttribute('role','status');
  const content=add(dialog,'div');
  let eventId='',generation=0;
  const lastSession=new Map();
  async function render(){
    const version=++generation;content.replaceChildren();
    const cloud=window.T20Cloud, uid=cloud?.user?.id, client=cloud?.client;
    if(!uid||!client||!navigator.onLine){add(content,'p','Zum Tippen bitte online mit deinem Triple20-Konto anmelden.');return;}
    const events=await run(client.from('t20_tip_events').select('*').order('bonus_closes_at',{ascending:false}));
    if(version!==generation||!dialog.open||cloud.user?.id!==uid)return;
    if(!events.length){add(content,'p','Noch kein Tippturnier verfügbar.');return;}
    const event=events.find(e=>e.id===eventId)||events[0];eventId=event.id;
    if(events.length>1)select(content,'Turnier',events.map(e=>[e.id,e.title]),eventId).onchange=e=>{if(!canLeave()){e.target.value=eventId;return;}eventId=e.target.value;void refresh();};
    else add(content,'p',event.title);
    const matches=await run(client.from('t20_tip_matches').select('*').eq('event_id',eventId).order('closes_at').order('id'));
    const [mine,bonus,ranking]=await Promise.all([
      matches.length?run(client.from('t20_tips').select('match_id,sets_a,sets_b').eq('user_id',uid).in('match_id',matches.map(m=>m.id))):[],
      run(client.from('t20_tip_bonus').select('semifinalists,champion').eq('event_id',event.id).eq('user_id',uid).maybeSingle()),
      run(client.rpc('t20_tip_standings_compact',{event_key:event.id}))
    ]);
    if(version!==generation||!dialog.open||cloud.user?.id!==uid)return;
    const manager=['admin','tournament_manager'].includes(cloud.role);
    const tabs=add(content,'nav');tabs.className='t20-tip-tabs';tabs.setAttribute('aria-label','Tippspiel-Bereiche');
    const bonusPanel=add(content,'details'),panel=add(content,'div');bonusPanel.className='t20-tip-bonus';
    add(bonusPanel,'summary',bonus?'Bonustipps gespeichert ✓':'Bonustipps · bis '+stamp(event.bonus_closes_at));
    const ownTips=new Map(mine.map(tip=>[tip.match_id,tip]));
    const drafts=new Map();
    const sessions=[...new Set(matches.map(m=>m.closes_at))];
    let session=sessions.includes(lastSession.get(event.id))?lastSession.get(event.id):sessions.find(t=>Date.parse(t)>Date.now())||sessions.at(-1);
    let active='games',saving=false,onlyOpen=false,showDetails=false;
    canLeave=()=>!saving&&(!drafts.size||window.confirm('Ungespeicherte Spieltipps verwerfen?'));
    const buttons={};
    function drawRanking(){
      if(!ranking.length){add(panel,'p','Noch keine Tipps.');return;}
      action(panel,showDetails?'Kompakte Rangliste':'Wertungsdetails',()=>{showDetails=!showDetails;draw();});
      const table=add(panel,'table'), header=add(add(table,'thead'),'tr'), body=add(table,'tbody');
      const fields=showDetails?['place','nickname','match_points','bonus_points','exact_hits','total']:['place','nickname','total'];
      (showDetails?['Platz','Name','Spiele','Bonus','Exakt','Gesamt']:['Platz','Name','Gesamt']).forEach(x=>add(header,'th',x));
      for(const row of ranking){const tr=add(body,'tr');if(row.is_me)tr.className='t20-tip-me';for(const k of fields)add(tr,'td',row[k]);}
    }
    function draw(){
      panel.replaceChildren();
      Object.entries(buttons).forEach(([key,b])=>b.setAttribute('aria-pressed',String(key===active)));
      bonusPanel.hidden=active!=='games';
      if(active==='ranking'){drawRanking();return;}
      if(active==='admin'){panel.append(adminPanel);return;}
      if(!sessions.length){add(panel,'p','Noch keine Paarungen angelegt.');return;}
      const ownRank=ranking.find(r=>r.is_me);
      if(ownRank)add(panel,'p',`Dein Platz: ${ownRank.place} · ${ownRank.total} Punkte`);
      const bar=add(panel,'div');bar.className='t20-tip-session';
      const i=sessions.indexOf(session);
      function go(next){session=next;lastSession.set(event.id,next);draw();}
      action(bar,'‹',()=>go(sessions[i-1])).disabled=i===0||saving;
      const picker=select(bar,'Session · Tippschluss (Wien)',sessions.map(x=>[x,stamp(x)+' Uhr']),session);
      picker.disabled=saving;picker.onchange=()=>go(picker.value);
      action(bar,'›',()=>go(sessions[i+1])).disabled=i===sessions.length-1||saving;
      const visible=matches.filter(m=>m.closes_at===session);
      const closed=m=>Date.now()>=Date.parse(m.closes_at)||m.score_a!==null;
      add(panel,'p',`${visible.length} Spiele · ${visible.filter(m=>ownTips.has(m.id)).length} gespeichert · Tippschluss zum Sessionbeginn`);
      const filter=add(bar,'label','Nur ungetippte');const check=add(filter,'input');check.type='checkbox';check.checked=onlyOpen;
      check.onchange=()=>{onlyOpen=check.checked;draw();};
      const savedBar=add(panel,'div');savedBar.className='t20-tip-save';
      const savedStatus=add(savedBar,'span');savedStatus.setAttribute('role','status');
      const save=action(savedBar,'Tipps speichern',async()=>{
        if(saving||!drafts.size)return;
        saving=true;save.disabled=true;
        const batch=[...drafts].map(([id,value])=>{const [sets_a,sets_b]=value.split(':').map(Number);return{match_id:id,user_id:uid,sets_a,sets_b};});
        const outcomes=await Promise.allSettled(batch.map(async row=>{
          const written=await run(client.from('t20_tips').upsert(row).select('match_id,sets_a,sets_b').single());
          ownTips.set(row.match_id,written);
          if(drafts.get(row.match_id)===`${row.sets_a}:${row.sets_b}`)drafts.delete(row.match_id);
        }));
        saving=false;draw();
        const failed=outcomes.filter(x=>x.status==='rejected');
        status.textContent=failed.length?`${batch.length-failed.length} gespeichert, ${failed.length} nicht gespeichert: ${failed[0].reason.message}`:`${batch.length} Tipps online gespeichert.`;
      });
      const dirty=()=>{savedBar.hidden=!drafts.size;save.disabled=saving||!drafts.size;savedStatus.textContent=`${drafts.size} nicht gespeichert`;};
      const list=add(panel,'div');list.className='t20-tip-matches';
      for(const m of visible.filter(m=>!onlyOpen||!closed(m)&&(!ownTips.has(m.id)||drafts.has(m.id)))){
        const row=add(list,'div');row.className='t20-tip-row';
        const tip=ownTips.get(m.id),current=tip?`${tip.sets_a}:${tip.sets_b}`:'';
        add(row,'strong',`${m.player_a} – ${m.player_b}`);
        if(!closed(m)){
          const field=select(row,'Satztipp',[['','– : –'],...possibilities(m.target)],drafts.get(m.id)||current);
          const hint=add(row,'small');
          const mark=()=>{hint.textContent=drafts.has(m.id)?'Nicht gespeichert':current?'Gespeichert ✓':'Offen';};
          field.onchange=()=>{if(!field.value||field.value===current){drafts.delete(m.id);field.value=current;}else drafts.set(m.id,field.value);mark();dirty();};
          mark();
        }else{
          add(row,'span',tip?'Dein Tipp: '+current:'Kein Tipp');
          let points=0;
          if(tip&&m.score_a!==null)points=tip.sets_a===m.score_a&&tip.sets_b===m.score_b?m.exact_points:
            (tip.sets_a>tip.sets_b)===(m.score_a>m.score_b)?m.winner_points:0;
          add(row,'small',m.score_a===null?'Geschlossen':`${m.score_a}:${m.score_b} · ${points} Pkt.`);
          action(row,'Alle Tipps',async ev=>{
            const b=ev.currentTarget;b.disabled=true;
            try{
              const rows=await run(client.rpc('t20_tip_match_overview',{match_key:m.id}));
              add(row,'p',rows.length?rows.map(t=>`${t.nickname}: ${t.sets_a}:${t.sets_b}`).join(' · '):'Keine sichtbaren Tipps.');
            }catch(e){status.textContent=e.message;b.disabled=false;}
          });
        }
      }
      panel.append(savedBar);dirty();
    }
    const adminPanel=document.createElement('div');
    for(const [key,label] of [['games','Spiele & Tipps'],['ranking','Rangliste'],...(manager?[['admin','Verwaltung']]:[])]){
      buttons[key]=action(tabs,label,()=>{active=key;draw();});
    }
    const players=[...new Set(matches.filter(m=>m.round_no===1).flatMap(m=>[m.player_a,m.player_b]))].sort((a,b)=>a.localeCompare(b,'de'));
    add(bonusPanel,'p','2 Punkte je richtigem Halbfinalisten, 5 für den Weltmeister. Schluss: '+stamp(event.bonus_closes_at));
    if(bonus)add(bonusPanel,'p',`Dein Tipp: ${bonus.semifinalists.join(', ')} · Weltmeister: ${bonus.champion}`);
    if(players.length>=4&&Date.now()<Date.parse(event.bonus_closes_at)){
      let semifinalists,champion;
      const f=form(bonusPanel,'Bonus speichern',()=>run(client.from('t20_tip_bonus').upsert({event_id:event.id,user_id:uid,semifinalists:semifinalists.map(x=>x.value),champion:champion.value})),async()=>{bonusPanel.querySelector('summary').textContent='Bonustipps gespeichert ✓';bonusPanel.open=false;},status);
      prepare(f,slot=>{const options=[['','Bitte wählen'],...players.map(x=>[x,x])];
        semifinalists=Array.from({length:4},(_,i)=>select(slot,`Halbfinalist ${i+1}`,options,bonus?.semifinalists[i]));
        champion=select(slot,'Weltmeister',options,bonus?.champion);
      });
    }
    if(manager)for(const m of matches){
      const card=add(adminPanel,'details');
      add(card,'summary',`${m.player_a} – ${m.player_b} · ${stamp(m.closes_at)}`);
      let choice;
      const f=form(card,'Ergebnis speichern',()=>{const [score_a,score_b]=choice.value.split(':').map(Number);return run(client.from('t20_tip_matches').update({score_a,score_b}).eq('id',m.id).select('id').single());},async()=>{[m.score_a,m.score_b]=choice.value.split(':').map(Number);card.open=false;},status);
      prepare(f,slot=>{choice=select(slot,'Offizielles Ergebnis',[['','Bitte wählen'],...possibilities(m.target)],m.score_a===null?'':`${m.score_a}:${m.score_b}`);choice.required=true;});
    }
    if(manager){
      add(adminPanel,'h3','Paarung anlegen');let a,b,round,deadline;
      const f=form(adminPanel,'Paarung speichern',()=>{
        const round_no=Number(round.value),[target,winner_points,exact_points]=rounds[round_no-1];
        return run(client.from('t20_tip_matches').insert({event_id:event.id,round_no,target,winner_points,exact_points,
          player_a:a.value.trim(),player_b:b.value.trim(),closes_at:deadline.value.trim()}).select('id').single());
      },refresh,status);
      prepare(f,slot=>{
        round=select(slot,'Runde',labels.map((label,i)=>[i+1,label]));
        a=input(slot,'Spieler A','text');b=input(slot,'Spieler B','text');
        deadline=input(slot,'Tippschluss mit Zeitzone','text');deadline.placeholder='2026-12-11T20:00:00+01:00';
        deadline.pattern='[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(Z|[+-][0-9]{2}:[0-9]{2})';
      });
    }
    draw();
  }
  async function refresh(){try{await render();}catch(e){status.textContent=e.message||'Tippspiel konnte nicht geladen werden.';}}
  button.onclick=()=>{canLeave=()=>true;status.textContent='';dialog.showModal();void refresh();};
})();

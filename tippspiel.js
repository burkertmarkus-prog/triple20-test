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
  action(dialog,'Schließen',()=>dialog.close());
  const status=add(dialog,'p');status.setAttribute('role','status');
  const content=add(dialog,'div');
  let eventId='',generation=0;
  async function render(){
    const version=++generation;content.replaceChildren();
    const cloud=window.T20Cloud, uid=cloud?.user?.id, client=cloud?.client;
    if(!uid||!client||!navigator.onLine){add(content,'p','Zum Tippen bitte online mit deinem Triple20-Konto anmelden.');return;}
    const events=await run(client.from('t20_tip_events').select('*').order('bonus_closes_at',{ascending:false}));
    if(version!==generation||!dialog.open||cloud.user?.id!==uid)return;
    if(!events.length){add(content,'p','Noch kein Tippturnier verfügbar.');return;}
    const event=events.find(e=>e.id===eventId)||events[0];eventId=event.id;
    select(content,'Turnier',events.map(e=>[e.id,e.title]),eventId).onchange=e=>{eventId=e.target.value;void refresh();};
    const matches=await run(client.from('t20_tip_matches').select('*').eq('event_id',eventId).order('closes_at').order('id'));
    const [mine,bonus,ranking]=await Promise.all([
      matches.length?run(client.from('t20_tips').select('match_id,sets_a,sets_b').eq('user_id',uid).in('match_id',matches.map(m=>m.id))):[],
      run(client.from('t20_tip_bonus').select('semifinalists,champion').eq('event_id',event.id).eq('user_id',uid).maybeSingle()),
      run(client.rpc('t20_tip_standings',{event_key:event.id}))
    ]);
    if(version!==generation||!dialog.open||cloud.user?.id!==uid)return;
    add(content,'p','Wiener Zeit: Der Beginn der Session ist der Tippschluss für alle Spiele dieser Session. Einzelne Anwurfzeiten können abweichen. Eigene Tipps sind erst nach Online-Bestätigung gespeichert.');
    add(content,'h3','Rangliste');
    if(!ranking.length)add(content,'p','Noch keine Tipps.');
    else {
      const table=add(content,'table'), header=add(add(table,'thead'),'tr'), body=add(table,'tbody');
      ['Platz','Name','Spiele','Bonus','Exakt','Gesamt'].forEach(x=>add(header,'th',x));
      for(const row of ranking){const tr=add(body,'tr');['place','nickname','match_points','bonus_points','exact_hits','total'].forEach(k=>add(tr,'td',row[k]));}
    }
    add(content,'h3','Spielübersicht');
    const overview=add(content,'div');overview.className='t20-tip-overview';
    const table=add(overview,'table'), header=add(add(table,'thead'),'tr'), body=add(table,'tbody');
    ['Session / Tippschluss','Paarung','Dein Tipp','Ergebnis'].forEach(x=>add(header,'th',x));
    const ownTips=new Map(mine.map(tip=>[tip.match_id,tip]));
    for(const m of matches){
      const tr=add(body,'tr'),tip=ownTips.get(m.id);
      [stamp(m.closes_at)+' Uhr',`${m.player_a} – ${m.player_b}`,tip?`${tip.sets_a}:${tip.sets_b}`:'–',m.score_a===null?'–':`${m.score_a}:${m.score_b}`].forEach(value=>add(tr,'td',value));
    }
    if(!matches.length)add(content,'p','Noch keine Paarungen angelegt.');
    add(content,'p','Fremde Tipps sind erst nach dem jeweiligen Tippschluss in den Spieldetails sichtbar.');
    add(content,'h3','Tippabgabe');
    const players=[...new Set(matches.filter(m=>m.round_no===1).flatMap(m=>[m.player_a,m.player_b]))].sort((a,b)=>a.localeCompare(b,'de'));
    add(content,'h3','Bonustipps');
    add(content,'p','2 Punkte je richtigem Halbfinalisten, 5 für den Weltmeister. Schluss: '+stamp(event.bonus_closes_at));
    if(bonus)add(content,'p',`Dein Tipp: ${bonus.semifinalists.join(', ')} · Weltmeister: ${bonus.champion}`);
    if(players.length>=4&&Date.now()<Date.parse(event.bonus_closes_at)){
      let semifinalists,champion;
      const f=form(content,'Bonus speichern',()=>run(client.from('t20_tip_bonus').upsert({event_id:event.id,user_id:uid,semifinalists:semifinalists.map(x=>x.value),champion:champion.value})),refresh,status);
      prepare(f,slot=>{const options=[['','Bitte wählen'],...players.map(x=>[x,x])];
        semifinalists=Array.from({length:4},(_,i)=>select(slot,`Halbfinalist ${i+1}`,options,bonus?.semifinalists[i]));
        champion=select(slot,'Weltmeister',options,bonus?.champion);
      });
    }
    add(content,'h3','Spiele');
    if(!matches.length)add(content,'p','Noch keine Paarungen angelegt.');
    const manager=['admin','tournament_manager'].includes(cloud.role);
    let session='';
    for(const m of matches){
      if(m.closes_at!==session){session=m.closes_at;add(content,'h4',`Sessionbeginn & Tippschluss: ${stamp(session)} Uhr`);}
      const card=add(content,'details');const tip=mine.find(x=>x.match_id===m.id),closed=Date.now()>=Date.parse(m.closes_at)||m.score_a!==null;
      add(card,'summary',`${m.player_a} – ${m.player_b} · ${tip?`Tipp ${tip.sets_a}:${tip.sets_b}`:closed?'geschlossen':'Tipp offen'} · Tippschluss ${stamp(m.closes_at)} Uhr`);
      add(card,'p',`${labels[m.round_no-1]} · bis ${stamp(m.closes_at)} · Sieger ${m.winner_points} / exakt ${m.exact_points} Punkte`);
      if(m.score_a!==null)add(card,'p',`Ergebnis: ${m.score_a}:${m.score_b}`);
      if(!closed){
        let score;
        const f=form(card,'Tipp speichern',()=>{const [sets_a,sets_b]=score.value.split(':').map(Number);return run(client.from('t20_tips').upsert({match_id:m.id,user_id:uid,sets_a,sets_b}));},refresh,status);
        prepare(f,slot=>{score=select(slot,'Sätze',[['','Bitte wählen'],...possibilities(m.target)],tip?`${tip.sets_a}:${tip.sets_b}`:'');score.required=true;});
      }else action(card,'Tipps nach Tippschluss anzeigen',async ev=>{
        const b=ev.currentTarget;b.disabled=true;
        try{const rows=await run(client.from('t20_tips').select('sets_a,sets_b').eq('match_id',m.id));const grouped=new Map();
          for(const row of rows){const key=`${row.sets_a}:${row.sets_b}`;grouped.set(key,(grouped.get(key)||0)+1);}
          add(card,'p', [...grouped].map(([key,count])=>`${key} (${count}×)`).join(' · ')||'Keine sichtbaren Tipps.');
        }catch(e){status.textContent=e.message;b.disabled=false;}
      });
      if(manager){
        let choice;
        const f=form(card,'Offizielles Ergebnis speichern',()=>{const [score_a,score_b]=choice.value.split(':').map(Number);return run(client.from('t20_tip_matches').update({score_a,score_b}).eq('id',m.id).select('id').single());},refresh,status);
        prepare(f,slot=>{choice=select(slot,'Offizielles Ergebnis',[['','Bitte wählen'],...possibilities(m.target)],m.score_a===null?'':`${m.score_a}:${m.score_b}`);choice.required=true;});
      }
    }
    if(manager){
      add(content,'h3','Paarung anlegen');let a,b,round,deadline;
      const f=form(content,'Paarung speichern',()=>{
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
  }
  async function refresh(){try{await render();}catch(e){status.textContent=e.message||'Tippspiel konnte nicht geladen werden.';}}
  button.onclick=()=>{status.textContent='';dialog.showModal();void refresh();};
})();

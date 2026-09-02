
(() => {
  'use strict';
  const STORE='peachWordbookV2';
  const $=(s,e=document)=>e.querySelector(s);
  const $$=(s,e=document)=>[...e.querySelectorAll(s)];
  const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const today=()=>{
    const d=new Date(), p=n=>String(n).padStart(2,'0');
    return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
  };

  let state={
    index:0,status:{},notes:{},level:'ALL',query:'',mode:'browse',
    dailyGoal:20,dailyDate:'',dailyIds:[],dailyDone:{},
    session:null
  };
  let kanjiMap=null;
  let openJlptWords=[];
  let openJlptLoading=false;
  let openJlptLoaded=false;
  const OPENJLPT_CACHE='peachWordbookOpenJLPTv1';
  const OPENJLPT_URLS=[
    ['N5','https://raw.githubusercontent.com/evanclan/OpenJLPT/main/data/json/vocab/n5.json'],
    ['N4','https://raw.githubusercontent.com/evanclan/OpenJLPT/main/data/json/vocab/n4.json'],
    ['N3','https://raw.githubusercontent.com/evanclan/OpenJLPT/main/data/json/vocab/n3.json']
  ];

  function loadState(){
    try{
      const saved=JSON.parse(localStorage.getItem(STORE)||'{}');
      state={...state,...saved,status:{...(saved.status||{})},notes:{...(saved.notes||{})},dailyDone:{...(saved.dailyDone||{})}};
    }catch{}
    if(state.dailyDate!==today()){
      state.dailyDate=today(); state.dailyIds=[]; state.dailyDone={}; state.session=null;
      saveState();
    }
  }
  function saveState(){ try{localStorage.setItem(STORE,JSON.stringify(state));}catch{} }

  function speak(text){
    if(!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u=new SpeechSynthesisUtterance(text); u.lang='ja-JP'; u.rate=.82;
    speechSynthesis.speak(u);
  }

  async function loadKanji(){
    if(kanjiMap) return kanjiMap;
    try{
      const res=await fetch('kanji-integrated.json',{cache:'force-cache'});
      kanjiMap=await res.json();
    }catch{ kanjiMap={}; }
    return kanjiMap||{};
  }


  function normalizeOpenJlptRow(x,level,idx){
    const rawWord=String(x.word||'').trim();
    if(!rawWord) return [];
    const forms=rawWord.includes('/') ? rawWord.split('/').map(s=>s.trim()).filter(Boolean) : [rawWord];
    return forms.map((word,j)=>{
      const kanaOnly=/^[\u3040-\u30ffー・]+$/.test(word);
      const reading=String(x.reading||'').trim() || (kanaOnly?word:'');
      const en=(Array.isArray(x.meanings)?x.meanings:[]).filter(Boolean).join('; ');
      return {
        id:`oj-${level.toLowerCase()}-${idx}-${j}-${word}-${reading}`,
        level,
        word,
        reading,
        meaning: en ? `영문 뜻 · ${en}` : '뜻 확인 필요',
        meaningEn: en,
        koreanVerified:false,
        source:'OpenJLPT',
        parts:[...word].filter(c=>/[\u3400-\u9fff々]/.test(c)).map(c=>[c,'']),
        memory:'',
        example:'',
        exampleReading:'',
        exampleKo:''
      };
    });
  }

  async function loadOpenJlpt(){
    if(openJlptLoaded || openJlptLoading) return;
    openJlptLoading=true;
    try{
      try{
        const cached=JSON.parse(localStorage.getItem(OPENJLPT_CACHE)||'null');
        if(cached?.version==='2026-09-02' && Array.isArray(cached.words) && cached.words.length>1000){
          openJlptWords=cached.words;
          openJlptLoaded=true;
          openJlptLoading=false;
          return;
        }
      }catch{}

      const all=[];
      for(const [level,url] of OPENJLPT_URLS){
        const res=await fetch(url,{cache:'force-cache'});
        if(!res.ok) throw new Error(`OpenJLPT ${level} ${res.status}`);
        const rows=await res.json();
        rows.forEach((x,i)=>all.push(...normalizeOpenJlptRow(x,level,i)));
      }

      const uniq=new Map();
      all.forEach(x=>{
        const k=`${x.word}|${x.reading}`;
        if(!uniq.has(k)) uniq.set(k,x);
      });
      openJlptWords=[...uniq.values()];
      openJlptLoaded=true;

      try{
        localStorage.setItem(OPENJLPT_CACHE,JSON.stringify({
          version:'2026-09-02',
          words:openJlptWords
        }));
      }catch{}
    }catch(err){
      console.warn('[Peach Wordbook] OpenJLPT expansion unavailable:',err);
      openJlptLoaded=false;
    }finally{
      openJlptLoading=false;
    }
  }

  function siteWords(){
    const base=(window.PEACH_DATA?.vocab||[]).map((x,i)=>({
      id:x.id||`site-${i}`, level:x.level||'N3', word:x.word, reading:x.reading||'',
      meaning:x.meaning||'', example:x.example||'', exampleKo:x.exampleKo||'',
      koreanVerified:!!x.meaning, source:'Peach',
      parts:[...String(x.word||'')].filter(c=>/[\u3400-\u9fff々]/.test(c)).map(c=>[c,'']),
      memory:''
    }));
    const curated=(window.PEACH_WORDBOOK_DATA||[]).map(x=>({
      ...x, koreanVerified:true, source:'검수 핵심'
    }));
    const map=new Map();
    [...base,...openJlptWords,...curated].filter(x=>x.word).forEach(x=>{
      map.set(`${x.word}|${x.reading||''}`,x);
    });
    return [...map.values()];
  }

  function filtered(){
    const q=(state.query||'').trim().toLowerCase();
    return siteWords().filter(x=>
      (state.level==='ALL'||x.level===state.level) &&
      (!q||`${x.word} ${x.reading} ${x.meaning}`.toLowerCase().includes(q))
    );
  }

  function statusOf(x){ return state.status[x.id]||'new'; }
  function setStatus(x,v){ state.status[x.id]=v; saveState(); }

  function dailyPool(){
    const all=siteWords().filter(x=>state.level==='ALL'||x.level===state.level);
    if(!state.dailyIds.length){
      const hard=all.filter(x=>statusOf(x)==='hard');
      const fresh=all.filter(x=>statusOf(x)==='new');
      const known=all.filter(x=>statusOf(x)==='known');
      const ordered=[...hard,...fresh,...known];
      state.dailyIds=ordered.slice(0,state.dailyGoal).map(x=>x.id);
      saveState();
    }
    const map=new Map(all.map(x=>[x.id,x]));
    return state.dailyIds.map(id=>map.get(id)).filter(Boolean);
  }

  function dailyCount(){ return Object.keys(state.dailyDone||{}).filter(id=>state.dailyDone[id]).length; }

  function addTab(){
    const nav=$('#sideNav');
    let btn=$('#peachWordbookTab');
    if(nav && !btn){
      btn=document.createElement('button');
      btn.id='peachWordbookTab'; btn.className='nav-item';
      btn.innerHTML='<span class="wb-tab-icon">語</span>단어장';
      const vocab=[...nav.querySelectorAll('button')].find(b=>b.dataset.view==='vocab');
      vocab?.insertAdjacentElement('afterend',btn);
    }
    if(btn) btn.onclick=()=>openWordbook();
    const bottom=$('#peachWordbookBottom');
    if(bottom) bottom.onclick=()=>openWordbook();
  }
  function deactivateNativeNav(){
    $$('.nav-item').forEach(b=>b.classList.remove('active'));
    $$('.bottom-nav button').forEach(b=>b.classList.remove('active'));
    $('#peachWordbookTab')?.classList.add('active'); $('#peachWordbookBottom')?.classList.add('active');
  }

  async function partHtml(parts){
    const km=await loadKanji();
    if(!parts?.length) return '<div class="wb-empty">한자 구성이 없는 단어예요.</div>';
    return parts.map(([char,hint])=>{
      const k=km?.[char]||{};
      const on=(k.readings_on||[]).join('・')||'—';
      const kun=(k.readings_kun||[]).join('・')||'—';
      const meaning=hint||k.meaning_ko||(k.meanings||[]).slice(0,2).join(' · ')||'뜻 정보 없음';
      const radical=k.radical||k.radical_name||k.bushu||'';
      const strokes=k.strokes||k.stroke_count||'';
      return `<div class="wb-part">
        <div class="wb-part-char">${esc(char)}</div>
        <b>${esc(meaning)}</b>
        <div class="wb-readings">
          <div class="wb-reading-chip"><small>音読み · 음독</small>${esc(on)}</div>
          <div class="wb-reading-chip"><small>訓読み · 훈독</small>${esc(kun)}</div>
        </div>
        ${(radical||strokes)?`<div class="wb-radical-line">
          ${radical?`<span class="wb-radical-chip">부수 ${esc(radical)}</span>`:''}
          ${strokes?`<span class="wb-radical-chip">${esc(strokes)}획</span>`:''}
        </div>`:''}
      </div>`;
    }).join('');
  }

  function controls(){
    return `<div class="wb-topline">
      <div class="wb-mode-tabs">
        <button data-mode="browse" class="${state.mode==='browse'?'active':''}">전체 보기</button>
        <button data-mode="daily" class="${state.mode==='daily'?'active':''}">오늘 ${state.dailyGoal}개</button>
        <button data-mode="review" class="${state.mode==='review'?'active':''}">틀린 단어</button>
      </div>
      <select id="wbGoal" aria-label="오늘 목표">
        ${[10,20,30,50].map(n=>`<option value="${n}" ${state.dailyGoal===n?'selected':''}>하루 ${n}개</option>`).join('')}
      </select>
    </div>
    <div class="wordbook-controls">
      <input id="wbSearch" value="${esc(state.query)}" placeholder="단어 · 읽기 · 한국어 뜻 검색">
      <select id="wbLevel">
        ${['ALL','N5','N4','N3','N2','N1'].map(l=>`<option value="${l}" ${state.level===l?'selected':''}>${l==='ALL'?'전체':l}</option>`).join('')}
      </select>
    </div>`;
  }

  function wireCommon(){
    $$('[data-mode]').forEach(b=>b.onclick=()=>{state.mode=b.dataset.mode;state.index=0;state.session=null;saveState();render();});
    $('#wbSearch')?.addEventListener('input',e=>{state.query=e.target.value;state.index=0;saveState();clearTimeout(window.__wbTimer);window.__wbTimer=setTimeout(render,120);});
    $('#wbLevel')?.addEventListener('change',e=>{state.level=e.target.value;state.index=0;state.dailyIds=[];state.session=null;saveState();render();});
    $('#wbGoal')?.addEventListener('change',e=>{state.dailyGoal=Number(e.target.value);state.dailyIds=[];state.dailyDone={};state.session=null;saveState();render();});
  }

  async function cardHtml(x, reveal=true){
    const parts=await partHtml(x.parts);
    return `<article class="wb-card">
      <span class="wb-level">${esc(x.level||'학습')}</span>
      <div class="wb-word">${esc(x.word)}</div>
      <div class="wb-reading">${esc(x.reading||'')}</div>
      <div class="wb-meaning">${esc(x.meaning||'뜻 정보 없음')}</div>
        <div class="wb-hint">${x.koreanVerified===false?'공개 원자료의 영문 뜻 · 한국어 검수 대기':'한국어 뜻 검수 핵심'}</div>
      <section class="wb-section"><h3>漢字の組み合わせ · 한자 구성</h3><div class="wb-parts">${parts}</div></section>
      ${x.memory?`<section class="wb-section"><h3>기억 연결</h3><div class="wb-memory">${esc(x.memory)}</div></section>`:''}
      ${x.example?`<section class="wb-section"><h3>예문</h3>
        <div class="wb-example">${esc(x.example)}</div>
        ${x.exampleReading?`<div class="wb-example-reading">${esc(x.exampleReading)}</div>`:''}
        <div class="wb-example-ko">→ ${esc(x.exampleKo||'')}</div>
      </section>`:''}
      <section class="wb-section"><h3>내 메모</h3>
        <textarea class="wb-note" id="wbNote" placeholder="나만의 연상법, 헷갈리는 읽기 등을 적어두세요.">${esc(state.notes[x.id]||'')}</textarea>
        <div class="wb-note-actions"><button data-save-note>메모 저장</button></div>
      </section>
      <div class="wb-actions">
        <button class="wb-speak" data-speak>🔊 발음</button>
        <button class="wb-status ${statusOf(x)==='hard'?'selected':''}" data-status="hard">△ 애매</button>
        <button class="wb-status ${statusOf(x)==='known'?'selected':''}" data-status="known">✓ 암기</button>
        <button class="wb-status ${statusOf(x)==='new'?'selected':''}" data-status="new">↺ 모름</button>
      </div>
    </article>`;
  }

  async function renderBrowse(app){
    const items=filtered();
    if(!items.length){
      app.innerHTML=`<div class="wordbook-shell"><div class="wordbook-head"><div><h2>語 단어장</h2><p>검색 조건에 맞는 단어가 없어요.</p></div></div>${controls()}<div class="wb-empty">다른 검색어나 레벨을 선택해 보세요.</div></div>`;
      wireCommon(); return;
    }
    state.index=Math.min(state.index,items.length-1);
    const x=items[state.index];
    const counts={new:0,hard:0,known:0}; items.forEach(w=>counts[statusOf(w)]++);
    app.innerHTML=`<div class="wordbook-shell">
      <div class="wordbook-head"><div><h2>語 단어장</h2><p>한 단어씩 읽고, 한자 구조와 음독·훈독까지 연결해요.</p></div><b>${state.index+1} / ${items.length}</b></div>
      ${controls()}
      <div class="wb-progress">새 단어 ${counts.new} · 애매 ${counts.hard} · 암기 ${counts.known}</div>
      ${await cardHtml(x)}
      <div class="wb-nav"><button data-prev>← 이전</button><button data-next>다음 →</button></div>
    </div>`;
    wireCommon(); wireCard(x);
    $('[data-prev]').onclick=()=>{state.index=Math.max(0,state.index-1);saveState();render();};
    $('[data-next]').onclick=()=>{state.index=Math.min(items.length-1,state.index+1);saveState();render();};
  }

  function wireCard(x){
    $('[data-speak]')?.addEventListener('click',()=>speak(x.word));
    $$('[data-status]').forEach(b=>b.onclick=()=>{setStatus(x,b.dataset.status);render();});
    $('[data-save-note]')?.addEventListener('click',()=>{
      state.notes[x.id]=$('#wbNote')?.value||''; saveState();
      const b=$('[data-save-note]'); if(b){b.textContent='✓ 저장됨';setTimeout(()=>b.textContent='메모 저장',900);}
    });
  }

  function startSession(items, label){
    state.session={ids:items.map(x=>x.id),queue:items.map(x=>x.id),index:0,correct:0,again:0,label,revealed:false};
    saveState();
  }
  function sessionWord(){
    const s=state.session; if(!s) return null;
    const map=new Map(siteWords().map(x=>[x.id,x]));
    return map.get(s.queue[s.index])||null;
  }

  async function renderStudy(app, mode){
    let pool = mode==='daily' ? dailyPool() : siteWords().filter(x=>statusOf(x)==='hard');
    if(state.query) pool=pool.filter(x=>`${x.word} ${x.reading} ${x.meaning}`.toLowerCase().includes(state.query.toLowerCase()));
    if(!pool.length){
      app.innerHTML=`<div class="wordbook-shell">${controls()}<div class="wb-session-end"><div class="big">${mode==='review'?'🌸':'🍑'}</div><h2>${mode==='review'?'틀린 단어가 없어요':'오늘 학습할 단어가 없어요'}</h2><p>${mode==='review'?'애매/모름으로 표시한 단어가 여기에 모입니다.':'레벨이나 하루 목표를 바꿔보세요.'}</p></div></div>`;
      wireCommon(); return;
    }
    if(!state.session || state.session.label!==mode) startSession(pool,mode);
    const s=state.session;
    if(s.index>=s.queue.length){
      const done=mode==='daily'?dailyCount():s.correct;
      app.innerHTML=`<div class="wordbook-shell">${controls()}<div class="wb-session-end">
        <div class="big">🎉</div><h2>이번 회독 완료</h2><p>틀렸던 단어는 세션 뒤쪽에 다시 나와서 한 번 더 확인했어요.</p>
        <div class="wb-session-stats"><span>맞음 ${s.correct}</span><span>다시 ${s.again}</span><span>완료 ${done}</span></div>
        <div class="wb-nav"><button data-restart>다시 회독</button><button data-browse>전체 단어 보기</button></div>
      </div></div>`;
      wireCommon();
      $('[data-restart]').onclick=()=>{state.session=null;saveState();render();};
      $('[data-browse]').onclick=()=>{state.mode='browse';state.session=null;saveState();render();};
      return;
    }
    const x=sessionWord();
    if(!x){s.index++;saveState();return render();}
    const pct=mode==='daily'?Math.round(dailyCount()/Math.max(1,state.dailyGoal)*100):Math.round(s.index/Math.max(1,s.queue.length)*100);
    app.innerHTML=`<div class="wordbook-shell">
      <div class="wordbook-head"><div><h2>${mode==='daily'?'오늘의 단어':'틀린 단어 회독'}</h2><p>카드를 눌러 답을 확인한 뒤 기억 상태를 선택하세요.</p></div><b>${s.index+1} / ${s.queue.length}</b></div>
      ${controls()}
      <div class="wb-daily"><div><b>${mode==='daily'?`오늘 ${state.dailyGoal}개`:'약점 재학습'}</b><div class="wb-progressbar"><i style="width:${Math.min(100,pct)}%"></i></div></div><span>${pct}%</span></div>
      <div class="wb-flip ${s.revealed?'revealed':''}" id="wbFlip">
        <div class="wb-flip-inner">
          <div class="wb-face wb-front wb-card">
            <span class="wb-level">${esc(x.level||'학습')}</span>
            <div class="wb-quiz-word">${esc(x.word)}</div>
            <div class="wb-quiz-reading">${s.revealed?esc(x.reading):'읽기와 뜻을 떠올려 보세요'}</div>
            <div class="wb-hint">카드를 눌러 정답 보기</div>
          </div>
          <div class="wb-face wb-back">${await cardHtml(x)}</div>
        </div>
      </div>
      ${s.revealed?`<div class="wb-rating">
        <button class="again" data-rate="again">↺ 다시</button>
        <button class="hard" data-rate="hard">△ 어려움</button>
        <button class="good" data-rate="good">✓ 알겠음</button>
      </div>`:''}
    </div>`;
    wireCommon();
    $('#wbFlip').onclick=(e)=>{
      if(e.target.closest('button,textarea')) return;
      s.revealed=true; saveState(); render();
    };
    if(s.revealed) wireCard(x);
    $$('[data-rate]').forEach(b=>b.onclick=()=>{
      const r=b.dataset.rate;
      if(r==='again'){
        s.again++; setStatus(x,'hard');
        s.queue.push(x.id); // automatic requeue
      }else if(r==='hard'){
        setStatus(x,'hard');
        // one more exposure later in the same session, once
        if(!s.queue.slice(s.index+1).includes(x.id)) s.queue.push(x.id);
      }else{
        s.correct++; setStatus(x,'known');
        if(mode==='daily') state.dailyDone[x.id]=true;
      }
      s.index++; s.revealed=false; saveState(); render();
    });
  }

  async function render(){
    const app=$('#app'); if(!app) return;
    deactivateNativeNav();
    if(state.mode==='browse') return renderBrowse(app);
    if(state.mode==='daily') return renderStudy(app,'daily');
    if(state.mode==='review') return renderStudy(app,'review');
  }

  function openWordbook(){
    state.index=0; state.session=null; saveState();
    render();
    loadOpenJlpt().then(()=>{
      if($('#peachWordbookTab')?.classList.contains('active')) render();
    });
    window.scrollTo({top:0,behavior:'smooth'});
  }
  function bindNativeExit(){
    document.addEventListener('click',e=>{
      const b=e.target.closest('[data-view],[data-go],[data-wordbook]');
      if(b?.dataset?.wordbook==='1') return;
      if(b){ $('#peachWordbookTab')?.classList.remove('active'); $('#peachWordbookBottom')?.classList.remove('active'); }
    },true);
  }

  loadState();
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',()=>{addTab();bindNativeExit();});
  else {addTab();bindNativeExit();}
  window.PeachWordbook={open:openWordbook,render};
})();

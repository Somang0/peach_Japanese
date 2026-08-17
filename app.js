(() => {
  'use strict';

  const $ = (s, el=document) => el.querySelector(s);
  const $$ = (s, el=document) => [...el.querySelectorAll(s)];
  const storeKey = 'peachJapaneseV2';
  const oldStoreKey = 'peachJapaneseV1';
  const CACHE_TTL = 1000 * 60 * 60 * 24 * 30;
  const PAGE_SIZE = 80;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const localDateKey = (d=new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const today = () => localDateKey();
  const addDays = n => { const d=new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate()+n); return d.getTime(); };
  const shuffle = arr => [...arr].sort(() => Math.random() - .5);
  const clamp = (n,min,max) => Math.max(min,Math.min(max,n));

  const defaultProgress = {
    level:'N5', learned:{}, reviews:{}, sessions:[], streakDates:[], theme:'light',
    notes:{}, favorites:{}, dailyGoal:10
  };

  let progress = loadProgress();
  let view = 'home';
  let kanaMode = 'hiragana';
  let activeSession = null;
  let quizSession = null;
  let kanjiUi = { scope:'level', level:null, query:'', sort:'frequency', page:1 };
  const wordCache = new Map();

  const curatedByChar = new Map((PEACH_DATA.kanji || []).map(x => [x.char, x]));

  function loadProgress(){
    try {
      const current = JSON.parse(localStorage.getItem(storeKey) || 'null');
      if(current) return {...defaultProgress, ...current};
      const old = JSON.parse(localStorage.getItem(oldStoreKey) || 'null');
      if(old){
        const migrated = {...defaultProgress, ...old};
        localStorage.setItem(storeKey, JSON.stringify(migrated));
        return migrated;
      }
    } catch {}
    return {...defaultProgress};
  }
  function save(){
    try { localStorage.setItem(storeKey, JSON.stringify(progress)); } catch {}
  }
  function itemKey(type,id){ return `${type}:${id}`; }
  function markStudyDate(){
    const t=today();
    if(!progress.streakDates.includes(t)) progress.streakDates.push(t);
    progress.streakDates = progress.streakDates.slice(-180);
    save();
  }
  function streak(){
    const set=new Set(progress.streakDates); let n=0; const d=new Date(); d.setHours(0,0,0,0);
    for(let i=0;i<365;i++){
      const k=localDateKey(d);
      if(set.has(k)){ n++; d.setDate(d.getDate()-1); }
      else if(i===0){ d.setDate(d.getDate()-1); }
      else break;
    }
    return n;
  }
  function speak(text){
    if(!('speechSynthesis' in window)) return alert('이 브라우저에서는 음성 읽기를 지원하지 않아요.');
    speechSynthesis.cancel();
    const u=new SpeechSynthesisUtterance(String(text || ''));
    u.lang='ja-JP'; u.rate=.82; speechSynthesis.speak(u);
  }

  function openDb(){
    return new Promise((resolve,reject) => {
      if(!('indexedDB' in window)) return resolve(null);
      const req=indexedDB.open('peachJapaneseKanjiCache',1);
      req.onupgradeneeded=()=>{ if(!req.result.objectStoreNames.contains('datasets')) req.result.createObjectStore('datasets'); };
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
  }
  async function cacheGet(key){
    try {
      const db=await openDb(); if(!db) return null;
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction('datasets','readonly');
        const req=tx.objectStore('datasets').get(key);
        req.onsuccess=()=>resolve(req.result || null); req.onerror=()=>reject(req.error);
      });
    } catch { return null; }
  }
  async function cacheSet(key,value){
    try {
      const db=await openDb(); if(!db) return;
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('datasets','readwrite');
        tx.objectStore('datasets').put(value,key);
        tx.oncomplete=()=>resolve(); tx.onerror=()=>reject(tx.error);
      });
    } catch {}
  }

  const KanjiStore = {
    datasets:{}, status:{},
    normalize(char, raw={}){
      const local=curatedByChar.get(char);
      const jlptNum = raw.jlpt_new ?? (local?.level ? Number(local.level.slice(1)) : null);
      return {
        id: local?.id || `kd-${char.codePointAt(0).toString(16)}`,
        char,
        level: jlptNum ? `N${jlptNum}` : (local?.level || null),
        meaning: local?.meaning || (raw.meanings || []).slice(0,4).join(' · ') || '뜻 정보 없음',
        meaningKo: local?.meaning || '',
        meaningsEn: raw.meanings || [],
        on: (raw.readings_on || []).join('・') || local?.on || '',
        kun: (raw.readings_kun || []).join('・') || local?.kun || '',
        onList: raw.readings_on || (local?.on ? local.on.split('・') : []),
        kunList: raw.readings_kun || (local?.kun ? local.kun.split('・') : []),
        stroke: raw.strokes ?? local?.stroke ?? null,
        grade: raw.grade ?? null,
        freq: raw.freq ?? null,
        mnemonic: local?.mnemonic || '',
        examples: local?.examples || [],
        source:'KANJIDIC',
        type:'kanji'
      };
    },
    starter(){ return (PEACH_DATA.kanji || []).map(x=>this.normalize(x.char,{})); },
    async load(scope='joyo', force=false){
      if(this.datasets[scope] && !force) return this.datasets[scope];
      const config=PEACH_DATA.kanjiSources?.[scope];
      if(!config) return this.starter();
      this.status[scope]='loading';
      const cached=await cacheGet(scope);
      if(cached?.data && !force && Date.now()-cached.savedAt < CACHE_TTL){
        this.datasets[scope]=this.convert(cached.data);
        this.status[scope]='cached';
        return this.datasets[scope];
      }
      try {
        const res=await fetch(config.url,{cache:'no-store'});
        if(!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw=await res.json();
        this.datasets[scope]=this.convert(raw);
        this.status[scope]='online';
        cacheSet(scope,{savedAt:Date.now(),data:raw});
        return this.datasets[scope];
      } catch(err){
        if(cached?.data){
          this.datasets[scope]=this.convert(cached.data);
          this.status[scope]='stale-cache';
          return this.datasets[scope];
        }
        this.status[scope]='fallback';
        console.warn('Kanji data load failed:',err);
        this.datasets[scope]=this.starter();
        return this.datasets[scope];
      }
    },
    convert(raw){ return Object.entries(raw || {}).map(([char,data])=>this.normalize(char,data)); },
    loaded(scope='joyo'){ return this.datasets[scope] || null; },
    byLevel(level){
      const base=this.loaded('joyo') || this.starter();
      return base.filter(x=>x.level===level).sort((a,b)=>(a.freq ?? 99999)-(b.freq ?? 99999));
    }
  };

  function currentKanji(level=progress.level){ return KanjiStore.byLevel(level); }
  function allStudyItems(level=progress.level){
    return [
      ...currentKanji(level),
      ...(PEACH_DATA.vocab || []).filter(x=>x.level===level).map(x=>({type:'vocab',...x})),
      ...(PEACH_DATA.grammar || []).filter(x=>x.level===level).map(x=>({type:'grammar',...x}))
    ];
  }
  function dueItems(level=progress.level){
    const now=Date.now();
    return allStudyItems(level).filter(x=>{
      const r=progress.reviews[itemKey(x.type,x.id)]; return r && r.due<=now;
    });
  }
  function knownCount(level=progress.level){ return allStudyItems(level).filter(x=>progress.learned[itemKey(x.type,x.id)]).length; }
  function pct(level=progress.level){ const total=allStudyItems(level).length; return total?Math.round(knownCount(level)/total*100):0; }

  function setLevel(level){
    progress.level=level; kanjiUi.level=level; save(); renderLevelButtons(); render();
  }
  function setView(v){
    view=v; activeSession=null; quizSession=null; render(); closeMenu(); window.scrollTo({top:0,behavior:'smooth'});
  }
  function renderLevelButtons(){
    $('#levelButtons').innerHTML=Object.keys(PEACH_DATA.levels).map(l=>`<button class="${l===progress.level?'active':''}" data-level="${l}">${l}</button>`).join('');
    $$('#levelButtons button').forEach(b=>b.onclick=()=>setLevel(b.dataset.level));
  }
  function updateNav(){
    $$('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
    $$('.bottom-nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
    $('#sideStreak').textContent=`${streak()}일`;
  }
  function title(t,e='복숭아 일본어'){ $('#pageTitle').textContent=t; $('#pageEyebrow').textContent=e; }
  function loadingCard(text='한자 데이터를 불러오는 중이에요…'){
    return `<div class="empty loading-state"><div class="spinner"></div><h2>${esc(text)}</h2><p>처음 한 번만 불러오면 브라우저에 캐시해 다음부터 더 빨라져요.</p></div>`;
  }

  function render(){
    updateNav(); const app=$('#app');
    if(view==='home') renderHome(app);
    if(view==='course') renderCourse(app);
    if(view==='learn') renderLearn(app);
    if(view==='kanji') renderKanji(app);
    if(view==='vocab') renderVocab(app);
    if(view==='grammar') renderGrammar(app);
    if(view==='kana') renderKana(app);
    if(view==='review') renderReview(app);
    if(view==='quiz') renderQuiz(app);
    if(view==='sources') renderSources(app);
  }

  function weekDots(){
    const set=new Set(progress.streakDates), out=[], d=new Date();
    d.setHours(0,0,0,0); d.setDate(d.getDate()-6);
    for(let i=0;i<7;i++){
      const key=localDateKey(d), label=['일','월','화','수','목','금','토'][d.getDay()];
      out.push(`<span class="day-dot ${set.has(key)?'done':''} ${key===today()?'today':''}"><i></i>${label}</span>`);
      d.setDate(d.getDate()+1);
    }
    return out.join('');
  }
  function stat(label,value,sub){ return `<article class="card stat-card"><small>${esc(label)}</small><b>${esc(value)}</b><span>${esc(sub)}</span></article>`; }
  function tile(icon,name,desc,v,badge){ return `<button class="card study-tile" data-go="${v}"><span class="tile-icon">${icon}</span><div><h3>${name}</h3><p>${desc}</p></div><b>${badge}</b></button>`; }

  function renderHome(app){
    title('こんにちは, 오늘도 한 걸음.','오늘의 학습');
    const kanji=currentKanji(), due=dueItems().length, total=allStudyItems().length, learned=knownCount();
    const daily=Math.max(progress.dailyGoal, due || 0);
    app.innerHTML=`
      <section class="hero">
        <article class="hero-card hero-main">
          <p class="eyebrow">${progress.level} · ${esc(PEACH_DATA.levels[progress.level].title)}</p>
          <h2>한자부터 문법까지<br><span style="color:var(--peach-strong)">한 흐름으로</span> 공부해요.</h2>
          <p>한자 → 단어 → 문법 → 퀴즈 → SRS 복습 순서로 짧게 반복하도록 구성했어요.</p>
          <div class="hero-actions"><button class="primary" data-go="course">오늘의 코스 시작</button><button class="secondary" data-go="review">↻ 복습 ${due}개</button></div>
        </article>
        <article class="hero-card hero-side">
          <div><p class="eyebrow">STREAK</p><div class="big-streak">${streak()}<small style="font-size:16px">일</small></div><p>길게보다 자주. 오늘 ${daily}개만 끝내도 충분해요.</p></div>
          <div class="week-dots">${weekDots()}</div>
        </article>
      </section>
      <section class="stats-grid">
        ${stat('현재 레벨',progress.level,PEACH_DATA.levels[progress.level].title)}
        ${stat('JLPT 한자',`${kanji.length}자`,'현재 추천 레벨')}
        ${stat('학습 완료',`${learned}/${total}`,`${pct()}% 진행`)}
        ${stat('복습 대기',`${due}개`,'SRS 기준')}
      </section>
      <section class="section-head"><div><h2>오늘의 학습 루트</h2><p>순서대로 해도 되고 필요한 부분만 골라도 돼요.</p></div><button class="ghost small" data-go="course">전체 코스 보기 →</button></section>
      <section class="flow-strip">
        ${flowStep('1','字','한자',`${Math.min(10,kanji.length)}자 익히기`,'kanji')}
        ${flowArrow()}
        ${flowStep('2','語','단어',`${PEACH_DATA.vocab.filter(x=>x.level===progress.level).length}개`,'vocab')}
        ${flowArrow()}
        ${flowStep('3','文','문법',`${PEACH_DATA.grammar.filter(x=>x.level===progress.level).length}개`,'grammar')}
        ${flowArrow()}
        ${flowStep('4','✓','퀴즈','10문제 확인','quiz')}
        ${flowArrow()}
        ${flowStep('5','↻','복습',`${due}개 대기`,'review')}
      </section>
      <section class="section-head"><div><h2>바로 공부하기</h2><p>짧게 시작하고 싶으면 여기서 골라요.</p></div></section>
      <section class="study-grid">
        ${tile('▶','5분 학습','한자·단어·문법을 섞어서 짧게','learn','START')}
        ${tile('字','한자 사전','N5~N1, 상용한자, 전체 KANJIDIC 검색','kanji',`${kanji.length}자`)}
        ${tile('かな','가나','히라가나·가타카나 46자씩','kana','92자')}
        ${tile('✓','퀴즈','현재 레벨 한자·단어를 10문제로 확인','quiz','10문제')}
      </section>`;
    $$('[data-go]',app).forEach(b=>b.onclick=()=>setView(b.dataset.go));
  }
  function flowStep(n,icon,label,sub,target){ return `<button class="flow-step" data-go="${target}"><small>STEP ${n}</small><span>${icon}</span><b>${label}</b><em>${sub}</em></button>`; }
  function flowArrow(){ return `<span class="flow-arrow">→</span>`; }

  async function renderCourse(app){
    title(`${progress.level} 학습 코스`,'한자 → 단어 → 문법 → 퀴즈 → SRS');
    if(!KanjiStore.loaded('joyo')){ app.innerHTML=loadingCard(); await KanjiStore.load('joyo'); if(view!=='course') return; }
    const k=currentKanji(), v=PEACH_DATA.vocab.filter(x=>x.level===progress.level), g=PEACH_DATA.grammar.filter(x=>x.level===progress.level), due=dueItems();
    const learnedKanji=k.filter(x=>progress.learned[itemKey('kanji',x.id)]).length;
    app.innerHTML=`
      <section class="course-hero card">
        <div><span class="level-badge big">${progress.level}</span><p class="eyebrow">${esc(PEACH_DATA.levels[progress.level].title)}</p><h2>${esc(PEACH_DATA.levels[progress.level].desc)}</h2><p>한 번에 전부 외우지 말고, 한자를 단어 속에서 다시 만나고 문법 문장에서 또 만나게 하는 흐름이에요.</p></div>
        <div class="course-ring" style="--p:${pct()}"><b>${pct()}%</b><span>전체 진행</span></div>
      </section>
      <section class="course-path">
        ${courseCard(1,'字','한자 익히기',`${k.length}자 중 ${learnedKanji}자 완료`,'뜻·음독·훈독·획수와 직접 쓰기로 글자를 익혀요.','kanji',learnedKanji,k.length)}
        ${courseCard(2,'語','단어 연결',`${v.length}개 준비됨`,'방금 본 한자가 실제 단어에서 어떻게 읽히는지 연결해요.','vocab',v.filter(x=>progress.learned[itemKey('vocab',x.id)]).length,v.length)}
        ${courseCard(3,'文','문법 적용',`${g.length}개 준비됨`,'짧은 예문으로 문형을 확인하고 소리까지 같이 들어요.','grammar',g.filter(x=>progress.learned[itemKey('grammar',x.id)]).length,g.length)}
        ${courseCard(4,'✓','10문제 체크','바로 확인','뜻과 읽기를 섞어 기억을 확인해요.','quiz',0,10)}
        ${courseCard(5,'↻','SRS 복습',`${due.length}개 대기`,'잊을 때쯤 다시 보여주는 복습 큐예요.','review',Math.max(0,due.length?0:1),1)}
      </section>
      <section class="card course-tip"><b>🍑 추천 루틴</b><p>처음에는 한자 8~10자 → 관련 단어 → 문법 1~3개 → 퀴즈 → 다음 날 SRS 복습 정도면 충분해요.</p><button class="primary" data-go="learn">5분 통합 학습 시작</button></section>`;
    $$('[data-go]',app).forEach(b=>b.onclick=()=>setView(b.dataset.go));
  }
  function courseCard(n,icon,titleText,badge,desc,target,done,total){
    const p=total?clamp(Math.round(done/total*100),0,100):0;
    return `<article class="card course-card"><div class="course-index">${n}</div><div class="course-symbol">${icon}</div><div class="course-copy"><div class="course-title-row"><h3>${titleText}</h3><span>${badge}</span></div><p>${desc}</p><div class="progress"><i style="width:${p}%"></i></div></div><button class="ghost" data-go="${target}">공부하기 →</button></article>`;
  }

  function kanjiStatusText(scope){
    const s=KanjiStore.status[scope];
    if(s==='online') return '온라인 최신 데이터';
    if(s==='cached') return '브라우저 캐시';
    if(s==='stale-cache') return '오프라인 캐시';
    if(s==='fallback') return '스타터 데이터';
    return '데이터 준비';
  }
  async function renderKanji(app){
    title('한자 공부방','N5 → N1 · 상용한자 · 전체 사전');
    kanjiUi.level=kanjiUi.level || progress.level;
    const needAll=kanjiUi.scope==='all';
    const scopeKey=needAll?'all':'joyo';
    if(!KanjiStore.loaded(scopeKey)){
      app.innerHTML=loadingCard(needAll?'KANJIDIC 전체 한자 사전을 불러오는 중이에요…':'상용한자 데이터를 불러오는 중이에요…');
      await KanjiStore.load(scopeKey);
      if(view!=='kanji') return;
    }
    renderKanjiLoaded(app);
  }
  function renderKanjiLoaded(app){
    const scopeKey=kanjiUi.scope==='all'?'all':'joyo';
    let items=[...(KanjiStore.loaded(scopeKey) || KanjiStore.starter())];
    if(kanjiUi.scope==='level') items=items.filter(x=>x.level===kanjiUi.level);
    const q=kanjiUi.query.trim().toLowerCase();
    if(q) items=items.filter(x=>[x.char,x.meaning,x.meaningKo,...x.meaningsEn,...x.onList,...x.kunList].join(' ').toLowerCase().includes(q));
    if(kanjiUi.sort==='frequency') items.sort((a,b)=>(a.freq??99999)-(b.freq??99999) || a.stroke-b.stroke);
    if(kanjiUi.sort==='strokes') items.sort((a,b)=>(a.stroke??99)-(b.stroke??99) || (a.freq??99999)-(b.freq??99999));
    if(kanjiUi.sort==='grade') items.sort((a,b)=>(a.grade??99)-(b.grade??99) || (a.freq??99999)-(b.freq??99999));
    if(kanjiUi.sort==='char') items.sort((a,b)=>a.char.localeCompare(b.char,'ja'));
    const pages=Math.max(1,Math.ceil(items.length/PAGE_SIZE)); kanjiUi.page=clamp(kanjiUi.page,1,pages);
    const shown=items.slice((kanjiUi.page-1)*PAGE_SIZE,kanjiUi.page*PAGE_SIZE);
    const allCount=KanjiStore.loaded(scopeKey)?.length || shown.length;
    app.innerHTML=`
      <section class="kanji-intro card">
        <div><p class="eyebrow">KANJI LIBRARY</p><h2>${kanjiUi.scope==='level'?`${kanjiUi.level} 추천 한자`:kanjiUi.scope==='joyo'?'상용한자 전체':'KANJIDIC 전체 사전'}</h2><p>${kanjiUi.scope==='all'?'일본어 표준 문자 집합에 수록된 폭넓은 한자를 검색합니다. JLPT 학습에는 상용한자/레벨 보기를 우선 추천해요.':'일상 일본어와 JLPT 공부에 우선순위가 높은 한자를 빠르게 찾고 복습할 수 있어요.'}</p></div>
        <div class="dataset-badge"><b>${allCount.toLocaleString()}자</b><span>${kanjiStatusText(scopeKey)}</span></div>
      </section>
      <div class="scope-tabs">
        <button class="${kanjiUi.scope==='level'?'active':''}" data-scope="level">JLPT 레벨</button>
        <button class="${kanjiUi.scope==='joyo'?'active':''}" data-scope="joyo">상용 2,136자</button>
        <button class="${kanjiUi.scope==='all'?'active':''}" data-scope="all">전체 사전 13k+</button>
      </div>
      ${kanjiUi.scope==='level'?`<div class="jlpt-filter">${['N5','N4','N3','N2','N1'].map(l=>`<button class="${kanjiUi.level===l?'active':''}" data-kanji-level="${l}">${l}<small>${(KanjiStore.loaded('joyo')||[]).filter(x=>x.level===l).length}자</small></button>`).join('')}</div>`:''}
      <div class="kanji-toolbar">
        <label class="search-wide"><span>⌕</span><input id="kanjiSearch" class="field" value="${esc(kanjiUi.query)}" placeholder="한자, 읽기, 뜻으로 검색" /></label>
        <select class="field select-field" id="kanjiSort"><option value="frequency" ${kanjiUi.sort==='frequency'?'selected':''}>사용 빈도순</option><option value="strokes" ${kanjiUi.sort==='strokes'?'selected':''}>획수순</option><option value="grade" ${kanjiUi.sort==='grade'?'selected':''}>학교 학년순</option><option value="char" ${kanjiUi.sort==='char'?'selected':''}>문자순</option></select>
        <button class="primary" id="randomKanji" ${items.length?'':'disabled'}>랜덤 한자</button>
      </div>
      <div class="section-head"><div><h2>${items.length.toLocaleString()}자 찾음</h2><p>카드를 누르면 읽기·뜻·획수·빈도·메모·직접 쓰기를 볼 수 있어요.</p></div><span>${kanjiUi.page} / ${pages} 페이지</span></div>
      <section class="kanji-grid" id="kanjiGrid">${shown.map(kanjiCard).join('') || `<div class="empty">검색 결과가 없어요.</div>`}</section>
      ${pagination(kanjiUi.page,pages)}
      <p class="data-note">※ JLPT 레벨 분류는 공식 시험 고정 목록이 아니라 공개 학습 데이터의 참고 분류입니다. KANJIDIC 원 데이터의 뜻은 영어이며, 복숭아 일본어에서 직접 큐레이션한 일부 기본 한자는 한국어 뜻을 함께 표시합니다.</p>`;

    $$('[data-scope]',app).forEach(b=>b.onclick=()=>{kanjiUi.scope=b.dataset.scope;kanjiUi.page=1;renderKanji(app);});
    $$('[data-kanji-level]',app).forEach(b=>b.onclick=()=>{kanjiUi.level=b.dataset.kanjiLevel;progress.level=b.dataset.kanjiLevel;save();renderLevelButtons();kanjiUi.page=1;renderKanjiLoaded(app);});
    $('#kanjiSearch').oninput=e=>{kanjiUi.query=e.target.value;kanjiUi.page=1;renderKanjiLoaded(app);setTimeout(()=>$('#kanjiSearch')?.focus(),0);};
    $('#kanjiSort').onchange=e=>{kanjiUi.sort=e.target.value;kanjiUi.page=1;renderKanjiLoaded(app);};
    $('#randomKanji').onclick=()=>openKanji(items[Math.floor(Math.random()*items.length)]?.id,items);
    $$('.kanji-card',app).forEach(c=>c.onclick=()=>openKanji(c.dataset.id,KanjiStore.loaded(scopeKey)||[]));
    $$('[data-page]',app).forEach(b=>b.onclick=()=>{kanjiUi.page=Number(b.dataset.page);renderKanjiLoaded(app);window.scrollTo({top:240,behavior:'smooth'});});
  }
  function kanjiCard(x){
    const known=progress.learned[itemKey('kanji',x.id)], fav=progress.favorites[itemKey('kanji',x.id)];
    return `<article class="card kanji-card ${known?'learned-card':''}" data-id="${x.id}"><div class="kanji-card-top"><span class="mini-level">${x.level||'辞'}</span><span>${fav?'★':''}</span></div><div class="char">${x.char}</div><h3>${esc(x.meaningKo || x.meaningsEn[0] || x.meaning)}</h3><p>${esc(x.on || '—')} · ${esc(x.kun || '—')}</p><div class="kanji-meta"><span>${x.stroke??'?'}획</span>${x.freq?`<span>빈도 #${x.freq}</span>`:''}</div><i class="known-dot ${known?'learned':''}"></i></article>`;
  }
  function pagination(page,pages){
    if(pages<=1) return '';
    const nums=new Set([1,pages,page-2,page-1,page,page+1,page+2].filter(n=>n>=1&&n<=pages));
    return `<nav class="pagination"><button data-page="${Math.max(1,page-1)}" ${page===1?'disabled':''}>←</button>${[...nums].sort((a,b)=>a-b).map((n,i,arr)=>`${i&&n-arr[i-1]>1?'<span>…</span>':''}<button class="${n===page?'active':''}" data-page="${n}">${n}</button>`).join('')}<button data-page="${Math.min(pages,page+1)}" ${page===pages?'disabled':''}>→</button></nav>`;
  }
  function findKanjiById(id, pool=[]){ return pool.find(x=>x.id===id) || KanjiStore.loaded('joyo')?.find(x=>x.id===id) || KanjiStore.loaded('all')?.find(x=>x.id===id) || KanjiStore.starter().find(x=>x.id===id); }
  function openKanji(id,pool=[]){
    const x=findKanjiById(id,pool); if(!x) return;
    const dlg=$('#detailDialog'), key=itemKey('kanji',x.id), note=progress.notes[key]||'';
    const meanings=x.meaningKo?`<div class="info-line"><small>한국어 뜻</small><b>${esc(x.meaningKo)}</b></div>`:'';
    const english=x.meaningsEn?.length?`<div class="info-line"><small>KANJIDIC 뜻</small><span>${esc(x.meaningsEn.slice(0,8).join(' · '))}</span></div>`:'';
    dlg.innerHTML=`<div class="dialog-inner">
      <div class="dialog-head"><div><p class="eyebrow">${x.level||'KANJIDIC'} · ${x.stroke??'?'}획 ${x.grade?`· 일본 학교 ${x.grade===8?'중학교':`${x.grade}학년`}`:''}</p><h2 style="margin:0">${esc(x.meaningKo || x.meaningsEn?.[0] || '한자 상세')}</h2></div><button class="close-btn">✕</button></div>
      <div class="detail-kanji"><div class="big-char">${x.char}</div><div class="info-stack">${meanings}${english}<div class="info-line"><small>음독</small><b class="jp">${esc(x.on||'—')}</b></div><div class="info-line"><small>훈독</small><b class="jp">${esc(x.kun||'—')}</b></div>${x.freq?`<div class="info-line"><small>사용 빈도</small><span>상위 #${x.freq}</span></div>`:''}</div></div>
      ${x.examples?.length?`<div class="memory-box"><b>📚 예시 단어</b>${x.examples.map(e=>`<div><b class="jp">${esc(e[0])}</b> <span class="reading">${esc(e[1])}</span> · ${esc(e[2])}</div>`).join('')}</div>`:''}
      ${x.mnemonic?`<div class="memory-box"><b>💡 암기 연결</b><div>${esc(x.mnemonic)}</div></div>`:''}
      <label class="note-box"><b>✎ 내 암기 메모</b><textarea id="kanjiNote" class="field" rows="3" placeholder="내가 기억하기 쉬운 연결을 적어두세요.">${esc(note)}</textarea></label>
      <div class="detail-actions"><button class="primary" id="markLearned">${progress.learned[key]?'✓ 학습 완료':'학습 완료로 표시'}</button><button class="ghost" id="favoriteKanji">${progress.favorites[key]?'★ 즐겨찾기':'☆ 즐겨찾기'}</button><button class="ghost" id="speakKanji">🔊 읽기</button><button class="ghost" id="loadWords">語 관련 단어</button><button class="ghost" id="toggleWrite">✍ 직접 쓰기</button></div>
      <div id="relatedWords"></div>
      <div class="write-box" id="writeBox" hidden><canvas class="write-canvas" id="writeCanvas"></canvas><div class="detail-actions"><button class="ghost small" id="clearCanvas">지우기</button><button class="ghost small" id="showGuide">가이드 글자</button></div></div>
      <p class="data-note">한자 사전 정보: KANJIDIC/EDRDG. JLPT 레벨은 비공식 학습 분류.</p>
    </div>`;
    $('.close-btn',dlg).onclick=()=>dlg.close();
    $('#speakKanji',dlg).onclick=()=>speak(x.onList?.[0] || x.kunList?.[0] || x.char);
    $('#markLearned',dlg).onclick=()=>{learn('kanji',x.id);$('#markLearned',dlg).textContent='✓ 학습 완료';};
    $('#favoriteKanji',dlg).onclick=()=>{progress.favorites[key]=!progress.favorites[key];save();$('#favoriteKanji',dlg).textContent=progress.favorites[key]?'★ 즐겨찾기':'☆ 즐겨찾기';};
    $('#kanjiNote',dlg).oninput=e=>{progress.notes[key]=e.target.value;save();};
    $('#loadWords',dlg).onclick=()=>loadRelatedWords(x.char,$('#relatedWords',dlg));
    $('#toggleWrite',dlg).onclick=()=>{const box=$('#writeBox',dlg);box.hidden=!box.hidden;if(!box.hidden)setupCanvas($('#writeCanvas',dlg),x.char);};
    dlg.showModal();
  }

  async function loadRelatedWords(char, target){
    if(!target) return;
    target.innerHTML='<div class="related-loading">관련 단어를 불러오는 중…</div>';
    try{
      let rows=wordCache.get(char);
      if(!rows){
        const res=await fetch(`https://kanjiapi.dev/v1/words/${encodeURIComponent(char)}`);
        if(!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw=await res.json();
        rows=(raw||[]).map(entry=>{
          const variants=entry.variants||[];
          const primary=variants.find(v=>v.priorities?.length)||variants[0];
          const gloss=(entry.meanings||[]).flatMap(m=>m.glosses||[])[0]||'';
          return primary?{word:primary.written,reading:primary.pronounced,meaning:gloss,priority:(primary.priorities||[]).length}:null;
        }).filter(Boolean).sort((a,b)=>b.priority-a.priority).filter((x,i,a)=>a.findIndex(y=>y.word===x.word&&y.reading===x.reading)===i).slice(0,8);
        wordCache.set(char,rows);
      }
      target.innerHTML=rows.length?`<div class="related-words"><div class="related-head"><b>語 ${char} 관련 단어</b><small>JMdict via kanjiapi.dev</small></div>${rows.map(r=>`<button class="related-word" data-say-related="${esc(r.word)}"><span><b class="jp">${esc(r.word)}</b><em class="jp">${esc(r.reading)}</em></span><small>${esc(r.meaning)}</small><i>🔊</i></button>`).join('')}</div>`:'<div class="related-loading">관련 단어를 찾지 못했어요.</div>';
      $$('[data-say-related]',target).forEach(b=>b.onclick=()=>speak(b.dataset.sayRelated));
    }catch(err){
      target.innerHTML='<div class="related-loading">관련 단어를 불러오지 못했어요. 인터넷 연결 후 다시 시도해 주세요.</div>';
    }
  }

  function setupCanvas(canvas,char){
    const ratio=Math.max(1,window.devicePixelRatio||1), rect=canvas.getBoundingClientRect();
    canvas.width=Math.max(300,rect.width)*ratio; canvas.height=300*ratio;
    const ctx=canvas.getContext('2d'); ctx.scale(ratio,ratio); ctx.lineCap='round'; ctx.lineJoin='round'; ctx.lineWidth=7;
    let drawing=false, guide=false;
    const pos=e=>{const r=canvas.getBoundingClientRect(),p=e.touches?.[0]||e;return{x:p.clientX-r.left,y:p.clientY-r.top}};
    const start=e=>{drawing=true;const p=pos(e);ctx.beginPath();ctx.moveTo(p.x,p.y);e.preventDefault();};
    const move=e=>{if(!drawing)return;const p=pos(e);ctx.lineTo(p.x,p.y);ctx.stroke();e.preventDefault();};
    const end=()=>drawing=false;
    canvas.onpointerdown=start; canvas.onpointermove=move; canvas.onpointerup=end; canvas.onpointerleave=end;
    $('#clearCanvas').onclick=()=>{ctx.clearRect(0,0,canvas.width/ratio,canvas.height/ratio);};
    $('#showGuide').onclick=()=>{guide=!guide;ctx.clearRect(0,0,canvas.width/ratio,canvas.height/ratio);if(guide){ctx.save();ctx.globalAlpha=.12;ctx.font='220px serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(char,(canvas.width/ratio)/2,150);ctx.restore();}};
  }

  function renderVocab(app){
    title(`${progress.level} 단어`,'어휘 학습'); const items=PEACH_DATA.vocab.filter(x=>x.level===progress.level);
    app.innerHTML=`<div class="section-head"><div><h2>자주 만나는 단어</h2><p>읽기 → 뜻 → 예문 → 소리 순으로 연결해요. v2에서는 구조를 먼저 다듬고, 단어 데이터는 다음 확장 때 대량 추가할 수 있어요.</p></div><span>${items.length}개</span></div><section class="list">${items.map(x=>`<article class="card row-card" data-id="${x.id}"><div class="term jp">${x.word}</div><div class="reading jp">${x.reading}</div><div class="meaning">${x.meaning}</div><span class="tag">${x.level}</span></article>`).join('')}</section>`;
    $$('.row-card',app).forEach(c=>c.onclick=()=>openVocab(c.dataset.id));
  }
  function openVocab(id){
    const x=PEACH_DATA.vocab.find(v=>v.id===id); if(!x)return; const dlg=$('#detailDialog');
    dlg.innerHTML=`<div class="dialog-inner"><div class="dialog-head"><div><p class="eyebrow">${x.level} VOCAB</p><h2 class="jp" style="font-size:34px;margin:0">${x.word}</h2><div class="reading jp">${x.reading}</div></div><button class="close-btn">✕</button></div><h3>${x.meaning}</h3><div class="example"><div class="jp">${x.example}</div><small>${x.exampleKo}</small></div><div class="detail-actions"><button class="primary" id="markLearned">${progress.learned[itemKey('vocab',x.id)]?'✓ 학습 완료':'학습 완료로 표시'}</button><button class="ghost" id="speakWord">🔊 발음 듣기</button></div></div>`;
    $('.close-btn',dlg).onclick=()=>dlg.close(); $('#speakWord',dlg).onclick=()=>speak(x.word); $('#markLearned',dlg).onclick=()=>{learn('vocab',x.id);$('#markLearned',dlg).textContent='✓ 학습 완료';}; dlg.showModal();
  }

  function renderGrammar(app){
    title(`${progress.level} 문법`,'문법 학습'); const items=PEACH_DATA.grammar.filter(x=>x.level===progress.level);
    app.innerHTML=`<div class="section-head"><div><h2>문법 포인트</h2><p>의미 → 쓰임 → 예문 순으로 짧게 확인해요.</p></div><span>${items.length}개</span></div><section class="list">${items.map(x=>`<article class="card grammar-card"><div class="grammar-top"><div><span class="tag">${x.level}</span><h3 class="jp">${x.pattern}</h3><div class="meaning">${x.meaning}</div></div><button class="ghost small" data-learn-grammar="${x.id}">${progress.learned[itemKey('grammar',x.id)]?'✓ 완료':'완료 표시'}</button></div><p>${x.note}</p><div class="example"><div class="jp">${x.example}</div><small>${x.exampleKo}</small></div><div class="detail-actions"><button class="ghost small" data-speak="${esc(x.example)}">🔊 예문 듣기</button></div></article>`).join('')}</section>`;
    $$('[data-learn-grammar]',app).forEach(b=>b.onclick=()=>{learn('grammar',b.dataset.learnGrammar);renderGrammar(app);});
    $$('[data-speak]',app).forEach(b=>b.onclick=()=>speak(b.dataset.speak));
  }

  function renderKana(app){
    title('가나 익히기','Hiragana · Katakana'); const items=PEACH_DATA[kanaMode];
    app.innerHTML=`<div class="scope-tabs kana-tabs"><button class="${kanaMode==='hiragana'?'active':''}" data-kana="hiragana">히라가나</button><button class="${kanaMode==='katakana'?'active':''}" data-kana="katakana">가타카나</button></div><div class="section-head"><div><h2>${kanaMode==='hiragana'?'ひらがな':'カタカナ'} 46자</h2><p>문자를 누르면 발음을 들을 수 있어요.</p></div></div><section class="kana-grid">${items.map(([c,r])=>`<button class="card kana-card" data-say-kana="${c}"><b class="jp">${c}</b><span>${r}</span></button>`).join('')}</section>`;
    $$('[data-kana]',app).forEach(b=>b.onclick=()=>{kanaMode=b.dataset.kana;renderKana(app);});
    $$('[data-say-kana]',app).forEach(b=>b.onclick=()=>speak(b.dataset.sayKana));
  }

  function learn(type,id){ progress.learned[itemKey(type,id)]=true; markStudyDate(); save(); }
  async function renderLearn(app){
    title(`${progress.level} 5분 학습`,'짧게, 자주');
    if(!KanjiStore.loaded('joyo')){app.innerHTML=loadingCard();await KanjiStore.load('joyo');if(view!=='learn')return;}
    if(!activeSession){
      const due=shuffle(dueItems()).slice(0,4);
      const unseen=shuffle(allStudyItems().filter(x=>!progress.learned[itemKey(x.type,x.id)])).slice(0,Math.max(0,8-due.length));
      const picked=[...due,...unseen];
      activeSession={items:picked.length?picked:shuffle(allStudyItems()).slice(0,8),index:0,done:0};
    }
    if(activeSession.index>=activeSession.items.length){
      finishSession('5분 학습',activeSession.done);
      app.innerHTML=`<div class="session-wrap"><article class="card session-card" style="text-align:center"><div style="font-size:54px">🍑</div><h2>오늘 학습 완료!</h2><p>${activeSession.items.length}개를 훑었어요. 완벽하게 외우는 것보다 다시 만나는 게 더 중요해요.</p><div class="hero-actions" style="justify-content:center"><button class="primary" data-again>한 번 더</button><button class="ghost" data-home>오늘로 돌아가기</button></div></article></div>`;
      $('[data-again]').onclick=()=>{activeSession=null;render()}; $('[data-home]').onclick=()=>setView('home'); return;
    }
    renderStudyPrompt(app,activeSession.items[activeSession.index],activeSession.index,activeSession.items.length);
  }
  function renderStudyPrompt(app,item,i,total){
    let body='';
    if(item.type==='kanji') body=`<p class="prompt-type">KANJI · 먼저 뜻이나 읽기를 떠올려보세요</p><div class="prompt-kanji">${item.char}</div><div class="feedback"><b>${esc(item.meaningKo || item.meaningsEn?.[0] || item.meaning)}</b><div class="jp">음독 ${esc(item.on||'—')} · 훈독 ${esc(item.kun||'—')}</div>${item.meaningsEn?.length&&!item.meaningKo?`<small>영문 뜻: ${esc(item.meaningsEn.slice(0,4).join(' · '))}</small>`:''}</div>`;
    if(item.type==='vocab') body=`<p class="prompt-type">VOCAB · 읽기와 뜻을 소리 내 보세요</p><div class="prompt-word jp">${item.word}</div><div class="feedback"><b class="jp">${item.reading}</b> · ${item.meaning}<div class="example"><div class="jp">${item.example}</div><small>${item.exampleKo}</small></div></div>`;
    if(item.type==='grammar') body=`<p class="prompt-type">GRAMMAR · 의미를 먼저 떠올려보세요</p><div class="prompt-word jp">${item.pattern}</div><div class="feedback"><b>${item.meaning}</b><p>${item.note}</p><div class="example"><div class="jp">${item.example}</div><small>${item.exampleKo}</small></div></div>`;
    app.innerHTML=`<div class="session-wrap"><div class="session-head"><b>${i+1} / ${total}</b><span>${progress.level}</span></div><div class="session-progress"><i style="width:${(i/total)*100}%"></i></div><article class="card session-card">${body}<div class="rating-row"><button data-rate="0"><b>다시</b><small>10분 후</small></button><button data-rate="1"><b>어려움</b><small>1일 후</small></button><button data-rate="2"><b>좋음</b><small>며칠 뒤</small></button><button data-rate="3"><b>쉬움</b><small>더 길게</small></button></div>${item.type!=='grammar'?`<div class="detail-actions"><button class="ghost small" data-say>🔊 소리 듣기</button></div>`:''}</article></div>`;
    $$('[data-rate]').forEach(b=>b.onclick=()=>rateItem(item,+b.dataset.rate,()=>{activeSession.done++;activeSession.index++;render()}));
    const say=$('[data-say]'); if(say) say.onclick=()=>speak(item.type==='kanji'?(item.onList?.[0]||item.kunList?.[0]||item.char):item.word);
  }
  function rateItem(item,rating,next){
    const key=itemKey(item.type,item.id); let rec=progress.reviews[key]||{box:0,due:Date.now(),attempts:0}; rec.attempts++;
    if(rating===0){rec.box=0;rec.due=Date.now()+10*60*1000;}
    if(rating===1){rec.box=Math.max(0,rec.box-1);rec.due=addDays(1);}
    if(rating===2){rec.box=Math.min(5,rec.box+1);rec.due=addDays([1,3,7,14,30,60][rec.box]||30);}
    if(rating===3){rec.box=Math.min(5,rec.box+2);rec.due=addDays([3,7,14,30,60,90][rec.box]||60);}
    progress.reviews[key]=rec; progress.learned[key]=true; markStudyDate(); save(); next();
  }
  function finishSession(mode,count){
    const stamp=new Date().toISOString(); progress.sessions.push({stamp,mode,level:progress.level,count}); progress.sessions=progress.sessions.slice(-100); markStudyDate(); save();
  }

  async function renderReview(app){
    title('오늘의 복습','Spaced repetition');
    if(!KanjiStore.loaded('joyo')){app.innerHTML=loadingCard();await KanjiStore.load('joyo');if(view!=='review')return;}
    const due=dueItems();
    if(!due.length){app.innerHTML=`<div class="empty"><div style="font-size:48px">🌱</div><h2>밀린 복습이 없어요</h2><p>새 항목을 공부하면 기억 정도에 맞춰 다음 복습이 자동으로 잡혀요.</p><button class="primary" data-go-learn>새 항목 학습하기</button></div>`;$('[data-go-learn]').onclick=()=>setView('learn');return;}
    app.innerHTML=`<div class="section-head"><div><h2>${due.length}개가 다시 만날 시간이에요</h2><p>잊기 직전에 짧게 확인해서 기억을 이어갑니다.</p></div><button class="primary" id="startReview">복습 시작</button></div><section class="list">${due.map(x=>`<article class="card row-card"><div class="term jp">${x.char||x.word||x.pattern}</div><div class="reading">${x.type.toUpperCase()}</div><div class="meaning">${esc(x.meaningKo||x.meaning||x.meaningsEn?.[0]||'')}</div><span class="tag">DUE</span></article>`).join('')}</section>`;
    $('#startReview').onclick=()=>{activeSession={items:shuffle(due),index:0,done:0};view='learn';render();};
  }

  async function renderQuiz(app){
    title(`${progress.level} 퀴즈`,'10문제로 확인');
    if(!KanjiStore.loaded('joyo')){app.innerHTML=loadingCard();await KanjiStore.load('joyo');if(view!=='quiz')return;}
    if(!quizSession){
      const kanji=currentKanji().filter(x=>x.meaningKo || x.meaningsEn?.length).map(x=>({type:'kanji',...x}));
      const vocab=PEACH_DATA.vocab.filter(x=>x.level===progress.level).map(x=>({type:'vocab',...x}));
      const source=[...shuffle(kanji).slice(0,Math.max(6,10-vocab.length)),...vocab];
      quizSession={items:shuffle(source).slice(0,Math.min(10,source.length)),index:0,score:0,answered:false};
    }
    if(quizSession.index>=quizSession.items.length){
      finishSession('퀴즈',quizSession.items.length);
      app.innerHTML=`<div class="session-wrap"><article class="card session-card" style="text-align:center"><div style="font-size:52px">${quizSession.score>=quizSession.items.length*.8?'🎉':'🍑'}</div><h2>${quizSession.score} / ${quizSession.items.length}</h2><p>${Math.round(quizSession.score/quizSession.items.length*100)}% 정답. 틀린 건 다음 SRS 복습 후보로 생각하면 돼요.</p><div class="hero-actions" style="justify-content:center"><button class="primary" data-retry>다시 풀기</button><button class="ghost" data-home>오늘로</button></div></article></div>`;
      $('[data-retry]').onclick=()=>{quizSession=null;render()}; $('[data-home]').onclick=()=>setView('home'); return;
    }
    renderQuestion(app,quizSession.items[quizSession.index]);
  }
  function renderQuestion(app,q){
    const isKanji=q.type==='kanji';
    const pool=isKanji?currentKanji().filter(x=>x.meaningKo || x.meaningsEn?.length):PEACH_DATA.vocab.filter(x=>x.level===progress.level);
    const correct=isKanji?(q.meaningKo || q.meaningsEn[0]):q.meaning;
    const wrongs=shuffle(pool.filter(x=>x.id!==q.id).map(x=>isKanji?(x.meaningKo || x.meaningsEn?.[0]):x.meaning).filter(Boolean).filter(x=>x!==correct)).slice(0,3);
    const options=shuffle([correct,...wrongs]);
    app.innerHTML=`<div class="session-wrap"><div class="session-head"><b>${quizSession.index+1} / ${quizSession.items.length}</b><span>점수 ${quizSession.score}</span></div><div class="session-progress"><i style="width:${(quizSession.index/quizSession.items.length)*100}%"></i></div><article class="card session-card"><p class="prompt-type">${isKanji?'이 한자의 뜻은?':'이 단어의 뜻은?'}</p><div class="${isKanji?'prompt-kanji':'prompt-word jp'}">${q.char||q.word}</div>${isKanji&&!q.meaningKo?'<p class="tiny" style="text-align:center">KANJIDIC 영문 뜻으로 출제됩니다.</p>':''}<div class="answer-grid">${options.map(o=>`<button class="answer" data-answer="${esc(o)}">${esc(o)}</button>`).join('')}</div><div id="quizFeedback"></div></article></div>`;
    $$('.answer').forEach(b=>b.onclick=()=>{
      if(quizSession.answered)return; quizSession.answered=true; const ok=b.dataset.answer===correct;
      if(ok){quizSession.score++;b.classList.add('correct')}else{b.classList.add('wrong');$$('.answer').find(x=>x.dataset.answer===correct)?.classList.add('correct')}
      $('#quizFeedback').innerHTML=`<div class="feedback"><b>${ok?'정답! 🌸':'조금 아쉬워요'}</b><div>정답: ${esc(correct)}</div><button class="primary small" id="nextQuestion" style="margin-top:10px">다음 문제 →</button></div>`;
      learn(q.type,q.id); $('#nextQuestion').onclick=()=>{quizSession.index++;quizSession.answered=false;render()};
    });
  }

  async function openSearch(){
    const dlg=$('#searchDialog');
    dlg.innerHTML=`<div class="search-head"><input class="field" id="globalSearch" placeholder="예: 日, にち, 학교, 〜ながら" autofocus/><button class="close-btn">✕</button></div><div class="search-results" id="searchResults"><div class="empty">한자·단어·문법을 한 번에 검색해요.</div></div>`;
    $('.close-btn',dlg).onclick=()=>dlg.close(); dlg.showModal();
    const input=$('#globalSearch',dlg); setTimeout(()=>input.focus(),30);
    if(!KanjiStore.loaded('joyo')) KanjiStore.load('joyo');
    input.oninput=()=>{
      const q=input.value.trim().toLowerCase(); if(!q){$('#searchResults',dlg).innerHTML='<div class="empty">검색어를 입력해 주세요.</div>';return;}
      const k=(KanjiStore.loaded('joyo')||KanjiStore.starter()).map(x=>({kind:'한자',label:x.char,sub:`${x.meaningKo||x.meaningsEn?.[0]||''} · ${x.on} ${x.kun}`,id:x.id,type:'kanji'}));
      const results=[...k,...PEACH_DATA.vocab.map(x=>({kind:'단어',label:x.word,sub:`${x.reading} · ${x.meaning}`,id:x.id,type:'vocab'})),...PEACH_DATA.grammar.map(x=>({kind:'문법',label:x.pattern,sub:x.meaning,id:x.id,type:'grammar'}))].filter(x=>`${x.label} ${x.sub}`.toLowerCase().includes(q)).slice(0,40);
      $('#searchResults',dlg).innerHTML=results.map(x=>`<div class="search-result" data-type="${x.type}" data-id="${x.id}"><b class="jp">${esc(x.label)}</b><small>${x.kind} · ${esc(x.sub)}</small></div>`).join('')||'<div class="empty">검색 결과가 없어요.</div>';
      $$('.search-result',dlg).forEach(r=>r.onclick=()=>{dlg.close();if(r.dataset.type==='kanji')openKanji(r.dataset.id,KanjiStore.loaded('joyo')||[]);else if(r.dataset.type==='vocab')openVocab(r.dataset.id);else{const g=PEACH_DATA.grammar.find(x=>x.id===r.dataset.id);setLevel(g.level);setView('grammar');}});
    };
  }

  function renderSources(app){
    title('데이터 출처','Sources & licence');
    app.innerHTML=`<section class="card sources-card"><p class="eyebrow">KANJI DATA</p><h2>어디서 가져온 데이터인가요?</h2><p>복숭아 일본어 v2의 대량 한자 사전은 EDRDG의 KANJIDIC 계열 데이터를 JSON으로 변환한 공개 데이터셋을 브라우저에서 불러옵니다. 앱에서는 WaniKani 파생 필드는 사용하지 않고, 글자·획수·학교 학년·빈도·일본어 읽기·KANJIDIC 뜻 같은 핵심 필드만 사용합니다.</p><div class="source-list"><div><b>EDRDG · KANJIDIC2</b><span>한자 읽기·뜻·획수·빈도 등의 원 데이터</span><code>CC BY-SA 4.0</code></div><div><b>davidluzgouveia/kanji-data</b><span>KANJIDIC 기반 JSON 변환 및 JLPT 참고 분류</span><code>GitHub 공개 데이터</code></div><div><b>JLPT 공식 안내</b><span>2010년 이후 공식 고정 어휘·한자 목록은 공개하지 않음</span><code>레벨은 참고용</code></div></div><p class="data-note">상세 저작권·출처 문구는 함께 제공되는 DATA-LICENSE.md를 확인하세요. 원 데이터의 한국어 번역이 공식 제공되는 것은 아니므로, v2에서 한국어 뜻은 직접 큐레이션된 기본 한자에 우선 표시하고 나머지는 KANJIDIC 영문 뜻을 명확히 구분해 보여줍니다.</p></section>`;
  }

  function openMenu(){ $('#sidebar').classList.add('open'); $('#overlay').classList.add('show'); }
  function closeMenu(){ $('#sidebar').classList.remove('open'); $('#overlay').classList.remove('show'); }
  function applyTheme(){ document.body.classList.toggle('dark',progress.theme==='dark'); $('#themeToggle').textContent=progress.theme==='dark'?'☀️ 라이트모드':'🌙 다크모드'; }
  function bindStatic(){
    $$('.nav-item,.bottom-nav button').forEach(b=>b.onclick=()=>setView(b.dataset.view));
    $$('[data-go]',document).forEach(b=>{ if(b.closest('#app'))return; b.onclick=e=>{e.preventDefault();setView(b.dataset.go);}; });
    $('#menuBtn').onclick=openMenu; $('#overlay').onclick=closeMenu; $('#globalSearchBtn').onclick=openSearch;
    $('#themeToggle').onclick=()=>{progress.theme=progress.theme==='dark'?'light':'dark';save();applyTheme();};
    document.addEventListener('keydown',e=>{if(e.key==='/'&&!['INPUT','TEXTAREA'].includes(document.activeElement.tagName)){e.preventDefault();openSearch();}if(e.key==='Escape')closeMenu();});
  }
  async function init(){
    renderLevelButtons(); bindStatic(); applyTheme(); render();
    await KanjiStore.load('joyo');
    if(['home','course','review','quiz'].includes(view)) render();
  }
  init();
})();

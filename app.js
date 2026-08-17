(() => {
  'use strict';

  const $ = (s, el=document) => el.querySelector(s);
  const $$ = (s, el=document) => [...el.querySelectorAll(s)];
  const storeKey = 'peachJapaneseV9';
  const legacyStoreKeys = ['peachJapaneseV8','peachJapaneseV7','peachJapaneseV6','peachJapaneseV2','peachJapaneseV1'];
  const CACHE_TTL = 1000 * 60 * 60 * 24 * 30;
  const PAGE_SIZE = 80;
  const FETCH_TIMEOUT = 12000;
  let renderFailureCount = 0;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const localDateKey = (d=new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const today = () => localDateKey();
  const addDays = n => { const d=new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate()+n); return d.getTime(); };
  const shuffle = arr => [...arr].sort(() => Math.random() - .5);
  const clamp = (n,min,max) => Math.max(min,Math.min(max,n));

  const defaultProgress = {
    level:'N5', learned:{}, reviews:{}, sessions:[], streakDates:[], theme:'light',
    notes:{}, favorites:{}, dailyGoal:10, dailyHistory:{}, mistakes:{},
    quizStats:{correct:0,total:0}, customVocab:{}, lastBackupAt:null
  };

  let progress = loadProgress();
  let view = 'home';
  let kanaMode = 'hiragana';
  let activeSession = null;
  let quizSession = null;
  let quizMode = 'mixed';
  let installPrompt = null;
  let kanjiUi = { scope:'level', level:null, query:'', sort:'frequency', page:1 };
  const wordCache = new Map();

  const curatedByChar = new Map((PEACH_DATA.kanji || []).map(x => [x.char, x]));

  function safeParseStorage(key){
    const raw=localStorage.getItem(key);
    if(!raw) return null;
    try { return JSON.parse(raw); }
    catch(err){
      console.warn(`[Peach Japanese] 손상된 저장 데이터를 복구합니다: ${key}`,err);
      try {
        localStorage.setItem(`${key}-corrupt-${Date.now()}`, raw.slice(0,250000));
        localStorage.removeItem(key);
      } catch {}
      return null;
    }
  }
  function isPlainObject(v){ return !!v && typeof v==='object' && !Array.isArray(v); }
  function loadProgress(){
    try {
      const current=safeParseStorage(storeKey);
      if(current) return normalizeProgress(current);
      for(const key of legacyStoreKeys){
        const old=safeParseStorage(key);
        if(old){
          const migrated=normalizeProgress(old);
          localStorage.setItem(storeKey,JSON.stringify(migrated));
          return migrated;
        }
      }
    } catch(err){ console.warn('[Peach Japanese] 학습 기록 로드 실패',err); }
    return normalizeProgress({});
  }
  function normalizeProgress(raw={}){
    if(!isPlainObject(raw)) raw={};
    const out={...defaultProgress,...raw};
    if(!PEACH_DATA?.levels?.[out.level]) out.level='N5';
    out.learned=isPlainObject(out.learned)?out.learned:{};
    out.reviews=isPlainObject(out.reviews)?out.reviews:{};
    out.notes=isPlainObject(out.notes)?out.notes:{};
    out.favorites=isPlainObject(out.favorites)?out.favorites:{};
    out.dailyHistory=isPlainObject(out.dailyHistory)?out.dailyHistory:{};
    out.mistakes=isPlainObject(out.mistakes)?out.mistakes:{};
    out.quizStats={...defaultProgress.quizStats,...(isPlainObject(out.quizStats)?out.quizStats:{})};
    out.quizStats.correct=Math.max(0,Number(out.quizStats.correct)||0);
    out.quizStats.total=Math.max(out.quizStats.correct,Number(out.quizStats.total)||0);
    out.customVocab=isPlainObject(out.customVocab)?out.customVocab:{};
    out.sessions=Array.isArray(out.sessions)?out.sessions.filter(x=>isPlainObject(x)).slice(-150):[];
    out.streakDates=Array.isArray(out.streakDates)?[...new Set(out.streakDates.filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(String(x))))].slice(-180):[];
    out.dailyGoal=[5,10,15,20,30,50].includes(Number(out.dailyGoal))?Number(out.dailyGoal):10;
    return out;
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

  const JLPT_LEVELS = ['N5','N4','N3','N2','N1'];
  const JLPT_TARGETS = PEACH_DATA.jlptKanjiDistribution || {N5:103,N4:181,N3:324,N2:415,N1:1113};
  const JLPT_TARGET_TOTAL = Object.values(JLPT_TARGETS).reduce((a,b)=>a+b,0);

  const KanjiStore = {
    datasets:{}, status:{}, audit:null,
    normalize(char, raw={}){
      const local=curatedByChar.get(char);
      const explicitStudyLevel = /^N[1-5]$/.test(String(raw.study_level || '')) ? String(raw.study_level) : null;
      const rawJlptNum = raw.jlpt_new ?? (explicitStudyLevel ? Number(explicitStudyLevel.slice(1)) : (local?.level ? Number(local.level.slice(1)) : null));
      return {
        id: local?.id || `kd-${char.codePointAt(0).toString(16)}`,
        char,
        level: explicitStudyLevel || (rawJlptNum ? `N${rawJlptNum}` : (local?.level || null)),
        sourceLevel: explicitStudyLevel || (rawJlptNum ? `N${rawJlptNum}` : (local?.level || null)),
        sourceStudyLevel: explicitStudyLevel,
        sourceStudyOrder: Number(raw.study_order) || null,
        meaning: local?.meaning || raw.meaning_ko || (raw.meanings || []).slice(0,4).join(' · ') || '뜻 정보 없음',
        meaningKo: local?.meaning || raw.meaning_ko || '',
        meaningsEn: raw.meanings || [],
        on: (raw.readings_on || []).join('・') || local?.on || '',
        kun: (raw.readings_kun || []).join('・') || local?.kun || '',
        onList: raw.readings_on || (local?.on ? local.on.split('・') : []),
        kunList: raw.readings_kun || (local?.kun ? local.kun.split('・') : []),
        stroke: raw.strokes ?? local?.stroke ?? null,
        grade: raw.grade ?? null,
        freq: raw.freq ?? null,
        sourceNo: Number(raw.source_no) || null,
        mnemonic: local?.mnemonic || '',
        examples: local?.examples || [],
        source: raw.meaning_ko ? 'integrated-local' : 'KANJIDIC',
        type:'kanji'
      };
    },
    starter(){ return (PEACH_DATA.kanji || []).map(x=>this.normalize(x.char,{})); },
    validateRaw(raw,scope){
      if(!isPlainObject(raw)) return false;
      const size=Object.keys(raw).length;
      if(scope==='joyo') return size===JLPT_TARGET_TOTAL;
      return size>JLPT_TARGET_TOTAL;
    },
    async load(scope='joyo', force=false){
      if(this.datasets[scope] && !force) return this.datasets[scope];
      const config=PEACH_DATA.kanjiSources?.[scope];
      if(!config) return this.starter();
      const cacheKey=config.cacheKey || scope;
      this.status[scope]='loading';
      this.lastError=null;
      const cached=await cacheGet(cacheKey);
      const cacheValid=cached?.data && this.validateRaw(cached.data,scope);
      if(cacheValid && !force && Date.now()-Number(cached.savedAt||0) < CACHE_TTL){
        this.datasets[scope]=this.convert(cached.data,scope);
        this.status[scope]='cached';
        return this.datasets[scope];
      }
      const controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),FETCH_TIMEOUT);
      try {
        const res=await fetch(config.url,{cache:'no-store',signal:controller.signal});
        if(!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw=await res.json();
        if(!this.validateRaw(raw,scope)) throw new Error(`${scope} 데이터 개수/형식 검증 실패 (${Object.keys(raw||{}).length})`);
        this.datasets[scope]=this.convert(raw,scope);
        this.status[scope]=config.bundled?'bundled':'online';
        cacheSet(cacheKey,{savedAt:Date.now(),data:raw});
        return this.datasets[scope];
      } catch(err){
        this.lastError=err?.name==='AbortError'?'데이터 서버 응답 시간이 초과됐어요.':String(err?.message||err);
        if(cacheValid){
          this.datasets[scope]=this.convert(cached.data,scope);
          this.status[scope]='stale-cache';
          return this.datasets[scope];
        }
        this.status[scope]='fallback';
        console.warn('Kanji data load failed:',err);
        this.datasets[scope]=this.starter();
        return this.datasets[scope];
      } finally { clearTimeout(timer); }
    },
    convert(raw,scope='all'){
      const items=Object.entries(raw || {}).map(([char,data])=>this.normalize(char,data));
      return scope==='joyo' ? this.assignStudyLevels(items) : items;
    },
    assignStudyLevels(items){
      // 번들된 통합 JSON에 1~2,136 학습 순서가 있으면 그 분류를 우선 사용한다.
      // 그렇지 않은 KANJIDIC 계열 데이터는 기존처럼 JLPT 힌트·학년·빈도·획수로 재배정한다.
      const uniqueByChar=[...new Map(items.map(x=>[x.char,x])).values()];
      const hasExplicitOrder=uniqueByChar.length===JLPT_TARGET_TOTAL && uniqueByChar.every(x=>x.sourceStudyLevel && x.sourceStudyOrder);
      if(hasExplicitOrder){
        const ordered=uniqueByChar.sort((a,b)=>a.sourceStudyOrder-b.sourceStudyOrder);
        const counts=Object.fromEntries(JLPT_LEVELS.map(l=>[l,ordered.filter(x=>x.sourceStudyLevel===l).length]));
        const ok=JLPT_LEVELS.every(l=>counts[l]===JLPT_TARGETS[l]) && new Set(ordered.map(x=>x.sourceStudyOrder)).size===JLPT_TARGET_TOTAL;
        ordered.forEach(x=>{x.level=x.sourceStudyLevel;x.studyLevel=x.sourceStudyLevel;x.studyOrder=x.sourceStudyOrder;x.levelSource='integrated-reference-order';});
        this.audit={ok,total:ordered.length,expected:JLPT_TARGET_TOTAL,counts,targets:{...JLPT_TARGETS},source:'integrated-local'};
        if(ok) return ordered;
        console.warn('[Peach Japanese] 통합 한자 분포 검증 실패. 자동 재배정을 시도합니다.',this.audit);
      }
      // 공개 데이터의 JLPT 힌트를 최대한 보존하면서, 같은 레벨 안에서는
      // 학교 학년 → 사용 빈도 → 획수 순으로 쉬운 글자를 앞에 둔다.
      // 그 전체 난이도 순서를 목표 개수만큼 잘라 2,136자를 정확히 한 번씩 배정한다.
      const rankLevel = x => {
        const idx=JLPT_LEVELS.indexOf(x.sourceLevel);
        return idx>=0 ? idx : JLPT_LEVELS.length;
      };
      const easeSort=(a,b)=>
        rankLevel(a)-rankLevel(b) ||
        (a.grade??99)-(b.grade??99) ||
        (a.freq??99999)-(b.freq??99999) ||
        (a.stroke??99)-(b.stroke??99) ||
        a.char.localeCompare(b.char,'ja');

      const unique=uniqueByChar.sort(easeSort);
      if(unique.length!==JLPT_TARGET_TOTAL){
        console.warn(`[Peach Japanese] 상용한자 데이터가 ${JLPT_TARGET_TOTAL}자가 아니라 ${unique.length}자입니다. 정확 분포 배정을 건너뜁니다.`);
        this.audit={
          ok:false,total:unique.length,expected:JLPT_TARGET_TOTAL,
          counts:Object.fromEntries(JLPT_LEVELS.map(l=>[l,unique.filter(x=>x.level===l).length])),
          reason:'dataset-size'
        };
        return unique;
      }

      let cursor=0;
      for(const level of JLPT_LEVELS){
        const size=JLPT_TARGETS[level];
        unique.slice(cursor,cursor+size).forEach((x,i)=>{
          x.level=level;
          x.studyLevel=level;
          x.studyOrder=cursor+i+1;
          x.levelSource='peach-reference-distribution';
        });
        cursor+=size;
      }
      const counts=Object.fromEntries(JLPT_LEVELS.map(l=>[l,unique.filter(x=>x.level===l).length]));
      const ok=unique.length===JLPT_TARGET_TOTAL &&
        JLPT_LEVELS.every(l=>counts[l]===JLPT_TARGETS[l]) &&
        new Set(unique.map(x=>x.char)).size===JLPT_TARGET_TOTAL;
      this.audit={ok,total:unique.length,expected:JLPT_TARGET_TOTAL,counts,targets:{...JLPT_TARGETS}};
      if(!ok) console.error('[Peach Japanese] JLPT 한자 분포 검증 실패',this.audit);
      return unique;
    },
    loaded(scope='joyo'){ return this.datasets[scope] || null; },
    byLevel(level){
      const base=this.loaded('joyo') || this.starter();
      return base.filter(x=>x.level===level).sort((a,b)=>(a.studyOrder??99999)-(b.studyOrder??99999) || (a.freq ?? 99999)-(b.freq ?? 99999));
    }
  };

  function currentKanji(level=progress.level){ return KanjiStore.byLevel(level); }
  function levelVocab(level=progress.level){
    return [
      ...(PEACH_DATA.vocab || []).filter(x=>x.level===level),
      ...Object.values(progress.customVocab||{}).filter(x=>x.level===level)
    ];
  }
  function allStudyItems(level=progress.level){
    return [
      ...currentKanji(level),
      ...levelVocab(level).map(x=>({type:'vocab',...x})),
      ...(PEACH_DATA.grammar || []).filter(x=>x.level===level).map(x=>({type:'grammar',...x}))
    ];
  }
  function dailyDoneKeys(date=today()){ return new Set(progress.dailyHistory?.[date] || []); }
  function dailyDoneCount(date=today()){ return dailyDoneKeys(date).size; }
  function markDailyItem(key){
    const d=today(); const set=dailyDoneKeys(d); set.add(key);
    progress.dailyHistory[d]=[...set];
    const keep=Object.keys(progress.dailyHistory).sort().slice(-45);
    progress.dailyHistory=Object.fromEntries(keep.map(k=>[k,progress.dailyHistory[k]]));
  }
  function hashString(str){ let h=2166136261; for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619);} return h>>>0; }
  function dailyPlan(level=progress.level){
    const goal=clamp(Number(progress.dailyGoal)||10,5,50);
    const done=dailyDoneKeys();
    const due=dueItems(level).filter(x=>!done.has(itemKey(x.type,x.id)));
    const unseen=allStudyItems(level).filter(x=>!progress.learned[itemKey(x.type,x.id)]&&!done.has(itemKey(x.type,x.id)));
    const known=allStudyItems(level).filter(x=>progress.learned[itemKey(x.type,x.id)]&&!done.has(itemKey(x.type,x.id)));
    const order=arr=>[...arr].sort((a,b)=>hashString(`${today()}|${level}|${itemKey(a.type,a.id)}`)-hashString(`${today()}|${level}|${itemKey(b.type,b.id)}`));
    return [...order(due),...order(unseen),...order(known)].filter((x,i,a)=>a.findIndex(y=>itemKey(y.type,y.id)===itemKey(x.type,x.id))===i).slice(0,Math.max(0,goal-dailyDoneCount()));
  }
  function weakItems(level=progress.level){
    return allStudyItems(level).filter(x=>(progress.mistakes[itemKey(x.type,x.id)]||0)>0)
      .sort((a,b)=>(progress.mistakes[itemKey(b.type,b.id)]||0)-(progress.mistakes[itemKey(a.type,a.id)]||0));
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
    view=v; activeSession=null; quizSession=null; if(v==='quiz') quizMode='mixed'; render(); closeMenu(); window.scrollTo({top:0,behavior:'smooth'});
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

  function showRenderError(app,err){
    renderFailureCount++;
    console.error('[Peach Japanese] 화면 렌더링 오류',err);
    app.innerHTML=`<div class="empty error-state"><div style="font-size:48px">🍑</div><h2>화면을 불러오는 중 문제가 생겼어요</h2><p>학습 기록은 그대로 유지됩니다. 먼저 다시 시도하고, 계속되면 한자 캐시만 새로 불러와 보세요.</p><div class="hero-actions" style="justify-content:center"><button class="primary" id="retryRender">다시 시도</button><button class="ghost" id="resetKanjiCache">한자 캐시 새로고침</button></div><small>${esc(err?.message||'알 수 없는 오류')}</small></div>`;
    $('#retryRender',app).onclick=()=>{renderFailureCount=0;render();};
    $('#resetKanjiCache',app).onclick=async()=>{KanjiStore.datasets={};KanjiStore.audit=null;await KanjiStore.load('joyo',true);renderFailureCount=0;render();};
  }
  async function render(){
    updateNav(); const app=$('#app');
    try {
      if(view==='home') await renderHome(app);
      if(view==='course') await renderCourse(app);
      if(view==='learn') await renderLearn(app);
      if(view==='kanji') await renderKanji(app);
      if(view==='vocab') await renderVocab(app);
      if(view==='grammar') await renderGrammar(app);
      if(view==='kana') await renderKana(app);
      if(view==='review') await renderReview(app);
      if(view==='weak') await renderWeak(app);
      if(view==='quiz') await renderQuiz(app);
      if(view==='stats') await renderStats(app);
      if(view==='backup') await renderBackup(app);
      if(view==='sources') await renderSources(app);
      renderFailureCount=0;
    } catch(err){ showRenderError(app,err); }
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
    const done=dailyDoneCount(), goal=clamp(Number(progress.dailyGoal)||10,5,50), remaining=Math.max(0,goal-done);
    const weak=weakItems().length, qTotal=progress.quizStats.total||0, qAcc=qTotal?Math.round((progress.quizStats.correct||0)/qTotal*100):0;
    app.innerHTML=`
      <section class="hero">
        <article class="hero-card hero-main">
          <p class="eyebrow">${progress.level} · ${esc(PEACH_DATA.levels[progress.level].title)}</p>
          <h2>오늘은 <span style="color:var(--peach-strong)">${remaining}개</span>만 더.<br>한자부터 문법까지 이어서 공부해요.</h2>
          <p>오늘의 큐는 복습 예정 → 새 항목 → 이미 본 항목 순으로 자동 구성돼요. 하루 목표는 ${goal}개예요.</p>
          <div class="daily-meter"><div><b>${Math.min(done,goal)} / ${goal}</b><span>오늘 완료</span></div><div class="progress"><i style="width:${Math.min(100,Math.round(done/goal*100))}%"></i></div></div>
          <div class="hero-actions"><button class="primary" data-go="learn">${remaining?`오늘 ${remaining}개 이어서`:'오늘 목표 완료 ✓'}</button><button class="secondary" data-go="review">↻ 복습 ${due}개</button></div>
        </article>
        <article class="hero-card hero-side">
          <div><p class="eyebrow">STREAK</p><div class="big-streak">${streak()}<small style="font-size:16px">일</small></div><p>길게보다 자주. 약점은 틀린 횟수대로 자동 모아둬요.</p></div>
          <div class="week-dots">${weekDots()}</div>
        </article>
      </section>
      <section class="stats-grid">
        ${stat('현재 레벨',progress.level,PEACH_DATA.levels[progress.level].title)}
        ${stat('JLPT 한자',`${kanji.length}자`,'현재 추천 레벨')}
        ${stat('학습 완료',`${learned}/${total}`,`${pct()}% 진행`)}
        ${stat('약점 항목',`${weak}개`,qTotal?`퀴즈 정답률 ${qAcc}%`:'퀴즈를 풀면 집계')}
      </section>
      <section class="section-head"><div><h2>오늘의 학습 루트</h2><p>한자 → 단어 → 문법 → 퀴즈 → SRS. 필요한 단계만 골라도 돼요.</p></div><button class="ghost small" data-go="course">전체 코스 보기 →</button></section>
      <section class="flow-strip">
        ${flowStep('1','字','한자',`${Math.min(10,kanji.length)}자 익히기`,'kanji')}
        ${flowArrow()}
        ${flowStep('2','語','단어',`${levelVocab().length}개 핵심`,'vocab')}
        ${flowArrow()}
        ${flowStep('3','文','문법',`${PEACH_DATA.grammar.filter(x=>x.level===progress.level).length}개`,'grammar')}
        ${flowArrow()}
        ${flowStep('4','✓','퀴즈','뜻·읽기 혼합','quiz')}
        ${flowArrow()}
        ${flowStep('5','↻','복습',`${due}개 대기`,'review')}
      </section>
      <section class="section-head"><div><h2>바로 공부하기</h2><p>짧게 시작하거나 약점만 모아서 볼 수 있어요.</p></div></section>
      <section class="study-grid">
        ${tile('▶','오늘 학습','하루 목표만큼 자동 큐로 학습','learn',`${remaining}개`)}
        ${tile('⚡','약점 노트','퀴즈에서 틀린 항목 우선 복습','weak',`${weak}개`)}
        ${tile('字','한자 사전','N5~N1, 상용한자, 전체 KANJIDIC 검색','kanji',`${kanji.length}자`)}
        ${tile('▥','학습 통계','7일 학습량·정답률·세션 기록','stats','STATS')}
      </section>`;
    $$('[data-go]',app).forEach(b=>b.onclick=()=>setView(b.dataset.go));
  }
  function flowStep(n,icon,label,sub,target){ return `<button class="flow-step" data-go="${target}"><small>STEP ${n}</small><span>${icon}</span><b>${label}</b><em>${sub}</em></button>`; }
  function flowArrow(){ return `<span class="flow-arrow">→</span>`; }

  async function renderCourse(app){
    title(`${progress.level} 학습 코스`,'한자 → 단어 → 문법 → 퀴즈 → SRS');
    if(!KanjiStore.loaded('joyo')){ app.innerHTML=loadingCard(); await KanjiStore.load('joyo'); if(view!=='course') return; }
    const k=currentKanji(), v=levelVocab(), g=PEACH_DATA.grammar.filter(x=>x.level===progress.level), due=dueItems();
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
    if(s==='bundled') return '앱 내장 2,136자';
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
  function learnedKanjiCount(level=null){
    const base=KanjiStore.loaded('joyo') || [];
    return base.filter(x=>(!level || x.level===level) && progress.learned[itemKey('kanji',x.id)]).length;
  }
  function jlptDistributionPanel(){
    const base=KanjiStore.loaded('joyo') || [];
    if(!base.length) return '';
    const audit=KanjiStore.audit;
    const learnedAll=learnedKanjiCount();
    const total=base.length;
    return `<section class="card jlpt-distribution-card">
      <div class="distribution-head">
        <div><p class="eyebrow">2,136 JOYO KANJI</p><h3>JLPT 학습용 한자 분포</h3><p>N5부터 N1까지 모든 상용한자를 한 번씩 배정했어요. 각 레벨의 숫자를 누르면 바로 공부할 수 있어요.</p></div>
        <div class="distribution-audit ${audit?.ok?'ok':'warn'}">${audit?.ok?'✓ 2,136자 검증 완료':'⚠ 데이터 검증 필요'}</div>
      </div>
      <div class="distribution-grid">
        ${JLPT_LEVELS.map(level=>{
          const totalLevel=(audit?.counts?.[level] ?? base.filter(x=>x.level===level).length);
          const learned=learnedKanjiCount(level);
          const p=totalLevel?Math.round(learned/totalLevel*100):0;
          return `<button class="distribution-level ${kanjiUi.level===level&&kanjiUi.scope==='level'?'active':''}" data-distribution-level="${level}">
            <span><b>${level}</b><em>${learned.toLocaleString()} / ${totalLevel.toLocaleString()}자</em></span>
            <div class="distribution-progress"><i style="width:${p}%"></i></div>
            <small>${p}% 학습</small>
          </button>`;
        }).join('')}
      </div>
      <div class="distribution-total"><span>상용한자 전체 학습</span><b>${learnedAll.toLocaleString()} / ${total.toLocaleString()}자</b><div class="distribution-progress"><i style="width:${total?Math.round(learnedAll/total*100):0}%"></i></div></div>
      <p class="data-note">${esc(PEACH_DATA.jlptKanjiDistributionNote || 'JLPT 레벨은 비공식 학습용 참고 분류입니다.')}</p>
    </section>`;
  }

  function renderKanjiLoaded(app){
    const scopeKey=kanjiUi.scope==='all'?'all':'joyo';
    let items=[...(KanjiStore.loaded(scopeKey) || KanjiStore.starter())];
    if(kanjiUi.scope==='level') items=items.filter(x=>x.level===kanjiUi.level);
    const q=kanjiUi.query.trim().toLowerCase();
    if(q) items=items.filter(x=>[x.char,x.meaning,x.meaningKo,...x.meaningsEn,...x.onList,...x.kunList].join(' ').toLowerCase().includes(q));
    if(kanjiUi.sort==='frequency') items.sort((a,b)=>(a.freq??99999)-(b.freq??99999) || (a.studyOrder??99999)-(b.studyOrder??99999) || (a.stroke??99)-(b.stroke??99));
    if(kanjiUi.sort==='strokes') items.sort((a,b)=>(a.stroke??99)-(b.stroke??99) || (a.freq??99999)-(b.freq??99999));
    if(kanjiUi.sort==='grade') items.sort((a,b)=>(a.grade??99)-(b.grade??99) || (a.freq??99999)-(b.freq??99999));
    if(kanjiUi.sort==='char') items.sort((a,b)=>a.char.localeCompare(b.char,'ja'));
    const pages=Math.max(1,Math.ceil(items.length/PAGE_SIZE)); kanjiUi.page=clamp(kanjiUi.page,1,pages);
    const shown=items.slice((kanjiUi.page-1)*PAGE_SIZE,kanjiUi.page*PAGE_SIZE);
    const allCount=KanjiStore.loaded(scopeKey)?.length || shown.length;
    app.innerHTML=`
      <section class="kanji-intro card">
        <div><p class="eyebrow">KANJI LIBRARY</p><h2>${kanjiUi.scope==='level'?`${kanjiUi.level} 추천 한자`:kanjiUi.scope==='joyo'?'상용한자 전체':'KANJIDIC 전체 사전'}</h2><p>${kanjiUi.scope==='all'?'일본어 표준 문자 집합에 수록된 폭넓은 한자를 검색합니다. JLPT 학습에는 상용한자/레벨 보기를 우선 추천해요.':'일상 일본어와 JLPT 공부에 우선순위가 높은 한자를 빠르게 찾고 복습할 수 있어요.'}</p></div>
        <div class="dataset-badge"><b>${allCount.toLocaleString()}자</b><span>${kanjiStatusText(scopeKey)}</span>${KanjiStore.status[scopeKey]==='fallback'?`<button class="ghost tiny-retry" id="retryKanjiData">다시 불러오기</button>`:''}</div>
      </section>
      <div class="scope-tabs">
        <button class="${kanjiUi.scope==='level'?'active':''}" data-scope="level">JLPT 레벨</button>
        <button class="${kanjiUi.scope==='joyo'?'active':''}" data-scope="joyo">상용 2,136자</button>
        <button class="${kanjiUi.scope==='all'?'active':''}" data-scope="all">전체 사전 13k+</button>
      </div>
      ${kanjiUi.scope!=='all'?jlptDistributionPanel():''}
      ${kanjiUi.scope==='level'?`<div class="jlpt-filter">${JLPT_LEVELS.map(l=>`<button class="${kanjiUi.level===l?'active':''}" data-kanji-level="${l}">${l}<small>${(KanjiStore.audit?.counts?.[l] ?? (KanjiStore.loaded('joyo')||[]).filter(x=>x.level===l).length).toLocaleString()}자</small></button>`).join('')}</div>`:''}
      <div class="kanji-toolbar">
        <label class="search-wide"><span>⌕</span><input id="kanjiSearch" class="field" value="${esc(kanjiUi.query)}" placeholder="한자, 읽기, 뜻으로 검색" /></label>
        <select class="field select-field" id="kanjiSort"><option value="frequency" ${kanjiUi.sort==='frequency'?'selected':''}>사용 빈도순</option><option value="strokes" ${kanjiUi.sort==='strokes'?'selected':''}>획수순</option><option value="grade" ${kanjiUi.sort==='grade'?'selected':''}>학교 학년순</option><option value="char" ${kanjiUi.sort==='char'?'selected':''}>문자순</option></select>
        <button class="primary" id="randomKanji" ${items.length?'':'disabled'}>랜덤 한자</button>
      </div>
      <div class="section-head"><div><h2>${items.length.toLocaleString()}자 찾음</h2><p>카드를 누르면 읽기·뜻·획수·빈도·메모·직접 쓰기를 볼 수 있어요.</p></div><span>${kanjiUi.page} / ${pages} 페이지</span></div>
      <section class="kanji-grid" id="kanjiGrid">${shown.map(kanjiCard).join('') || `<div class="empty">검색 결과가 없어요.</div>`}</section>
      ${pagination(kanjiUi.page,pages)}
      <p class="data-note">※ JLPT는 공식 고정 한자 목록을 공개하지 않습니다. v9의 N5~N1은 업로드된 통합 JSON의 1~2,136 학습 순서를 참고해 103/181/324/415/1,113자로 나눈 학습용 참고 분류입니다. 로컬 통합 데이터의 기본 뜻·읽기를 우선 표시하고, 전체 사전은 KANJIDIC 계열 데이터를 사용합니다.</p>`;

    const retryBtn=$('#retryKanjiData',app); if(retryBtn) retryBtn.onclick=async()=>{retryBtn.disabled=true;retryBtn.textContent='불러오는 중…';KanjiStore.datasets[scopeKey]=null;await KanjiStore.load(scopeKey,true);renderKanjiLoaded(app);};
    $$('[data-scope]',app).forEach(b=>b.onclick=()=>{kanjiUi.scope=b.dataset.scope;kanjiUi.page=1;renderKanji(app);});
    $$('[data-kanji-level]',app).forEach(b=>b.onclick=()=>{kanjiUi.level=b.dataset.kanjiLevel;progress.level=b.dataset.kanjiLevel;save();renderLevelButtons();kanjiUi.page=1;renderKanjiLoaded(app);});
    $$('[data-distribution-level]',app).forEach(b=>b.onclick=()=>{kanjiUi.scope='level';kanjiUi.level=b.dataset.distributionLevel;progress.level=b.dataset.distributionLevel;save();renderLevelButtons();kanjiUi.page=1;renderKanjiLoaded(app);window.scrollTo({top:180,behavior:'smooth'});});
    {
      const input=$('#kanjiSearch'); let searchTimer=null; let composing=false;
      const applySearch=()=>{kanjiUi.query=input.value;kanjiUi.page=1;renderKanjiLoaded(app);setTimeout(()=>{const next=$('#kanjiSearch');if(next){next.focus();next.setSelectionRange(next.value.length,next.value.length);}},0);};
      input.oncompositionstart=()=>{composing=true;};
      input.oncompositionend=()=>{composing=false;clearTimeout(searchTimer);searchTimer=setTimeout(applySearch,80);};
      input.oninput=()=>{if(composing)return;clearTimeout(searchTimer);searchTimer=setTimeout(applySearch,140);};
    }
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
      <p class="data-note">상용한자 기본 뜻·읽기: 로컬 통합 참고 데이터 · 전체 사전/추가 메타데이터: KANJIDIC/EDRDG. JLPT 레벨은 비공식 학습 분류.</p>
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

  function addCustomWord(row){
    const id=`cv-${hashString(`${row.word}|${row.reading}`)}`;
    progress.customVocab[id]={id,level:progress.level,word:row.word,reading:row.reading,meaning:row.meaning||'JMdict 뜻',example:'',exampleKo:'',source:'kanjiapi'};
    save();
    return id;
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
        }).filter(Boolean).sort((a,b)=>b.priority-a.priority).filter((x,i,a)=>a.findIndex(y=>y.word===x.word&&y.reading===x.reading)===i).slice(0,10);
        wordCache.set(char,rows);
      }
      target.innerHTML=rows.length?`<div class="related-words"><div class="related-head"><b>語 ${char} 관련 단어</b><small>JMdict via kanjiapi.dev · 뜻은 영문 원문일 수 있어요</small></div>${rows.map((r,i)=>{
        const exists=Object.values(progress.customVocab||{}).some(x=>x.word===r.word&&x.reading===r.reading);
        return `<div class="related-word related-word-row"><button class="related-main" data-say-related="${esc(r.word)}"><span><b class="jp">${esc(r.word)}</b><em class="jp">${esc(r.reading)}</em></span><small>${esc(r.meaning)}</small><i>🔊</i></button><button class="add-word ${exists?'added':''}" data-add-related="${i}" ${exists?'disabled':''}>${exists?'✓ 추가됨':'+ 단어장'}</button></div>`;
      }).join('')}</div>`:'<div class="related-loading">관련 단어를 찾지 못했어요.</div>';
      $$('[data-say-related]',target).forEach(b=>b.onclick=()=>speak(b.dataset.sayRelated));
      $$('[data-add-related]',target).forEach(b=>b.onclick=()=>{
        const row=rows[Number(b.dataset.addRelated)]; if(!row)return;
        addCustomWord(row); b.textContent='✓ 추가됨'; b.disabled=true; b.classList.add('added');
      });
    }catch(err){
      target.innerHTML='<div class="related-loading">관련 단어를 불러오지 못했어요. 인터넷 연결 후 다시 시도해 주세요.</div>';
    }
  }

  function setupCanvas(canvas,char){
    const ratio=Math.max(1,window.devicePixelRatio||1), rect=canvas.getBoundingClientRect();
    const cssWidth=Math.max(300,Math.round(rect.width||300)), cssHeight=Math.max(220,Math.round(rect.height||260));
    canvas.width=cssWidth*ratio; canvas.height=cssHeight*ratio;
    const ctx=canvas.getContext('2d'); ctx.scale(ratio,ratio); ctx.lineCap='round'; ctx.lineJoin='round'; ctx.lineWidth=7; ctx.strokeStyle='#222';
    let drawing=false, guide=false, pointerId=null;
    const pos=e=>{const r=canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top}};
    const start=e=>{pointerId=e.pointerId;canvas.setPointerCapture?.(e.pointerId);drawing=true;const p=pos(e);ctx.beginPath();ctx.moveTo(p.x,p.y);e.preventDefault();};
    const move=e=>{if(!drawing||pointerId!==e.pointerId)return;const p=pos(e);ctx.lineTo(p.x,p.y);ctx.stroke();e.preventDefault();};
    const end=e=>{if(pointerId!=null&&e?.pointerId!=null&&pointerId!==e.pointerId)return;drawing=false;if(pointerId!=null)canvas.releasePointerCapture?.(pointerId);pointerId=null;};
    canvas.style.touchAction='none';
    canvas.onpointerdown=start; canvas.onpointermove=move; canvas.onpointerup=end; canvas.onpointercancel=end; canvas.onpointerleave=end;
    const host=canvas.closest('.write-box')||document;
    const clear=()=>ctx.clearRect(0,0,cssWidth,cssHeight);
    $('#clearCanvas',host).onclick=clear;
    $('#showGuide',host).onclick=()=>{guide=!guide;clear();if(guide){ctx.save();ctx.globalAlpha=.12;ctx.fillStyle='#222';ctx.font=`${Math.min(cssHeight*.78,220)}px serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(char,cssWidth/2,cssHeight/2);ctx.restore();}};
  }

  function renderVocab(app){
    title(`${progress.level} 단어`,'핵심 어휘 + 한자 연결 단어');
    const items=levelVocab();
    const learned=items.filter(x=>progress.learned[itemKey('vocab',x.id)]).length;
    app.innerHTML=`<div class="section-head"><div><h2>${progress.level} 핵심 단어</h2><p>읽기 → 뜻 → 예문 → 소리 순으로 연결해요. 한자 상세의 ‘관련 단어’에서 내 단어장에 추가한 단어도 함께 보여요.</p></div><span>${learned}/${items.length} 완료</span></div>
      <div class="kanji-toolbar"><label class="search-wide"><span>⌕</span><input id="vocabSearch" class="field" placeholder="단어·읽기·뜻 검색" /></label><button class="ghost" id="vocabUnlearned">안 외운 것만</button></div>
      <section class="list" id="vocabList"></section>`;
    const draw=(onlyUnlearned=false)=>{
      const q=($('#vocabSearch')?.value||'').trim().toLowerCase();
      const rows=items.filter(x=>(!onlyUnlearned||!progress.learned[itemKey('vocab',x.id)])&&`${x.word} ${x.reading} ${x.meaning}`.toLowerCase().includes(q));
      $('#vocabList').innerHTML=rows.map(x=>`<article class="card row-card ${progress.learned[itemKey('vocab',x.id)]?'learned-card':''}" data-id="${x.id}"><div class="term jp">${esc(x.word)}</div><div class="reading jp">${esc(x.reading||'')}</div><div class="meaning">${esc(x.meaning||'')}</div><span class="tag">${x.source==='kanjiapi'?'내 단어장':x.level}</span></article>`).join('')||'<div class="empty">조건에 맞는 단어가 없어요.</div>';
      $$('.row-card',$('#vocabList')).forEach(c=>c.onclick=()=>openVocab(c.dataset.id));
    };
    let only=false; draw();
    $('#vocabSearch').oninput=()=>draw(only);
    $('#vocabUnlearned').onclick=()=>{only=!only;$('#vocabUnlearned').classList.toggle('active',only);draw(only);};
  }
  function openVocab(id){
    const x=levelVocab().find(v=>v.id===id) || (PEACH_DATA.vocab||[]).find(v=>v.id===id) || Object.values(progress.customVocab||{}).find(v=>v.id===id);
    if(!x)return; const dlg=$('#detailDialog');
    dlg.innerHTML=`<div class="dialog-inner"><div class="dialog-head"><div><p class="eyebrow">${x.level||progress.level} VOCAB ${x.source==='kanjiapi'?'· 내 단어장':''}</p><h2 class="jp" style="font-size:34px;margin:0">${esc(x.word)}</h2><div class="reading jp">${esc(x.reading||'')}</div></div><button class="close-btn">✕</button></div><h3>${esc(x.meaning||'뜻을 직접 메모해 보세요')}</h3>${x.example?`<div class="example"><div class="jp">${esc(x.example)}</div><small>${esc(x.exampleKo||'')}</small></div>`:''}<div class="detail-actions"><button class="primary" id="markLearned">${progress.learned[itemKey('vocab',x.id)]?'✓ 학습 완료':'학습 완료로 표시'}</button><button class="ghost" id="speakWord">🔊 발음 듣기</button>${x.source==='kanjiapi'?'<button class="ghost danger-soft" id="removeCustomWord">단어장 삭제</button>':''}</div></div>`;
    $('.close-btn',dlg).onclick=()=>dlg.close(); $('#speakWord',dlg).onclick=()=>speak(x.word); $('#markLearned',dlg).onclick=()=>{learn('vocab',x.id);$('#markLearned',dlg).textContent='✓ 학습 완료';};
    const rm=$('#removeCustomWord',dlg); if(rm) rm.onclick=()=>{delete progress.customVocab[x.id];delete progress.learned[itemKey('vocab',x.id)];save();dlg.close();if(view==='vocab')renderVocab($('#app'));};
    dlg.showModal();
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
    title(`${progress.level} 오늘 학습`,'하루 목표 + SRS');
    if(!KanjiStore.loaded('joyo')){app.innerHTML=loadingCard();await KanjiStore.load('joyo');if(view!=='learn')return;}
    if(!activeSession){
      const picked=dailyPlan();
      if(!picked.length){
        app.innerHTML=`<div class="empty"><div style="font-size:54px">🌸</div><h2>오늘 목표를 모두 끝냈어요</h2><p>더 공부하고 싶으면 약점 복습이나 랜덤 퀴즈를 해보세요.</p><div class="hero-actions" style="justify-content:center"><button class="primary" data-extra>추가 10개 학습</button><button class="ghost" data-weak>약점 보기</button></div></div>`;
        $('[data-extra]').onclick=()=>{activeSession={items:shuffle(allStudyItems()).slice(0,10),index:0,done:0,mode:'추가 학습',daily:false};render();};
        $('[data-weak]').onclick=()=>setView('weak'); return;
      }
      activeSession={items:picked,index:0,done:0,mode:'오늘 학습',daily:true};
    }
    if(activeSession.index>=activeSession.items.length){
      finishSession(activeSession.mode||'오늘 학습',activeSession.done);
      const goal=clamp(Number(progress.dailyGoal)||10,5,50), done=dailyDoneCount();
      app.innerHTML=`<div class="session-wrap"><article class="card session-card" style="text-align:center"><div style="font-size:54px">🍑</div><h2>${activeSession.daily?'오늘 학습 완료!':'학습 세션 완료!'}</h2><p>${activeSession.items.length}개를 공부했어요.${activeSession.daily?` 오늘 목표 ${Math.min(done,goal)}/${goal} 완료.`:''}</p><div class="hero-actions" style="justify-content:center"><button class="primary" data-again>추가 학습</button><button class="ghost" data-home>오늘로 돌아가기</button></div></article></div>`;
      $('[data-again]').onclick=()=>{activeSession={items:shuffle(allStudyItems()).slice(0,10),index:0,done:0,mode:'추가 학습',daily:false};render()}; $('[data-home]').onclick=()=>setView('home'); return;
    }
    renderStudyPrompt(app,activeSession.items[activeSession.index],activeSession.index,activeSession.items.length);
  }
  function renderStudyPrompt(app,item,i,total){
    let body='';
    if(item.type==='kanji') body=`<p class="prompt-type">KANJI · 먼저 뜻이나 읽기를 떠올려보세요</p><div class="prompt-kanji">${item.char}</div><div class="feedback"><b>${esc(item.meaningKo || item.meaningsEn?.[0] || item.meaning)}</b><div class="jp">음독 ${esc(item.on||'—')} · 훈독 ${esc(item.kun||'—')}</div>${item.meaningsEn?.length&&!item.meaningKo?`<small>영문 뜻: ${esc(item.meaningsEn.slice(0,4).join(' · '))}</small>`:''}</div>`;
    if(item.type==='vocab') body=`<p class="prompt-type">VOCAB · 읽기와 뜻을 소리 내 보세요</p><div class="prompt-word jp">${esc(item.word)}</div><div class="feedback"><b class="jp">${esc(item.reading||'')}</b> · ${esc(item.meaning||'')}${item.example?`<div class="example"><div class="jp">${esc(item.example)}</div><small>${esc(item.exampleKo||'')}</small></div>`:''}</div>`;
    if(item.type==='grammar') body=`<p class="prompt-type">GRAMMAR · 의미를 먼저 떠올려보세요</p><div class="prompt-word jp">${esc(item.pattern)}</div><div class="feedback"><b>${esc(item.meaning)}</b><p>${esc(item.note)}</p><div class="example"><div class="jp">${esc(item.example)}</div><small>${esc(item.exampleKo)}</small></div></div>`;
    app.innerHTML=`<div class="session-wrap"><div class="session-head"><b>${i+1} / ${total}</b><span>${progress.level} · 오늘 ${dailyDoneCount()}/${progress.dailyGoal}</span></div><div class="session-progress"><i style="width:${(i/total)*100}%"></i></div><article class="card session-card">${body}<div class="rating-row"><button data-rate="0"><b>다시</b><small>10분 후</small></button><button data-rate="1"><b>어려움</b><small>1일 후</small></button><button data-rate="2"><b>좋음</b><small>며칠 뒤</small></button><button data-rate="3"><b>쉬움</b><small>더 길게</small></button></div>${item.type!=='grammar'?`<div class="detail-actions"><button class="ghost small" data-say>🔊 소리 듣기</button></div>`:''}</article></div>`;
    $$('[data-rate]').forEach(b=>b.onclick=()=>rateItem(item,+b.dataset.rate,()=>{activeSession.done++;activeSession.index++;render()}));
    const say=$('[data-say]'); if(say) say.onclick=()=>speak(item.type==='kanji'?(item.onList?.[0]||item.kunList?.[0]||item.char):item.word);
  }
  function rateItem(item,rating,next){
    const key=itemKey(item.type,item.id); let rec=progress.reviews[key]||{box:0,due:Date.now(),attempts:0}; rec.attempts++;
    if(rating===0){rec.box=0;rec.due=Date.now()+10*60*1000;progress.mistakes[key]=(progress.mistakes[key]||0)+1;}
    if(rating===1){rec.box=Math.max(0,rec.box-1);rec.due=addDays(1);progress.mistakes[key]=(progress.mistakes[key]||0)+1;}
    if(rating===2){rec.box=Math.min(5,rec.box+1);rec.due=addDays([1,3,7,14,30,60][rec.box]||30);progress.mistakes[key]=Math.max(0,(progress.mistakes[key]||0)-1);}
    if(rating===3){rec.box=Math.min(5,rec.box+2);rec.due=addDays([3,7,14,30,60,90][rec.box]||60);progress.mistakes[key]=Math.max(0,(progress.mistakes[key]||0)-1);}
    progress.reviews[key]=rec; progress.learned[key]=true;
    if(activeSession?.daily) markDailyItem(key);
    markStudyDate(); save(); next();
  }
  function finishSession(mode,count,extra={}){
    const stamp=new Date().toISOString(); progress.sessions.push({stamp,mode,level:progress.level,count,...extra}); progress.sessions=progress.sessions.slice(-150); markStudyDate(); save();
  }

  async function renderReview(app){
    title('오늘의 복습','Spaced repetition');
    if(!KanjiStore.loaded('joyo')){app.innerHTML=loadingCard();await KanjiStore.load('joyo');if(view!=='review')return;}
    const due=dueItems();
    if(!due.length){app.innerHTML=`<div class="empty"><div style="font-size:48px">🌱</div><h2>밀린 복습이 없어요</h2><p>새 항목을 공부하면 기억 정도에 맞춰 다음 복습이 자동으로 잡혀요.</p><button class="primary" data-go-learn>새 항목 학습하기</button></div>`;$('[data-go-learn]').onclick=()=>setView('learn');return;}
    app.innerHTML=`<div class="section-head"><div><h2>${due.length}개가 다시 만날 시간이에요</h2><p>잊기 직전에 짧게 확인해서 기억을 이어갑니다.</p></div><button class="primary" id="startReview">복습 시작</button></div><section class="list">${due.map(x=>`<article class="card row-card"><div class="term jp">${x.char||x.word||x.pattern}</div><div class="reading">${x.type.toUpperCase()}</div><div class="meaning">${esc(x.meaningKo||x.meaning||x.meaningsEn?.[0]||'')}</div><span class="tag">DUE</span></article>`).join('')}</section>`;
    $('#startReview').onclick=()=>{activeSession={items:shuffle(due),index:0,done:0,mode:'SRS 복습',daily:false};view='learn';render();};
  }

  async function renderWeak(app){
    title(`${progress.level} 약점 노트`,'틀린 횟수 우선');
    if(!KanjiStore.loaded('joyo')){app.innerHTML=loadingCard();await KanjiStore.load('joyo');if(view!=='weak')return;}
    const items=weakItems();
    if(!items.length){
      app.innerHTML=`<div class="empty"><div style="font-size:50px">✨</div><h2>아직 쌓인 약점이 없어요</h2><p>퀴즈에서 틀리거나 학습 중 ‘다시/어려움’을 누른 항목이 여기에 모여요.</p><button class="primary" data-quiz>퀴즈 풀기</button></div>`;
      $('[data-quiz]').onclick=()=>setView('quiz'); return;
    }
    app.innerHTML=`<div class="section-head"><div><h2>약점 ${items.length}개</h2><p>틀린 횟수가 많은 항목부터 보여줘요. 학습을 반복하면 약점 점수가 내려갑니다.</p></div><div class="hero-actions"><button class="primary" id="startWeakStudy">약점 10개 학습</button><button class="ghost" id="startWeakQuiz">약점 퀴즈</button></div></div>
      <section class="list">${items.slice(0,80).map(x=>{const k=itemKey(x.type,x.id);return `<article class="card row-card"><div class="term jp">${esc(x.char||x.word||x.pattern)}</div><div class="reading">${esc(x.type.toUpperCase())}</div><div class="meaning">${esc(x.meaningKo||x.meaning||x.meaningsEn?.[0]||'')}</div><span class="tag danger-tag">⚡ ${progress.mistakes[k]}회</span></article>`}).join('')}</section>`;
    $('#startWeakStudy').onclick=()=>{activeSession={items:items.slice(0,10),index:0,done:0,mode:'약점 학습',daily:false};view='learn';render();};
    $('#startWeakQuiz').onclick=()=>{quizSession=null;quizMode='weak';view='quiz';render();};
  }

  function startQuiz(mode='mixed', count=10, sourceItems=null){
    quizMode=mode;
    const base=sourceItems || [
      ...currentKanji().filter(x=>x.meaningKo || x.meaningsEn?.length).map(x=>({type:'kanji',...x})),
      ...levelVocab().filter(x=>x.meaning && x.reading).map(x=>({type:'vocab',...x}))
    ];
    const filtered=mode==='listening'?base.filter(x=>x.type==='vocab'):base;
    const items=shuffle(filtered).slice(0,Math.min(count,filtered.length));
    quizSession=items.length?{items,index:0,score:0,answered:false,mode,results:[]}:null;
    return items.length;
  }

  async function renderQuiz(app){
    title(`${progress.level} 퀴즈`,'뜻 · 읽기 · 듣기 · 약점');
    if(!KanjiStore.loaded('joyo')){app.innerHTML=loadingCard();await KanjiStore.load('joyo');if(view!=='quiz'&&view!=='weak')return;}
    if(quizMode==='weak'&&!quizSession){
      const source=weakItems().filter(x=>x.type==='kanji'||x.type==='vocab');
      if(!source.length){quizMode='mixed';setView('weak');return;}
      startQuiz('weak',Math.min(10,source.length),source);
    }
    if(!quizSession){
      const weakCount=weakItems().filter(x=>x.type==='kanji'||x.type==='vocab').length;
      app.innerHTML=`<section class="quiz-launch">
        <article class="card quiz-mode-card"><span class="quiz-icon">🍑</span><div><h3>혼합 퀴즈</h3><p>한자와 단어의 뜻·읽기를 섞어서 10문제.</p></div><button class="primary" data-quiz-mode="mixed">시작</button></article>
        <article class="card quiz-mode-card"><span class="quiz-icon">意</span><div><h3>뜻 맞히기</h3><p>글자를 보고 한국어/영문 뜻을 고릅니다.</p></div><button class="ghost" data-quiz-mode="meaning">시작</button></article>
        <article class="card quiz-mode-card"><span class="quiz-icon">読</span><div><h3>읽기 맞히기</h3><p>한자·단어의 일본어 읽기를 고릅니다.</p></div><button class="ghost" data-quiz-mode="reading">시작</button></article>
        <article class="card quiz-mode-card"><span class="quiz-icon">🔊</span><div><h3>듣기 퀴즈</h3><p>일본어 음성을 듣고 단어 뜻을 고릅니다.</p></div><button class="ghost" data-quiz-mode="listening">시작</button></article>
        <article class="card quiz-mode-card"><span class="quiz-icon">⚡</span><div><h3>약점 퀴즈</h3><p>지금까지 많이 틀린 문제만 다시 확인.</p></div><button class="ghost" data-quiz-mode="weak" ${weakCount?'':'disabled'}>${weakCount?`${weakCount}개에서 시작`:'약점 없음'}</button></article>
      </section>`;
      $$('[data-quiz-mode]',app).forEach(b=>b.onclick=()=>{
        const mode=b.dataset.quizMode;
        let started=0;
        if(mode==='weak'){const src=weakItems().filter(x=>x.type==='kanji'||x.type==='vocab');started=startQuiz('weak',10,src);}
        else started=startQuiz(mode,10);
        if(!started){alert('출제할 학습 데이터가 아직 없어요. 한자 데이터를 다시 불러오거나 다른 레벨을 선택해 주세요.');return;}
        renderQuiz(app);
      });
      return;
    }
    if(quizSession.index>=quizSession.items.length){
      const count=quizSession.items.length, score=quizSession.score, acc=count?Math.round(score/count*100):0;
      finishSession(`퀴즈-${quizSession.mode}`,count,{score,accuracy:acc});
      app.innerHTML=`<div class="session-wrap"><article class="card session-card" style="text-align:center"><div style="font-size:52px">${acc>=80?'🎉':'🍑'}</div><h2>${score} / ${count}</h2><p>${acc}% 정답. 틀린 항목은 약점 노트와 SRS 큐에 자동 반영됐어요.</p><div class="result-chips"><span>전체 누적 ${(progress.quizStats.total||0).toLocaleString()}문제</span><span>누적 정답률 ${progress.quizStats.total?Math.round(progress.quizStats.correct/progress.quizStats.total*100):0}%</span></div><div class="hero-actions" style="justify-content:center"><button class="primary" data-retry>같은 모드 다시</button><button class="ghost" data-weak>약점 보기</button><button class="ghost" data-home>오늘로</button></div></article></div>`;
      $('[data-retry]').onclick=()=>{const mode=quizSession.mode;quizSession=null;if(mode==='weak'){const src=weakItems().filter(x=>x.type==='kanji'||x.type==='vocab');startQuiz('weak',10,src);}else startQuiz(mode,10);renderQuiz(app)};
      $('[data-weak]').onclick=()=>setView('weak'); $('[data-home]').onclick=()=>setView('home'); return;
    }
    renderQuestion(app,quizSession.items[quizSession.index]);
  }

  function quizSpec(q){
    const isKanji=q.type==='kanji';
    const pool=isKanji?currentKanji().filter(x=>x.meaningKo || x.meaningsEn?.length):levelVocab().filter(x=>x.meaning&&x.reading);
    let mode=quizSession.mode;
    if(mode==='mixed') mode=(quizSession.index%2===0?'meaning':'reading');
    if(mode==='weak') mode=(quizSession.index%2===0?'meaning':'reading');
    if(mode==='listening') mode='meaning';
    if(mode==='reading'){
      const correct=isKanji?(q.onList?.[0]||q.kunList?.[0]||q.on||q.kun):q.reading;
      const candidates=pool.filter(x=>x.id!==q.id).map(x=>isKanji?(x.onList?.[0]||x.kunList?.[0]||x.on||x.kun):x.reading).filter(Boolean);
      return {kind:'reading',correct,options:shuffle([correct,...shuffle([...new Set(candidates.filter(x=>x!==correct))]).slice(0,3)]),prompt:isKanji?'이 한자의 대표 읽기는?':'이 단어의 읽기는?'};
    }
    const correct=isKanji?(q.meaningKo || q.meaningsEn?.[0] || q.meaning):q.meaning;
    const candidates=pool.filter(x=>x.id!==q.id).map(x=>isKanji?(x.meaningKo||x.meaningsEn?.[0]||x.meaning):x.meaning).filter(Boolean);
    return {kind:'meaning',correct,options:shuffle([correct,...shuffle([...new Set(candidates.filter(x=>x!==correct))]).slice(0,3)]),prompt:quizSession.mode==='listening'?'소리를 듣고 뜻을 고르세요.':(isKanji?'이 한자의 뜻은?':'이 단어의 뜻은?')};
  }

  function renderQuestion(app,q){
    const isKanji=q.type==='kanji', spec=quizSpec(q), key=itemKey(q.type,q.id);
    const promptMain=quizSession.mode==='listening'
      ? `<button class="listen-prompt" id="playQuizSound">🔊 다시 듣기</button>`
      : `<div class="${isKanji?'prompt-kanji':'prompt-word jp'}">${esc(q.char||q.word)}</div>`;
    app.innerHTML=`<div class="session-wrap"><div class="session-head"><b>${quizSession.index+1} / ${quizSession.items.length}</b><span>점수 ${quizSession.score}</span></div><div class="session-progress"><i style="width:${(quizSession.index/quizSession.items.length)*100}%"></i></div><article class="card session-card"><p class="prompt-type">${spec.prompt}</p>${promptMain}${isKanji&&!q.meaningKo&&spec.kind==='meaning'?'<p class="tiny" style="text-align:center">KANJIDIC 영문 뜻으로 출제됩니다.</p>':''}<div class="answer-grid">${spec.options.map(o=>`<button class="answer" data-answer="${esc(o)}">${esc(o)}</button>`).join('')}</div><div id="quizFeedback"></div></article></div>`;
    if(quizSession.mode==='listening'){const play=()=>speak(q.word);$('#playQuizSound').onclick=play;setTimeout(play,180);}
    $$('.answer').forEach(b=>b.onclick=()=>{
      if(quizSession.answered)return; quizSession.answered=true; const ok=b.dataset.answer===String(spec.correct);
      progress.quizStats.total=(progress.quizStats.total||0)+1;
      if(ok){quizSession.score++;progress.quizStats.correct=(progress.quizStats.correct||0)+1;b.classList.add('correct');progress.mistakes[key]=Math.max(0,(progress.mistakes[key]||0)-1);}
      else{
        b.classList.add('wrong');$$('.answer').find(x=>x.dataset.answer===String(spec.correct))?.classList.add('correct');
        progress.mistakes[key]=(progress.mistakes[key]||0)+1;
        const rec=progress.reviews[key]||{box:0,due:Date.now(),attempts:0}; rec.box=0;rec.due=Date.now()+10*60*1000;progress.reviews[key]=rec;
      }
      quizSession.results.push({key,ok});
      learn(q.type,q.id); save();
      $('#quizFeedback').innerHTML=`<div class="feedback"><b>${ok?'정답! 🌸':'약점 노트에 추가했어요'}</b><div>정답: ${esc(spec.correct)}</div>${q.type==='vocab'?`<div class="jp" style="margin-top:6px">${esc(q.word)} · ${esc(q.reading)}</div>`:''}<button class="primary small" id="nextQuestion" style="margin-top:10px">다음 문제 →</button></div>`;
      $('#nextQuestion').onclick=()=>{quizSession.index++;quizSession.answered=false;render()};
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
      const results=[...k,...[...PEACH_DATA.vocab,...Object.values(progress.customVocab||{})].map(x=>({kind:'단어',label:x.word,sub:`${x.reading} · ${x.meaning}`,id:x.id,type:'vocab'})),...PEACH_DATA.grammar.map(x=>({kind:'문법',label:x.pattern,sub:x.meaning,id:x.id,type:'grammar'}))].filter(x=>`${x.label} ${x.sub}`.toLowerCase().includes(q)).slice(0,40);
      $('#searchResults',dlg).innerHTML=results.map(x=>`<div class="search-result" data-type="${x.type}" data-id="${x.id}"><b class="jp">${esc(x.label)}</b><small>${x.kind} · ${esc(x.sub)}</small></div>`).join('')||'<div class="empty">검색 결과가 없어요.</div>';
      $$('.search-result',dlg).forEach(r=>r.onclick=()=>{dlg.close();if(r.dataset.type==='kanji')openKanji(r.dataset.id,KanjiStore.loaded('joyo')||[]);else if(r.dataset.type==='vocab')openVocab(r.dataset.id);else{const g=PEACH_DATA.grammar.find(x=>x.id===r.dataset.id);setLevel(g.level);setView('grammar');}});
    };
  }

  function recentDays(n=7){
    const rows=[]; const d=new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate()-(n-1));
    for(let i=0;i<n;i++){const key=localDateKey(d);rows.push({key,label:`${d.getMonth()+1}/${d.getDate()}`,count:(progress.dailyHistory[key]||[]).length});d.setDate(d.getDate()+1);}
    return rows;
  }
  function renderStats(app){
    title('학습 통계','Progress & history');
    const totalLearned=Object.values(progress.learned).filter(Boolean).length;
    const due=dueItems().length, weak=weakItems().length, qs=progress.quizStats||{correct:0,total:0};
    const acc=qs.total?Math.round(qs.correct/qs.total*100):0, days=recentDays(7), max=Math.max(1,...days.map(x=>x.count));
    const recent=[...progress.sessions].slice(-12).reverse();
    app.innerHTML=`<section class="stats-grid">
      ${stat('연속 학습',`${streak()}일`,'오늘 포함')}
      ${stat('학습 완료',`${totalLearned}개`,'전체 레벨 누적')}
      ${stat('퀴즈 정답률',qs.total?`${acc}%`:'—',qs.total?`${qs.correct}/${qs.total}`:'아직 기록 없음')}
      ${stat('복습 / 약점',`${due} / ${weak}`,'SRS 대기 · 약점')}
    </section>
    <section class="card stats-panel"><div class="section-head"><div><h2>최근 7일</h2><p>하루 목표 항목을 몇 개 완료했는지 보여줘요.</p></div><label class="goal-control">하루 목표 <select id="dailyGoal" class="field">${[5,10,15,20,30,50].map(n=>`<option value="${n}" ${Number(progress.dailyGoal)===n?'selected':''}>${n}개</option>`).join('')}</select></label></div>
      <div class="week-chart">${days.map(x=>`<div class="week-bar"><div class="bar-track"><i style="height:${Math.max(5,Math.round(x.count/max*100))}%"></i></div><b>${x.count}</b><span>${x.label}</span></div>`).join('')}</div>
    </section>
    <section class="card stats-panel"><div class="section-head"><div><h2>최근 학습 세션</h2><p>최근 12개 기록입니다.</p></div><span>${progress.sessions.length}회 누적</span></div>
      ${recent.length?`<div class="history-list">${recent.map(x=>`<div><span><b>${esc(x.mode)}</b><small>${esc(x.level)} · ${new Date(x.stamp).toLocaleDateString('ko-KR')}</small></span><strong>${x.score!=null?`${x.score}/${x.count}`:`${x.count}개`}</strong></div>`).join('')}</div>`:'<div class="empty">학습을 시작하면 기록이 쌓여요.</div>'}
    </section>`;
    $('#dailyGoal').onchange=e=>{progress.dailyGoal=Number(e.target.value);save();renderStats(app);};
  }

  function downloadText(filename,text,type='application/json'){
    const blob=new Blob([text],{type}); const url=URL.createObjectURL(blob); const a=document.createElement('a');
    a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function renderBackup(app){
    title('백업 · 복원','내 학습 기록 지키기');
    const size=new Blob([JSON.stringify(progress)]).size;
    app.innerHTML=`<section class="backup-grid">
      <article class="card backup-card"><span class="backup-icon">⇩</span><h2>JSON 백업</h2><p>학습 완료, SRS, 약점, 메모, 즐겨찾기, 세션, 내 단어장을 한 파일로 저장합니다.</p><button class="primary" id="exportBackup">백업 다운로드</button><small>현재 약 ${(size/1024).toFixed(1)}KB</small></article>
      <article class="card backup-card"><span class="backup-icon">⇧</span><h2>JSON 복원</h2><p>복숭아 일본어에서 내보낸 JSON 파일을 불러옵니다. 현재 기록은 가져온 파일 내용으로 교체됩니다.</p><label class="ghost file-label">백업 파일 선택<input type="file" id="importBackup" accept="application/json,.json" hidden></label><small id="importStatus">파일을 선택하면 확인 후 복원합니다.</small></article>
      <article class="card backup-card"><span class="backup-icon">⚙</span><h2>학습 설정</h2><p>하루 목표와 저장 상태를 확인할 수 있어요.</p><label>하루 목표<select class="field" id="backupGoal">${[5,10,15,20,30,50].map(n=>`<option value="${n}" ${Number(progress.dailyGoal)===n?'selected':''}>${n}개</option>`).join('')}</select></label><small>기록은 이 브라우저의 localStorage에 저장됩니다.</small></article>
    </section>`;
    $('#exportBackup').onclick=()=>{
      progress.lastBackupAt=new Date().toISOString();save();
      downloadText(`peach-japanese-backup-${today()}.json`,JSON.stringify({app:'Peach Japanese',version:9,exportedAt:new Date().toISOString(),progress},null,2));
    };
    $('#backupGoal').onchange=e=>{progress.dailyGoal=Number(e.target.value);save();};
    $('#importBackup').onchange=async e=>{
      const file=e.target.files?.[0]; if(!file)return;
      try{
        const parsed=JSON.parse(await file.text()); const incoming=parsed.progress||parsed;
        if(!incoming||typeof incoming!=='object'||!confirm('현재 학습 기록을 선택한 백업으로 교체할까요?'))return;
        progress=normalizeProgress(incoming); save(); $('#importStatus').textContent='✓ 복원 완료. 오늘 화면으로 이동합니다.';setTimeout(()=>setView('home'),500);
      }catch{$('#importStatus').textContent='올바른 복숭아 일본어 JSON 백업 파일이 아니에요.';}
    };
  }

  function renderSources(app){
    title('데이터 출처','Sources & licence');
    app.innerHTML=`<section class="card sources-card"><p class="eyebrow">KANJI DATA</p><h2>어디서 가져온 데이터인가요?</h2><p>복숭아 일본어 v9는 상용한자 2,136자를 앱에 포함된 정규화 JSON에서 먼저 불러옵니다. 업로드된 통합 JSON에서는 글자·1~2,136 학습 순서·기본 한국어 뜻·음독/훈독처럼 학습에 필요한 사실 정보만 정리해 사용하고, 긴 모양 해설이나 상세 설명 원문은 앱 번들에 복제하지 않았습니다. 전체 13k+ 사전은 KANJIDIC 계열 공개 데이터를 사용합니다.</p><div class="source-list"><div><b>로컬 통합 한자 JSON</b><span>상용한자 2,136자 · 학습 순서 · 기본 뜻 · 읽기</span><code>앱 내 정규화 데이터</code></div><div><b>EDRDG · KANJIDIC2</b><span>전체 한자 사전의 읽기·뜻·획수·빈도 등의 원 데이터</span><code>CC BY-SA 4.0</code></div><div><b>davidluzgouveia/kanji-data</b><span>KANJIDIC 기반 전체 13k+ JSON 변환</span><code>GitHub 공개 데이터</code></div><div><b>JLPT 공식 안내</b><span>2010년 이후 공식 고정 어휘·한자 목록은 공개하지 않음</span><code>레벨은 참고용</code></div></div><p class="data-note">상세 출처와 재배포 주의사항은 DATA-LICENSE.md를 확인하세요. N5 103 / N4 181 / N3 324 / N2 415 / N1 1,113은 학습용 참고 분류이며 공식 JLPT 목록이 아닙니다.</p></section>`;
  }

  function openMenu(){ $('#sidebar').classList.add('open'); $('#overlay').classList.add('show'); }
  function closeMenu(){ $('#sidebar').classList.remove('open'); $('#overlay').classList.remove('show'); }
  function applyTheme(){
    const dark=progress.theme==='dark';
    document.body.classList.toggle('dark',dark);
    document.documentElement.style.colorScheme=dark?'dark':'light';
    const meta=$('meta[name="theme-color"]'); if(meta) meta.setAttribute('content',dark?'#1d1a1a':'#ff8f7b');
    const side=$('#themeToggle'), quick=$('#quickThemeToggle');
    if(side){side.textContent=dark?'☀️ 라이트모드':'🌙 다크모드';side.setAttribute('aria-pressed',String(dark));}
    if(quick){quick.textContent=dark?'☀️':'🌙';quick.title=dark?'라이트모드로 전환':'다크모드로 전환';quick.setAttribute('aria-pressed',String(dark));}
  }
  function toggleTheme(){ progress.theme=progress.theme==='dark'?'light':'dark'; save(); applyTheme(); }
  function setupPwa(){
    const btn=$('#installBtn');
    window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;if(btn)btn.hidden=false;});
    if(btn) btn.onclick=async()=>{
      if(!installPrompt)return;
      installPrompt.prompt(); await installPrompt.userChoice; installPrompt=null; btn.hidden=true;
    };
    window.addEventListener('appinstalled',()=>{installPrompt=null;if(btn)btn.hidden=true;});
    if('serviceWorker' in navigator){
      window.addEventListener('load',async()=>{
        try{const reg=await navigator.serviceWorker.register('./sw.js');await reg.update();}
        catch(err){console.warn('[Peach Japanese] Service Worker 등록 실패',err);}
      });
    }
  }

  function bindStatic(){
    $$('.nav-item,.bottom-nav button').forEach(b=>b.onclick=()=>setView(b.dataset.view));
    $$('[data-go]',document).forEach(b=>{ if(b.closest('#app'))return; b.onclick=e=>{e.preventDefault();setView(b.dataset.go);}; });
    $('#menuBtn').onclick=openMenu; $('#overlay').onclick=closeMenu; $('#globalSearchBtn').onclick=openSearch;
    $('#themeToggle').onclick=toggleTheme; const quickTheme=$('#quickThemeToggle'); if(quickTheme) quickTheme.onclick=toggleTheme;
    setupPwa();
    document.addEventListener('keydown',e=>{if(e.key==='/'&&!['INPUT','TEXTAREA'].includes(document.activeElement.tagName)){e.preventDefault();openSearch();}if(e.key==='Escape')closeMenu();});
  }
  async function init(){
    renderLevelButtons(); bindStatic(); applyTheme(); render();
    await KanjiStore.load('joyo');
    if(['home','course','review','quiz','weak','stats'].includes(view)) render();
  }
  init();
})();

(() => {
  const $ = (s, el=document) => el.querySelector(s);
  const $$ = (s, el=document) => [...el.querySelectorAll(s)];
  const storeKey = 'peachJapaneseV1';
  const localDateKey = (d=new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const today = () => localDateKey();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const shuffle = arr => [...arr].sort(() => Math.random() - .5);
  const addDays = n => { const d=new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate()+n); return d.getTime(); };

  const defaultProgress = { level:'N5', learned:{}, reviews:{}, sessions:[], streakDates:[], theme:'light' };
  let progress = loadProgress();
  let view = 'home';
  let kanaMode = 'hiragana';
  let activeSession = null;
  let quizSession = null;

  function loadProgress(){
    try { return {...defaultProgress, ...(JSON.parse(localStorage.getItem(storeKey)) || {})}; }
    catch { return {...defaultProgress}; }
  }
  function save(){ localStorage.setItem(storeKey, JSON.stringify(progress)); }
  function markStudyDate(){
    const t=today(); if(!progress.streakDates.includes(t)) progress.streakDates.push(t);
    progress.streakDates = progress.streakDates.slice(-90); save();
  }
  function streak(){
    const set=new Set(progress.streakDates); let n=0; const d=new Date(); d.setHours(0,0,0,0);
    for(let i=0;i<365;i++){ const k=d.toISOString().slice(0,10); if(set.has(k)){n++; d.setDate(d.getDate()-1);} else if(i===0){d.setDate(d.getDate()-1); continue;} else break; }
    return n;
  }
  function itemKey(type,id){ return `${type}:${id}`; }
  function allStudyItems(level=progress.level){
    return [
      ...PEACH_DATA.kanji.filter(x=>x.level===level).map(x=>({type:'kanji',...x})),
      ...PEACH_DATA.vocab.filter(x=>x.level===level).map(x=>({type:'vocab',...x})),
      ...PEACH_DATA.grammar.filter(x=>x.level===level).map(x=>({type:'grammar',...x}))
    ];
  }
  function dueItems(level=progress.level){
    const now=Date.now();
    return allStudyItems(level).filter(x=>{
      const r=progress.reviews[itemKey(x.type,x.id)]; return r && r.due<=now;
    });
  }
  function knownCount(level=progress.level){ return allStudyItems(level).filter(x=>progress.learned[itemKey(x.type,x.id)]).length; }
  function pct(level){ const total=allStudyItems(level).length; return total?Math.round(knownCount(level)/total*100):0; }
  function speak(text){
    if(!('speechSynthesis' in window)) return alert('이 브라우저에서는 음성 읽기를 지원하지 않아요.');
    speechSynthesis.cancel(); const u=new SpeechSynthesisUtterance(text); u.lang='ja-JP'; u.rate=.82; speechSynthesis.speak(u);
  }
  function setLevel(level){ progress.level=level; save(); renderLevelButtons(); render(); }
  function setView(v){ view=v; activeSession=null; quizSession=null; render(); closeMenu(); window.scrollTo({top:0,behavior:'smooth'}); }

  function renderLevelButtons(){
    $('#levelButtons').innerHTML = Object.keys(PEACH_DATA.levels).map(l=>`<button class="${l===progress.level?'active':''}" data-level="${l}">${l}</button>`).join('');
    $$('#levelButtons button').forEach(b=>b.onclick=()=>setLevel(b.dataset.level));
  }
  function updateNav(){
    $$('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
    $$('.bottom-nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
    $('#sideStreak').textContent=`${streak()}일`;
  }
  function title(t,e='복숭아 일본어'){ $('#pageTitle').textContent=t; $('#pageEyebrow').textContent=e; }

  function render(){
    updateNav();
    const app=$('#app');
    if(view==='home') renderHome(app);
    if(view==='learn') renderLearn(app);
    if(view==='kanji') renderKanji(app);
    if(view==='vocab') renderVocab(app);
    if(view==='grammar') renderGrammar(app);
    if(view==='kana') renderKana(app);
    if(view==='review') renderReview(app);
    if(view==='quiz') renderQuiz(app);
  }

  function weekDots(){
    const set=new Set(progress.streakDates); const out=[]; const d=new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate()-6);
    for(let i=0;i<7;i++){ const key=localDateKey(d); const label=['일','월','화','수','목','금','토'][d.getDay()]; out.push(`<span class="day-dot ${set.has(key)?'done':''} ${key===today()?'today':''}"><i></i>${label}</span>`); d.setDate(d.getDate()+1); }
    return out.join('');
  }
  function renderHome(app){
    title('こんにちは, 오늘도 한 걸음.','오늘의 학습');
    const due=dueItems().length, total=allStudyItems().length, learned=knownCount();
    app.innerHTML=`
      <section class="hero">
        <article class="hero-card hero-main">
          <p class="eyebrow">${progress.level} · ${esc(PEACH_DATA.levels[progress.level].title)}</p>
          <h2>오늘은 <span style="color:var(--peach-strong)">${Math.max(5,due)}개</span>만<br>가볍게 익혀볼까요?</h2>
          <p>${esc(PEACH_DATA.levels[progress.level].desc)} 한자·단어·문법을 짧게 섞고, 잊기 전에 다시 보여주는 방식으로 구성했어요.</p>
          <div class="hero-actions"><button class="primary" data-go="learn">▶ 5분 학습 시작</button><button class="secondary" data-go="review">↻ 복습 ${due}개</button></div>
        </article>
        <article class="hero-card hero-side">
          <div><p class="eyebrow">STREAK</p><div class="big-streak">${streak()}<small style="font-size:16px">일</small></div><p>길게 말고, 매일 조금씩. 오늘 학습을 마치면 연속 기록이 이어져요.</p></div>
          <div class="week-dots">${weekDots()}</div>
        </article>
      </section>
      <section class="stats-grid">
        ${stat('현재 레벨',progress.level,PEACH_DATA.levels[progress.level].title)}
        ${stat('학습 완료',`${learned}/${total}`,`${pct(progress.level)}% 진행`)}
        ${stat('오늘 복습',`${due}개`,due?'지금 복습 가능':'밀린 복습 없음')}
        ${stat('총 학습 세션',progress.sessions.length,'이 기기 기준')}
      </section>
      <div class="section-head"><div><h2>JLPT 학습 경로</h2><p>N5에서 N1까지 한 단계씩. 레벨을 누르면 바로 전환돼요.</p></div></div>
      <section class="path-grid">${Object.entries(PEACH_DATA.levels).map(([l,x])=>`
        <article class="card level-card ${l===progress.level?'active':''}" data-level-card="${l}"><span class="level-badge">${l}</span><h3>${esc(x.title)}</h3><p class="tiny">${esc(x.desc)}</p><div class="progress"><i style="width:${pct(l)}%"></i></div><div class="progress-row"><span>${knownCount(l)}/${allStudyItems(l).length}</span><b>${pct(l)}%</b></div></article>`).join('')}</section>
      <div class="section-head"><div><h2>오늘 뭘 공부할까요?</h2><p>한 가지에 지치지 않게 학습 방식을 나눴어요.</p></div></div>
      <section class="study-grid">
        ${tile('字','한자','뜻·음독·훈독·예시 단어와 직접 써보기','kanji',`${PEACH_DATA.kanji.filter(x=>x.level===progress.level).length}자`)}
        ${tile('あ','단어','읽기·뜻·예문을 한 번에 확인','vocab',`${PEACH_DATA.vocab.filter(x=>x.level===progress.level).length}개`)}
        ${tile('文','문법','짧은 설명과 자연스러운 예문 중심','grammar',`${PEACH_DATA.grammar.filter(x=>x.level===progress.level).length}개`)}
        ${tile('かな','가나','히라가나·가타카나 표 + 발음 듣기','kana','46 + 46')}
        ${tile('↻','SRS 복습','기억 정도에 따라 다음 복습일 자동 조절','review',`${due}개 대기`)}
        ${tile('✓','퀴즈','현재 레벨에서 랜덤 10문제','quiz','10문제')}
      </section>
      <div class="notice" style="margin-top:24px">※ JLPT는 N5~N1의 5단계지만, 현재 시험 주관 기관이 고정된 공식 어휘·한자 목록을 제공하는 방식은 아닙니다. 이 사이트의 레벨 분류는 학습용 추천 분류로 사용합니다.</div>
    `;
    $$('[data-go]').forEach(b=>b.onclick=()=>setView(b.dataset.go));
    $$('[data-level-card]').forEach(c=>c.onclick=()=>setLevel(c.dataset.levelCard));
  }
  const stat=(a,b,c)=>`<article class="card stat"><span class="label">${a}</span><strong>${b}</strong><small>${c}</small></article>`;
  const tile=(icon,h,p,go,m)=>`<article class="card study-tile" data-go="${go}"><div class="study-icon">${icon}</div><h3>${h}</h3><p>${p}</p><div class="meta">${m} →</div></article>`;

  function renderKanji(app){
    title(`${progress.level} 한자`,`한자 공부방`); const items=PEACH_DATA.kanji.filter(x=>x.level===progress.level);
    app.innerHTML=`<div class="toolbar"><input class="field search-field" id="kanjiSearch" placeholder="한자, 뜻, 읽기로 검색"/><button class="primary" id="randomKanji">랜덤 한자</button></div><div class="section-head"><div><h2>${progress.level} 추천 한자</h2><p>카드를 눌러 뜻·읽기·예시·암기 힌트·직접 쓰기를 확인하세요.</p></div><span>${items.length}자</span></div><section class="kanji-grid" id="kanjiGrid"></section>`;
    const draw=q=>{ const query=q.trim().toLowerCase(); const filtered=items.filter(x=>[x.char,x.meaning,x.on,x.kun,...x.examples.flat()].join(' ').toLowerCase().includes(query)); $('#kanjiGrid').innerHTML=filtered.map(x=>kanjiCard(x)).join('')||`<div class="empty">검색 결과가 없어요.</div>`; $$('.kanji-card').forEach(c=>c.onclick=()=>openKanji(c.dataset.id)); };
    draw(''); $('#kanjiSearch').oninput=e=>draw(e.target.value); $('#randomKanji').onclick=()=>openKanji(items[Math.floor(Math.random()*items.length)].id);
  }
  function kanjiCard(x){ return `<article class="card kanji-card" data-id="${x.id}"><span class="mini-level">${x.level}</span><div class="char">${x.char}</div><h3>${esc(x.meaning)}</h3><p>${esc(x.on || '—')} · ${esc(x.kun || '—')}</p><i class="known-dot ${progress.learned[itemKey('kanji',x.id)]?'learned':''}"></i></article>`; }
  function openKanji(id){
    const x=PEACH_DATA.kanji.find(k=>k.id===id); if(!x)return; const dlg=$('#detailDialog');
    dlg.innerHTML=`<div class="dialog-inner"><div class="dialog-head"><div><p class="eyebrow">${x.level} · ${x.stroke}획</p><h2 style="margin:0">${esc(x.meaning)}</h2></div><button class="close-btn">✕</button></div><div class="detail-kanji"><div class="big-char">${x.char}</div><div class="info-stack"><div class="info-line"><small>음독</small><b class="jp">${esc(x.on||'—')}</b></div><div class="info-line"><small>훈독</small><b class="jp">${esc(x.kun||'—')}</b></div><div class="info-line"><small>예시 단어</small>${x.examples.map(e=>`<div><b class="jp">${e[0]}</b> <span class="reading">${e[1]}</span> · ${e[2]}</div>`).join('')}</div></div></div><div class="memory-box"><b>💡 암기 연결</b><div>${esc(x.mnemonic)}</div></div><div class="detail-actions"><button class="primary" id="markLearned">${progress.learned[itemKey('kanji',x.id)]?'✓ 학습 완료':'학습 완료로 표시'}</button><button class="ghost" id="speakKanji">🔊 읽기 듣기</button><button class="ghost" id="toggleWrite">✍ 직접 써보기</button></div><div class="write-box" id="writeBox" hidden><canvas class="write-canvas" id="writeCanvas"></canvas><div class="detail-actions"><button class="ghost small" id="clearCanvas">지우기</button><button class="ghost small" id="showGuide">가이드 글자 표시</button></div></div></div>`;
    $('.close-btn',dlg).onclick=()=>dlg.close(); $('#speakKanji',dlg).onclick=()=>speak(x.examples[0]?.[0]||x.char); $('#markLearned',dlg).onclick=()=>{learn('kanji',x.id); dlg.close(); render();}; $('#toggleWrite',dlg).onclick=()=>{ const box=$('#writeBox',dlg); box.hidden=!box.hidden; if(!box.hidden) setupCanvas($('#writeCanvas',dlg),x.char); }; dlg.showModal();
  }
  function setupCanvas(canvas,char){
    const rect=canvas.getBoundingClientRect(), dpr=window.devicePixelRatio||1; canvas.width=rect.width*dpr; canvas.height=rect.height*dpr; const ctx=canvas.getContext('2d'); ctx.scale(dpr,dpr); ctx.lineWidth=7; ctx.lineCap='round'; ctx.strokeStyle='#333'; let drawing=false;
    const point=e=>{const r=canvas.getBoundingClientRect(),t=e.touches?.[0]||e;return [t.clientX-r.left,t.clientY-r.top]};
    const start=e=>{drawing=true;const [x,y]=point(e);ctx.beginPath();ctx.moveTo(x,y);e.preventDefault()}, move=e=>{if(!drawing)return;const [x,y]=point(e);ctx.lineTo(x,y);ctx.stroke();e.preventDefault()}, end=()=>drawing=false;
    canvas.onpointerdown=start; canvas.onpointermove=move; window.onpointerup=end;
    $('#clearCanvas').onclick=()=>ctx.clearRect(0,0,rect.width,rect.height); $('#showGuide').onclick=()=>{ctx.save();ctx.globalAlpha=.12;ctx.font=`${Math.min(rect.width,rect.height)*.7}px serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#f46f5f';ctx.fillText(char,rect.width/2,rect.height/2);ctx.restore();};
  }

  function renderVocab(app){
    title(`${progress.level} 단어`,`어휘 학습`); const items=PEACH_DATA.vocab.filter(x=>x.level===progress.level);
    app.innerHTML=`<div class="section-head"><div><h2>자주 만나는 단어</h2><p>읽기와 뜻을 확인한 뒤 🔊로 소리를 같이 익혀보세요.</p></div></div><section class="list">${items.map(x=>`<article class="card row-card" data-id="${x.id}"><div class="term jp">${x.word}</div><div class="reading jp">${x.reading}</div><div class="meaning">${x.meaning}</div><span class="tag">${x.level}</span></article>`).join('')}</section>`;
    $$('.row-card').forEach(r=>r.onclick=()=>openVocab(r.dataset.id));
  }
  function openVocab(id){ const x=PEACH_DATA.vocab.find(v=>v.id===id), dlg=$('#detailDialog'); dlg.innerHTML=`<div class="dialog-inner"><div class="dialog-head"><div><p class="eyebrow">${x.level} VOCAB</p><h2 class="jp" style="font-size:34px;margin:0">${x.word}</h2><div class="reading jp">${x.reading}</div></div><button class="close-btn">✕</button></div><h3>${x.meaning}</h3><div class="example"><div class="jp">${x.example}</div><small>${x.exampleKo}</small></div><div class="detail-actions"><button class="primary" id="markLearned">${progress.learned[itemKey('vocab',x.id)]?'✓ 학습 완료':'학습 완료로 표시'}</button><button class="ghost" id="speakWord">🔊 발음 듣기</button></div></div>`; $('.close-btn',dlg).onclick=()=>dlg.close(); $('#speakWord',dlg).onclick=()=>speak(x.word); $('#markLearned',dlg).onclick=()=>{learn('vocab',x.id);dlg.close();render();}; dlg.showModal(); }

  function renderGrammar(app){
    title(`${progress.level} 문법`,`문법 학습`); const items=PEACH_DATA.grammar.filter(x=>x.level===progress.level);
    app.innerHTML=`<div class="section-head"><div><h2>문법 포인트</h2><p>긴 설명보다 의미 → 쓰임 → 예문 순으로 빠르게 확인해요.</p></div></div><section class="list">${items.map(x=>`<article class="card grammar-card"><div class="grammar-top"><div><span class="tag">${x.level}</span><h3 class="jp">${x.pattern}</h3><div class="meaning">${x.meaning}</div></div><button class="ghost small" data-learn-grammar="${x.id}">${progress.learned[itemKey('grammar',x.id)]?'✓ 완료':'완료 표시'}</button></div><p>${x.note}</p><div class="example"><div class="jp">${x.example}</div><small>${x.exampleKo}</small></div><div class="detail-actions"><button class="ghost small" data-speak="${esc(x.example)}">🔊 예문 듣기</button></div></article>`).join('')}</section>`;
    $$('[data-learn-grammar]').forEach(b=>b.onclick=()=>{learn('grammar',b.dataset.learnGrammar);render();}); $$('[data-speak]').forEach(b=>b.onclick=()=>speak(b.dataset.speak));
  }

  function renderKana(app){
    title('가나 익히기','Hiragana · Katakana'); const items=PEACH_DATA[kanaMode];
    app.innerHTML=`<div class="section-head"><div><h2>가나 46자</h2><p>글자를 누르면 발음을 들을 수 있어요. 로마자는 익숙해지면 가리고 공부하는 걸 추천해요.</p></div></div><div class="kana-tabs"><button class="chip ${kanaMode==='hiragana'?'active':''}" data-kana="hiragana">ひらがな</button><button class="chip ${kanaMode==='katakana'?'active':''}" data-kana="katakana">カタカナ</button></div><section class="kana-grid">${items.map(([c,r])=>`<button class="kana-cell" data-speak-kana="${c}"><strong class="jp">${c}</strong><small>${r}</small></button>`).join('')}</section>`;
    $$('[data-kana]').forEach(b=>b.onclick=()=>{kanaMode=b.dataset.kana;renderKana(app)}); $$('[data-speak-kana]').forEach(b=>b.onclick=()=>speak(b.dataset.speakKana));
  }

  function learn(type,id){
    const key=itemKey(type,id); progress.learned[key]=true;
    if(!progress.reviews[key]) progress.reviews[key]={box:0,due:addDays(1),attempts:0};
    markStudyDate(); save();
  }

  function renderLearn(app){
    title(`${progress.level} 5분 학습`,`짧게, 자주`);
    if(!activeSession){
      const due=dueItems(); const fresh=shuffle(allStudyItems().filter(x=>!progress.learned[itemKey(x.type,x.id)])); const picked=[...due,...fresh].slice(0,7); activeSession={items:picked.length?picked:shuffle(allStudyItems()).slice(0,7),index:0,done:0};
    }
    if(activeSession.index>=activeSession.items.length){ finishSession('5분 학습',activeSession.done); app.innerHTML=`<div class="session-wrap"><article class="card session-card" style="text-align:center"><div style="font-size:54px">🍑</div><h2>오늘 학습 완료!</h2><p>${activeSession.items.length}개를 훑었어요. 완벽하게 외우는 것보다 다시 만나는 게 더 중요해요.</p><div class="hero-actions" style="justify-content:center"><button class="primary" data-again>한 번 더</button><button class="ghost" data-home>오늘로 돌아가기</button></div></article></div>`; $('[data-again]').onclick=()=>{activeSession=null;render()}; $('[data-home]').onclick=()=>setView('home'); return; }
    const item=activeSession.items[activeSession.index]; renderStudyPrompt(app,item,activeSession.index,activeSession.items.length);
  }
  function renderStudyPrompt(app,item,i,total){
    const key=itemKey(item.type,item.id); const learned=progress.learned[key]; let body='';
    if(item.type==='kanji') body=`<p class="prompt-type">KANJI · 먼저 뜻을 떠올려보세요</p><div class="prompt-kanji">${item.char}</div><div class="feedback"><b>${item.meaning}</b><div class="jp">음독 ${item.on||'—'} · 훈독 ${item.kun||'—'}</div><small>${item.examples[0]?.join(' · ')||''}</small></div>`;
    if(item.type==='vocab') body=`<p class="prompt-type">VOCAB · 읽기와 뜻을 소리 내 보세요</p><div class="prompt-word jp">${item.word}</div><div class="feedback"><b class="jp">${item.reading}</b> · ${item.meaning}<div class="example"><div class="jp">${item.example}</div><small>${item.exampleKo}</small></div></div>`;
    if(item.type==='grammar') body=`<p class="prompt-type">GRAMMAR · 의미를 먼저 떠올려보세요</p><div class="prompt-word jp">${item.pattern}</div><div class="feedback"><b>${item.meaning}</b><p>${item.note}</p><div class="example"><div class="jp">${item.example}</div><small>${item.exampleKo}</small></div></div>`;
    app.innerHTML=`<div class="session-wrap"><div class="session-head"><b>${i+1} / ${total}</b><span>${progress.level}</span></div><div class="session-progress"><i style="width:${(i/total)*100}%"></i></div><article class="card session-card">${body}<div class="rating-row"><button data-rate="0"><b>다시</b><small>10분 후</small></button><button data-rate="1"><b>어려움</b><small>1일 후</small></button><button data-rate="2"><b>좋음</b><small>3~14일</small></button><button data-rate="3"><b>쉬움</b><small>더 길게</small></button></div>${item.type!=='grammar'?`<div class="detail-actions"><button class="ghost small" data-say>🔊 소리 듣기</button></div>`:''}</article></div>`;
    $$('[data-rate]').forEach(b=>b.onclick=()=>rateItem(item,+b.dataset.rate,()=>{activeSession.done++;activeSession.index++;render()}));
    const say=$('[data-say]'); if(say) say.onclick=()=>speak(item.type==='kanji'?(item.examples[0]?.[0]||item.char):item.word);
  }
  function rateItem(item,rating,next){
    const key=itemKey(item.type,item.id); let rec=progress.reviews[key]||{box:0,due:Date.now(),attempts:0}; rec.attempts++;
    const schedules=[[0,0],[0,1],[1,3],[2,7],[3,14],[4,30]];
    if(rating===0){rec.box=0;rec.due=Date.now()+10*60*1000;}
    if(rating===1){rec.box=Math.max(0,rec.box-1);rec.due=addDays(1);}
    if(rating===2){rec.box=Math.min(4,rec.box+1);rec.due=addDays(schedules[Math.min(5,rec.box+1)][1]);}
    if(rating===3){rec.box=Math.min(5,rec.box+2);rec.due=addDays(schedules[Math.min(5,rec.box)][1]||30);}
    progress.reviews[key]=rec; progress.learned[key]=true; markStudyDate(); save(); next();
  }
  function finishSession(mode,count){ const stamp=new Date().toISOString(); if(!progress.sessions.some(x=>x.stamp===stamp)){progress.sessions.push({stamp,mode,level:progress.level,count});progress.sessions=progress.sessions.slice(-100);markStudyDate();save();} }

  function renderReview(app){
    title('오늘의 복습','Spaced repetition'); const due=dueItems();
    if(!due.length){ app.innerHTML=`<div class="empty"><div style="font-size:48px">🌱</div><h2>밀린 복습이 없어요</h2><p>새 학습을 하면 기억 정도에 맞춰 다음 복습이 자동으로 잡혀요.</p><button class="primary" data-go-learn>새 항목 학습하기</button></div>`; $('[data-go-learn]').onclick=()=>setView('learn'); return; }
    app.innerHTML=`<div class="section-head"><div><h2>${due.length}개가 다시 만날 시간이에요</h2><p>잊기 직전에 짧게 확인하는 방식으로 기억을 이어갑니다.</p></div><button class="primary" id="startReview">복습 시작</button></div><section class="list">${due.map(x=>`<article class="card row-card"><div class="term jp">${x.char||x.word||x.pattern}</div><div class="reading">${x.type.toUpperCase()}</div><div class="meaning">${x.meaning}</div><span class="tag">DUE</span></article>`).join('')}</section>`;
    $('#startReview').onclick=()=>{activeSession={items:shuffle(due),index:0,done:0};view='learn';render();};
  }

  function renderQuiz(app){
    title(`${progress.level} 퀴즈`,`10문제로 확인`);
    if(!quizSession){ const source=[...PEACH_DATA.kanji.filter(x=>x.level===progress.level).map(x=>({type:'kanji',...x})),...PEACH_DATA.vocab.filter(x=>x.level===progress.level).map(x=>({type:'vocab',...x}))]; quizSession={items:shuffle(source).slice(0,Math.min(10,source.length)),index:0,score:0,answered:false}; }
    if(quizSession.index>=quizSession.items.length){ finishSession('퀴즈',quizSession.items.length); app.innerHTML=`<div class="session-wrap"><article class="card session-card" style="text-align:center"><div style="font-size:52px">${quizSession.score>=quizSession.items.length*.8?'🎉':'🍑'}</div><h2>${quizSession.score} / ${quizSession.items.length}</h2><p>${Math.round(quizSession.score/quizSession.items.length*100)}% 정답. 틀린 건 실패가 아니라 다음 복습 후보예요.</p><div class="hero-actions" style="justify-content:center"><button class="primary" data-retry>다시 풀기</button><button class="ghost" data-home>오늘로</button></div></article></div>`; $('[data-retry]').onclick=()=>{quizSession=null;render()}; $('[data-home]').onclick=()=>setView('home'); return; }
    const q=quizSession.items[quizSession.index]; renderQuestion(app,q);
  }
  function renderQuestion(app,q){
    const pool=q.type==='kanji'?PEACH_DATA.kanji.filter(x=>x.level===progress.level):PEACH_DATA.vocab.filter(x=>x.level===progress.level); const correct=q.meaning; const options=shuffle([correct,...shuffle(pool.filter(x=>x.id!==q.id).map(x=>x.meaning)).slice(0,3)]);
    app.innerHTML=`<div class="session-wrap"><div class="session-head"><b>${quizSession.index+1} / ${quizSession.items.length}</b><span>점수 ${quizSession.score}</span></div><div class="session-progress"><i style="width:${(quizSession.index/quizSession.items.length)*100}%"></i></div><article class="card session-card"><p class="prompt-type">${q.type==='kanji'?'이 한자의 뜻은?':'이 단어의 뜻은?'}</p><div class="${q.type==='kanji'?'prompt-kanji':'prompt-word jp'}">${q.char||q.word}</div><div class="answer-grid">${options.map(o=>`<button class="answer" data-answer="${esc(o)}">${esc(o)}</button>`).join('')}</div><div id="quizFeedback"></div></article></div>`;
    $$('.answer').forEach(b=>b.onclick=()=>{if(quizSession.answered)return;quizSession.answered=true;const ok=b.dataset.answer===correct;if(ok){quizSession.score++;b.classList.add('correct')}else{b.classList.add('wrong');$$('.answer').find(x=>x.dataset.answer===correct)?.classList.add('correct')} $('#quizFeedback').innerHTML=`<div class="feedback"><b>${ok?'정답! 🌸':'조금 아쉬워요'}</b><div>정답: ${correct}</div><button class="primary small" id="nextQuestion" style="margin-top:10px">다음 문제 →</button></div>`; learn(q.type,q.id); $('#nextQuestion').onclick=()=>{quizSession.index++;quizSession.answered=false;render()};});
  }

  function openSearch(){
    const dlg=$('#searchDialog'); dlg.innerHTML=`<div class="search-head"><input class="field" id="globalSearch" placeholder="예: 日, たべる, 경험, 〜ながら" autofocus/><button class="close-btn">✕</button></div><div class="search-results" id="searchResults"><div class="empty">한자·단어·문법을 한 번에 검색해요.</div></div>`;
    $('.close-btn',dlg).onclick=()=>dlg.close(); const input=$('#globalSearch',dlg); input.oninput=()=>{const q=input.value.trim().toLowerCase(); if(!q){$('#searchResults',dlg).innerHTML='<div class="empty">검색어를 입력해 주세요.</div>';return;} const results=[...PEACH_DATA.kanji.map(x=>({kind:'한자',label:x.char,sub:`${x.meaning} · ${x.on} ${x.kun}`,id:x.id,type:'kanji'})),...PEACH_DATA.vocab.map(x=>({kind:'단어',label:x.word,sub:`${x.reading} · ${x.meaning}`,id:x.id,type:'vocab'})),...PEACH_DATA.grammar.map(x=>({kind:'문법',label:x.pattern,sub:x.meaning,id:x.id,type:'grammar'}))].filter(x=>`${x.label} ${x.sub}`.toLowerCase().includes(q)).slice(0,30); $('#searchResults',dlg).innerHTML=results.map(x=>`<div class="search-result" data-type="${x.type}" data-id="${x.id}"><b class="jp">${esc(x.label)}</b><small>${x.kind} · ${esc(x.sub)}</small></div>`).join('')||'<div class="empty">검색 결과가 없어요.</div>'; $$('.search-result',dlg).forEach(r=>r.onclick=()=>{dlg.close(); if(r.dataset.type==='kanji')openKanji(r.dataset.id); else if(r.dataset.type==='vocab')openVocab(r.dataset.id); else { const g=PEACH_DATA.grammar.find(x=>x.id===r.dataset.id); setLevel(g.level); setView('grammar'); } });}; dlg.showModal(); setTimeout(()=>input.focus(),30);
  }

  function openMenu(){ $('#sidebar').classList.add('open'); $('#overlay').classList.add('show'); }
  function closeMenu(){ $('#sidebar').classList.remove('open'); $('#overlay').classList.remove('show'); }
  function init(){
    renderLevelButtons(); $$('.nav-item,.bottom-nav button').forEach(b=>b.onclick=()=>setView(b.dataset.view)); $('#menuBtn').onclick=openMenu; $('#overlay').onclick=closeMenu; $('#globalSearchBtn').onclick=openSearch;
    document.addEventListener('keydown',e=>{ if(e.key==='/' && !['INPUT','TEXTAREA'].includes(document.activeElement.tagName)){e.preventDefault();openSearch();} if(e.key==='Escape')closeMenu(); });
    $('#themeToggle').onclick=()=>{progress.theme=progress.theme==='dark'?'light':'dark';save();applyTheme();}; applyTheme(); render();
  }
  function applyTheme(){document.body.classList.toggle('dark',progress.theme==='dark');$('#themeToggle').textContent=progress.theme==='dark'?'☀️ 라이트모드':'🌙 다크모드'}
  init();
})();

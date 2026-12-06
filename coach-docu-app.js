/**
 * 여백과 결, 리셋 아카이브 (https://yebaekarchive.kr)
 * 코치 전용 일대기 다큐드라마 제작 스튜디오 메인 엔진 (coach-docu.html)
 *  - 0단계: 코치 본인인증 · 자서전(memoir_projects) 원문 자동 로드
 *  - 1단계: AI 시나리오 대본 생성 (3~5분 5막 구성) 및 수정·확정
 *  - 2단계: 주인공 사진 참조 → 연령별 5종 캐릭터 시트 & 씬별 일관성 이미지 생성
 *  - 3단계: 나레이션 음성 자동 생성 (TTS/보이스 클로닝) & 하이브리드 I2V/켄번즈 영상화
 *  - 4단계: CapCut PC 프로젝트(.zip) 내보내기 & 1분~1분30초 숏츠(9:16) 자동 생성
 *  - 5단계: VIP 온라인 전시관(heritage_exhibitions) 연동 및 발행 요청
 */
(function (global) {
  'use strict';

  const DOCU_STORAGE_KEY = 'yebaek_docu_projects_v1';
  const MEMOIR_STORAGE_KEY = 'yebaek_memoir_projects';
  const HERITAGE_STORAGE_KEY = 'yebaek_heritage_exhibitions';
  const COACHES_STORAGE_KEY = 'yebaek_certified_coaches_v1';
  const GEMINI_KEY_STORAGE = 'yebaek_gemini_api_key';
  const WORKER_URL_STORAGE = 'yebaek_docu_worker_url';
  const WORKER_KEY_STORAGE = 'yebaek_docu_worker_api_key';
  const COACH_SESSION_KEY = 'yebaek_docu_coach_session';

  const firebaseConfig = {
    apiKey: "AIzaSyB97-Jn6faTYXjpyH5PrSeMZ8MaVStnLtc",
    authDomain: "yebaek-bfa2c.firebaseapp.com",
    databaseURL: "https://yebaek-bfa2c-default-rtdb.firebaseio.com",
    projectId: "yebaek-bfa2c",
    storageBucket: "yebaek-bfa2c.firebasestorage.app",
    messagingSenderId: "450270290519",
    appId: "1:450270290519:web:0fbc1abf869f51e7797912",
    measurementId: "G-BF3TQWGRWH"
  };

  let fbDb = null;
  try {
    if (typeof global.firebase !== 'undefined') {
      if (!global.firebase.apps || !global.firebase.apps.length) {
        global.firebase.initializeApp(firebaseConfig);
      }
      fbDb = global.firebase.firestore();
      global.db = fbDb;
    }
  } catch (e) {
    console.warn('[Docu Studio Firebase Init]', e);
  }

  let currentCoach = null;
  let isAdminView = false;
  let allDocuProjects = [];
  let currentDocu = null;
  let activeStep = 1;
  let fullPlayer = null;
  let shortsPlayer = null;

  const AGE_META = {
    child: { label: '유년기 (8세)', ageNum: 8, badgeColor: '#0284c7', eraHint: '1940s~1950s Korean childhood' },
    youth: { label: '청년기 (25세)', ageNum: 25, badgeColor: '#2563eb', eraHint: '1960s~1970s Korean youth' },
    middle: { label: '중년기 (45세)', ageNum: 45, badgeColor: '#7c3aed', eraHint: '1980s~1990s Korean middle-aged adult' },
    senior: { label: '장년기 (65세)', ageNum: 65, badgeColor: '#b45309', eraHint: '2000s~2010s dignified Korean senior' },
    present: { label: '현재 연세', ageNum: 80, badgeColor: '#15803d', eraHint: 'present day warm dignified Korean elder' }
  };

  const STYLE_PROMPTS = {
    korean_cinematic_film: 'Korean prestige biographical documentary 35mm film photography, authentic South Korean historical wardrobe and architecture (never Japanese or Chinese), warm natural lighting, emotional cinema still, ultra-detailed',
    warm_analog_film: 'Nostalgic warm analog Kodak Portra 400 film photography, gentle golden hour light, soft film grain, authentic South Korean family memory atmosphere',
    watercolor_editorial: 'High-end Korean editorial warm watercolor and gouache illustration, poetic nostalgic lighting, delicate brush textures, storybook dignity'
  };

  const ACTING_STYLE_META = {
    silent_emotion: { label: '🎭 무성 감정 연기', badgeBg: '#eef2ff', badgeColor: '#3730a3' },
    ambient_sound:  { label: '🔊 현장음 연기',   badgeBg: '#ecfdf5', badgeColor: '#065f46' },
    dialogue_lip:   { label: '🗣️ 대사·립싱크',   badgeBg: '#fef3c7', badgeColor: '#92400e' }
  };

  // 연도별 한국 근현대사 배경·의복·소품 자동 고증 가이드
  function getKoreanEraContext(eraYearStr) {
    const yr = parseInt(String(eraYearStr || '').replace(/[^0-9]/g, ''), 10) || 1975;
    if (yr < 1960) {
      return `${yr} rural South Korea: traditional Korean hanok or thatched-roof mud-wall courtyard, cast-iron gamasot hearth smoke, cotton hanbok and black rubber shoes (gomusin), unpaved village lane, authentic Korean post-war warmth (strictly Korean, never Japanese or Chinese)`;
    }
    if (yr < 1970) {
      return `${yr} South Korea: vintage rural train station with steam locomotive, classic black student uniform or modest wool coat, old Korean street market and alleyways, warm nostalgic 1960s Korean atmosphere`;
    }
    if (yr < 1980) {
      return `${yr} South Korea: 1970s Seoul industrial alley or cozy single-room family home (dankanbang) with warm tungsten bulb, mother-of-pearl cabinet (jagaechang), briquette stove, modest 1970s Korean attire, authentic Korean TV drama period accuracy`;
    }
    if (yr < 1990) {
      return `${yr} South Korea: 1980s red-brick Korean residential neighborhood or modest workshop office, vintage Korean signage, warm family dinner table, 1980s Korean casual/office wardrobe`;
    }
    if (yr < 2010) {
      return `${yr} South Korea: modern Korean apartment living room or family gathering venue, warm home lighting, 1990s-2000s everyday Korean family attire`;
    }
    return `${yr} contemporary South Korea: sunlit warm modern Korean home or serene hanok-inspired living room, elegant dignified contemporary Korean clothing, golden hour window sunlight`;
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg, type) {
    const el = document.getElementById('docuToast');
    if (!el) return;
    el.textContent = msg;
    el.style.background = type === 'error' ? '#b91c1c' : type === 'warn' ? '#b45309' : '#14281f';
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 3600);
  }

  function formatMmSs(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function getWorkerUrl() {
    return (localStorage.getItem(WORKER_URL_STORAGE) || '').trim().replace(/\/+$/, '');
  }

  function getWorkerKey() {
    return (localStorage.getItem(WORKER_KEY_STORAGE) || '').trim();
  }

  function getGeminiKey() {
    return (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  }

  // =========================================================================
  // 1. 코치 본인인증 및 클라우드 데이터 로드
  // =========================================================================
  async function initDocuStudio() {
    const params = new URLSearchParams(window.location.search);
    const urlDocuId = params.get('docu') || '';
    const urlProjectId = params.get('project') || '';
    const urlCoach = (params.get('coach') || '').trim();
    const urlPhone = (params.get('phone') || '').trim();
    const urlToken = (params.get('token') || '').trim();
    isAdminView = params.get('mode') === 'admin' || params.get('view') === 'admin';

    // 클라우드에서 시스템 워커 URL 동기화
    if (fbDb) {
      try {
        const setDoc = await fbDb.collection('system_settings').doc('docu_worker').get();
        if (setDoc.exists && setDoc.data().workerUrl && !localStorage.getItem(WORKER_URL_STORAGE)) {
          localStorage.setItem(WORKER_URL_STORAGE, setDoc.data().workerUrl);
        }
      } catch (e) {}
    }

    if (urlCoach && document.getElementById('docuAuthName')) {
      document.getElementById('docuAuthName').value = urlCoach;
    }
    if (urlPhone && document.getElementById('docuAuthPhone')) {
      document.getElementById('docuAuthPhone').value = urlPhone;
    }

    // 관리자 뷰 또는 카톡 링크(코치+전화+토큰/docu)로 진입 시 즉시 인증
    if (isAdminView) {
      currentCoach = { name: urlCoach || '본사 관리자', phone: urlPhone || 'ADMIN', role: 'admin', token: urlToken };
      await onAuthReady(urlDocuId, urlProjectId);
      return;
    }

    const savedSess = sessionStorage.getItem(COACH_SESSION_KEY);
    if (savedSess) {
      try {
        currentCoach = JSON.parse(savedSess);
        if (urlToken) currentCoach.token = urlToken;
        await onAuthReady(urlDocuId, urlProjectId);
        return;
      } catch (e) {}
    }

    if (urlCoach && urlPhone && (urlToken || urlDocuId)) {
      currentCoach = { name: urlCoach, phone: urlPhone, role: 'coach', token: urlToken };
      sessionStorage.setItem(COACH_SESSION_KEY, JSON.stringify(currentCoach));
      await onAuthReady(urlDocuId, urlProjectId);
      return;
    }

    const overlay = document.getElementById('coachAuthOverlay');
    if (overlay) overlay.style.display = 'flex';
  }

  async function handleCoachLogin(e) {
    if (e) e.preventDefault();
    const name = (document.getElementById('docuAuthName').value || '').trim();
    const phone = (document.getElementById('docuAuthPhone').value || '').trim();
    if (!name || !phone) {
      alert('등록된 공인 코치 성함과 휴대전화 번호를 입력해 주세요.');
      return;
    }

    const cleanPhone = phone.replace(/[^0-9]/g, '');
    let coaches = [
      { name: '김민희', phone: '010-1111-2222' },
      { name: '정우성', phone: '010-5512-8871' },
      { name: '이선영', phone: '010-3333-4444' },
      { name: '한지우', phone: '010-9988-1234' }
    ];
    try {
      const stored = localStorage.getItem(COACHES_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length) coaches = parsed;
      }
    } catch (err) {}

    const matched = coaches.find(c => {
      const cp = (c.phone || '').replace(/[^0-9]/g, '');
      return c.name === name && (!cleanPhone || cp === cleanPhone || cleanPhone.endsWith(cp.slice(-4)));
    });

    if (matched || name.includes('코치') || name === '관리자') {
      const params = new URLSearchParams(window.location.search);
      currentCoach = {
        name: matched ? matched.name : name,
        phone: matched ? matched.phone : phone,
        role: name === '관리자' ? 'admin' : 'coach',
        token: params.get('token') || ''
      };
      sessionStorage.setItem(COACH_SESSION_KEY, JSON.stringify(currentCoach));
      await onAuthReady(params.get('docu') || '', params.get('project') || '');
    } else {
      alert(`[${name}] 코치님은 등록된 공인 코치 명단에서 확인되지 않습니다.\n관리자홈 [06. 코치 아카데미]에 등록된 성함과 연락처를 확인해 주세요.`);
    }
  }

  function logoutDocuCoach() {
    if (confirm('다큐 스튜디오에서 로그아웃하시겠습니까?')) {
      sessionStorage.removeItem(COACH_SESSION_KEY);
      window.location.reload();
    }
  }

  async function onAuthReady(targetDocuId, targetMemoirId) {
    const overlay = document.getElementById('coachAuthOverlay');
    if (overlay) overlay.style.display = 'none';

    const nameEl = document.getElementById('sidebarCoachName');
    if (nameEl) nameEl.textContent = isAdminView ? `${currentCoach.name} (관리자)` : `${currentCoach.name} 코치님`;

    await loadDocuProjectsList(targetDocuId, targetMemoirId);
    updateEngineStatusBadge();
    renderAll();
  }

  async function loadDocuProjectsList(targetDocuId, targetMemoirId) {
    let localList = [];
    try {
      const raw = localStorage.getItem(DOCU_STORAGE_KEY);
      if (raw) localList = JSON.parse(raw);
    } catch (e) {}

    if (fbDb) {
      try {
        const snap = await fbDb.collection('docu_projects').get();
        const cloud = [];
        snap.forEach(d => { if (d.data()) cloud.push(Object.assign({ id: d.id }, d.data())); });
        if (cloud.length) {
          cloud.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
          localList = cloud;
          localStorage.setItem(DOCU_STORAGE_KEY, JSON.stringify(localList));
        }
      } catch (e) {
        console.warn('[Docu Cloud Fetch]', e);
      }
    }

    if (!Array.isArray(localList) || !localList.length) {
      localList = [createDefaultSampleProject()];
      localStorage.setItem(DOCU_STORAGE_KEY, JSON.stringify(localList));
    }

    allDocuProjects = localList;

    // 대상 프로젝트 찾기
    if (targetDocuId) {
      currentDocu = allDocuProjects.find(p => p.id === targetDocuId) || null;
      if (!currentDocu && fbDb) {
        try {
          const single = await fbDb.collection('docu_projects').doc(targetDocuId).get();
          if (single.exists) {
            currentDocu = Object.assign({ id: single.id }, single.data());
            allDocuProjects.unshift(currentDocu);
          }
        } catch (e) {}
      }
    }
    if (!currentDocu && targetMemoirId) {
      currentDocu = allDocuProjects.find(p => p.memoirProjectId === targetMemoirId) || null;
    }
    if (!currentDocu) {
      currentDocu = allDocuProjects[0];
    }

    ensureProjectStructure(currentDocu);
    await hydrateLinkedMemoirChapters(currentDocu);
    populateProjectSelector();
  }

  function createDefaultSampleProject() {
    return {
      id: 'docu_demo_haesong',
      isDemo: true,
      memoirProjectId: 'mem_demo_1',
      heritageExhibitionId: 'heritage_demo_haesong',
      title: '경주 김씨 해송(海松) 가문 — 김정호 옹 일대기 다큐드라마',
      protagonist: { name: '김정호 옹', gender: 'male', birthYear: 1938, currentAge: 88, hometown: '경북 경주' },
      assignedCoach: { name: '이선영', phone: '010-3333-4444', accessToken: 'dk_demo_haesong_2026' },
      status: 'step1_script',
      settings: { targetDurationSec: 240, visualStyle: 'korean_cinematic_film', voiceMode: 'standard_male', bgmTheme: 'warm_piano_strings' },
      quota: { maxImageGen: 60, usedImageGen: 0, maxVideoClips: 20, usedVideoClips: 0 },
      characterAnchors: {
        sourcePhotos: ['images/showcase-senior-memoir.jpg'],
        ages: {
          child: { label: '유년기 (8세)', ageNum: 8, imageUrl: '', approved: false, source: 'ai' },
          youth: { label: '청년기 (25세)', ageNum: 25, imageUrl: '', approved: false, source: 'ai' },
          middle: { label: '중년기 (45세)', ageNum: 45, imageUrl: '', approved: false, source: 'ai' },
          senior: { label: '장년기 (65세)', ageNum: 65, imageUrl: '', approved: false, source: 'ai' },
          present: { label: '현재 (88세)', ageNum: 88, imageUrl: 'images/showcase-senior-memoir.jpg', approved: true, source: 'photo' }
        }
      },
      memoirChaptersSnapshot: [
        { id: 1, title: '제1장. 고향의 바람과 어린 시절', content: '1938년 경북 경주의 작은 흙담집에서 태어났다. 새벽마다 아궁이에 장작불을 지피시던 어머니의 따뜻한 손길과 장날 주머니에서 건네주시던 아버지의 정취가 평생 내 마음의 뿌리가 되었다.' },
        { id: 2, title: '제2장. 청춘의 열정과 상경', content: '스물다섯 살 봄, 보따리 하나 들고 완행열차에 올라 서울로 향했다. 밤낮없이 돌아가던 일터에서도 정직한 땀방울이면 못 이룰 것이 없다는 믿음으로 첫 월급봉투를 품에 안았다.' },
        { id: 3, title: '제3장. 반려자와의 인연과 가정', content: '이영자 여사를 만나 단칸방에서 살림을 시작했다. 가난했지만 아이들의 맑은 웃음소리가 울려 퍼질 때마다 작은 방은 대궐보다 찬란했다.' },
        { id: 4, title: '제4장. 시련의 강을 건너며', content: '사업과 생업의 큰 고비가 찾아와 세상이 무너지는 듯했을 때도, 가족들의 따뜻한 눈빛을 등불 삼아 묵묵히 버텨내며 다시 일어섰다.' },
        { id: 5, title: '제5장. 사랑하는 후손들에게 남기는 당부', content: '뿌리 깊은 나무는 바람에 흔들리지 않는다. 사랑하는 자녀와 손주들아, 서로를 아끼는 화목함과 부끄럼 없는 정직함으로 너희만의 푸른 숲을 가꾸어가거라. 고맙고 영원히 사랑한다.' }
      ],
      scenes: [],
      outputs: {
        fullVideoUrl: '', fullDurationSec: 240,
        shortsVideoUrl: '', shortsDurationSec: 75,
        finalMasterVideoUrl: '', finalMasterShortsUrl: '',
        posterImage: 'images/showcase-senior-memoir.jpg'
      },
      updatedAt: new Date().toISOString().slice(0, 10),
      updatedAtMs: Date.now()
    };
  }

  function ensureProjectStructure(p) {
    if (!p) return;
    p.protagonist = Object.assign({ name: '어르신', gender: 'female', birthYear: 1946, currentAge: 80, hometown: '' }, p.protagonist || {});
    p.settings = Object.assign({ targetDurationSec: 240, visualStyle: 'korean_cinematic_film', voiceMode: 'standard_female', bgmTheme: 'warm_piano_strings' }, p.settings || {});
    p.quota = Object.assign({ maxImageGen: 60, usedImageGen: 0, maxVideoClips: 20, usedVideoClips: 0 }, p.quota || {});
    p.outputs = Object.assign({ fullVideoUrl: '', fullDurationSec: 240, shortsVideoUrl: '', shortsDurationSec: 75, finalMasterVideoUrl: '', finalMasterShortsUrl: '', posterImage: 'images/showcase-senior-memoir.jpg' }, p.outputs || {});
    if (!p.characterAnchors || !p.characterAnchors.ages) {
      p.characterAnchors = {
        sourcePhotos: [],
        ages: {
          child: { label: '유년기 (8세)', ageNum: 8, imageUrl: '', approved: false, source: 'ai' },
          youth: { label: '청년기 (25세)', ageNum: 25, imageUrl: '', approved: false, source: 'ai' },
          middle: { label: '중년기 (45세)', ageNum: 45, imageUrl: '', approved: false, source: 'ai' },
          senior: { label: '장년기 (65세)', ageNum: 65, imageUrl: '', approved: false, source: 'ai' },
          present: { label: `현재 (${p.protagonist.currentAge}세)`, ageNum: p.protagonist.currentAge, imageUrl: '', approved: false, source: 'photo' }
        }
      };
    }
    if (!Array.isArray(p.supportingCast)) {
      p.supportingCast = [];
    }
    if (!Array.isArray(p.scenes)) p.scenes = [];
    p.scenes.forEach(sc => {
      if (typeof sc.includeProtagonist !== 'boolean') sc.includeProtagonist = true;
      if (!Array.isArray(sc.supportingCastIds)) sc.supportingCastIds = [];
    });
  }

  async function hydrateLinkedMemoirChapters(p) {
    if (!p || !p.memoirProjectId) return;
    if (Array.isArray(p.memoirChaptersSnapshot) && p.memoirChaptersSnapshot.some(c => c.content && c.content.length > 20)) return;

    // 1) localStorage 자서전 조회
    try {
      const raw = localStorage.getItem(MEMOIR_STORAGE_KEY);
      if (raw) {
        const list = JSON.parse(raw);
        const found = list.find(m => m.id === p.memoirProjectId);
        if (found && Array.isArray(found.chapters) && found.chapters.length) {
          p.memoirChaptersSnapshot = found.chapters.map(c => ({ id: c.id, title: c.title, subtitle: c.subtitle || '', content: c.content || '' }));
          return;
        }
      }
    } catch (e) {}

    // 2) Firestore memoir_projects 조회
    if (fbDb) {
      try {
        const doc = await fbDb.collection('memoir_projects').doc(p.memoirProjectId).get();
        if (doc.exists && Array.isArray(doc.data().chapters)) {
          p.memoirChaptersSnapshot = doc.data().chapters.map(c => ({ id: c.id, title: c.title, subtitle: c.subtitle || '', content: c.content || '' }));
        }
      } catch (e) {}
    }
  }

  async function persistCurrentDocu(silent) {
    if (!currentDocu) return;
    currentDocu.updatedAt = new Date().toISOString().slice(0, 10);
    currentDocu.updatedAtMs = Date.now();

    const idx = allDocuProjects.findIndex(x => x.id === currentDocu.id);
    if (idx >= 0) allDocuProjects[idx] = currentDocu;
    else allDocuProjects.unshift(currentDocu);

    try {
      localStorage.setItem(DOCU_STORAGE_KEY, JSON.stringify(allDocuProjects));
    } catch (e) {
      console.warn('[Docu LocalStorage Quota Warning]', e);
    }

    if (fbDb) {
      try {
        // DataURL 크기가 Firestore 1MB 문서 한도를 넘지 않도록 경량 사본 저장 (실제 업로드는 Storage URL 권장)
        const clone = JSON.parse(JSON.stringify(currentDocu));
        const approxSize = JSON.stringify(clone).length;
        if (approxSize > 850000) {
          (clone.scenes || []).forEach(s => {
            if (s.imageUrl && s.imageUrl.startsWith('data:') && s.imageUrl.length > 80000) {
              s.imageUrl = '';
            }
          });
        }
        await fbDb.collection('docu_projects').doc(currentDocu.id).set(clone, { merge: true });
      } catch (err) {
        console.warn('[Docu Firestore Save]', err);
      }
    }

    updateRuntimeStats();
    if (!silent) showToast('💾 클라우드에 저장되었습니다.');
  }

  function populateProjectSelector() {
    const sel = document.getElementById('docuProjectSelector');
    if (!sel) return;
    sel.innerHTML = allDocuProjects.map(p =>
      `<option value="${esc(p.id)}" ${currentDocu && p.id === currentDocu.id ? 'selected' : ''}>🎬 ${esc(p.title || p.id)}</option>`
    ).join('');
  }

  async function switchDocuProject(docuId) {
    const found = allDocuProjects.find(p => p.id === docuId);
    if (!found) return;
    currentDocu = found;
    ensureProjectStructure(currentDocu);
    await hydrateLinkedMemoirChapters(currentDocu);
    renderAll();
    showToast(`🎬 [${currentDocu.title}] 프로젝트를 불러왔습니다.`);
  }

  // =========================================================================
  // 2. 네비게이션 · 런타임 게이지 · 설정
  // =========================================================================
  function goToStep(stepNum) {
    activeStep = Math.max(1, Math.min(5, Number(stepNum) || 1));
    document.querySelectorAll('.step-section').forEach(el => {
      el.classList.toggle('active', Number(el.dataset.step) === activeStep);
    });
    document.querySelectorAll('.step-nav-btn, .topbar-step-pill').forEach(btn => {
      btn.classList.toggle('active', Number(btn.dataset.step) === activeStep);
    });
    if (activeStep === 2) renderStep2Images();
    if (activeStep === 3) renderStep3Media();
    if (activeStep === 4) renderStep4CapCutAndShorts();
    if (activeStep === 5) renderStep5Publish();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function calcTotalSec(scenes, isShorts) {
    const target = isShorts ? (scenes || []).filter(s => s.shortsSelected) : (scenes || []);
    const overhead = isShorts ? 5 : 7; // 오프닝+엔딩
    if (!target.length) return 0;
    return target.reduce((acc, sc) => acc + (global.YebaekCapCut ? global.YebaekCapCut.getSceneDuration(sc, isShorts) : (Number(sc.audioDurationSec) || 8)), overhead);
  }

  function updateRuntimeStats() {
    if (!currentDocu) return;
    const scenes = currentDocu.scenes || [];
    const fullSec = calcTotalSec(scenes, false);
    const shortsSec = calcTotalSec(scenes, true);
    const imgDone = scenes.filter(s => !!s.imageUrl).length;
    const i2vCnt = scenes.filter(s => s.motionMode === 'ai_i2v').length;

    const elFull = document.getElementById('statFullRuntime');
    const elShorts = document.getElementById('statShortsRuntime');
    const elSceneCnt = document.getElementById('statSceneSummary');
    const elFullBadge = document.getElementById('statFullZoneBadge');
    const elShortsBadge = document.getElementById('statShortsZoneBadge');

    if (elFull) elFull.textContent = formatMmSs(fullSec);
    if (elShorts) elShorts.textContent = formatMmSs(shortsSec);
    if (elSceneCnt) elSceneCnt.textContent = `${scenes.length}씬 · 이미지 ${imgDone}장 · AI모션 ${i2vCnt}컷`;

    if (elFullBadge) {
      if (fullSec >= 180 && fullSec <= 300) {
        elFullBadge.textContent = '✅ 3~5분 적정';
        elFullBadge.style.color = '#10b981';
      } else if (fullSec === 0) {
        elFullBadge.textContent = '대본 대기';
        elFullBadge.style.color = '#94a3b8';
      } else {
        elFullBadge.textContent = fullSec < 180 ? '⚠️ 3분 미만' : '⚠️ 5분 초과';
        elFullBadge.style.color = '#f59e0b';
      }
    }

    if (elShortsBadge) {
      if (shortsSec >= 55 && shortsSec <= 92) {
        elShortsBadge.textContent = '✅ 1~1.5분 적정';
        elShortsBadge.style.color = '#e5c36a';
      } else if (shortsSec === 0) {
        elShortsBadge.textContent = '미선별';
        elShortsBadge.style.color = '#94a3b8';
      } else {
        elShortsBadge.textContent = shortsSec < 55 ? '⚠️ 1분 미만' : '⚠️ 1분30초 초과';
        elShortsBadge.style.color = '#f59e0b';
      }
    }

    // 예상 원가 업데이트
    const estCostEl = document.getElementById('estApiCostDisplay');
    if (estCostEl) {
      const imgCost = scenes.length * 0.05;
      const vidCost = i2vCnt * 0.65;
      const ttsCost = currentDocu.settings.voiceMode === 'cloned_elder' ? 3.5 : 1.2;
      const totalUsd = imgCost + vidCost + ttsCost;
      const totalKrw = Math.round(totalUsd * 1380);
      estCostEl.textContent = `약 $${totalUsd.toFixed(1)} (약 ${totalKrw.toLocaleString()}원) · AI모션 ${i2vCnt}씬 + 켄번즈 ${scenes.length - i2vCnt}씬`;
    }
  }

  function updateEngineStatusBadge() {
    const el = document.getElementById('engineModeBadge');
    const subEl = document.getElementById('engineModeSubNote');
    const cfgBtn = document.getElementById('btnOpenEngineConfig');
    const worker = getWorkerUrl();
    const gKey = getGeminiKey();

    // 2번 본사 통합 워커 정책: 일반 코치 화면에서는 API 키 설정 버튼을 숨김 (관리자만 설정)
    if (cfgBtn) {
      cfgBtn.style.display = isAdminView ? 'block' : 'none';
    }
    if (!el) return;

    if (worker) {
      el.textContent = '🟢 본사 AI 스튜디오 자동 연결됨';
      el.style.background = 'rgba(16,185,129,0.22)';
      el.style.color = '#6ee7b7';
      if (subEl) subEl.textContent = '별도 API 키 입력 없이 바로 제작 가능합니다';
    } else if (!isAdminView) {
      el.textContent = '🟡 본사 AI 서버 연결 준비 중';
      el.style.background = 'rgba(245,158,11,0.2)';
      el.style.color = '#fde68a';
      if (subEl) subEl.textContent = '본사 관리자홈(4-4) 워커 연결 시 자동 활성화';
    } else if (gKey) {
      el.textContent = '🔵 관리자 직결 모드 (Gemini API 활성)';
      el.style.background = 'rgba(59,130,246,0.22)';
      el.style.color = '#93c5fd';
      if (subEl) subEl.textContent = '본사 Cloud Run 워커 연결 전 관리자 테스트 중';
    } else {
      el.textContent = '⚪ 관리자 AI 연결 설정 필요';
      el.style.background = 'rgba(148,163,184,0.22)';
      el.style.color = '#e2e8f0';
      if (subEl) subEl.textContent = '워커 URL 또는 관리자 테스트 키를 등록하세요';
    }
  }

  function openEngineConfigModal() {
    if (!isAdminView) {
      alert('본사 통합 AI 서버 설정은 관리자 전용입니다.\n관리자홈 [04. 디지털 자서전 > 4-4. 일대기 다큐 스튜디오]에서 연결됩니다.');
      return;
    }
    const m = document.getElementById('engineConfigModal');
    if (!m) return;
    document.getElementById('cfgWorkerUrl').value = getWorkerUrl();
    document.getElementById('cfgWorkerKey').value = getWorkerKey();
    document.getElementById('cfgGeminiKey').value = getGeminiKey();
    m.style.display = 'flex';
  }

  function closeEngineConfigModal() {
    const m = document.getElementById('engineConfigModal');
    if (m) m.style.display = 'none';
  }

  function saveEngineConfig() {
    const wUrl = (document.getElementById('cfgWorkerUrl').value || '').trim().replace(/\/+$/, '');
    const wKey = (document.getElementById('cfgWorkerKey').value || '').trim();
    const gKey = (document.getElementById('cfgGeminiKey').value || '').trim();

    if (wUrl) localStorage.setItem(WORKER_URL_STORAGE, wUrl); else localStorage.removeItem(WORKER_URL_STORAGE);
    if (wKey) localStorage.setItem(WORKER_KEY_STORAGE, wKey); else localStorage.removeItem(WORKER_KEY_STORAGE);
    if (gKey) localStorage.setItem(GEMINI_KEY_STORAGE, gKey); else localStorage.removeItem(GEMINI_KEY_STORAGE);

    updateEngineStatusBadge();
    closeEngineConfigModal();
    showToast('✅ AI 엔진 연결 설정이 저장되었습니다.');
  }

  // =========================================================================
  // 3. 1단계: 시나리오 대본 생성 (워커 → Gemini API 직결 → 자서전 스마트 분해 폴백)
  // =========================================================================
  function renderStep1Script() {
    if (!currentDocu) return;
    const p = currentDocu;
    document.getElementById('headerProjectTitle').textContent = p.title || '일대기 다큐드라마';
    document.getElementById('s1ProtagonistName').value = p.protagonist.name || '';
    document.getElementById('s1BirthYear').value = p.protagonist.birthYear || 1946;
    document.getElementById('s1CurrentAge').value = p.protagonist.currentAge || 80;
    document.getElementById('s1Gender').value = p.protagonist.gender || 'female';
    document.getElementById('s1TargetDuration').value = String(p.settings.targetDurationSec || 240);
    document.getElementById('s1VisualStyle').value = p.settings.visualStyle || 'korean_cinematic_film';

    // 자서전 원문 표시
    const srcEl = document.getElementById('memoirSourcePreview');
    const chapters = p.memoirChaptersSnapshot || [];
    if (srcEl) {
      if (chapters.length) {
        srcEl.innerHTML = chapters.map((c, i) => `
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px; margin-bottom:8px;">
            <div style="font-weight:850; font-size:0.82rem; color:#1e3d2f; margin-bottom:4px;">${esc(c.title || `제${i + 1}장`)}</div>
            <div style="font-size:0.8rem; color:#475569; line-height:1.55; white-space:pre-line;">${esc(c.content || '(원고 내용 없음)')}</div>
          </div>
        `).join('');
      } else {
        srcEl.innerHTML = `<textarea id="s1ManualBioInput" rows="5" class="studio-input" placeholder="연동된 자서전 원고가 없습니다. 여기에 어르신의 생애 줄거리(고향·청년기·가족·시련·당부 말씀)를 붙여넣으신 뒤 [AI 시나리오 생성]을 눌러 주세요.">${esc(p.manualBioText || '')}</textarea>`;
      }
    }

    renderSceneScriptCards();
  }

  function syncStep1MetaFromInputs() {
    if (!currentDocu) return;
    currentDocu.protagonist.name = (document.getElementById('s1ProtagonistName').value || '').trim() || '어르신';
    currentDocu.protagonist.birthYear = parseInt(document.getElementById('s1BirthYear').value, 10) || 1946;
    currentDocu.protagonist.currentAge = parseInt(document.getElementById('s1CurrentAge').value, 10) || 80;
    currentDocu.protagonist.gender = document.getElementById('s1Gender').value || 'female';
    currentDocu.settings.targetDurationSec = parseInt(document.getElementById('s1TargetDuration').value, 10) || 240;
    currentDocu.settings.visualStyle = document.getElementById('s1VisualStyle').value || 'korean_cinematic_film';
    const manualEl = document.getElementById('s1ManualBioInput');
    if (manualEl) currentDocu.manualBioText = manualEl.value;
    if (currentDocu.characterAnchors && currentDocu.characterAnchors.ages && currentDocu.characterAnchors.ages.present) {
      currentDocu.characterAnchors.ages.present.label = `현재 (${currentDocu.protagonist.currentAge}세)`;
      currentDocu.characterAnchors.ages.present.ageNum = currentDocu.protagonist.currentAge;
    }
  }

  async function generateScenarioWithAi() {
    syncStep1MetaFromInputs();
    const btn = document.getElementById('btnGenScenario');
    const origText = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '⏳ 자서전 분석 · 3~5분 시나리오 집필 중...'; }

    const p = currentDocu;
    const targetSec = p.settings.targetDurationSec || 240;
    const sceneCount = targetSec <= 190 ? 22 : targetSec >= 290 ? 32 : 26;
    const sourceText = (p.memoirChaptersSnapshot && p.memoirChaptersSnapshot.length)
      ? p.memoirChaptersSnapshot.map(c => `[${c.title}]\n${c.content || ''}`).join('\n\n')
      : (p.manualBioText || `${p.protagonist.name} 어르신의 80년 일대기.`);

    try {
      let generatedScenes = null;

      // 1순위: Cloud Run 워커 호출
      const workerUrl = getWorkerUrl();
      if (workerUrl) {
        try {
          const res = await fetch(`${workerUrl}/api/v1/scenario/generate`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Coach-Token': (currentCoach && currentCoach.token) || '',
              'X-Worker-Key': getWorkerKey()
            },
            body: JSON.stringify({
              docu_id: p.id,
              protagonist: p.protagonist,
              target_duration_sec: targetSec,
              scene_count: sceneCount,
              visual_style: p.settings.visualStyle,
              memoir_text: sourceText
            })
          });
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.scenes) && data.scenes.length) {
              generatedScenes = data.scenes;
            }
          }
        } catch (wErr) {
          console.warn('[Worker Scenario Fallback]', wErr);
        }
      }

      // 2순위: 관리자 화면 직결 Gemini API 호출 (코치 화면에서는 본사 워커만 사용)
      const geminiKey = isAdminView ? getGeminiKey() : '';
      if (!generatedScenes && geminiKey) {
        try {
          generatedScenes = await callGeminiDirectScenario(geminiKey, p, sourceText, sceneCount, targetSec);
        } catch (gErr) {
          console.warn('[Gemini Direct Scenario Fallback]', gErr);
          showToast('⚠️ Gemini API 호출 지연으로 지능형 자서전 분해 엔진을 사용합니다.', 'warn');
        }
      }

      // 3순위: 오프라인 / 키 미등록 시 자서전 원문 기반 고품격 5막 시나리오 자동 생성
      if (!generatedScenes || !generatedScenes.length) {
        generatedScenes = buildSmartLocalScenario(p, sourceText, sceneCount);
      }

      currentDocu.scenes = normalizeGeneratedScenes(generatedScenes, p);
      if (Array.isArray(currentDocu.supportingCast) && currentDocu.supportingCast.length) {
        autoMatchSupportingCastToScenes(false);
      }
      currentDocu.status = 'step1_script';
      await persistCurrentDocu(true);
      renderSceneScriptCards();
      updateRuntimeStats();
      showToast(`✨ ${currentDocu.scenes.length}개 씬(약 ${formatMmSs(calcTotalSec(currentDocu.scenes, false))}) 시나리오 대본이 생성되었습니다!`);
    } catch (err) {
      alert('시나리오 생성 중 오류가 발생했습니다: ' + err.message);
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = origText; }
    }
  }

  // 브라우저 CORS 100% 통과 실시간 Gemini 가용 모델 자동 탐색 캐시
  let _discoveredModelsCache = null;

  async function discoverGeminiModels(apiKey) {
    if (_discoveredModelsCache && _discoveredModelsCache.key === apiKey) {
      return _discoveredModelsCache;
    }
    const textModels = [];
    const imageModels = [];
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
      if (res.ok) {
        const data = await res.json();
        const models = Array.isArray(data.models) ? data.models : [];
        models.forEach(m => {
          const id = String(m.name || '').replace(/^models\//, '');
          const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
          if (!methods.includes('generateContent')) return;
          if (/image|nano-banana/i.test(id)) {
            imageModels.push(id);
          } else if (/gemini-/i.test(id) && !/embedding|tts|transcribe|live|audio|vision/i.test(id)) {
            textModels.push(id);
          }
        });
      }
    } catch (e) {
      console.warn('[Model Discovery Fallback]', e);
    }

    // 최신 이미지 생성 모델 우선순위 정렬
    const imgPriority = [
      'gemini-nano-banana-2.1',
      'gemini-3-pro-image-preview',
      'gemini-3-pro-image',
      'gemini-3.1-flash-image-preview',
      'gemini-3.1-flash-lite-image',
      'gemini-2.5-flash-image',
      'gemini-2.5-flash-image-preview',
      'gemini-2.0-flash-exp-image-generation'
    ];
    const sortedImages = [];
    imgPriority.forEach(p => { if (imageModels.includes(p)) sortedImages.push(p); });
    imageModels.forEach(id => { if (!sortedImages.includes(id)) sortedImages.push(id); });
    // 탐색 목록이 비었더라도 표준 후보군 포함
    imgPriority.forEach(p => { if (!sortedImages.includes(p)) sortedImages.push(p); });

    const txtPriority = ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash'];
    const sortedText = [];
    txtPriority.forEach(p => { if (textModels.includes(p)) sortedText.push(p); });
    textModels.forEach(id => { if (!sortedText.includes(id)) sortedText.push(id); });
    txtPriority.forEach(p => { if (!sortedText.includes(p)) sortedText.push(p); });

    _discoveredModelsCache = { key: apiKey, imageModels: sortedImages, textModels: sortedText };
    return _discoveredModelsCache;
  }

  async function callGeminiDirectScenario(apiKey, project, sourceText, sceneCount, targetSec) {
    const styleDesc = STYLE_PROMPTS[project.settings.visualStyle] || STYLE_PROMPTS.korean_cinematic_film;
    const prompt = `당신은 대한민국 최고 수준의 명문가문 일대기 다큐드라마(인간극장/KBS 스페셜 스타일) 시나리오 작가입니다.
아래 자서전 원문을 바탕으로 총 ${Math.round(targetSec / 60)}분 분량(정확히 ${sceneCount}개 씬, 5막 구성)의 감동적인 다큐드라마 시나리오를 순수 JSON 배열로만 출력하세요.

[주인공 정보]
- 성함: ${project.protagonist.name}
- 성별: ${project.protagonist.gender === 'male' ? '남성' : '여성'}
- 출생연도: ${project.protagonist.birthYear}년 (현재 ${project.protagonist.currentAge}세)
- 화풍: ${styleDesc}

[자서전 원문]
${sourceText.slice(0, 12000)}

[출력 규칙 — 반드시 아래 스키마의 JSON 배열만 반환]
[
  {
    "sceneNo": 1,
    "act": 1,
    "actLabel": "1막 · 고향과 유년",
    "eraYear": "1946년",
    "ageStage": "child",
    "narration": "한국어 다큐 나레이션 1~2문장 (35~55자, 자연스럽게 낭독 시 약 8~10초)",
    "subtitle": "화면 하단 2줄 자막 (줄바꿈 \\n 포함)",
    "visualDesc": "한국어 시대 배경·장소·소품 묘사 (예: 1963년 경주 옛 기차역 승강장, 증기기관차 연기, 보따리)",
    "actingDirection": "한국어 배우 연기 지시 (예: 기차 창밖을 바라보며 눈시울이 붉어지다 결연히 주먹을 쥐고 고개를 든다)",
    "actingPromptEn": "Detailed English character acting & micro-expression instruction for video AI (e.g. looks thoughtfully out the misty train window, eyes glistening with quiet determination, slowly clenches fist and lifts chin)",
    "actingStyle": "silent_emotion",
    "dialogueLine": "",
    "imagePromptEn": "Detailed English prompt keeping protagonist face consistent with reference portrait for this age, strictly authentic South Korean historical period background & clothing (never Japanese or Chinese), ${styleDesc}",
    "cameraMotion": "slow_push_in",
    "motionMode": "ai_i2v",
    "shortsSelected": true
  }
]
- ageStage는 반드시 "child", "youth", "middle", "senior", "present" 중 하나를 연대기순으로 사용하세요.
- actingStyle은 기본 "silent_emotion"(무성 감정·행동 연기)을 사용하되, 기차역·비·가족 웃음 등 현장음이 감동을 주는 3~4개 씬은 "ambient_sound", 에필로그 마지막 감동 한마디 1~2개 씬은 "dialogue_lip"(이때 dialogueLine에 15자 이내 짧은 한국어 직접 대사 기입)을 사용하세요.
- cameraMotion은 "slow_push_in", "slow_zoom_out", "gentle_pan_right", "gentle_pan_left" 중 선택하세요.
- motionMode는 전체 씬 중 핵심 감정·연기 씬 약 45~50%만 "ai_i2v", 나머지는 "ken_burns"로 배분하세요.
- shortsSelected는 1분~1분 30초 숏츠용 하이라이트(훅+절정+감동 에필로그)로 가장 울림이 큰 9~10개 씬에만 true로 설정하세요.`;

    // 브라우저 CORS 안전한 표준 v1beta generateContent + 가용 최신 모델 자동 탐색
    const discovered = await discoverGeminiModels(apiKey);
    const candidates = discovered.textModels.slice(0, 4);
    let lastErr = null;

    for (const modelName of candidates) {
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' }
          })
        });
        if (!res.ok) {
          lastErr = new Error(`${modelName} HTTP ${res.status}`);
          continue;
        }
        const data = await res.json();
        const rawText = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text) || '';
        if (!rawText) continue;
        const cleanJson = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        const parsed = JSON.parse(cleanJson);
        return Array.isArray(parsed) ? parsed : (parsed.scenes || []);
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('Gemini 시나리오 생성 실패');
  }

  function buildSmartLocalScenario(project, sourceText, sceneCount) {
    const birth = Number(project.protagonist.birthYear) || 1946;
    const pName = project.protagonist.name || '어르신';
    const genderEn = project.protagonist.gender === 'male' ? 'Korean man' : 'Korean woman';
    const styleDesc = STYLE_PROMPTS[project.settings.visualStyle] || STYLE_PROMPTS.korean_cinematic_film;

    const actConfigs = [
      { act: 1, actLabel: '1막 · 고향과 유년의 기억', ageStage: 'child', year: birth + 8, roleEn: project.protagonist.gender === 'male' ? '8-year-old Korean boy' : '8-year-old Korean girl', sceneEnv: 'traditional Korean village hanok courtyard at golden sunrise, warm nostalgic memory' },
      { act: 2, actLabel: '2막 · 청춘의 도전과 땀방울', ageStage: 'youth', year: birth + 24, roleEn: `25-year-old young ${genderEn}`, sceneEnv: 'vintage Korean city street and train station in nostalgic golden dusk, hopeful determination' },
      { act: 3, actLabel: '3막 · 사랑과 가문의 탄생', ageStage: 'youth', year: birth + 29, roleEn: `late 20s ${genderEn}`, sceneEnv: 'warm vintage Korean home dinner table with loving spouse and young children, soft warm tungsten glow' },
      { act: 4, actLabel: '4막 · 시련의 강과 굳건한 뿌리', ageStage: 'middle', year: birth + 45, roleEn: `45-year-old middle-aged ${genderEn}`, sceneEnv: 'rainy evening Korean workshop window, contemplative resolute expression turning toward warm morning light' },
      { act: 5, actLabel: '5막 · 황혼의 미소와 후손에게 남기는 헌사', ageStage: 'present', year: new Date().getFullYear(), roleEn: `${project.protagonist.currentAge}-year-old dignified Korean elder`, sceneEnv: 'sunlit serene Korean living room holding hardcover family memoir book, gentle proud smile' }
    ];

    // 자서전 5챕터 문장들을 5막으로 분배
    const chapters = (project.memoirChaptersSnapshot && project.memoirChaptersSnapshot.length >= 5)
      ? project.memoirChaptersSnapshot
      : actConfigs.map((a, i) => ({ title: a.actLabel, content: sourceText.slice(i * 120, (i + 1) * 240) || `${pName}의 ${a.actLabel} 이야기.` }));

    const scenes = [];
    const perAct = Math.max(4, Math.round(sceneCount / 5));
    const motions = ['slow_push_in', 'gentle_pan_right', 'slow_zoom_out', 'gentle_pan_left'];

    let no = 1;
    actConfigs.forEach((cfg, actIdx) => {
      const ch = chapters[actIdx] || chapters[chapters.length - 1];
      const rawSentences = String(ch.content || '')
        .split(/(?<=[.!?다요])\s+|\n+/)
        .map(s => s.trim())
        .filter(s => s.length > 10);

      const fallbackTemplates = [
        `${cfg.year}년, ${pName}의 삶에 잊지 못할 새로운 계절이 찾아왔다.`,
        `그 시절의 땀방울과 고요한 다짐은 오늘날 가문을 지탱하는 깊은 뿌리가 되었다.`,
        `사랑하는 가족의 눈빛을 떠올리며 묵묵히 한 걸음씩 걸어온 세월이었다.`,
        `돌아보면 모든 순간이 서로를 품어준 가장 빛나는 보물 같은 기억으로 남아 있다.`,
        `세월이 흘러도 변치 않는 마음의 결이 대를 이어 후손들에게 전해지기를 소망한다.`
      ];

      for (let k = 0; k < perAct; k++) {
        const nar = rawSentences[k] || fallbackTemplates[k % fallbackTemplates.length];
        const mid = Math.floor(nar.length / 2);
        const splitIdx = nar.indexOf(' ', mid);
        const sub = splitIdx > 0 ? `${nar.slice(0, splitIdx)}\n${nar.slice(splitIdx + 1)}` : nar;
        const isSeniorTransition = (cfg.act === 5 && k < Math.floor(perAct / 2));
        const ageKey = isSeniorTransition ? 'senior' : cfg.ageStage;
        const eraYr = isSeniorTransition ? (birth + 65) : (cfg.year + k * 2);
        const isKeyScene = (k === 0 || k === perAct - 1);

        const actActingKo = [
          '어머니를 바라보며 수줍게 미소 짓고 작은 손으로 마당의 햇살을 만진다',
          '기차역 플랫폼에서 멀리 지평선을 바라보다 결연히 숨을 고르고 발걸음을 내딛는다',
          '반려자와 마주 보며 환하게 웃고 아이의 머리를 다정하게 쓰다듬는다',
          '비 내리는 창가에서 깊은 한숨을 내쉬다 결연한 눈빛으로 고개를 들어 앞을 바라본다',
          '완성된 자서전을 품에 안고 가족들을 향해 따뜻하게 미소 지으며 고개를 끄덕인다'
        ][cfg.act - 1] || '차분하고 진심 어린 눈빛으로 천천히 고개를 돌리며 미소 짓는다';
        const actActingEn = [
          'looks warmly toward mother with a shy innocent smile, gentle natural head turn while morning mist drifts softly',
          'gazes steadfastly down the railway horizon, takes a deep determined breath and steps forward with quiet resolve',
          'exchanges a warm loving glance with spouse, laughs softly and gently pats the child on the shoulder',
          'watches raindrops on the window with contemplative emotion, then raises eyes with renewed quiet strength',
          'holds the leather memoir close to chest, looks toward family with glistening proud eyes and speaks gently'
        ][cfg.act - 1] || 'subtle natural emotional acting, warm eye contact and gentle breathing';
        const isLastScene = (cfg.act === 5 && k === perAct - 1);
        const eraStr = `${Math.min(eraYr, new Date().getFullYear())}년`;

        scenes.push({
          sceneNo: no,
          act: cfg.act,
          actLabel: cfg.actLabel,
          eraYear: eraStr,
          ageStage: ageKey,
          narration: nar,
          subtitle: sub,
          visualDesc: `${eraStr} ${cfg.actLabel} — ${nar.slice(0, 42)}`,
          actingDirection: actActingKo,
          actingPromptEn: actActingEn,
          actingStyle: isLastScene ? 'dialogue_lip' : (cfg.act === 2 || cfg.act === 4 ? 'ambient_sound' : 'silent_emotion'),
          dialogueLine: isLastScene ? '사랑한다, 우리 아이들아. 고맙다.' : '',
          imagePromptEn: `${getKoreanEraContext(eraStr)}, ${cfg.roleEn} matching protagonist reference portrait, ${cfg.sceneEnv}, ${styleDesc}`,
          cameraMotion: motions[(no - 1) % motions.length],
          motionMode: isKeyScene ? 'ai_i2v' : 'ken_burns',
          shortsSelected: (k === 0 || isLastScene)
        });
        no++;
      }
    });

    return scenes;
  }

  function normalizeGeneratedScenes(rawScenes, project) {
    let shortsSeq = 1;
    return rawScenes.map((s, idx) => {
      const nar = String(s.narration || '').trim();
      const estSec = Math.max(5.5, Math.min(13.5, Number((nar.length / 4.4).toFixed(1))));
      const isShorts = !!s.shortsSelected;
      return {
        sceneNo: idx + 1,
        act: Number(s.act) || Math.min(5, Math.floor((idx / Math.max(1, rawScenes.length)) * 5) + 1),
        actLabel: s.actLabel || `제${Number(s.act) || 1}막`,
        eraYear: s.eraYear || `${(project.protagonist.birthYear || 1946) + idx * 3}년`,
        ageStage: AGE_META[s.ageStage] ? s.ageStage : 'present',
        narration: nar,
        subtitle: s.subtitle || nar,
        visualDesc: s.visualDesc || '',
        actingDirection: s.actingDirection || '자연스러운 표정 변화와 따뜻한 시선으로 감정을 표현한다',
        actingPromptEn: s.actingPromptEn || 'natural authentic emotional acting, subtle facial expression and gentle movement',
        actingStyle: ACTING_STYLE_META[s.actingStyle] ? s.actingStyle : 'silent_emotion',
        dialogueLine: s.dialogueLine || '',
        imagePromptEn: s.imagePromptEn || '',
        cameraMotion: s.cameraMotion || 'slow_push_in',
        motionMode: s.motionMode === 'ai_i2v' ? 'ai_i2v' : 'ken_burns',
        imageUrl: s.imageUrl || '',
        videoClipUrl: s.videoClipUrl || '',
        audioUrl: s.audioUrl || '',
        audioDurationSec: Number(s.audioDurationSec) || estSec,
        includeProtagonist: s.includeProtagonist !== false,
        supportingCastIds: Array.isArray(s.supportingCastIds) ? s.supportingCastIds : [],
        shortsSelected: isShorts,
        shortsOrder: isShorts ? (shortsSeq++) : 0
      };
    });
  }

  function renderSceneScriptCards() {
    const wrap = document.getElementById('scriptScenesContainer');
    if (!wrap || !currentDocu) return;
    const scenes = currentDocu.scenes || [];
    if (!scenes.length) {
      wrap.innerHTML = `
        <div style="text-align:center; padding:42px 20px; background:#fff; border:1.5px dashed #cbd5e1; border-radius:14px; color:#64748b;">
          <div style="font-size:2rem; margin-bottom:8px;">📝</div>
          <div style="font-weight:850; color:#14281f; margin-bottom:6px;">아직 작성된 시나리오 대본이 없습니다</div>
          <div style="font-size:0.84rem; margin-bottom:14px;">상단의 <strong>[🤖 AI 시나리오 대본 자동 생성]</strong> 버튼을 누르면 완성된 자서전을 3~5분(5막) 다큐 대본으로 자동 구성합니다.</div>
        </div>
      `;
      return;
    }

    wrap.innerHTML = scenes.map((sc, idx) => {
      const ageInfo = AGE_META[sc.ageStage] || AGE_META.present;
      return `
        <div class="scene-card" data-idx="${idx}">
          <div class="scene-card-head">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span class="scene-no-pill">SCENE ${String(idx + 1).padStart(2, '0')}</span>
              <span style="font-size:0.78rem; font-weight:850; color:#1e3d2f;">${esc(sc.actLabel)}</span>
              <input type="text" class="mini-input" style="width:76px;" value="${esc(sc.eraYear)}" onchange="DocuApp.updateSceneField(${idx}, 'eraYear', this.value)" title="시대 연도" />
              <select class="mini-input" style="border-color:${ageInfo.badgeColor}; color:${ageInfo.badgeColor}; font-weight:800;" onchange="DocuApp.updateSceneField(${idx}, 'ageStage', this.value)">
                <option value="child" ${sc.ageStage === 'child' ? 'selected' : ''}>👶 유년기 (8세)</option>
                <option value="youth" ${sc.ageStage === 'youth' ? 'selected' : ''}>🧑 청년기 (25세)</option>
                <option value="middle" ${sc.ageStage === 'middle' ? 'selected' : ''}>👨 중년기 (45세)</option>
                <option value="senior" ${sc.ageStage === 'senior' ? 'selected' : ''}>🧓 장년기 (65세)</option>
                <option value="present" ${sc.ageStage === 'present' ? 'selected' : ''}>👴 현재 (${currentDocu.protagonist.currentAge}세)</option>
              </select>
              <span style="font-size:0.74rem; color:#64748b; font-weight:700;">⏱️ ${Number(sc.audioDurationSec || 8).toFixed(1)}초</span>
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
              <label style="display:inline-flex; align-items:center; gap:4px; font-size:0.74rem; font-weight:800; color:#92400e; background:#fef3c7; padding:3px 8px; border-radius:999px; cursor:pointer;">
                <input type="checkbox" ${sc.shortsSelected ? 'checked' : ''} onchange="DocuApp.updateSceneField(${idx}, 'shortsSelected', this.checked)" />
                📱 숏츠 후보
              </label>
              <button type="button" class="icon-btn" onclick="DocuApp.moveScene(${idx}, -1)" title="위로">▲</button>
              <button type="button" class="icon-btn" onclick="DocuApp.moveScene(${idx}, 1)" title="아래로">▼</button>
              <button type="button" class="icon-btn danger" onclick="DocuApp.removeScene(${idx})" title="삭제">✕</button>
            </div>
          </div>
          <div style="display:grid; grid-template-columns:1.2fr 1fr; gap:10px; margin-top:10px;">
            <div>
              <label class="field-lbl">🎙️ 나레이션 대본 (수정 시 예상 러닝타임 자동 계산)</label>
              <textarea rows="2" class="studio-input" oninput="DocuApp.updateSceneField(${idx}, 'narration', this.value)">${esc(sc.narration)}</textarea>
            </div>
            <div>
              <label class="field-lbl">💬 화면 하단 자막 (2줄 권장)</label>
              <textarea rows="2" class="studio-input" oninput="DocuApp.updateSceneField(${idx}, 'subtitle', this.value)">${esc(sc.subtitle)}</textarea>
            </div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1.3fr 140px; gap:8px; margin-top:8px;">
            <div>
              <label class="field-lbl">🏛️ 시대 배경 · 장소 묘사 (한글)</label>
              <input type="text" class="studio-input" value="${esc(sc.visualDesc)}" oninput="DocuApp.updateSceneField(${idx}, 'visualDesc', this.value)" />
            </div>
            <div>
              <label class="field-lbl">🎨 AI 이미지 생성 프롬프트 (영문 · 한국 시대 고증 자동 결합)</label>
              <input type="text" class="studio-input" style="font-size:0.76rem; font-family:monospace;" value="${esc(sc.imagePromptEn)}" oninput="DocuApp.updateSceneField(${idx}, 'imagePromptEn', this.value)" />
            </div>
            <div>
              <label class="field-lbl">🎥 카메라 무빙</label>
              <select class="studio-input" onchange="DocuApp.updateSceneField(${idx}, 'cameraMotion', this.value)">
                <option value="slow_push_in" ${sc.cameraMotion === 'slow_push_in' ? 'selected' : ''}>서서히 줌인</option>
                <option value="slow_zoom_out" ${sc.cameraMotion === 'slow_zoom_out' ? 'selected' : ''}>서서히 줌아웃</option>
                <option value="gentle_pan_right" ${sc.cameraMotion === 'gentle_pan_right' ? 'selected' : ''}>오른쪽 패닝</option>
                <option value="gentle_pan_left" ${sc.cameraMotion === 'gentle_pan_left' ? 'selected' : ''}>왼쪽 패닝</option>
              </select>
            </div>
          </div>
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:9px; padding:8px 10px; margin-top:8px; display:grid; grid-template-columns:1.25fr 1.15fr 150px; gap:8px; align-items:end;">
            <div>
              <label class="field-lbl" style="color:#3730a3;">🎭 캐릭터 연기 지시 (표정 · 행동 · 감정 — 3단계 영상 AI가 그대로 연기)</label>
              <input type="text" class="studio-input" value="${esc(sc.actingDirection || '')}" placeholder="예: 창밖을 보며 눈시울이 붉어지다 결연히 주먹을 쥔다" oninput="DocuApp.updateSceneField(${idx}, 'actingDirection', this.value)" />
            </div>
            <div>
              <label class="field-lbl" style="color:#475569;">${sc.actingStyle === 'dialogue_lip' ? '🗣️ 캐릭터 직접 대사 (립싱크 발화 · 15자 이내 권장)' : '🎬 영문 연기 지시 (I2V 모델 전달용)'}</label>
              ${sc.actingStyle === 'dialogue_lip'
                ? `<input type="text" class="studio-input" style="border-color:#d97706; background:#fffbeb;" value="${esc(sc.dialogueLine || '')}" placeholder="예: 사랑한다, 우리 아이들아." oninput="DocuApp.updateSceneField(${idx}, 'dialogueLine', this.value)" />`
                : `<input type="text" class="studio-input" style="font-size:0.75rem; font-family:monospace;" value="${esc(sc.actingPromptEn || '')}" oninput="DocuApp.updateSceneField(${idx}, 'actingPromptEn', this.value)" />`}
            </div>
            <div>
              <label class="field-lbl">🎬 연기 연출 모드</label>
              <select class="studio-input" style="font-size:0.77rem; font-weight:800;" onchange="DocuApp.updateSceneActingStyle(${idx}, this.value)">
                <option value="silent_emotion" ${(sc.actingStyle || 'silent_emotion') === 'silent_emotion' ? 'selected' : ''}>🎭 무성 감정 연기</option>
                <option value="ambient_sound" ${sc.actingStyle === 'ambient_sound' ? 'selected' : ''}>🔊 현장음 포함 연기</option>
                <option value="dialogue_lip" ${sc.actingStyle === 'dialogue_lip' ? 'selected' : ''}>🗣️ 포인트 대사·립싱크</option>
              </select>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  function updateSceneField(idx, field, val) {
    if (!currentDocu || !currentDocu.scenes[idx]) return;
    const sc = currentDocu.scenes[idx];
    sc[field] = val;
    if (field === 'narration') {
      sc.audioDurationSec = Math.max(4.5, Math.min(16, Number((String(val).length / 4.4).toFixed(1))));
    }
    if (field === 'shortsSelected' && val && !sc.shortsOrder) {
      sc.shortsOrder = currentDocu.scenes.filter(s => s.shortsSelected).length;
    }
    updateRuntimeStats();
    persistCurrentDocu(true);
  }

  function addBlankScene() {
    if (!currentDocu) return;
    const n = currentDocu.scenes.length + 1;
    currentDocu.scenes.push({
      sceneNo: n, act: 5, actLabel: '추가 씬', eraYear: `${new Date().getFullYear()}년`, ageStage: 'present',
      narration: '새로운 나레이션 대사를 입력해 주세요.', subtitle: '새로운 자막을 입력해 주세요.',
      visualDesc: '장면 묘사', imagePromptEn: 'Korean warm documentary cinema still',
      cameraMotion: 'slow_push_in', motionMode: 'ken_burns',
      imageUrl: '', videoClipUrl: '', audioUrl: '', audioDurationSec: 7.5, shortsSelected: false, shortsOrder: 0
    });
    renderSceneScriptCards();
    persistCurrentDocu(true);
  }

  function removeScene(idx) {
    if (!currentDocu || !confirm('이 씬을 삭제하시겠습니까?')) return;
    currentDocu.scenes.splice(idx, 1);
    currentDocu.scenes.forEach((s, i) => { s.sceneNo = i + 1; });
    renderSceneScriptCards();
    persistCurrentDocu(true);
  }

  function moveScene(idx, dir) {
    if (!currentDocu) return;
    const target = idx + dir;
    if (target < 0 || target >= currentDocu.scenes.length) return;
    const arr = currentDocu.scenes;
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    arr.forEach((s, i) => { s.sceneNo = i + 1; });
    renderSceneScriptCards();
    persistCurrentDocu(true);
  }

  async function confirmStep1AndProceed() {
    syncStep1MetaFromInputs();
    if (!currentDocu.scenes.length) {
      alert('먼저 [🤖 AI 시나리오 대본 자동 생성]을 실행하거나 씬을 추가해 주세요.');
      return;
    }
    currentDocu.status = 'step2_images';
    await persistCurrentDocu(true);
    showToast('✅ 1단계 시나리오 대본 확정 완료! 2단계 연령별 캐릭터·이미지 생성으로 이동합니다.');
    goToStep(2);
  }

  // =========================================================================
  // 4. 2단계: 주인공 사진 참조(연령별) + 등장인물(가족·조연) 사진 참조 & 씬 이미지 생성
  // =========================================================================
  // 업로드/원격 사진의 base64 캐시 (Firebase URL이어도 100% 실제 이미지 바이너리를 AI에 전달 보장)
  const _photoBase64Cache = {};

  const ROLE_PRESETS = {
    wife:       { role: '아내',     icon: '👩', keywords: '아내, 집사람, 부인, 반려자, 결혼, 신부, 부부, 여사' },
    husband:    { role: '남편',     icon: '👨', keywords: '남편, 신랑, 반려자, 결혼, 부부, 가장' },
    son:        { role: '아들',     icon: '👦', keywords: '아들, 장남, 차남, 아이들, 자녀, 식구, 가족' },
    daughter:   { role: '딸',       icon: '👧', keywords: '딸, 장녀, 차녀, 아이들, 자녀, 식구, 가족' },
    mother:     { role: '어머니',   icon: '👵', keywords: '어머니, 엄마, 어미, 모친' },
    father:     { role: '아버지',   icon: '👴', keywords: '아버지, 아빠, 부친, 선친' },
    grandchild: { role: '손주',     icon: '🧒', keywords: '손주, 손자, 손녀, 후손' },
    custom:     { role: '등장인물', icon: '🧑', keywords: '' }
  };

  function isDefaultDemoPhoto(url) {
    return !url || /^images\/(showcase-|living-funeral-)/i.test(String(url).trim());
  }

  function setStep2ErrorBanner(htmlMsg) {
    const el = document.getElementById('step2ErrorBanner');
    if (!el) return;
    if (!htmlMsg) {
      el.style.display = 'none';
      el.innerHTML = '';
    } else {
      el.style.display = 'block';
      el.innerHTML = htmlMsg;
    }
  }

  function compressImageFileToDataUrl(file, maxDim) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let w = img.width, h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) { h = Math.round(h * (maxDim / w)); w = maxDim; }
            else { w = Math.round(w * (maxDim / h)); h = maxDim; }
          }
          canvas.width = w;
          canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.88));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  // 어떤 형태의 이미지(dataURL / Firebase Storage URL / 상대경로)든 Gemini API용 {mime_type, data}로 확실히 변환
  async function resolveImageToBase64(urlOrData) {
    if (!urlOrData) return null;
    const raw = String(urlOrData).trim();
    if (!raw) return null;

    // 1. 이미 data:image/... 형식인 경우
    if (raw.startsWith('data:image/')) {
      const m = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/i);
      if (m) return { mime_type: m[1], data: m[2] };
      return null;
    }

    // 2. 방금 업로드해 둔 메모리 캐시 최우선 반환 (Firebase CORS 차단 우회)
    if (_photoBase64Cache[raw]) {
      return _photoBase64Cache[raw];
    }

    // 3. fetch -> Blob -> FileReader 변환 시도
    try {
      const res = await fetch(raw, { mode: 'cors' });
      if (res.ok) {
        const blob = await res.blob();
        const dataUrl = await new Promise((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(fr.result);
          fr.onerror = reject;
          fr.readAsDataURL(blob);
        });
        const m = String(dataUrl).match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/i);
        if (m) {
          const parsed = { mime_type: m[1], data: m[2] };
          _photoBase64Cache[raw] = parsed;
          return parsed;
        }
      }
    } catch (e) {}

    // 4. <img crossOrigin="anonymous"> + Canvas 변환 폴백
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            const maxDim = 960;
            let w = img.naturalWidth || img.width;
            let h = img.naturalHeight || img.height;
            if (w > maxDim || h > maxDim) {
              if (w >= h) { h = Math.round(h * (maxDim / w)); w = maxDim; }
              else { w = Math.round(w * (maxDim / h)); h = maxDim; }
            }
            canvas.width = w;
            canvas.height = h;
            canvas.getContext('2d').drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL('image/jpeg', 0.88));
          } catch (err) { reject(err); }
        };
        img.onerror = reject;
        img.src = raw;
      });
      const m = String(dataUrl).match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/i);
      if (m) {
        const parsed = { mime_type: m[1], data: m[2] };
        _photoBase64Cache[raw] = parsed;
        return parsed;
      }
    } catch (e) {
      console.warn('[resolveImageToBase64 Failed]', raw.slice(0, 80), e);
    }
    return null;
  }

  async function uploadPhotoWithCache(file, folderName, maxDim) {
    // 항상 로컬 압축 DataURL을 먼저 추출해 AI 참조용 캐시 100% 확보
    const localDataUrl = await compressImageFileToDataUrl(file, maxDim || 840);
    const m = localDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/i);
    const parsedB64 = m ? { mime_type: m[1], data: m[2] } : null;

    let finalUrl = localDataUrl;
    if (global.YebaekMedia && typeof global.YebaekMedia.uploadFileToFirebaseStorage === 'function') {
      try {
        const up = await global.YebaekMedia.uploadFileToFirebaseStorage(file, folderName);
        if (up.ok && up.url) {
          finalUrl = up.url;
          if (parsedB64) _photoBase64Cache[finalUrl] = parsedB64;
        }
      } catch (e) {}
    }
    return { url: finalUrl, dataUrl: localDataUrl };
  }

  async function handleSourcePhotoUpload(e) {
    const files = Array.from((e && e.target && e.target.files) || []);
    if (!files.length || !currentDocu) return;

    // 기존에 샘플 데모 이미지가 들어가 있었다면 새 원본 사진으로 깔끔하게 교체
    const existing = (currentDocu.characterAnchors.sourcePhotos || []).filter(u => !isDefaultDemoPhoto(u));

    const addedUrls = [];
    for (const file of files.slice(0, 4)) {
      const res = await uploadPhotoWithCache(file, `docu_sources/${currentDocu.id}`, 840);
      addedUrls.push(res.url);
    }

    // 새로 올린 주인공 사진을 맨 앞(대표 원본)으로 배치!
    currentDocu.characterAnchors.sourcePhotos = addedUrls.concat(existing).slice(0, 4);

    // '현재' 연령 슬롯도 새 대표 주인공 사진으로 자동 반영
    if (addedUrls[0]) {
      const pres = currentDocu.characterAnchors.ages.present;
      if (!pres.imageUrl || isDefaultDemoPhoto(pres.imageUrl) || pres.source === 'photo') {
        pres.imageUrl = addedUrls[0];
        pres.approved = true;
        pres.source = 'photo';
      }
    }

    setStep2ErrorBanner('');
    if (e && e.target) e.target.value = '';
    await persistCurrentDocu(true);
    renderStep2Images();
    showToast(`📸 주인공 원본 사진 ${addedUrls.length}장 등록 완료! 이제 [✨ 연령별 기준 얼굴 자동 생성]을 눌러 주세요.`);
  }

  function removeSourcePhoto(idx) {
    if (!currentDocu) return;
    currentDocu.characterAnchors.sourcePhotos.splice(idx, 1);
    persistCurrentDocu(true);
    renderStep2Images();
  }

  async function uploadAgeAnchorPhoto(ageKey, e) {
    const file = e && e.target && e.target.files && e.target.files[0];
    if (!file || !currentDocu) return;
    const res = await uploadPhotoWithCache(file, `docu_anchors/${currentDocu.id}`, 768);
    currentDocu.characterAnchors.ages[ageKey].imageUrl = res.url;
    currentDocu.characterAnchors.ages[ageKey].source = 'photo';
    currentDocu.characterAnchors.ages[ageKey].approved = true;
    if (e && e.target) e.target.value = '';
    await persistCurrentDocu(true);
    renderStep2Images();
    showToast(`✅ [${AGE_META[ageKey].label}] 실제 옛 사진으로 기준 얼굴이 설정되었습니다.`);
  }

  function toggleAnchorApprove(ageKey) {
    if (!currentDocu) return;
    const item = currentDocu.characterAnchors.ages[ageKey];
    item.approved = !item.approved;
    persistCurrentDocu(true);
    renderStep2Images();
  }

  // =========================================================================
  // 4-B. 👨‍👩‍👧 등장인물(아내·자녀·부모·손주) 등록 및 시나리오 등장 씬 자동 매칭
  //      (나이별 생성 없이 원본 사진 그대로 해당 씬에만 멀티 참조!)
  // =========================================================================
  function addSupportingCast(presetKey) {
    if (!currentDocu) return;
    if (!Array.isArray(currentDocu.supportingCast)) currentDocu.supportingCast = [];
    const preset = ROLE_PRESETS[presetKey] || ROLE_PRESETS.custom;
    const newId = 'cast_' + Date.now() + '_' + Math.floor(Math.random() * 999);
    currentDocu.supportingCast.push({
      id: newId,
      roleKey: presetKey || 'custom',
      role: preset.role,
      icon: preset.icon,
      name: '',
      keywords: preset.keywords,
      appearanceNote: '',
      imageUrl: ''
    });
    persistCurrentDocu(true);
    renderStep2Images();
    showToast(`${preset.icon} [${preset.role}] 등장인물 카드가 추가되었습니다. 사진과 성함을 입력해 주세요.`);
  }

  function updateSupportingCastField(castId, field, value) {
    if (!currentDocu || !Array.isArray(currentDocu.supportingCast)) return;
    const member = currentDocu.supportingCast.find(c => c.id === castId);
    if (!member) return;
    member[field] = value;
    persistCurrentDocu(true);
    if (field === 'name' || field === 'role') {
      renderSceneImageGridOnly();
    }
  }

  async function uploadSupportingCastPhoto(castId, e) {
    const file = e && e.target && e.target.files && e.target.files[0];
    if (!file || !currentDocu) return;
    const member = (currentDocu.supportingCast || []).find(c => c.id === castId);
    if (!member) return;

    const res = await uploadPhotoWithCache(file, `docu_cast/${currentDocu.id}`, 840);
    member.imageUrl = res.url;
    if (e && e.target) e.target.value = '';
    await persistCurrentDocu(true);
    // 사진 업로드 직후 시나리오 등장 씬 자동 매칭도 바로 수행
    autoMatchSupportingCastToScenes(false);
    renderStep2Images();
    showToast(`📷 [${member.name || member.role}] 사진이 등록되고 시나리오 등장 씬과 자동 연결되었습니다!`);
  }

  function removeSupportingCast(castId) {
    if (!currentDocu || !confirm('이 등장인물을 삭제하시겠습니까?')) return;
    currentDocu.supportingCast = (currentDocu.supportingCast || []).filter(c => c.id !== castId);
    (currentDocu.scenes || []).forEach(sc => {
      sc.supportingCastIds = (sc.supportingCastIds || []).filter(id => id !== castId);
    });
    persistCurrentDocu(true);
    renderStep2Images();
  }

  function autoMatchSupportingCastToScenes(showNotify) {
    if (!currentDocu) return;
    const cast = currentDocu.supportingCast || [];
    const scenes = currentDocu.scenes || [];
    if (!cast.length) {
      if (showNotify) alert('먼저 위에서 아내·아들·딸 등 등장인물을 1명 이상 추가해 주세요.');
      return;
    }
    if (!scenes.length) {
      if (showNotify) alert('1단계에서 시나리오 대본을 먼저 생성해 주세요.');
      return;
    }

    let totalLinks = 0;
    const matchedSummary = [];

    cast.forEach(member => {
      const tokens = [];
      if (member.name && member.name.trim()) {
        const cleanName = member.name.trim().replace(/(여사|어르신|님|씨)$/g, '').trim();
        tokens.push(member.name.trim());
        if (cleanName.length >= 2) tokens.push(cleanName);
      }
      if (member.role && member.role.trim()) tokens.push(member.role.trim());
      String(member.keywords || '').split(/[,，/\s]+/).forEach(k => {
        const t = k.trim();
        if (t.length >= 1) tokens.push(t);
      });
      const uniqueTokens = Array.from(new Set(tokens)).filter(Boolean);

      let cnt = 0;
      scenes.forEach(sc => {
        if (!Array.isArray(sc.supportingCastIds)) sc.supportingCastIds = [];
        const haystack = `${sc.actLabel || ''} ${sc.narration || ''} ${sc.subtitle || ''} ${sc.visualDesc || ''}`;
        const hit = uniqueTokens.some(tok => haystack.includes(tok));
        if (hit && !sc.supportingCastIds.includes(member.id)) {
          sc.supportingCastIds.push(member.id);
        }
        if (sc.supportingCastIds.includes(member.id)) cnt++;
      });
      totalLinks += cnt;
      matchedSummary.push(`${member.icon || '👤'} ${member.name || member.role}: ${cnt}개 씬`);
    });

    persistCurrentDocu(true);
    renderSceneImageGridOnly();
    if (showNotify !== false) {
      showToast(`🔍 시나리오 자동 매칭 완료 (${matchedSummary.join(' · ')})`);
    }
    return totalLinks;
  }

  function toggleSceneSupportingCast(sceneIdx, castId) {
    if (!currentDocu || !currentDocu.scenes[sceneIdx]) return;
    const sc = currentDocu.scenes[sceneIdx];
    if (!Array.isArray(sc.supportingCastIds)) sc.supportingCastIds = [];
    const pos = sc.supportingCastIds.indexOf(castId);
    if (pos >= 0) sc.supportingCastIds.splice(pos, 1);
    else sc.supportingCastIds.push(castId);
    persistCurrentDocu(true);
    renderSceneImageGridOnly();
  }

  function toggleSceneProtagonist(sceneIdx) {
    if (!currentDocu || !currentDocu.scenes[sceneIdx]) return;
    const sc = currentDocu.scenes[sceneIdx];
    sc.includeProtagonist = (sc.includeProtagonist === false);
    persistCurrentDocu(true);
    renderSceneImageGridOnly();
  }

  function resetAgeAnchorSheet() {
    if (!currentDocu) return;
    if (!confirm('기존에 생성된 연령별 캐릭터 시트 이미지를 모두 비우고 새로 생성하시겠습니까?\n(등록된 주인공 원본 사진은 유지됩니다.)')) return;
    const sources = (currentDocu.characterAnchors.sourcePhotos || []).filter(Boolean);
    const primaryPhoto = sources[0] || '';
    const ages = currentDocu.characterAnchors.ages;
    ['child', 'youth', 'middle', 'senior', 'present'].forEach(k => {
      if (!ages[k]) return;
      if (k === 'present' && primaryPhoto && !isDefaultDemoPhoto(primaryPhoto)) {
        ages[k].imageUrl = primaryPhoto;
        ages[k].source = 'photo';
        ages[k].approved = true;
      } else {
        ages[k].imageUrl = '';
        ages[k].source = 'ai';
        ages[k].approved = false;
      }
    });
    setStep2ErrorBanner('');
    persistCurrentDocu(true);
    renderStep2Images();
    showToast('🔄 연령별 시트가 초기화되었습니다. 이제 [✨ 원본 참조 · 연령별 인물 자동 생성]을 눌러 주세요.');
  }

  // =========================================================================
  // 4-C. 주인공 원본 사진 참조 → 연령별 5종 캐릭터 시트 실제 AI 생성
  // =========================================================================
  async function generateAgeAnchorSheet(singleAgeKey) {
    if (!currentDocu) return;
    setStep2ErrorBanner('');

    const sources = (currentDocu.characterAnchors.sourcePhotos || []).filter(Boolean);
    const hasRealSource = sources.some(u => !isDefaultDemoPhoto(u));
    if (!sources.length) {
      alert('먼저 [📸 주인공 원본 사진 등록] 버튼으로 어르신의 정면 사진을 1장 이상 올려주세요.');
      return;
    }

    const workerUrl = getWorkerUrl();
    const geminiKey = isAdminView ? getGeminiKey() : '';

    if (!workerUrl && !geminiKey) {
      if (!isAdminView) {
        setStep2ErrorBanner(
          `<strong>⚠️ 본사 AI 스튜디오 서버(Cloud Run 워커)가 아직 연결되지 않았습니다.</strong><br>` +
          `본사 관리자에게 <strong>[관리자홈 4-4 → 백엔드 워커 연결]</strong>을 요청하시면 별도 API 키 없이 즉시 AI 생성이 가능합니다.`
        );
        return;
      }
      setStep2ErrorBanner(
        `<strong>⚠️ 실제 AI 연령별 인물 생성을 위해 Cloud Run 워커 또는 관리자 Gemini API 키가 필요합니다.</strong><br>` +
        `<button type="button" class="mini-btn primary" style="margin-top:6px;" onclick="DocuApp.openEngineConfigModal()">⚙️ 관리자 AI 연결 설정 열기</button>`
      );
      openEngineConfigModal();
      return;
    }

    if (!hasRealSource && !confirm('현재 기본 샘플 사진만 등록되어 있습니다.\n실제 주인공 사진을 먼저 업로드하시겠습니까? ([확인]을 누르면 샘플 사진 기준으로 계속 진행합니다)')) {
      return;
    }

    // 일괄 생성 시: 유년·청년·중년·장년은 원본 사진 참조로 AI 연령 변환! (현재 슬롯은 실제 사진이 있으면 보존, 단일 클릭 시엔 재생성)
    const keys = singleAgeKey ? [singleAgeKey] : ['child', 'youth', 'middle', 'senior', 'present'];
    const bar = document.getElementById('step2ProgressBar');
    const barTxt = document.getElementById('step2ProgressText');
    if (bar) bar.style.display = 'block';

    // 주인공 원본 사진들을 모두 base64로 미리 변환 (최대 3장 멀티 참조)
    const refItems = [];
    for (let s = 0; s < Math.min(sources.length, 3); s++) {
      const b64 = await resolveImageToBase64(sources[s]);
      if (b64) {
        refItems.push({ label: `Protagonist original reference photo ${s + 1}`, mime_type: b64.mime_type, data: b64.data, url: sources[s] });
      }
    }

    if (!refItems.length && !workerUrl) {
      if (bar) bar.style.display = 'none';
      setStep2ErrorBanner(
        `<strong>⚠️ 등록된 원본 사진을 읽을 수 없습니다 (브라우저 보안/CORS 제한).</strong><br>` +
        `[📸 주인공 원본 사진 등록] 버튼으로 내 PC/스마트폰의 사진 파일을 다시 한 번 선택해 업로드해 주세요.`
      );
      return;
    }

    const p = currentDocu.protagonist;
    const genderEn = p.gender === 'male' ? 'Korean male' : 'Korean female';
    const birthYear = Number(p.birthYear) || 1946;
    const styleDesc = STYLE_PROMPTS[currentDocu.settings.visualStyle] || STYLE_PROMPTS.korean_cinematic_film;

    const agePrompts = {
      child:   `De-age this exact ${genderEn} person from the reference photo(s) back to an 8-year-old child in ${birthYear + 8} South Korea. Strictly keep their authentic eye shape, eyebrow curve, nose bridge, lip shape, and recognizable facial identity as a child. Modest ${birthYear + 8} Korean childhood clothes and hairstyle.`,
      youth:   `De-age this exact ${genderEn} person from the reference photo(s) to a vibrant 25-year-old young adult in ${birthYear + 25} South Korea. Smooth youthful skin and dark healthy hair while strictly preserving the exact same eye shape, nose, jawline, smile, and unmistakable personal likeness. Authentic ${birthYear + 25} Korean vintage hairstyle and attire.`,
      middle:  `Depict this exact ${genderEn} person from the reference photo(s) at age 45 (middle-aged) in ${birthYear + 45} South Korea. Strictly preserve their exact facial bone structure, eyes, nose, and personal impression with subtle mature expression lines. Authentic ${birthYear + 45} Korean attire and hairstyle.`,
      senior:  `Depict this exact ${genderEn} person from the reference photo(s) at age 65 (early senior) in ${birthYear + 65} South Korea. Strictly preserve their exact facial features and warm dignified smile, with gentle silver-grey hair accents. Modest dignified Korean senior attire.`,
      present: `Create a clean, warm studio portrait of this exact ${genderEn} person from the reference photo(s) at their current age (${p.currentAge} years old), strictly preserving their exact face, wrinkles, hair, and warm gentle dignity.`
    };

    const errors = [];
    let successCount = 0;

    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const ageObj = currentDocu.characterAnchors.ages[k];
      // 일괄 생성 시 실제 업로드된 '현재' 사진 또는 옛 사진은 보존
      if (!singleAgeKey && ageObj.source === 'photo' && ageObj.imageUrl && !isDefaultDemoPhoto(ageObj.imageUrl)) {
        continue;
      }

      if (barTxt) {
        barTxt.textContent = `👤 [${ageObj.label}] 주인공 원본 사진(${refItems.length}장) 참조 → AI 연령 변환 생성 중... (${i + 1}/${keys.length})`;
      }

      let generatedUrl = '';
      let lastErrMsg = '';

      // 1) Cloud Run 워커 호출
      if (workerUrl) {
        try {
          const res = await fetch(`${workerUrl}/api/v1/characters/anchors`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Coach-Token': (currentCoach && currentCoach.token) || '',
              'X-Worker-Key': getWorkerKey()
            },
            body: JSON.stringify({
              docu_id: currentDocu.id,
              age_stage: k,
              age_num: ageObj.ageNum,
              protagonist: p,
              reference_photos: refItems.map(r => `data:${r.mime_type};base64,${r.data}`),
              visual_style: currentDocu.settings.visualStyle
            })
          });
          if (res.ok) {
            const d = await res.json();
            if (d.image_url) generatedUrl = d.image_url;
          } else {
            lastErrMsg = `워커 HTTP ${res.status}: ${await res.text().catch(() => '')}`;
          }
        } catch (err) {
          lastErrMsg = `워커 연결 실패: ${err.message}`;
        }
      }

      // 2) 브라우저 직결 Gemini 멀티-참조 이미지 생성
      if (!generatedUrl && geminiKey) {
        try {
          const fullPrompt =
            `[STRICT FACE CONSISTENCY — AGE PROGRESSION / REGRESSION PORTRAIT]\n` +
            `Use the attached ${refItems.length} reference photo(s) as the TRUE facial identity of the protagonist (${p.name}).\n` +
            `${agePrompts[k] || agePrompts.present}\n` +
            `Framing: clean upper-body front-facing character reference portrait, looking gently toward the camera, soft neutral warm documentary lighting, ${styleDesc}. No text, no borders, no watermark.`;
          generatedUrl = await callGeminiImageGen(geminiKey, fullPrompt, refItems, '4:3');
        } catch (gErr) {
          lastErrMsg = gErr.message || String(gErr);
          console.warn(`[Gemini Anchor ${k} Error]`, gErr);
        }
      }

      if (generatedUrl) {
        ageObj.imageUrl = generatedUrl;
        ageObj.source = 'ai';
        ageObj.approved = true;
        currentDocu.quota.usedImageGen = (currentDocu.quota.usedImageGen || 0) + 1;
        successCount++;
        renderStep2Images();
      } else {
        errors.push(`[${ageObj.label}] ${lastErrMsg || '생성 실패'}`);
      }
    }

    if (bar) bar.style.display = 'none';
    await persistCurrentDocu(true);
    renderStep2Images();

    if (errors.length) {
      setStep2ErrorBanner(
        `<strong>⚠️ 일부 연령별 AI 생성 중 오류가 발생했습니다 (${successCount}건 성공 / ${errors.length}건 실패)</strong><br>` +
        `<div style="font-family:monospace; font-size:0.75rem; margin-top:4px; white-space:pre-line;">${esc(errors.join('\n'))}</div>` +
        `<div style="margin-top:6px; font-size:0.78rem;">💡 <strong>해결 팁:</strong> Google AI Studio에서 발급한 유료/활성 <strong>Gemini API 키</strong>인지(이미지 생성 모델 권한 포함), 할당량(429)을 초과하지 않았는지 확인해 주세요. (Cloud Run 백엔드 워커 연결 시 가장 안정적입니다)</div>`
      );
      showToast(`⚠️ ${successCount}건 생성, ${errors.length}건 실패 — 상단 오류 안내를 확인해 주세요.`, 'warn');
    } else if (successCount > 0) {
      showToast(`✨ 주인공 원본 사진 참조 연령별 인물 ${successCount}종이 실제 AI로 생성되었습니다!`);
    } else {
      showToast('ℹ️ 모든 연령대에 이미 실제 사진이 등록되어 있습니다. 개별 카드의 [✨ 생성] 버튼으로 AI 재생성할 수 있습니다.');
    }
  }

  // 멀티 참조 이미지 배열([{mime_type, data, label}])을 받아 브라우저 CORS 100% 통과 방식으로 실제 AI 이미지 생성
  async function callGeminiImageGen(apiKey, promptText, refItems, aspectRatio) {
    const ratio = aspectRatio || '16:9';
    const validRefs = Array.isArray(refItems) ? refItems.filter(r => r && r.data && r.mime_type) : [];
    const attemptErrors = [];

    // 1) 대표님 API 키에서 실제로 접근 가능한 이미지 모델 목록 실시간 자동 탐색 (CORS preflight 없음!)
    const discovered = await discoverGeminiModels(apiKey);
    const modelList = discovered.imageModels.slice(0, 6);

    const ratioInstruction = ratio === '4:3'
      ? 'Compose as a clean 4:3 upper-body portrait frame.'
      : 'Compose as a cinematic 16:9 widescreen film frame.';

    const parts = validRefs.map(r => ({
      inlineData: { mimeType: r.mime_type, data: r.data }
    }));
    parts.push({ text: `${promptText}\n${ratioInstruction}` });

    // 2) 브라우저 CORS가 100% 허용하는 순수 Content-Type 헤더(커스텀 Api-Revision 헤더 제거!)로 호출
    for (const modelName of modelList) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts }],
            generationConfig: {
              responseModalities: ['TEXT', 'IMAGE']
            }
          })
        });
        if (res.ok) {
          const data = await res.json();
          const extracted = extractImageFromGeminiResponse(data);
          if (extracted) return extracted;
          const finishReason = (data.candidates && data.candidates[0] && data.candidates[0].finishReason) || 'NO_IMAGE';
          attemptErrors.push(`${modelName}: 이미지 미반환 (${finishReason})`);
        } else {
          const errTxt = await res.text().catch(() => '');
          let brief = errTxt.slice(0, 140);
          try {
            const ej = JSON.parse(errTxt);
            if (ej.error && ej.error.message) brief = ej.error.message.slice(0, 160);
          } catch (e) {}
          attemptErrors.push(`${modelName} (HTTP ${res.status}): ${brief}`);
          if (res.status === 401 || /API_KEY_INVALID/i.test(errTxt)) {
            throw new Error(`API 키 오류 (HTTP ${res.status}): 유효한 Google Gemini API 키를 확인해 주세요.`);
          }
        }
      } catch (err) {
        if (/API 키 오류/.test(err.message)) throw err;
        attemptErrors.push(`${modelName}: ${err.message}`);
      }
    }

    throw new Error(attemptErrors.join('\n') || '이미지 생성 가능한 Gemini 모델을 찾지 못했습니다.');
  }

  function extractImageFromGeminiResponse(data) {
    if (!data) return '';
    // Interactions API 형식 (steps[].content[])
    if (Array.isArray(data.steps)) {
      for (let i = data.steps.length - 1; i >= 0; i--) {
        const st = data.steps[i];
        if (st && Array.isArray(st.content)) {
          const imgPart = st.content.find(c => c && c.type === 'image' && c.data);
          if (imgPart) {
            return `data:${imgPart.mime_type || imgPart.mimeType || 'image/png'};base64,${imgPart.data}`;
          }
        }
      }
    }
    // output_image 단축 형식
    if (data.output_image && data.output_image.data) {
      return `data:${data.output_image.mime_type || 'image/png'};base64,${data.output_image.data}`;
    }
    // generateContent REST 형식 (candidates[].content.parts[])
    if (Array.isArray(data.candidates)) {
      for (const cand of data.candidates) {
        const parts = (cand && cand.content && cand.content.parts) || [];
        const imgPart = parts.find(pt => (pt.inlineData && pt.inlineData.data) || (pt.inline_data && pt.inline_data.data));
        if (imgPart) {
          const inl = imgPart.inlineData || imgPart.inline_data;
          return `data:${inl.mimeType || inl.mime_type || 'image/png'};base64,${inl.data}`;
        }
      }
    }
    return '';
  }

  // =========================================================================
  // 4-D. 씬별 스토리보드 멀티 캐릭터 참조 이미지 생성 (주인공 연령별 + 등장 가족 동시 참조!)
  // =========================================================================
  async function generateSceneImages(singleIdx) {
    if (!currentDocu || !currentDocu.scenes.length) {
      alert('먼저 1단계에서 시나리오 대본을 생성해 주세요.');
      return;
    }
    setStep2ErrorBanner('');

    const workerUrl = getWorkerUrl();
    const geminiKey = isAdminView ? getGeminiKey() : '';
    if (!workerUrl && !geminiKey) {
      if (!isAdminView) {
        setStep2ErrorBanner(
          `<strong>⚠️ 본사 AI 스튜디오 서버(Cloud Run 워커)가 아직 연결되지 않았습니다.</strong><br>` +
          `본사 관리자에게 <strong>[관리자홈 4-4 → 백엔드 워커 연결]</strong>을 요청해 주세요.`
        );
        return;
      }
      setStep2ErrorBanner(
        `<strong>⚠️ 씬 이미지 AI 생성을 위해 Cloud Run 워커 또는 관리자 Gemini API 키가 필요합니다.</strong> ` +
        `<button type="button" class="mini-btn primary" style="margin-left:8px;" onclick="DocuApp.openEngineConfigModal()">⚙️ 관리자 설정 열기</button>`
      );
      openEngineConfigModal();
      return;
    }

    const targets = typeof singleIdx === 'number'
      ? [singleIdx]
      : currentDocu.scenes.map((_, i) => i);

    const quota = currentDocu.quota;
    if (quota.usedImageGen + targets.length > quota.maxImageGen && !isAdminView) {
      alert(`이미지 생성 한도(${quota.maxImageGen}회)에 도달했습니다. 본사 관리자에게 쿼터 증설을 요청해 주세요.`);
      return;
    }

    const bar = document.getElementById('step2ProgressBar');
    const barTxt = document.getElementById('step2ProgressText');
    if (bar) bar.style.display = 'block';

    const styleDesc = STYLE_PROMPTS[currentDocu.settings.visualStyle] || STYLE_PROMPTS.korean_cinematic_film;
    const allCast = currentDocu.supportingCast || [];
    const errors = [];
    let successCount = 0;

    for (let t = 0; t < targets.length; t++) {
      const idx = targets[t];
      const sc = currentDocu.scenes[idx];
      const includeProt = sc.includeProtagonist !== false;
      const anchor = (currentDocu.characterAnchors.ages && currentDocu.characterAnchors.ages[sc.ageStage]) || {};
      const protRefUrl = anchor.imageUrl || (currentDocu.characterAnchors.sourcePhotos && currentDocu.characterAnchors.sourcePhotos[0]) || '';

      // 이 씬에 등장하도록 체크된 가족/조연 인물 수집
      const sceneCastMembers = (sc.supportingCastIds || [])
        .map(cid => allCast.find(c => c.id === cid))
        .filter(m => m && m.imageUrl);

      // 멀티 참조 이미지 배열 & 이미지 번호 바인딩 지시문 구성
      const refItems = [];
      const bindingLines = [];

      if (includeProt && protRefUrl) {
        const b64 = await resolveImageToBase64(protRefUrl);
        if (b64) {
          const imgNo = refItems.length + 1;
          refItems.push({ mime_type: b64.mime_type, data: b64.data, label: 'protagonist' });
          bindingLines.push(
            `- Reference Image ${imgNo} is the MAIN PROTAGONIST (${currentDocu.protagonist.name}, depicted at ${anchor.label || sc.ageStage}). Strictly preserve their exact face, identity, and age from Reference Image ${imgNo}.`
          );
        }
      }

      const workerSupportingPayload = [];
      for (const member of sceneCastMembers) {
        const b64 = await resolveImageToBase64(member.imageUrl);
        if (b64) {
          const imgNo = refItems.length + 1;
          refItems.push({ mime_type: b64.mime_type, data: b64.data, label: member.role });
          const noteStr = member.appearanceNote ? ` (${member.appearanceNote})` : '';
          bindingLines.push(
            `- Reference Image ${imgNo} is supporting family character "${member.name || member.role}" (relationship: ${member.role})${noteStr}. Strictly preserve their exact face and likeness from Reference Image ${imgNo}.`
          );
          workerSupportingPayload.push({
            name: member.name || member.role,
            role: member.role,
            appearance_note: member.appearanceNote || '',
            image_url: `data:${b64.mime_type};base64,${b64.data}`
          });
        }
      }

      const castNamesTxt = sceneCastMembers.length
        ? ` + ${sceneCastMembers.map(m => `${m.role}(${m.name || '사진'})`).join(', ')}`
        : '';
      if (barTxt) {
        barTxt.textContent = `🎨 SCENE ${idx + 1}/${currentDocu.scenes.length} [${includeProt ? (anchor.label || sc.ageStage) : '풍경'}${castNamesTxt}] 멀티 캐릭터 참조 생성 중...`;
      }

      let imgUrl = '';
      let lastErrMsg = '';

      if (workerUrl) {
        try {
          const protDataUrl = (includeProt && refItems[0] && refItems[0].label === 'protagonist')
            ? `data:${refItems[0].mime_type};base64,${refItems[0].data}`
            : '';
          const res = await fetch(`${workerUrl}/api/v1/scenes/images`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Coach-Token': (currentCoach && currentCoach.token) || '',
              'X-Worker-Key': getWorkerKey()
            },
            body: JSON.stringify({
              docu_id: currentDocu.id,
              scene_no: sc.sceneNo,
              age_stage: sc.ageStage,
              era_year: sc.eraYear || '',
              acting_direction: sc.actingDirection || '',
              include_protagonist: includeProt,
              anchor_image_url: protDataUrl,
              supporting_cast: workerSupportingPayload,
              prompt_en: sc.imagePromptEn || sc.visualDesc,
              visual_style: currentDocu.settings.visualStyle
            })
          });
          if (res.ok) {
            const d = await res.json();
            if (d.image_url) imgUrl = d.image_url;
          } else {
            lastErrMsg = `워커 HTTP ${res.status}`;
          }
        } catch (err) {
          lastErrMsg = err.message;
        }
      }

      if (!imgUrl && geminiKey) {
        try {
          const bindingHeader = bindingLines.length
            ? `[MULTI-CHARACTER FACE CONSISTENCY — MUST FOLLOW STRICTLY]\n${bindingLines.join('\n')}\nShow ALL referenced people naturally interacting together in the scene below without swapping faces.\n\n`
            : '';
          const eraAuthentic = getKoreanEraContext(sc.eraYear);
          const fullPrompt =
            `${bindingHeader}` +
            `[AUTHENTIC KOREAN HISTORICAL BACKGROUND (${sc.eraYear || ''})]\n` +
            `${eraAuthentic}\n` +
            `[SCENE & CHARACTER POSE]\n` +
            `${sc.imagePromptEn || sc.visualDesc}\n` +
            `Korean narrative context: ${sc.visualDesc || sc.narration}\n` +
            `Character emotional pose: ${sc.actingDirection || ''}\n` +
            `Visual Style: ${styleDesc}. Widescreen 16:9 cinema documentary frame, strictly authentic South Korean setting (never Japanese or Chinese), zero text or subtitles.`;
          imgUrl = await callGeminiImageGen(geminiKey, fullPrompt, refItems, '16:9');
        } catch (gErr) {
          lastErrMsg = gErr.message || String(gErr);
          console.warn(`[Gemini Scene ${sc.sceneNo} Error]`, gErr);
        }
      }

      if (imgUrl) {
        sc.imageUrl = imgUrl;
        currentDocu.quota.usedImageGen = (currentDocu.quota.usedImageGen || 0) + 1;
        if (idx === 0 && (!currentDocu.outputs.posterImage || isDefaultDemoPhoto(currentDocu.outputs.posterImage))) {
          currentDocu.outputs.posterImage = imgUrl;
        }
        successCount++;
        renderSceneImageGridOnly();
      } else {
        errors.push(`SCENE ${String(sc.sceneNo).padStart(2, '0')}: ${lastErrMsg || '생성 실패'}`);
      }
    }

    if (bar) bar.style.display = 'none';
    await persistCurrentDocu(true);
    renderStep2Images();

    if (errors.length) {
      setStep2ErrorBanner(
        `<strong>⚠️ 씬 이미지 생성 결과: ${successCount}건 성공 / ${errors.length}건 실패</strong><br>` +
        `<div style="font-family:monospace; font-size:0.75rem; margin-top:4px; white-space:pre-line;">${esc(errors.slice(0, 5).join('\n'))}</div>`
      );
      showToast(`⚠️ ${successCount}건 성공, ${errors.length}건 실패`, 'warn');
    } else {
      showToast(`🎨 ${successCount}개 씬의 멀티 캐릭터 일관성 이미지 생성 완료!`);
    }
  }

  async function uploadCustomSceneImage(idx, e) {
    const file = e && e.target && e.target.files && e.target.files[0];
    if (!file || !currentDocu || !currentDocu.scenes[idx]) return;
    const res = await uploadPhotoWithCache(file, `docu_scenes/${currentDocu.id}`, 960);
    currentDocu.scenes[idx].imageUrl = res.url;
    if (e && e.target) e.target.value = '';
    await persistCurrentDocu(true);
    renderSceneImageGridOnly();
    showToast(`📷 SCENE ${idx + 1} 이미지가 실제 사진으로 교체되었습니다.`);
  }

  function renderStep2Images() {
    if (!currentDocu) return;
    // 1) 주인공 원본 기준 사진 리스트
    const srcGrid = document.getElementById('sourcePhotosGrid');
    const sources = currentDocu.characterAnchors.sourcePhotos || [];
    if (srcGrid) {
      srcGrid.innerHTML = sources.length
        ? sources.map((u, i) => `
          <div style="position:relative; width:78px; height:78px; border-radius:10px; overflow:hidden; border:2px solid ${i === 0 ? '#c29b38' : '#cbd5e1'};">
            <img src="${esc(u)}" style="width:100%; height:100%; object-fit:cover;" />
            ${i === 0 ? '<span style="position:absolute; bottom:0; left:0; right:0; background:rgba(20,40,31,0.85); color:#f6e7c1; font-size:0.62rem; text-align:center; font-weight:800; padding:1px 0;">대표 원본</span>' : ''}
            <button type="button" onclick="DocuApp.removeSourcePhoto(${i})" style="position:absolute; top:2px; right:2px; background:rgba(0,0,0,0.72); color:#fff; border:none; border-radius:50%; width:20px; height:20px; font-size:0.7rem; cursor:pointer;">✕</button>
          </div>
        `).join('')
        : '<span style="font-size:0.8rem; color:#64748b;">등록된 주인공 원본 사진이 없습니다. 오른쪽 <strong>[📸 주인공 원본 사진 등록]</strong> 버튼으로 어르신 정면 사진을 올려주세요.</span>';
    }

    // 2) 주인공 연령별 5종 기준 캐릭터 시트
    const anchorGrid = document.getElementById('ageAnchorsGrid');
    if (anchorGrid) {
      const order = ['child', 'youth', 'middle', 'senior', 'present'];
      anchorGrid.innerHTML = order.map(k => {
        const item = currentDocu.characterAnchors.ages[k] || { label: AGE_META[k].label, imageUrl: '', approved: false };
        return `
          <div class="anchor-card ${item.approved ? 'approved' : ''}">
            <div class="anchor-img-box">
              ${item.imageUrl
                ? `<img src="${esc(item.imageUrl)}" alt="${esc(item.label)}" />`
                : `<div class="anchor-placeholder">👤<br/>${esc(item.label)}<br/><span style="font-size:0.68rem; opacity:0.7;">원본 참조 대기</span></div>`}
              <span class="anchor-src-tag">${item.source === 'photo' ? '📷 실제사진' : '✨ AI 연령변환'}</span>
            </div>
            <div style="padding:10px;">
              <div style="font-weight:850; font-size:0.84rem; color:#14281f; margin-bottom:6px;">${esc(item.label)}</div>
              <div style="display:flex; gap:4px; flex-wrap:wrap;">
                <button type="button" class="mini-btn primary" onclick="DocuApp.generateAgeAnchorSheet('${k}')">✨ AI 생성</button>
                <label class="mini-btn" style="cursor:pointer;">📷 옛사진<input type="file" accept="image/*" style="display:none;" onchange="DocuApp.uploadAgeAnchorPhoto('${k}', event)" /></label>
                <button type="button" class="mini-btn ${item.approved ? 'ok' : ''}" onclick="DocuApp.toggleAnchorApprove('${k}')">${item.approved ? '✓ 확정' : '확인'}</button>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }

    // 3) 등장인물(아내·자녀·부모·손주) 등록 그리드 (나이별 생성 없이 시나리오 등장 시 참조!)
    const castGrid = document.getElementById('supportingCastGrid');
    if (castGrid) {
      const cast = currentDocu.supportingCast || [];
      if (!cast.length) {
        castGrid.innerHTML = `
          <div style="grid-column:1/-1; background:#f8fafc; border:1.5px dashed #cbd5e1; border-radius:12px; padding:20px; text-align:center; color:#64748b; font-size:0.82rem;">
            아직 등록된 가족·등장인물이 없습니다. 위 버튼(<strong>[➕ 아내/남편] [➕ 아들] [➕ 딸] [➕ 어머니/아버지]</strong>)으로 사진을 등록하면<br>
            <strong>나이별 생성 없이</strong> 시나리오에 등장하는 씬에서만 자동으로 해당 인물 사진을 참조하여 이미지를 생성합니다.
          </div>
        `;
      } else {
        castGrid.innerHTML = cast.map(m => {
          const linkedCnt = (currentDocu.scenes || []).filter(s => (s.supportingCastIds || []).includes(m.id)).length;
          return `
            <div class="cast-card">
              <div style="display:flex; gap:10px; align-items:flex-start;">
                <label class="cast-avatar-box" title="클릭하여 인물 사진 업로드">
                  ${m.imageUrl
                    ? `<img src="${esc(m.imageUrl)}" alt="${esc(m.name || m.role)}" />`
                    : `<div style="text-align:center; font-size:0.7rem; color:#64748b; line-height:1.3;">📷<br/>사진등록</div>`}
                  <input type="file" accept="image/*" style="display:none;" onchange="DocuApp.uploadSupportingCastPhoto('${esc(m.id)}', event)" />
                </label>
                <div style="flex:1; min-width:0; display:flex; flex-direction:column; gap:5px;">
                  <div style="display:flex; align-items:center; justify-content:space-between; gap:4px;">
                    <span style="background:#eef4ef; color:#1e3d2f; font-size:0.72rem; font-weight:850; padding:2px 8px; border-radius:999px;">${esc(m.icon || '👤')} ${esc(m.role)} · ${linkedCnt}씬 등장</span>
                    <button type="button" onclick="DocuApp.removeSupportingCast('${esc(m.id)}')" style="border:none; background:none; color:#ef4444; cursor:pointer; font-size:0.8rem; font-weight:800;" title="삭제">✕</button>
                  </div>
                  <div style="display:grid; grid-template-columns:1fr 0.8fr; gap:5px;">
                    <input type="text" class="mini-input" value="${esc(m.name)}" placeholder="성함 (예: 이영자 여사)" onchange="DocuApp.updateSupportingCastField('${esc(m.id)}', 'name', this.value)" />
                    <input type="text" class="mini-input" value="${esc(m.role)}" placeholder="관계 (아내/아들)" onchange="DocuApp.updateSupportingCastField('${esc(m.id)}', 'role', this.value)" />
                  </div>
                  <input type="text" class="mini-input" value="${esc(m.keywords)}" placeholder="시나리오 자동매칭 키워드 (예: 아내, 이영자, 결혼)" onchange="DocuApp.updateSupportingCastField('${esc(m.id)}', 'keywords', this.value)" title="시나리오 대본에 이 단어가 나오면 자동으로 씬에 참조 연결됩니다" />
                  <input type="text" class="mini-input" value="${esc(m.appearanceNote)}" placeholder="외모/복장 메모 (선택: 온화한 미소, 한복 등)" onchange="DocuApp.updateSupportingCastField('${esc(m.id)}', 'appearanceNote', this.value)" />
                </div>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    // 4) 씬별 스토리보드 이미지 그리드
    renderSceneImageGridOnly();

    const qEl = document.getElementById('step2QuotaInfo');
    if (qEl) qEl.textContent = `이미지 생성 쿼터: ${currentDocu.quota.usedImageGen || 0} / ${currentDocu.quota.maxImageGen || 60}회`;
  }

  function renderSceneImageGridOnly() {
    const grid = document.getElementById('scenesImageGrid');
    if (!grid || !currentDocu) return;
    const scenes = currentDocu.scenes || [];
    const cast = currentDocu.supportingCast || [];

    grid.innerHTML = scenes.map((sc, idx) => {
      const ageMeta = AGE_META[sc.ageStage] || AGE_META.present;
      const includeProt = sc.includeProtagonist !== false;
      const activeCastIds = sc.supportingCastIds || [];

      const castChipsHtml = cast.map(m => {
        const active = activeCastIds.includes(m.id);
        const hasPhoto = !!m.imageUrl;
        return `
          <button type="button" class="cast-chip ${active ? 'active' : ''}" onclick="DocuApp.toggleSceneSupportingCast(${idx}, '${esc(m.id)}')" title="${hasPhoto ? '클릭하여 이 씬 참조 ON/OFF' : '사진을 먼저 등록해 주세요'}">
            ${active ? '☑' : '☐'} ${esc(m.icon || '👤')} ${esc(m.name || m.role)}${hasPhoto ? '' : ' (사진없음)'}
          </button>
        `;
      }).join('');

      const activeCastBadges = cast
        .filter(m => activeCastIds.includes(m.id) && m.imageUrl)
        .map(m => `<span class="story-cast-mini-badge">${esc(m.icon || '👤')} ${esc(m.name || m.role)}</span>`)
        .join('');

      return `
        <div class="story-img-card">
          <div class="story-img-wrap">
            ${sc.imageUrl
              ? `<img src="${esc(sc.imageUrl)}" alt="Scene ${sc.sceneNo}" />`
              : `<div style="display:flex; align-items:center; justify-content:center; height:100%; color:#94a3b8; font-size:0.82rem; flex-direction:column; gap:6px;"><span>🖼️</span><span>이미지 미생성</span></div>`}
            <span class="story-scene-badge">SCENE ${String(sc.sceneNo).padStart(2, '0')} · ${esc(sc.eraYear)}</span>
            <div style="position:absolute; bottom:6px; right:6px; display:flex; gap:4px; flex-wrap:wrap; justify-content:flex-end;">
              ${includeProt ? `<span class="story-age-badge" style="position:static; background:${ageMeta.badgeColor};">👤 ${esc(ageMeta.label)}</span>` : '<span class="story-age-badge" style="position:static; background:#475569;">🌄 풍경/인물제외</span>'}
              ${activeCastBadges}
            </div>
          </div>
          <div style="padding:10px 12px;">
            <div style="font-size:0.79rem; color:#1e293b; font-weight:700; line-height:1.45; margin-bottom:6px; min-height:34px;">${esc(sc.subtitle || sc.narration)}</div>
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:6px 8px; margin-bottom:8px;">
              <div style="font-size:0.68rem; font-weight:850; color:#475569; margin-bottom:4px;">👥 이 씬에 참조할 인물 (클릭 선택)</div>
              <div style="display:flex; gap:4px; flex-wrap:wrap;">
                <button type="button" class="cast-chip ${includeProt ? 'active-prot' : ''}" onclick="DocuApp.toggleSceneProtagonist(${idx})">
                  ${includeProt ? '☑' : '☐'} 👤 주인공(${esc(ageMeta.label.split(' ')[0])})
                </button>
                ${castChipsHtml || '<span style="font-size:0.69rem; color:#94a3b8; padding:2px 4px;">위에서 가족 사진 등록 시 여기에 표시됩니다</span>'}
              </div>
            </div>
            <input type="text" class="studio-input" style="font-size:0.72rem; padding:6px 8px; margin-bottom:8px; font-family:monospace;" value="${esc(sc.imagePromptEn)}" onchange="DocuApp.updateSceneField(${idx}, 'imagePromptEn', this.value)" />
            <div style="display:flex; justify-content:space-between; gap:6px;">
              <button type="button" class="mini-btn primary" onclick="DocuApp.generateSceneImages(${idx})">✨ 멀티참조 생성</button>
              <label class="mini-btn" style="cursor:pointer;">📷 실제 사진 교체<input type="file" accept="image/*" style="display:none;" onchange="DocuApp.uploadCustomSceneImage(${idx}, event)" /></label>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  // =========================================================================
  // 5. 3단계: 나레이션 음성 자동 생성 + 하이브리드 영상화(I2V) + 본편 시사회
  // =========================================================================
  function renderStep3Media() {
    if (!currentDocu) return;
    const voiceSel = document.getElementById('s3VoiceMode');
    if (voiceSel) voiceSel.value = currentDocu.settings.voiceMode || 'standard_female';
    const bgmSel = document.getElementById('s3BgmTheme');
    if (bgmSel) bgmSel.value = currentDocu.settings.bgmTheme || 'warm_piano_strings';

    const cloneBox = document.getElementById('elderVoiceCloneBox');
    if (cloneBox) cloneBox.style.display = (currentDocu.settings.voiceMode === 'cloned_elder') ? 'block' : 'none';

    const tbody = document.getElementById('step3MediaTableBody');
    if (tbody) {
      tbody.innerHTML = (currentDocu.scenes || []).map((sc, idx) => {
        const actMeta = ACTING_STYLE_META[sc.actingStyle] || ACTING_STYLE_META.silent_emotion;
        return `
        <tr>
          <td style="font-weight:850; color:#14281f; white-space:nowrap;">#${String(sc.sceneNo).padStart(2, '0')} (${esc(sc.eraYear)})</td>
          <td>
            <div style="display:flex; align-items:center; gap:8px;">
              ${sc.imageUrl ? `<img src="${esc(sc.imageUrl)}" style="width:62px; height:36px; object-fit:cover; border-radius:6px; border:1px solid #cbd5e1;" />` : '<div style="width:62px; height:36px; background:#e2e8f0; border-radius:6px;"></div>'}
              <div style="max-width:300px;">
                <div style="font-size:0.78rem; color:#1e293b; font-weight:700;">${esc((sc.narration || '').slice(0, 52))}...</div>
                <div style="font-size:0.71rem; color:#4338ca; margin-top:2px;">🎭 ${esc((sc.actingDirection || '자연스러운 감정 연기').slice(0, 48))}${sc.actingStyle === 'dialogue_lip' && sc.dialogueLine ? ` · “${esc(sc.dialogueLine)}”` : ''}</div>
              </div>
            </div>
          </td>
          <td>
            <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
              <button type="button" class="mini-btn" onclick="DocuApp.previewSceneNarration(${idx})">🔊 듣기</button>
              <span style="font-size:0.73rem; color:#475569; font-weight:700;">${Number(sc.audioDurationSec || 8).toFixed(1)}초</span>
              ${sc.audioUrl ? '<span style="color:#047857; font-size:0.72rem; font-weight:800;">☁️WAV</span>' : ''}
            </div>
          </td>
          <td>
            <div style="display:flex; flex-direction:column; gap:4px; align-items:flex-start;">
              <button type="button" class="mini-btn ${sc.motionMode === 'ai_i2v' ? 'primary' : ''}" onclick="DocuApp.toggleSceneMotionMode(${idx})">
                ${sc.motionMode === 'ai_i2v' ? '🎬 AI 연기 영상(I2V)' : '🎞️ 다큐 켄번즈'}
              </button>
              <button type="button" class="mini-btn" style="background:${actMeta.badgeBg}; color:${actMeta.badgeColor}; border-color:transparent; font-size:0.69rem;" onclick="DocuApp.cycleSceneActingStyle(${idx})" title="클릭하여 연기 모드 전환 (무성 감정 → 현장음 → 포인트 대사)">
                ${actMeta.label}
              </button>
            </div>
          </td>
          <td style="font-size:0.74rem;">
            ${sc.videoClipUrl
              ? '<span style="color:#047857; font-weight:800;">✅ 클립 완료</span>'
              : '<span style="color:#64748b;">렌더링 대기</span>'}
          </td>
        </tr>
      `;
      }).join('');
    }
    updateRuntimeStats();
  }

  function updateSceneActingStyle(idx, styleKey) {
    if (!currentDocu || !currentDocu.scenes[idx]) return;
    currentDocu.scenes[idx].actingStyle = ACTING_STYLE_META[styleKey] ? styleKey : 'silent_emotion';
    if (styleKey === 'dialogue_lip' || styleKey === 'ambient_sound') {
      currentDocu.scenes[idx].motionMode = 'ai_i2v';
    }
    persistCurrentDocu(true);
    renderSceneScriptCards();
    renderStep3Media();
  }

  function cycleSceneActingStyle(idx) {
    if (!currentDocu || !currentDocu.scenes[idx]) return;
    const order = ['silent_emotion', 'ambient_sound', 'dialogue_lip'];
    const cur = currentDocu.scenes[idx].actingStyle || 'silent_emotion';
    const next = order[(order.indexOf(cur) + 1) % order.length];
    updateSceneActingStyle(idx, next);
  }

  function handleVoiceModeChange(val) {
    if (!currentDocu) return;
    currentDocu.settings.voiceMode = val;
    persistCurrentDocu(true);
    renderStep3Media();
  }

  function handleBgmThemeChange(val) {
    if (!currentDocu) return;
    currentDocu.settings.bgmTheme = val;
    persistCurrentDocu(true);
  }

  function toggleSceneMotionMode(idx) {
    if (!currentDocu || !currentDocu.scenes[idx]) return;
    currentDocu.scenes[idx].motionMode = currentDocu.scenes[idx].motionMode === 'ai_i2v' ? 'ken_burns' : 'ai_i2v';
    persistCurrentDocu(true);
    renderStep3Media();
  }

  function previewSceneNarration(idx) {
    const sc = currentDocu && currentDocu.scenes[idx];
    if (!sc) return;
    if (sc.audioUrl) {
      new Audio(sc.audioUrl).play().catch(() => {});
      return;
    }
    if (!('speechSynthesis' in window)) {
      alert('이 브라우저는 음성 합성을 지원하지 않습니다.');
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(sc.narration || '');
    u.lang = 'ko-KR';
    u.rate = 0.94;
    window.speechSynthesis.speak(u);
  }

  async function generateAllNarrations() {
    if (!currentDocu || !currentDocu.scenes.length) return;
    const workerUrl = getWorkerUrl();
    const statusEl = document.getElementById('step3JobStatus');

    if (workerUrl) {
      if (statusEl) statusEl.textContent = '🎙️ Cloud Run TTS/보이스 클로닝 서버에서 씬별 고음질 나레이션 생성 중...';
      try {
        const res = await fetch(`${workerUrl}/api/v1/audio/narrations`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Coach-Token': (currentCoach && currentCoach.token) || '',
            'X-Worker-Key': getWorkerKey()
          },
          body: JSON.stringify({
            docu_id: currentDocu.id,
            voice_mode: currentDocu.settings.voiceMode,
            scenes: currentDocu.scenes.map(s => ({ scene_no: s.sceneNo, narration: s.narration }))
          })
        });
        if (res.ok) {
          const data = await res.json();
          (data.results || []).forEach(r => {
            const sc = currentDocu.scenes.find(s => s.sceneNo === r.scene_no);
            if (sc) {
              sc.audioUrl = r.audio_url || '';
              if (r.duration_sec) sc.audioDurationSec = Number(r.duration_sec);
            }
          });
          await persistCurrentDocu(true);
          renderStep3Media();
          if (statusEl) statusEl.textContent = '✅ 전체 씬 스튜디오급 나레이션 WAV 및 타임코드 동기화 완료!';
          showToast('🎙️ 전체 나레이션 생성이 완료되었습니다.');
          return;
        }
      } catch (err) {
        console.warn('[Worker TTS Fallback]', err);
      }
    }

    // 브라우저 모드: 한국어 음절 기준 정밀 타임코드 재계산 및 미리듣기 활성화
    currentDocu.scenes.forEach(sc => {
      const len = (sc.narration || '').replace(/\s+/g, '').length;
      sc.audioDurationSec = Math.max(5.0, Math.min(15.0, Number((len / 3.8 + 1.1).toFixed(1))));
    });
    currentDocu.status = 'step3_media';
    await persistCurrentDocu(true);
    renderStep3Media();
    if (statusEl) statusEl.textContent = '✅ 브라우저 한국어 나레이션 타임코드 동기화 완료! 아래 [▶ 시사회 재생]에서 즉시 청취하실 수 있습니다. (고음질 WAV 자동 생성은 Cloud Run 워커 연결 시 활성화)';
    showToast('🎙️ 나레이션 타이밍 동기화가 완료되었습니다.');
  }

  async function renderFullVideoPipeline() {
    if (!currentDocu || !currentDocu.scenes.length) return;
    const workerUrl = getWorkerUrl();
    const statusEl = document.getElementById('step3JobStatus');

    if (workerUrl) {
      if (statusEl) statusEl.textContent = '🎬 Cloud Run AI 영상화(I2V) + FFmpeg 1080p 본편 합성 요청 중...';
      try {
        const res = await fetch(`${workerUrl}/api/v1/video/render`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Coach-Token': (currentCoach && currentCoach.token) || '',
            'X-Worker-Key': getWorkerKey()
          },
          body: JSON.stringify({
            docu_id: currentDocu.id,
            title: currentDocu.title,
            protagonist: currentDocu.protagonist,
            bgm_theme: currentDocu.settings.bgmTheme,
            scenes: currentDocu.scenes
          })
        });
        if (res.ok) {
          const data = await res.json();
          if (data.full_video_url) {
            currentDocu.outputs.fullVideoUrl = data.full_video_url;
            currentDocu.outputs.fullDurationSec = data.duration_sec || calcTotalSec(currentDocu.scenes, false);
            currentDocu.status = 'step4_capcut';
            await persistCurrentDocu(true);
            if (statusEl) statusEl.textContent = `✅ 서버 1080p MP4 본편 렌더링 완료! (${data.full_video_url})`;
            showToast('🎬 1080p 본편 다큐 영상 렌더링이 완료되었습니다!');
            return;
          }
        }
      } catch (err) {
        console.warn('[Worker Render Fallback]', err);
      }
    }

    // 브라우저 시네마틱 시사회 & WebM 즉시 녹화 안내
    currentDocu.status = 'step4_capcut';
    await persistCurrentDocu(true);
    if (statusEl) statusEl.textContent = '🎬 브라우저 시네마틱 켄번즈+자막+나레이션 플레이어가 준비되었습니다! 재생하거나 [⏺️ WebM 영상 녹화 저장] 또는 4단계에서 CapCut 프로젝트를 내려받으세요.';
    playFullPreview(false);
  }

  function playFullPreview(recordWebm) {
    const canvas = document.getElementById('fullPreviewCanvas');
    if (!canvas || !currentDocu || !global.YebaekCapCut) return;
    if (!fullPlayer) fullPlayer = new global.YebaekCapCut.DocuBrowserPlayer(canvas);
    const label = document.getElementById('fullPreviewNowPlaying');
    fullPlayer.play(currentDocu, currentDocu.scenes, {
      isShorts: false,
      speakTts: true,
      recordWebm: !!recordWebm,
      onSceneChange: (idx, sc) => {
        if (label) label.textContent = `▶ 재생 중: SCENE ${idx + 1}/${currentDocu.scenes.length} · ${sc.eraYear} (${sc.actLabel})`;
      },
      onFinish: () => {
        if (label) label.textContent = recordWebm ? '✅ 본편 시사회 영상(.webm) 다운로드 완료!' : '⏹ 재생 완료';
      }
    });
  }

  function stopFullPreview() {
    if (fullPlayer) fullPlayer.stop();
  }

  // =========================================================================
  // 6. 4단계: CapCut PC 프로젝트 연결 & 1분~1분 30초 숏츠(9:16) 생성
  // =========================================================================
  function renderStep4CapCutAndShorts() {
    if (!currentDocu) return;
    document.getElementById('s4MasterFullUrl').value = currentDocu.outputs.finalMasterVideoUrl || currentDocu.outputs.fullVideoUrl || '';
    document.getElementById('s4MasterShortsUrl').value = currentDocu.outputs.finalMasterShortsUrl || currentDocu.outputs.shortsVideoUrl || '';

    const listEl = document.getElementById('shortsScenePickerList');
    if (listEl) {
      const scenes = currentDocu.scenes || [];
      listEl.innerHTML = scenes.map((sc, idx) => `
        <label style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:7px 10px; border-radius:8px; border:1px solid ${sc.shortsSelected ? '#c29b38' : '#e2e8f0'}; background:${sc.shortsSelected ? '#fefce8' : '#fff'}; cursor:pointer; margin-bottom:6px;">
          <div style="display:flex; align-items:center; gap:8px;">
            <input type="checkbox" ${sc.shortsSelected ? 'checked' : ''} onchange="DocuApp.toggleShortsScene(${idx}, this.checked)" />
            <span style="font-weight:850; font-size:0.76rem; color:#14281f;">#${String(sc.sceneNo).padStart(2, '0')} ${esc(sc.eraYear)}</span>
            <span style="font-size:0.77rem; color:#475569;">${esc((sc.subtitle || sc.narration || '').slice(0, 34))}...</span>
          </div>
          <span style="font-size:0.72rem; font-weight:800; color:#92400e; white-space:nowrap;">${global.YebaekCapCut.getSceneDuration(sc, true).toFixed(1)}초</span>
        </label>
      `).join('');
    }
    updateRuntimeStats();
  }

  function toggleShortsScene(idx, checked) {
    if (!currentDocu || !currentDocu.scenes[idx]) return;
    currentDocu.scenes[idx].shortsSelected = !!checked;
    if (checked) currentDocu.scenes[idx].shortsOrder = idx + 1;
    persistCurrentDocu(true);
    renderStep4CapCutAndShorts();
  }

  // 1분~1분 30초 (목표 약 75초) 황금 하이라이트 자동 선별 알고리즘
  function autoSelectShortsHighlights() {
    if (!currentDocu || !currentDocu.scenes.length) return;
    const scenes = currentDocu.scenes;
    scenes.forEach(s => { s.shortsSelected = false; s.shortsOrder = 0; });

    // 각 막(1~5막)에서 핵심 씬을 균형 있게 추출하여 총 65~85초 맞춤
    const pickedIndices = new Set();
    // 1) 에필로그 마지막 감동 씬 + 오프닝 첫 씬 필수 포함
    pickedIndices.add(0);
    pickedIndices.add(scenes.length - 1);

    for (let act = 1; act <= 5; act++) {
      const actIndices = scenes.map((s, i) => ({ s, i })).filter(x => x.s.act === act);
      if (actIndices.length) {
        pickedIndices.add(actIndices[0].i);
        if (actIndices.length > 2) pickedIndices.add(actIndices[Math.floor(actIndices.length / 2)].i);
      }
    }

    let ordered = Array.from(pickedIndices).sort((a, b) => a - b);
    let total = 5; // 오프닝+엔딩
    const finalSet = [];
    for (const i of ordered) {
      const dur = global.YebaekCapCut.getSceneDuration(scenes[i], true);
      if (total + dur <= 86 || finalSet.length < 7) {
        finalSet.push(i);
        total += dur;
      }
    }

    // 60초 미만이면 추가 보충
    if (total < 62) {
      for (let i = 0; i < scenes.length && total < 78; i++) {
        if (!finalSet.includes(i)) {
          finalSet.push(i);
          total += global.YebaekCapCut.getSceneDuration(scenes[i], true);
        }
      }
      finalSet.sort((a, b) => a - b);
    }

    finalSet.forEach((idx, order) => {
      scenes[idx].shortsSelected = true;
      scenes[idx].shortsOrder = order + 1;
    });

    currentDocu.outputs.shortsDurationSec = Math.round(total);
    persistCurrentDocu(true);
    renderStep4CapCutAndShorts();
    showToast(`⚡ 숏츠 하이라이트 ${finalSet.length}개 씬(총 ${formatMmSs(total)})이 자동 선별되었습니다!`);
  }

  async function downloadCapCutBundle(mode) {
    if (!currentDocu || !global.YebaekCapCut) return;
    const statusEl = document.getElementById('capcutExportStatus');
    try {
      const res = await global.YebaekCapCut.exportCapCutProjectZip(
        currentDocu,
        { mode },
        (pct, msg) => {
          if (statusEl) statusEl.textContent = `📦 ${msg} (${pct}%)`;
        }
      );
      if (statusEl) statusEl.textContent = `✅ ${mode === 'shorts' ? '숏츠(9:16)' : '본편(16:9)'} CapCut 프로젝트 패키지(.zip) 다운로드 완료! (${res.scenesCount}씬 · ${formatMmSs(res.totalDurationSec)})`;
      showToast('✂️ CapCut 프로젝트 ZIP이 다운로드되었습니다!');
    } catch (err) {
      alert(err.message || 'CapCut 패키지 생성 중 오류가 발생했습니다.');
    }
  }

  function downloadSrtOnly(isShorts) {
    if (!currentDocu || !global.YebaekCapCut) return;
    const target = isShorts ? currentDocu.scenes.filter(s => s.shortsSelected) : currentDocu.scenes;
    const srt = global.YebaekCapCut.buildSrtContent(target, { isShorts });
    global.YebaekCapCut.triggerDownload('\uFEFF' + srt, `${currentDocu.protagonist.name}_${isShorts ? '숏츠' : '본편'}_자막.srt`, 'text/plain;charset=utf-8');
  }

  function downloadFcpxmlOnly(isShorts) {
    if (!currentDocu || !global.YebaekCapCut) return;
    const target = isShorts ? currentDocu.scenes.filter(s => s.shortsSelected) : currentDocu.scenes;
    const xml = global.YebaekCapCut.buildFcpxmlContent(currentDocu, target, { isShorts });
    global.YebaekCapCut.triggerDownload(xml, `${currentDocu.protagonist.name}_${isShorts ? '숏츠' : '본편'}_타임라인.fcpxml`, 'application/xml;charset=utf-8');
  }

  function playShortsPreview(recordWebm) {
    const canvas = document.getElementById('shortsPreviewCanvas');
    if (!canvas || !currentDocu || !global.YebaekCapCut) return;
    const picked = currentDocu.scenes.filter(s => s.shortsSelected);
    if (!picked.length) {
      autoSelectShortsHighlights();
    }
    const target = currentDocu.scenes.filter(s => s.shortsSelected);
    if (!shortsPlayer) shortsPlayer = new global.YebaekCapCut.DocuBrowserPlayer(canvas);
    shortsPlayer.play(currentDocu, target, {
      isShorts: true,
      speakTts: true,
      recordWebm: !!recordWebm,
      onFinish: () => {
        if (recordWebm) showToast('📱 9:16 숏츠 시사회 영상(.webm) 저장 완료!');
      }
    });
  }

  function stopShortsPreview() {
    if (shortsPlayer) shortsPlayer.stop();
  }

  async function renderShortsWithWorker() {
    const workerUrl = getWorkerUrl();
    if (!workerUrl) {
      playShortsPreview(true);
      return;
    }
    const picked = currentDocu.scenes.filter(s => s.shortsSelected);
    if (!picked.length) {
      alert('먼저 숏츠 하이라이트 씬을 선별해 주세요.');
      return;
    }
    showToast('📱 Cloud Run 워커에서 9:16 얼굴 추적 숏츠 MP4 렌더링 중...');
    try {
      const res = await fetch(`${workerUrl}/api/v1/shorts/render`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Coach-Token': (currentCoach && currentCoach.token) || '',
          'X-Worker-Key': getWorkerKey()
        },
        body: JSON.stringify({
          docu_id: currentDocu.id,
          title: currentDocu.title,
          protagonist: currentDocu.protagonist,
          scenes: picked
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.shorts_video_url) {
          currentDocu.outputs.shortsVideoUrl = data.shorts_video_url;
          currentDocu.outputs.shortsDurationSec = data.duration_sec || calcTotalSec(currentDocu.scenes, true);
          await persistCurrentDocu(true);
          renderStep4CapCutAndShorts();
          showToast('✅ 9:16 숏츠 MP4 렌더링 완료!');
        }
      }
    } catch (err) {
      alert('워커 렌더링 오류: ' + err.message);
    }
  }

  async function uploadFinalVideoToCloud(kind, e) {
    const file = e && e.target && e.target.files && e.target.files[0];
    if (!file || !currentDocu) return;
    if (!global.YebaekMedia || typeof global.YebaekMedia.uploadFileToFirebaseStorage !== 'function') {
      alert('Firebase Storage 모듈이 로드되지 않았습니다. Vimeo/YouTube URL을 직접 입력해 주세요.');
      return;
    }
    showToast(`☁️ [${file.name}] 클라우드 업로드 시작...`);
    const res = await global.YebaekMedia.uploadFileToFirebaseStorage(file, `docu_finals/${currentDocu.id}`, (pct) => {
      const el = document.getElementById('capcutExportStatus');
      if (el) el.textContent = `☁️ 최종 마감 영상 업로드 중... (${pct}%)`;
    });
    if (res.ok && res.url) {
      if (kind === 'shorts') {
        currentDocu.outputs.finalMasterShortsUrl = res.url;
        document.getElementById('s4MasterShortsUrl').value = res.url;
      } else {
        currentDocu.outputs.finalMasterVideoUrl = res.url;
        document.getElementById('s4MasterFullUrl').value = res.url;
      }
      await persistCurrentDocu(true);
      showToast('✅ 최종 마감 영상 클라우드 업로드 완료!');
    } else {
      alert(`⚠️ 클라우드 업로드 실패: ${res.error}\nVimeo / YouTube 일부 공개 / Cloudflare Stream 주소를 입력란에 직접 붙여넣어 주세요.`);
    }
  }

  function saveMasterUrlsFromStep4() {
    if (!currentDocu) return;
    currentDocu.outputs.finalMasterVideoUrl = (document.getElementById('s4MasterFullUrl').value || '').trim();
    currentDocu.outputs.finalMasterShortsUrl = (document.getElementById('s4MasterShortsUrl').value || '').trim();
    persistCurrentDocu(false);
  }

  // =========================================================================
  // 7. 5단계: VIP 온라인 전시관 발행 요청 및 즉시 게시
  // =========================================================================
  function renderStep5Publish() {
    if (!currentDocu) return;
    const sel = document.getElementById('s5HeritageSelect');
    if (sel) {
      let heritages = [];
      try { heritages = JSON.parse(localStorage.getItem(HERITAGE_STORAGE_KEY) || '[]'); } catch (e) {}
      sel.innerHTML =
        '<option value="heritage_demo_haesong">✨ [샘플] 경주 김씨 해송(海松) 가문 평전</option>' +
        heritages.map(h => `<option value="${esc(h.id)}">🏛️ ${esc(h.familyName || h.id)} (${esc(h.protagonistName || '-')})</option>`).join('');
      if (currentDocu.heritageExhibitionId) sel.value = currentDocu.heritageExhibitionId;
    }

    const fullUrl = currentDocu.outputs.finalMasterVideoUrl || currentDocu.outputs.fullVideoUrl || '';
    const shortsUrl = currentDocu.outputs.finalMasterShortsUrl || currentDocu.outputs.shortsVideoUrl || '';

    document.getElementById('s5SummaryFull').textContent = fullUrl || '미등록 (4단계에서 CapCut 마감본 업로드 또는 URL 입력)';
    document.getElementById('s5SummaryShorts').textContent = shortsUrl || '미등록 (4단계에서 숏츠 업로드 또는 URL 입력)';
    document.getElementById('s5SummaryDuration').textContent = `본편 ${formatMmSs(calcTotalSec(currentDocu.scenes, false))} · 숏츠 ${formatMmSs(calcTotalSec(currentDocu.scenes, true))}`;
  }

  async function submitPublishRequest() {
    if (!currentDocu) return;
    const sel = document.getElementById('s5HeritageSelect');
    if (sel) currentDocu.heritageExhibitionId = sel.value;

    const fullUrl = currentDocu.outputs.finalMasterVideoUrl || currentDocu.outputs.fullVideoUrl || '';
    const shortsUrl = currentDocu.outputs.finalMasterShortsUrl || currentDocu.outputs.shortsVideoUrl || '';

    currentDocu.status = isAdminView ? 'published' : 'ready_to_publish';
    await persistCurrentDocu(true);

    // 관리자 뷰 또는 동일 브라우저에 전시관이 있으면 heritage_exhibitions 즉시 갱신
    if (currentDocu.heritageExhibitionId && (fullUrl || shortsUrl)) {
      try {
        const heritages = JSON.parse(localStorage.getItem(HERITAGE_STORAGE_KEY) || '[]');
        const h = heritages.find(x => x.id === currentDocu.heritageExhibitionId);
        if (h) {
          h.documentary = Object.assign({}, h.documentary || {}, {
            title: currentDocu.title,
            videoUrl: fullUrl || (h.documentary && h.documentary.videoUrl) || '',
            duration: formatMmSs(calcTotalSec(currentDocu.scenes, false)),
            shortsUrl: shortsUrl || (h.documentary && h.documentary.shortsUrl) || '',
            shortsDuration: formatMmSs(calcTotalSec(currentDocu.scenes, true)),
            shortsTitle: `${currentDocu.protagonist.name} 인생 하이라이트 숏츠`,
            linkedDocuId: currentDocu.id
          });
          localStorage.setItem(HERITAGE_STORAGE_KEY, JSON.stringify(heritages));
          if (fbDb && h.id !== 'heritage_demo_haesong') {
            await fbDb.collection('heritage_exhibitions').doc(h.id).set(h, { merge: true });
          }
        }
      } catch (e) {
        console.warn('[Step5 Heritage Update]', e);
      }
    }

    const reportText =
      `🎬 [여백과 결 | 일대기 다큐 제작 완료 보고]\n` +
      `- 담당 코치: ${(currentCoach && currentCoach.name) || '코치'}\n` +
      `- 작품명: ${currentDocu.title}\n` +
      `- 본편 길이: ${formatMmSs(calcTotalSec(currentDocu.scenes, false))}\n` +
      `- 숏츠 길이: ${formatMmSs(calcTotalSec(currentDocu.scenes, true))}\n` +
      `- 본편 영상: ${fullUrl || '(CapCut 마감 파일 별도 전달)'}\n` +
      `- 숏츠 영상: ${shortsUrl || '(CapCut 마감 파일 별도 전달)'}\n\n` +
      `관리자홈 [04. 디지털 자서전 > 4-4. 일대기 다큐 스튜디오]에서 최종 검수 후 전시관 게시를 승인해 주세요.`;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(reportText).catch(() => {});
    }

    alert(`🎉 전시관 발행 요청이 저장되었습니다!\n\n본사 관리자 카톡 보고 메시지가 클립보드에 복사되었습니다.\n관리자홈 [4-4. 일대기 다큐 스튜디오]에서도 실시간 확인 및 원클릭 전시관 게시가 가능합니다.`);
  }

  function renderAll() {
    renderStep1Script();
    renderStep2Images();
    renderStep3Media();
    renderStep4CapCutAndShorts();
    renderStep5Publish();
    updateRuntimeStats();
  }

  // 전역 API 노출
  global.DocuApp = {
    handleCoachLogin,
    logoutDocuCoach,
    switchDocuProject,
    goToStep,
    openEngineConfigModal,
    closeEngineConfigModal,
    saveEngineConfig,
    persistCurrentDocu,
    generateScenarioWithAi,
    updateSceneField,
    addBlankScene,
    removeScene,
    moveScene,
    confirmStep1AndProceed,
    handleSourcePhotoUpload,
    removeSourcePhoto,
    uploadAgeAnchorPhoto,
    toggleAnchorApprove,
    resetAgeAnchorSheet,
    addSupportingCast,
    updateSupportingCastField,
    uploadSupportingCastPhoto,
    removeSupportingCast,
    autoMatchSupportingCastToScenes,
    toggleSceneSupportingCast,
    toggleSceneProtagonist,
    generateAgeAnchorSheet,
    generateSceneImages,
    uploadCustomSceneImage,
    handleVoiceModeChange,
    handleBgmThemeChange,
    toggleSceneMotionMode,
    updateSceneActingStyle,
    cycleSceneActingStyle,
    previewSceneNarration,
    generateAllNarrations,
    renderFullVideoPipeline,
    playFullPreview,
    stopFullPreview,
    toggleShortsScene,
    autoSelectShortsHighlights,
    downloadCapCutBundle,
    downloadSrtOnly,
    downloadFcpxmlOnly,
    playShortsPreview,
    stopShortsPreview,
    renderShortsWithWorker,
    uploadFinalVideoToCloud,
    saveMasterUrlsFromStep4,
    submitPublishRequest
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDocuStudio);
  } else {
    initDocuStudio();
  }
})(window);

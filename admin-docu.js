/**
 * 여백과 결, 리셋 아카이브 (https://yebaekarchive.kr)
 * 관리자 콘솔 확장 모듈:
 * 4-4. 🎬 일대기 다큐드라마 제작 스튜디오 통합 관제
 *  - 완성된 자서전(memoir_projects) → 다큐 프로젝트(docu_projects) 생성 및 연동
 *  - 공인 코치 명단(yebaek_certified_coaches_v1) 배정 · 전용 보안 토큰 발급 · 카톡 스튜디오 링크 발송
 *  - Cloud Run AI/FFmpeg 워커 서버 URL 설정 및 프로젝트별 생성 쿼터 관리
 *  - 본사 최종 검수 → VIP 온라인 전시관(heritage_exhibitions) 본편 + 숏츠 원클릭 발행
 */
(function (global) {
  'use strict';

  const DOCU_STORAGE_KEY = 'yebaek_docu_projects_v1';
  const DOCU_WORKER_URL_KEY = 'yebaek_docu_worker_url';
  const DOCU_WORKER_KEY_STORAGE = 'yebaek_docu_worker_api_key';
  const MEMOIR_STORAGE_KEY = 'yebaek_memoir_projects';
  const HERITAGE_STORAGE_KEY = 'yebaek_heritage_exhibitions';
  const COACHES_STORAGE_KEY = 'yebaek_certified_coaches_v1';

  let currentDocuFilter = 'all';
  let docuListenerAttached = false;

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getDb() {
    if (global.window && global.window.db) return global.window.db;
    if (typeof global.firebase !== 'undefined' && global.firebase.apps && global.firebase.apps.length) {
      try { return global.firebase.firestore(); } catch (e) {}
    }
    return null;
  }

  function generateAccessToken() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    let out = 'dk_';
    for (let i = 0; i < 16; i++) {
      out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
  }

  // 기본 시연용 샘플 다큐 프로젝트 (관리자·코치 즉시 시연용)
  const DEFAULT_DOCU_SAMPLE = {
    id: 'docu_demo_haesong',
    isDemo: true,
    memoirProjectId: 'mem_demo_1',
    heritageExhibitionId: 'heritage_demo_haesong',
    title: '경주 김씨 해송(海松) 가문 — 김정호 옹 일대기 다큐드라마',
    protagonist: {
      name: '김정호 옹',
      gender: 'male',
      birthYear: 1938,
      currentAge: 88,
      hometown: '경북 경주'
    },
    assignedCoach: {
      name: '이선영',
      phone: '010-3333-4444',
      accessToken: 'dk_demo_haesong_2026'
    },
    status: 'step2_images',
    settings: {
      targetDurationSec: 240,
      visualStyle: 'korean_cinematic_film',
      voiceMode: 'standard_male',
      bgmTheme: 'warm_piano_strings'
    },
    quota: {
      maxImageGen: 60,
      usedImageGen: 12,
      maxVideoClips: 20,
      usedVideoClips: 0
    },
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
    scenes: [
      {
        sceneNo: 1, act: 1, actLabel: '1막 · 고향과 유년', eraYear: '1946년', ageStage: 'child',
        narration: '새벽안개가 내려앉은 경주의 작은 흙담 마당에서 나의 첫 기억은 시작된다. 가마솥에 장작불을 지피시던 어머니의 뒷모습은 평생 나를 지탱해 준 가장 따뜻한 등불이었다.',
        subtitle: '새벽안개 내려앉은 경주 흙담 마당에서\n나의 첫 기억은 시작된다.',
        visualDesc: '1946년 경북 경주 한옥 마당, 새벽 물안개, 아궁이 연기, 8세 소년이 어머니를 바라보는 따뜻한 시선',
        imagePromptEn: '1946 rural Gyeongju Korean traditional hanok courtyard at dawn, soft morning mist, warm golden sunrise, 8-year-old Korean boy watching his mother by kitchen hearth, cinematic documentary 35mm film photography, shallow depth of field',
        cameraMotion: 'slow_push_in', motionMode: 'ai_i2v',
        imageUrl: 'images/showcase-books-organizing.jpg', videoClipUrl: '', audioUrl: '', audioDurationSec: 9.5,
        shortsSelected: true, shortsOrder: 1
      },
      {
        sceneNo: 2, act: 2, actLabel: '2막 · 청춘과 상경', eraYear: '1963년', ageStage: 'youth',
        narration: '스물다섯의 봄, 작은 보따리 하나를 들고 완행열차에 몸을 실었다. 낯선 도시의 거친 바람 앞에서도 정직한 땀방울 하나면 못 이룰 것이 없다는 믿음으로 밤낮을 달렸다.',
        subtitle: '스물다섯의 봄, 작은 보따리 하나 들고\n정직한 땀방울로 청춘을 열어갔다.',
        visualDesc: '1963년 옛 시골 기차역 플랫폼, 증기기관차 연기, 단정한 양복 차림의 25세 청년이 결연하게 창밖을 바라봄',
        imagePromptEn: '1963 South Korea vintage train station platform, steam train, 25-year-old Korean young man wearing modest vintage wool jacket holding a cloth bundle, hopeful determined expression, warm nostalgic cinema lighting, 35mm film grain',
        cameraMotion: 'gentle_pan_right', motionMode: 'ai_i2v',
        imageUrl: '', videoClipUrl: '', audioUrl: '', audioDurationSec: 9.5,
        shortsSelected: true, shortsOrder: 2
      },
      {
        sceneNo: 3, act: 3, actLabel: '3막 · 반려자와 가정', eraYear: '1970년', ageStage: 'youth',
        narration: '단칸방에서 시작한 살림이었지만, 곁을 지켜준 아내 이영자 여사와 아이들의 맑은 웃음소리가 울려 퍼질 때마다 작은 방은 세상 어떤 대궐보다 찬란했다.',
        subtitle: '단칸방에서 시작한 살림이었지만\n가족의 웃음소리가 대궐보다 찬란했다.',
        visualDesc: '1970년대 따뜻한 저녁 식탁, 젊은 부부와 어린 두 남매가 환하게 웃는 풍경, 따뜻한 백열등 조명',
        imagePromptEn: '1970s cozy Korean family dinner table, young Korean couple in their late 20s smiling warmly with two young children, soft incandescent warm tungsten lamp light, authentic vintage Korean home interior, heartwarming documentary film still',
        cameraMotion: 'slow_zoom_out', motionMode: 'ken_burns',
        imageUrl: 'images/living-funeral-family.jpg', videoClipUrl: '', audioUrl: '', audioDurationSec: 9.0,
        shortsSelected: true, shortsOrder: 3
      },
      {
        sceneNo: 4, act: 4, actLabel: '4막 · 시련과 극복', eraYear: '1985년', ageStage: 'middle',
        narration: '살다 보니 숨이 턱 끝까지 차오르는 시련의 강도 여러 번 건너야 했다. 세상이 무너지는 듯한 고비 앞에서도 가족의 눈빛을 등불 삼아 묵묵히 버텨내며 뿌리 깊은 나무처럼 단단해졌다.',
        subtitle: '시련의 강 앞에서도 가족의 눈빛을 등불 삼아\n뿌리 깊은 나무처럼 버텨냈다.',
        visualDesc: '1985년 비 오는 저녁 작업실 창가, 45세 중년 남성이 깊은 생각에 잠겨 빗방울을 바라보다 결연히 일어서는 모습',
        imagePromptEn: '1985 rainy evening in a modest Korean workshop office, 45-year-old Korean man looking thoughtfully through rain-streaked window, warm desk lamp illuminating determined eyes, cinematic chiaroscuro lighting, Korean biographical drama',
        cameraMotion: 'slow_push_in', motionMode: 'ai_i2v',
        imageUrl: '', videoClipUrl: '', audioUrl: '', audioDurationSec: 10.5,
        shortsSelected: true, shortsOrder: 4
      },
      {
        sceneNo: 5, act: 5, actLabel: '5막 · 후손에게 남기는 헌사', eraYear: '2026년', ageStage: 'present',
        narration: '사랑하는 나의 자녀와 손주들아. 뿌리 깊은 나무는 바람에 흔들리지 않는 법이다. 서로를 아끼는 화목함과 부끄럼 없는 정직함으로 너희만의 푸른 숲을 가꾸어 가거라. 고맙고 영원히 사랑한다.',
        subtitle: '뿌리 깊은 나무는 바람에 흔들리지 않는다.\n서로를 아끼며 너희만의 푸른 숲을 가꾸어가거라.',
        visualDesc: '햇살이 가득한 현재의 거실, 88세 어르신이 완성된 자서전을 품에 안고 가족들을 향해 인자하게 미소 짓는 클로즈업',
        imagePromptEn: 'Sunlit modern Korean living room, dignified 88-year-old Korean grandfather holding a leather-bound hardcover memoir book, gentle warm loving smile looking toward camera, golden hour window sunlight, emotional documentary finale',
        cameraMotion: 'slow_push_in', motionMode: 'ai_i2v',
        imageUrl: 'images/showcase-senior-memoir.jpg', videoClipUrl: '', audioUrl: '', audioDurationSec: 12.0,
        shortsSelected: true, shortsOrder: 5
      }
    ],
    outputs: {
      fullVideoUrl: '',
      fullDurationSec: 240,
      shortsVideoUrl: '',
      shortsDurationSec: 75,
      finalMasterVideoUrl: '',
      finalMasterShortsUrl: '',
      posterImage: 'images/showcase-senior-memoir.jpg'
    },
    publishedToHeritage: false,
    createdAt: '2026-12-06',
    updatedAt: '2026-12-06',
    updatedAtMs: Date.now()
  };

  const STATUS_META = {
    step1_script: { label: '1단계 · 시나리오 대본', color: '#0284c7', bg: '#f0f9ff', step: 1 },
    step2_images: { label: '2단계 · 연령별 이미지', color: '#7c3aed', bg: '#f5f3ff', step: 2 },
    step3_media: { label: '3단계 · 영상·나레이션', color: '#d97706', bg: '#fffbeb', step: 3 },
    step4_capcut: { label: '4단계 · 캡컷·숏츠 마감', color: '#c026d3', bg: '#fdf4ff', step: 4 },
    ready_to_publish: { label: '검수 대기 · 발행 요청', color: '#b45309', bg: '#fef3c7', step: 5 },
    published: { label: '🏛️ 전시관 게시 완료', color: '#047857', bg: '#ecfdf5', step: 6 }
  };

  // =========================================================================
  // 1. 로컬 & Firestore 데이터 동기화
  // =========================================================================
  function getLocalDocuProjects() {
    try {
      const raw = localStorage.getItem(DOCU_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch (e) {}
    const init = [JSON.parse(JSON.stringify(DEFAULT_DOCU_SAMPLE))];
    try { localStorage.setItem(DOCU_STORAGE_KEY, JSON.stringify(init)); } catch (e) {}
    return init;
  }

  function saveLocalDocuProjects(list) {
    try {
      localStorage.setItem(DOCU_STORAGE_KEY, JSON.stringify(list));
    } catch (e) {
      console.warn('[Docu Local Save Warning]', e);
    }
  }

  async function saveDocuProjectToCloud(project) {
    if (!project || !project.id) return false;
    project.updatedAt = new Date().toISOString().slice(0, 10);
    project.updatedAtMs = Date.now();

    const list = getLocalDocuProjects();
    const idx = list.findIndex(x => x.id === project.id);
    if (idx >= 0) list[idx] = project;
    else list.unshift(project);
    saveLocalDocuProjects(list);

    const db = getDb();
    if (db) {
      try {
        await db.collection('docu_projects').doc(project.id).set(project, { merge: true });
        return true;
      } catch (err) {
        console.warn('[Docu Cloud Save Error]', err);
      }
    }
    return false;
  }

  async function syncDocuProjectsFromCloud(showAlert) {
    const db = getDb();
    if (!db) {
      renderDocuStudioDashboard();
      if (showAlert) alert('현재 오프라인/로컬 모드로 다큐 프로젝트 목록을 불러왔습니다.');
      return;
    }
    try {
      const snap = await db.collection('docu_projects').get();
      const cloudList = [];
      snap.forEach((doc) => {
        const d = doc.data();
        if (d) cloudList.push(Object.assign({ id: doc.id }, d));
      });
      if (cloudList.length) {
        cloudList.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
        saveLocalDocuProjects(cloudList);
      }
      renderDocuStudioDashboard();
      if (showAlert) {
        alert(`☁️ 클라우드에서 일대기 다큐 프로젝트 ${cloudList.length}건을 동기화했습니다.`);
      }
    } catch (err) {
      console.warn('[Docu Cloud Sync Error]', err);
      renderDocuStudioDashboard();
      if (showAlert) alert('클라우드 동기화 중 알림: ' + (err.message || err));
    }
  }

  function attachDocuRealtimeListener() {
    if (docuListenerAttached) return;
    const db = getDb();
    if (!db) return;
    docuListenerAttached = true;
    try {
      db.collection('docu_projects').onSnapshot((snap) => {
        if (!snap || snap.empty) return;
        const cloudList = [];
        snap.forEach((doc) => {
          const d = doc.data();
          if (d) cloudList.push(Object.assign({ id: doc.id }, d));
        });
        if (cloudList.length) {
          cloudList.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
          saveLocalDocuProjects(cloudList);
          renderDocuStudioDashboard();
        }
      });
    } catch (e) {
      console.warn('[Docu Snapshot Warning]', e);
    }
  }

  // 기존 데이터 조회 헬퍼 (자서전 / 공인 코치 / 전시관)
  function getMemoirProjectsList() {
    try {
      const raw = localStorage.getItem(MEMOIR_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function getCertifiedCoachesList() {
    const fallback = [
      { id: 'coach_1', name: '김민희', phone: '010-1111-2222', specialty: '💄 웰니스 & 시니어 뷰티' },
      { id: 'coach_2', name: '정우성', phone: '010-5512-8871', specialty: '👗 옷장 비움 & 공간 코칭' },
      { id: 'coach_3', name: '이선영', phone: '010-3333-4444', specialty: '✍️ 디지털 자서전 구술 코칭' },
      { id: 'coach_4', name: '한지우', phone: '010-9988-1234', specialty: '✍️ 디지털 자서전 & 다큐 제작' }
    ];
    try {
      const raw = localStorage.getItem(COACHES_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch (e) {}
    return fallback;
  }

  function getHeritageExhibitionsList() {
    try {
      const raw = localStorage.getItem(HERITAGE_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  // =========================================================================
  // 2. 워커 서버 설정 (Cloud Run AI/FFmpeg 백엔드 연결)
  // =========================================================================
  function loadDocuWorkerSettingsUi() {
    const urlInput = document.getElementById('docuWorkerEndpointInput');
    const keyInput = document.getElementById('docuWorkerApiKeyInput');
    const statusBadge = document.getElementById('docuWorkerStatusBadge');
    const savedUrl = localStorage.getItem(DOCU_WORKER_URL_KEY) || '';
    const savedKey = localStorage.getItem(DOCU_WORKER_KEY_STORAGE) || '';

    if (urlInput) urlInput.value = savedUrl;
    if (keyInput) keyInput.value = savedKey;
    if (statusBadge) {
      if (savedUrl) {
        statusBadge.textContent = '🟢 Cloud Run 워커 연결됨';
        statusBadge.style.background = '#ecfdf5';
        statusBadge.style.color = '#047857';
      } else {
        statusBadge.textContent = '🟡 브라우저 직결 모드 (Gemini API + CapCut ZIP 지원)';
        statusBadge.style.background = '#fefce8';
        statusBadge.style.color = '#854d0e';
      }
    }
  }

  async function saveDocuWorkerSettings() {
    const url = ((document.getElementById('docuWorkerEndpointInput') || {}).value || '').trim().replace(/\/+$/, '');
    const key = ((document.getElementById('docuWorkerApiKeyInput') || {}).value || '').trim();
    if (url) localStorage.setItem(DOCU_WORKER_URL_KEY, url);
    else localStorage.removeItem(DOCU_WORKER_URL_KEY);

    if (key) localStorage.setItem(DOCU_WORKER_KEY_STORAGE, key);
    else localStorage.removeItem(DOCU_WORKER_KEY_STORAGE);

    // Firestore 시스템 설정에도 동기화 (코치 스튜디오에서 자동 인식)
    const db = getDb();
    if (db) {
      try {
        await db.collection('system_settings').doc('docu_worker').set({
          workerUrl: url,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      } catch (e) {}
    }

    loadDocuWorkerSettingsUi();
    alert(url
      ? `✅ AI·영상 렌더링 워커 서버 주소가 저장되었습니다.\n(${url})\n\n이제 코치 스튜디오에서 이미지 일관성 생성·I2V 영상화·FFmpeg 본편/숏츠 렌더링을 자동 실행할 수 있습니다.`
      : 'ℹ️ 워커 주소가 비워졌습니다. 브라우저 직결 모드(Gemini API + CapCut 프로젝트 ZIP 생성)로 동작합니다.');
  }

  // =========================================================================
  // 3. 대시보드 KPI 및 테이블 렌더링
  // =========================================================================
  function filterDocuProjects(filterKey) {
    currentDocuFilter = filterKey || 'all';
    renderDocuStudioDashboard();
  }

  function buildCoachDocuUrl(project, isAdminMode) {
    const base = (global.YebaekMedia && typeof global.YebaekMedia.getPrintUrl === 'function')
      ? global.YebaekMedia.getPrintUrl('coach-docu.html')
      : 'https://yebaekarchive.kr/coach-docu.html';
    const coachName = (project.assignedCoach && project.assignedCoach.name) ? project.assignedCoach.name.replace(/\s*코치$/, '').trim() : '';
    const coachPhone = (project.assignedCoach && project.assignedCoach.phone) ? project.assignedCoach.phone.trim() : '';
    const token = (project.assignedCoach && project.assignedCoach.accessToken) ? project.assignedCoach.accessToken : '';

    const q = new URLSearchParams();
    q.set('docu', project.id);
    if (project.memoirProjectId) q.set('project', project.memoirProjectId);
    if (coachName) q.set('coach', coachName);
    if (coachPhone) q.set('phone', coachPhone);
    if (token) q.set('token', token);
    if (isAdminMode) q.set('mode', 'admin');

    if (isAdminMode) {
      // 로컬/라이브 모두 현재 오리진 기준으로 즉시 새 탭 열기
      return `coach-docu.html?${q.toString()}`;
    }
    return `${base}?${q.toString()}`;
  }

  function renderDocuStudioDashboard() {
    loadDocuWorkerSettingsUi();
    const list = getLocalDocuProjects();

    // KPI 집계
    const cntScript = list.filter(p => p.status === 'step1_script').length;
    const cntImages = list.filter(p => p.status === 'step2_images' || p.status === 'step3_media').length;
    const cntCapcut = list.filter(p => p.status === 'step4_capcut' || p.status === 'ready_to_publish').length;
    const cntPublished = list.filter(p => p.status === 'published' || p.publishedToHeritage).length;

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt('statDocuTotal', `${list.length}건`);
    setTxt('statDocuScript', `${cntScript}건`);
    setTxt('statDocuProduction', `${cntImages}건`);
    setTxt('statDocuReview', `${cntCapcut}건`);
    setTxt('statDocuPublished', `${cntPublished}건`);

    const tbody = document.getElementById('docuProjectsTableBody');
    if (!tbody) return;

    const filtered = list.filter((p) => {
      if (currentDocuFilter === 'all') return true;
      if (currentDocuFilter === 'script') return p.status === 'step1_script';
      if (currentDocuFilter === 'production') return p.status === 'step2_images' || p.status === 'step3_media';
      if (currentDocuFilter === 'review') return p.status === 'step4_capcut' || p.status === 'ready_to_publish';
      if (currentDocuFilter === 'published') return p.status === 'published' || p.publishedToHeritage;
      return true;
    });

    if (!filtered.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5" style="text-align:center; padding:34px 16px; color:#64748b;">
            해당 단계의 일대기 다큐 프로젝트가 없습니다. 상단의 <strong>[➕ 자서전으로 새 다큐 만들기]</strong> 버튼을 눌러 시작해 보세요.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = filtered.map((p) => {
      const meta = STATUS_META[p.status] || STATUS_META.step1_script;
      const scenesCnt = (p.scenes || []).length;
      const imgReadyCnt = (p.scenes || []).filter(s => !!s.imageUrl).length;
      const shortsCnt = (p.scenes || []).filter(s => s.shortsSelected).length;
      const hasFull = !!((p.outputs && (p.outputs.finalMasterVideoUrl || p.outputs.fullVideoUrl)));
      const hasShorts = !!((p.outputs && (p.outputs.finalMasterShortsUrl || p.outputs.shortsVideoUrl)));
      const targetMin = Math.round(((p.settings && p.settings.targetDurationSec) || 240) / 60);
      const coachName = (p.assignedCoach && p.assignedCoach.name) ? p.assignedCoach.name : '미배정';
      const coachPhone = (p.assignedCoach && p.assignedCoach.phone) ? p.assignedCoach.phone : '-';
      const adminStudioHref = buildCoachDocuUrl(p, true);
      const demoTag = p.isDemo
        ? '<span style="display:inline-block; background:#c29b38; color:#fff; font-size:0.66rem; font-weight:850; padding:1px 6px; border-radius:999px; margin-left:6px;">체험 샘플</span>'
        : '';

      return `
        <tr>
          <td>
            <div style="font-weight:850; color:#14281f; font-size:0.92rem;">🎬 ${esc(p.title || '일대기 다큐드라마')}${demoTag}</div>
            <div style="font-size:0.78rem; color:#475569; margin-top:3px;">
              주인공: <strong>${esc((p.protagonist && p.protagonist.name) || '-')}</strong> (${esc((p.protagonist && p.protagonist.currentAge) || '-')}세 · 목표 ${targetMin}분)
            </div>
            <div style="font-size:0.71rem; color:#94a3b8; font-family:monospace; margin-top:2px;">ID: ${esc(p.id)} · 자서전: ${esc(p.memoirProjectId || '직접등록')}</div>
          </td>
          <td>
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
              <span style="background:${meta.bg}; color:${meta.color}; padding:3px 9px; border-radius:999px; font-size:0.73rem; font-weight:850;">${meta.label}</span>
              ${hasFull ? '<span style="background:#ecfdf5; color:#047857; padding:2px 7px; border-radius:999px; font-size:0.7rem; font-weight:800;">🎞️ 본편 완성</span>' : ''}
              ${hasShorts ? '<span style="background:#fef3c7; color:#92400e; padding:2px 7px; border-radius:999px; font-size:0.7rem; font-weight:800;">📱 숏츠 완성</span>' : ''}
            </div>
            <div style="font-size:0.76rem; color:#64748b;">
              대본 ${scenesCnt}씬 · 이미지 ${imgReadyCnt}/${scenesCnt} · 숏츠 후보 ${shortsCnt}씬
            </div>
          </td>
          <td>
            <div style="font-weight:800; color:#1e3d2f; font-size:0.84rem;">👤 ${esc(coachName)} 코치</div>
            <div style="font-size:0.74rem; color:#64748b;">${esc(coachPhone)}</div>
          </td>
          <td style="font-size:0.78rem; color:#64748b;">${esc(p.updatedAt || '-')}</td>
          <td style="text-align:center;">
            <div style="display:inline-flex; gap:5px; flex-wrap:wrap; justify-content:center; align-items:center;">
              <a href="${adminStudioHref}" target="_blank" class="btn-action-sm" style="background:#14281f; color:#f6e7c1; text-decoration:none; font-weight:850; padding:6px 10px; white-space:nowrap;" title="관리자 권한으로 일대기 다큐 스튜디오 열기">🎬 스튜디오</a>
              <button type="button" class="btn-action-sm" onclick="sendDocuCoachKakao('${esc(p.id)}')" style="background:#fee500; color:#3c1e1e; border:1px solid #e5cc00; font-weight:850; padding:6px 10px; white-space:nowrap;" title="배정된 코치에게 카카오톡으로 스튜디오 링크 발송">💬 카톡 발송</button>
              <button type="button" class="btn-action-sm" onclick="approveAndPublishDocuToHeritage('${esc(p.id)}')" style="background:#ecfdf5; color:#047857; border:1px solid #a7f3d0; font-weight:850; padding:6px 10px; white-space:nowrap;" title="완성된 본편 다큐 및 숏츠를 VIP 온라인 전시관에 게시">🏛️ 전시관 게시</button>
              <button type="button" class="btn-action-sm" onclick="openDocuProjectModal('${esc(p.id)}')" style="background:#f8fafc; color:#334155; border:1px solid #cbd5e1; font-weight:800; padding:6px 9px;" title="코치 배정 및 프로젝트 설정 수정">⚙️</button>
              <button type="button" class="btn-action-sm del" onclick="deleteDocuProject('${esc(p.id)}')" style="padding:5px 7px;" title="삭제">🗑️</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  // =========================================================================
  // 4. 신규/편집 모달 (완성 자서전 선택 + 공인 코치 배정 + 전시관 연결)
  // =========================================================================
  function openDocuProjectModal(editId) {
    const modal = document.getElementById('docuProjectModal');
    if (!modal) return;

    const memoirs = getMemoirProjectsList();
    const coaches = getCertifiedCoachesList();
    const heritages = getHeritageExhibitionsList();
    const existing = editId ? getLocalDocuProjects().find(x => x.id === editId) : null;

    // 1. 자서전 셀렉트 채우기
    const memSel = document.getElementById('dmMemoirSelect');
    if (memSel) {
      memSel.innerHTML = '<option value="">-- 직접 주인공 정보 입력 --</option>' +
        memoirs.map(m => `<option value="${esc(m.id)}">📖 ${esc(m.clientName || '어르신')} (${esc(m.clientAge || '-')} · ${esc(m.statusLabel || m.status || '진행중')})</option>`).join('');
    }

    // 2. 공인 코치 셀렉트 채우기
    const coachSel = document.getElementById('dmCoachSelect');
    if (coachSel) {
      coachSel.innerHTML = '<option value="">-- 담당 코치 선택 (공인 코치 명단) --</option>' +
        coaches.map(c => `<option value="${esc(c.name)}||${esc(c.phone || '')}">👤 ${esc(c.name)} 코치 (${esc(c.phone || '-')} · ${esc(c.specialty || '전문코치')})</option>`).join('');
    }

    // 3. VIP 전시관 셀렉트 채우기
    const herSel = document.getElementById('dmHeritageSelect');
    if (herSel) {
      herSel.innerHTML = '<option value="">-- 추후 연결 (또는 신규 전시관) --</option>' +
        '<option value="heritage_demo_haesong">✨ [샘플] 경주 김씨 해송(海松) 가문 평전</option>' +
        heritages.map(h => `<option value="${esc(h.id)}">🏛️ ${esc(h.familyName || h.id)} (${esc(h.protagonistName || '-')})</option>`).join('');
    }

    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v != null ? v : ''; };

    if (existing) {
      document.getElementById('docuModalHeading').textContent = `🎬 [${existing.title}] 설정 및 코치 배정`;
      setVal('dmEditId', existing.id);
      setVal('dmMemoirSelect', existing.memoirProjectId || '');
      setVal('dmTitle', existing.title || '');
      setVal('dmProtagonistName', (existing.protagonist && existing.protagonist.name) || '');
      setVal('dmProtagonistGender', (existing.protagonist && existing.protagonist.gender) || 'male');
      setVal('dmBirthYear', (existing.protagonist && existing.protagonist.birthYear) || 1945);
      setVal('dmCurrentAge', (existing.protagonist && existing.protagonist.currentAge) || 81);
      setVal('dmTargetDuration', (existing.settings && existing.settings.targetDurationSec) || 240);
      setVal('dmVisualStyle', (existing.settings && existing.settings.visualStyle) || 'korean_cinematic_film');
      setVal('dmVoiceMode', (existing.settings && existing.settings.voiceMode) || 'standard_female');
      setVal('dmHeritageSelect', existing.heritageExhibitionId || '');

      const cName = (existing.assignedCoach && existing.assignedCoach.name) || '';
      const cPhone = (existing.assignedCoach && existing.assignedCoach.phone) || '';
      if (coachSel) {
        const matchOpt = Array.from(coachSel.options).find(o => o.value.startsWith(cName + '||'));
        coachSel.value = matchOpt ? matchOpt.value : '';
      }
      setVal('dmCoachCustomName', cName);
      setVal('dmCoachCustomPhone', cPhone);
    } else {
      document.getElementById('docuModalHeading').textContent = '🎬 새 일대기 다큐드라마 프로젝트 생성';
      setVal('dmEditId', '');
      setVal('dmMemoirSelect', '');
      setVal('dmTitle', '');
      setVal('dmProtagonistName', '');
      setVal('dmProtagonistGender', 'female');
      setVal('dmBirthYear', 1946);
      setVal('dmCurrentAge', 80);
      setVal('dmTargetDuration', 240);
      setVal('dmVisualStyle', 'korean_cinematic_film');
      setVal('dmVoiceMode', 'standard_female');
      setVal('dmHeritageSelect', '');
      if (coachSel) coachSel.value = '';
      setVal('dmCoachCustomName', '');
      setVal('dmCoachCustomPhone', '');
    }

    modal.classList.add('open');
    modal.style.display = 'flex';
  }

  function closeDocuProjectModal() {
    const modal = document.getElementById('docuProjectModal');
    if (modal) {
      modal.classList.remove('open');
      modal.style.display = 'none';
    }
  }

  function handleDocuMemoirPick(memoirId) {
    if (!memoirId) return;
    const memoirs = getMemoirProjectsList();
    const m = memoirs.find(x => x.id === memoirId);
    if (!m) return;

    const cleanName = String(m.clientName || '어르신').trim();
    const ageNum = parseInt(String(m.clientAge || '78').replace(/[^0-9]/g, ''), 10) || 78;
    const birthYear = new Date().getFullYear() - ageNum;

    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    setVal('dmTitle', `${cleanName} 일대기 다큐드라마`);
    setVal('dmProtagonistName', cleanName);
    setVal('dmCurrentAge', ageNum);
    setVal('dmBirthYear', birthYear);

    // 자서전에 이미 배정된 코치가 있으면 자동 채움
    if (m.coachName && m.coachName !== '배정 대기') {
      const cName = m.coachName.replace(/\s*코치$/, '').trim();
      setVal('dmCoachCustomName', cName);
      setVal('dmCoachCustomPhone', m.coachPhone || '');
      const coachSel = document.getElementById('dmCoachSelect');
      if (coachSel) {
        const matchOpt = Array.from(coachSel.options).find(o => o.value.startsWith(cName + '||'));
        if (matchOpt) coachSel.value = matchOpt.value;
      }
    }
  }

  function handleDocuCoachPick(val) {
    if (!val) return;
    const parts = val.split('||');
    const nameEl = document.getElementById('dmCoachCustomName');
    const phoneEl = document.getElementById('dmCoachCustomPhone');
    if (nameEl) nameEl.value = parts[0] || '';
    if (phoneEl) phoneEl.value = parts[1] || '';
  }

  async function handleDocuProjectSubmit(e) {
    e.preventDefault();
    const editId = (document.getElementById('dmEditId').value || '').trim();
    const memoirId = (document.getElementById('dmMemoirSelect').value || '').trim();
    const title = (document.getElementById('dmTitle').value || '').trim();
    const protagonistName = (document.getElementById('dmProtagonistName').value || '').trim();

    if (!title || !protagonistName) {
      alert('다큐 제목과 주인공 어르신 성함을 입력해 주세요.');
      return;
    }

    const gender = document.getElementById('dmProtagonistGender').value || 'female';
    const birthYear = parseInt(document.getElementById('dmBirthYear').value, 10) || 1946;
    const currentAge = parseInt(document.getElementById('dmCurrentAge').value, 10) || 80;
    const targetDurationSec = parseInt(document.getElementById('dmTargetDuration').value, 10) || 240;
    const visualStyle = document.getElementById('dmVisualStyle').value || 'korean_cinematic_film';
    const voiceMode = document.getElementById('dmVoiceMode').value || 'standard_female';
    const heritageId = (document.getElementById('dmHeritageSelect').value || '').trim();
    const coachName = (document.getElementById('dmCoachCustomName').value || '').replace(/\s*코치$/, '').trim();
    const coachPhone = (document.getElementById('dmCoachCustomPhone').value || '').trim();

    const existing = editId ? getLocalDocuProjects().find(x => x.id === editId) : null;

    // 자서전 원문 스냅샷 연동
    const memoirs = getMemoirProjectsList();
    const linkedMemoir = memoirId ? memoirs.find(x => x.id === memoirId) : null;
    const memoirChaptersSnapshot = (linkedMemoir && Array.isArray(linkedMemoir.chapters))
      ? linkedMemoir.chapters.map(c => ({ id: c.id, title: c.title, subtitle: c.subtitle || '', content: c.content || '' }))
      : (existing && existing.memoirChaptersSnapshot ? existing.memoirChaptersSnapshot : []);

    const projectObj = existing ? Object.assign({}, existing) : {
      id: 'docu_' + Date.now(),
      isDemo: false,
      status: 'step1_script',
      quota: { maxImageGen: 60, usedImageGen: 0, maxVideoClips: 20, usedVideoClips: 0 },
      characterAnchors: {
        sourcePhotos: [],
        ages: {
          child: { label: '유년기 (8세)', ageNum: 8, imageUrl: '', approved: false, source: 'ai' },
          youth: { label: '청년기 (25세)', ageNum: 25, imageUrl: '', approved: false, source: 'ai' },
          middle: { label: '중년기 (45세)', ageNum: 45, imageUrl: '', approved: false, source: 'ai' },
          senior: { label: '장년기 (65세)', ageNum: 65, imageUrl: '', approved: false, source: 'ai' },
          present: { label: `현재 (${currentAge}세)`, ageNum: currentAge, imageUrl: '', approved: false, source: 'photo' }
        }
      },
      scenes: [],
      outputs: {
        fullVideoUrl: '', fullDurationSec: targetDurationSec,
        shortsVideoUrl: '', shortsDurationSec: 75,
        finalMasterVideoUrl: '', finalMasterShortsUrl: '',
        posterImage: 'images/showcase-senior-memoir.jpg'
      },
      publishedToHeritage: false,
      createdAt: new Date().toISOString().slice(0, 10)
    };

    projectObj.memoirProjectId = memoirId;
    projectObj.heritageExhibitionId = heritageId;
    projectObj.title = title;
    projectObj.memoirChaptersSnapshot = memoirChaptersSnapshot;
    projectObj.protagonist = Object.assign({}, projectObj.protagonist || {}, {
      name: protagonistName,
      gender,
      birthYear,
      currentAge,
      hometown: (linkedMemoir && linkedMemoir.region) || (projectObj.protagonist && projectObj.protagonist.hometown) || ''
    });
    projectObj.settings = Object.assign({}, projectObj.settings || {}, {
      targetDurationSec,
      visualStyle,
      voiceMode
    });
    projectObj.assignedCoach = {
      name: coachName || '미배정',
      phone: coachPhone,
      accessToken: (projectObj.assignedCoach && projectObj.assignedCoach.accessToken) || generateAccessToken()
    };
    if (projectObj.characterAnchors && projectObj.characterAnchors.ages && projectObj.characterAnchors.ages.present) {
      projectObj.characterAnchors.ages.present.label = `현재 (${currentAge}세)`;
      projectObj.characterAnchors.ages.present.ageNum = currentAge;
    }

    await saveDocuProjectToCloud(projectObj);
    closeDocuProjectModal();
    renderDocuStudioDashboard();

    if (coachName && confirm(`✅ [${title}] 프로젝트가 저장되었습니다!\n\n지금 바로 배정된 [${coachName} 코치님]께 카카오톡으로 다큐 스튜디오 접속 링크를 전송할까요?`)) {
      sendDocuCoachKakao(projectObj.id);
    }
  }

  async function deleteDocuProject(docuId) {
    if (!confirm('이 일대기 다큐 프로젝트를 삭제하시겠습니까?')) return;
    const list = getLocalDocuProjects().filter(x => x.id !== docuId);
    saveLocalDocuProjects(list);
    const db = getDb();
    if (db) {
      try { await db.collection('docu_projects').doc(docuId).delete(); } catch (e) {}
    }
    renderDocuStudioDashboard();
  }

  // =========================================================================
  // 5. 공인 코치에게 카카오톡 스튜디오 링크 전송 (기존 Kakao Share Hub 연동)
  // =========================================================================
  async function sendDocuCoachKakao(docuId) {
    const project = getLocalDocuProjects().find(x => x.id === docuId);
    if (!project) {
      alert('해당 다큐 프로젝트를 찾을 수 없습니다.');
      return;
    }

    // 카톡 발송 직전 Firestore 최신 상태 동기화 보장
    await saveDocuProjectToCloud(project);

    const coachName = ((project.assignedCoach && project.assignedCoach.name) || '담당').replace(/\s*코치$/, '').trim();
    if (!coachName || coachName === '미배정') {
      if (confirm('아직 담당 코치가 배정되지 않았습니다. 코치 배정 창을 열까요?')) {
        openDocuProjectModal(docuId);
      }
      return;
    }

    const studioUrl = buildCoachDocuUrl(project, false);
    const targetMin = Math.round(((project.settings && project.settings.targetDurationSec) || 240) / 60);
    const pName = (project.protagonist && project.protagonist.name) || '어르신';

    const msg =
      `🎬 [여백과 결 | 일대기 다큐드라마 스튜디오 배정 안내]\n\n` +
      `안녕하세요, ${coachName} 전문 코치님!\n` +
      `완성된 자서전을 3~5분 일대기 다큐드라마 및 1분 숏츠로 제작할 프로젝트가 배정되었습니다.\n\n` +
      `📖 프로젝트: ${project.title}\n` +
      `👵 주인공: ${pName} (${(project.protagonist && project.protagonist.currentAge) || '-'}세)\n` +
      `⏱️ 목표 분량: 본편 약 ${targetMin}분 + 숏츠 1분~1분 30초\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n` +
      `🎬 [코치 전용 일대기 다큐 스튜디오 바로 열기]\n` +
      `${studioUrl}\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n` +
      `[진행 순서]\n` +
      `1단계: 자서전 원고 → AI 시나리오 대본 생성 & 수정 확정\n` +
      `2단계: 주인공 사진 등록 → 연령별 캐릭터 시트 & 씬 이미지 생성\n` +
      `3단계: 나레이션 음성 자동 생성 & 영상화 (본편 자동 완성)\n` +
      `4단계: CapCut 프로젝트(.zip) 다운로드 마감 & 숏츠(9:16) 생성\n` +
      `5단계: VIP 온라인 전시관 발행 요청\n\n` +
      `* PC 또는 태블릿 크롬 브라우저에서 접속하시면 가장 쾌적하게 작업하실 수 있습니다.`;

    if (typeof global.dispatchKakaoShareHub === 'function') {
      global.dispatchKakaoShareHub({
        modalTitle: `🎬 [${coachName} 코치님] 일대기 다큐 스튜디오 카톡 전송`,
        recipientLabel: `주인공: ${pName} · 본편 ${targetMin}분 + 숏츠 제작`,
        title: `🎬 [여백과 결] ${pName} 일대기 다큐 제작 스튜디오`,
        description: `${coachName} 코치님, 대본·연령별 이미지·영상·캡컷·숏츠 제작을 스튜디오에서 진행해 주세요.`,
        imageUrl: 'https://yebaekarchive.kr/images/showcase-senior-memoir.jpg',
        url: studioUrl,
        buttonTitle: '다큐 스튜디오 열기',
        fullMessage: msg
      });
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(msg)
        .then(() => alert(`💬 코치 카톡 안내문과 스튜디오 링크가 클립보드에 복사되었습니다!\n\n${studioUrl}`))
        .catch(() => prompt('아래 링크를 복사하여 코치님 카톡으로 전송하세요:', studioUrl));
    } else {
      prompt('아래 링크를 복사하여 코치님 카톡으로 전송하세요:', studioUrl);
    }
  }

  // =========================================================================
  // 6. 본사 최종 검수 → VIP 온라인 전시관(heritage_exhibitions) 원클릭 게시
  // =========================================================================
  async function approveAndPublishDocuToHeritage(docuId) {
    const project = getLocalDocuProjects().find(x => x.id === docuId);
    if (!project) return;

    const fullUrl = (project.outputs && (project.outputs.finalMasterVideoUrl || project.outputs.fullVideoUrl)) || '';
    const shortsUrl = (project.outputs && (project.outputs.finalMasterShortsUrl || project.outputs.shortsVideoUrl)) || '';

    if (!fullUrl && !shortsUrl) {
      const manualUrl = prompt(
        `[${project.title}] 프로젝트에 아직 등록된 최종 영상 URL이 없습니다.\n` +
        `전시관에 연결할 본편 다큐 URL(Vimeo / YouTube / Cloudflare / MP4)을 입력하시면 즉시 게시됩니다.\n` +
        `(취소 후 [🎬 스튜디오]에서 먼저 영상을 생성·업로드하셔도 됩니다.)`
      );
      if (!manualUrl || !manualUrl.trim()) return;
      project.outputs = Object.assign({}, project.outputs || {}, { finalMasterVideoUrl: manualUrl.trim() });
    }

    const finalFull = (project.outputs && (project.outputs.finalMasterVideoUrl || project.outputs.fullVideoUrl)) || '';
    const finalShorts = (project.outputs && (project.outputs.finalMasterShortsUrl || project.outputs.shortsVideoUrl)) || '';

    // 5막 챕터 타임코드 자동 산출
    const scenes = project.scenes || [];
    const chapters = [];
    let accSec = 0;
    const seenActs = new Set();
    scenes.forEach((sc) => {
      const actKey = sc.act || 1;
      if (!seenActs.has(actKey)) {
        seenActs.add(actKey);
        const mm = String(Math.floor(accSec / 60)).padStart(2, '0');
        const ss = String(Math.floor(accSec % 60)).padStart(2, '0');
        chapters.push({ time: `${mm}:${ss}`, label: sc.actLabel || `제${actKey}막 · ${sc.eraYear || ''}` });
      }
      accSec += Number(sc.audioDurationSec) || 8;
    });

    const totalSec = Math.max(180, Math.round(accSec || ((project.outputs && project.outputs.fullDurationSec) || 240)));
    const durStr = `${String(Math.floor(totalSec / 60)).padStart(2, '0')}:${String(totalSec % 60).padStart(2, '0')}`;
    const shortsSec = Math.round((project.outputs && project.outputs.shortsDurationSec) || 75);
    const shortsDurStr = `${String(Math.floor(shortsSec / 60)).padStart(2, '0')}:${String(shortsSec % 60).padStart(2, '0')}`;

    const heritages = getHeritageExhibitionsList();
    let targetHeritage = project.heritageExhibitionId
      ? heritages.find(h => h.id === project.heritageExhibitionId)
      : null;

    if (!targetHeritage && heritages.length > 0) {
      targetHeritage = heritages[0];
    }

    const db = getDb();
    if (!targetHeritage) {
      // 연결할 전시관이 없으면 새 VIP 전시관 자동 생성
      const newId = 'vip_' + Date.now();
      targetHeritage = {
        id: newId,
        isDemo: false,
        familyName: project.title.replace(/일대기 다큐드라마/, '가문 평전').trim(),
        englishTitle: 'HERITAGE PRESTIGE ARCHIVE',
        protagonistName: (project.protagonist && project.protagonist.name) || '어르신',
        protagonistYears: `${(project.protagonist && project.protagonist.birthYear) || ''} — 현재`,
        motto: '뿌리 깊은 나무는 바람에 아니 묄세',
        heroImage: (project.outputs && project.outputs.posterImage) || 'images/showcase-senior-memoir.jpg',
        linkedMemoirId: project.memoirProjectId || '',
        documentary: {},
        familyTree: [],
        gallery: [],
        audiobookTracks: [],
        guestbook: [],
        publishedAt: new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
        updatedAtMs: Date.now()
      };
      heritages.unshift(targetHeritage);
      project.heritageExhibitionId = newId;
    }

    targetHeritage.documentary = Object.assign({}, targetHeritage.documentary || {}, {
      title: project.title,
      subtitle: `${(project.protagonist && project.protagonist.name) || '어르신'}의 생애 자서전을 바탕으로 제작한 일대기 다큐드라마 본편 및 숏츠 하이라이트입니다.`,
      videoUrl: finalFull,
      posterImage: (project.outputs && project.outputs.posterImage) || 'images/showcase-senior-memoir.jpg',
      duration: durStr,
      chapters: chapters.length ? chapters : (targetHeritage.documentary && targetHeritage.documentary.chapters) || [],
      shortsUrl: finalShorts,
      shortsDuration: shortsDurStr,
      shortsTitle: `${(project.protagonist && project.protagonist.name) || '어르신'} 인생 하이라이트 숏츠`,
      linkedDocuId: project.id
    });
    targetHeritage.updatedAtMs = Date.now();

    try {
      localStorage.setItem(HERITAGE_STORAGE_KEY, JSON.stringify(heritages));
      if (db && targetHeritage.id && targetHeritage.id !== 'heritage_demo_haesong') {
        await db.collection('heritage_exhibitions').doc(targetHeritage.id).set(targetHeritage, { merge: true });
      }
    } catch (e) {
      console.warn('[Docu -> Heritage Publish Sync]', e);
    }

    project.status = 'published';
    project.publishedToHeritage = true;
    await saveDocuProjectToCloud(project);
    renderDocuStudioDashboard();
    if (typeof global.renderHeritageExhibitionsTable === 'function') {
      global.renderHeritageExhibitionsTable();
    }

    const openUrl = `heritage.html?id=${encodeURIComponent(targetHeritage.id)}#sectionMedia`;
    if (confirm(`🎉 [${targetHeritage.familyName}] VIP 온라인 전시관에 일대기 다큐(본편 + 숏츠)가 성공적으로 게시되었습니다!\n\n지금 바로 전시관 영상관을 열어 확인하시겠습니까?`)) {
      window.open(openUrl, '_blank');
    }
  }

  // =========================================================================
  // 7. 전역 노출 및 초기화
  // =========================================================================
  global.renderDocuStudioDashboard = renderDocuStudioDashboard;
  global.syncDocuProjectsFromCloud = syncDocuProjectsFromCloud;
  global.filterDocuProjects = filterDocuProjects;
  global.openDocuProjectModal = openDocuProjectModal;
  global.closeDocuProjectModal = closeDocuProjectModal;
  global.handleDocuMemoirPick = handleDocuMemoirPick;
  global.handleDocuCoachPick = handleDocuCoachPick;
  global.handleDocuProjectSubmit = handleDocuProjectSubmit;
  global.deleteDocuProject = deleteDocuProject;
  global.sendDocuCoachKakao = sendDocuCoachKakao;
  global.approveAndPublishDocuToHeritage = approveAndPublishDocuToHeritage;
  global.saveDocuWorkerSettings = saveDocuWorkerSettings;

  function boot() {
    attachDocuRealtimeListener();
    renderDocuStudioDashboard();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);

/**
 * 여백과 결, 리셋 아카이브 (https://yebaekarchive.kr)
 * 일대기 다큐드라마 전용:
 * 1) CapCut 데스크톱 프로젝트(.zip: draft_content.json + draft_meta_info.json + 원클릭 .bat + 미디어) 패키저
 * 2) 표준 편집 교환 포맷 (SRT 한국어 자막 + FCPXML 타임라인 + 큐시트) 생성기
 * 3) 브라우저 Canvas 기반 실시간 시네마틱 프리뷰(16:9 본편 & 9:16 숏츠) 및 WebM 즉시 녹화기
 */
(function (global) {
  'use strict';

  const US_PER_SEC = 1000000;

  function pad2(n) { return String(Math.floor(n)).padStart(2, '0'); }
  function pad3(n) { return String(Math.floor(n)).padStart(3, '0'); }

  function genUuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16).toUpperCase();
    });
  }

  function safeFilename(str) {
    return String(str || 'yebaek_docu')
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'yebaek_docu';
  }

  function formatSrtTime(sec) {
    const msTotal = Math.max(0, Math.round(sec * 1000));
    const h = Math.floor(msTotal / 3600000);
    const m = Math.floor((msTotal % 3600000) / 60000);
    const s = Math.floor((msTotal % 60000) / 1000);
    const ms = msTotal % 1000;
    return `${pad2(h)}:${pad2(m)}:${pad2(s)},${pad3(ms)}`;
  }

  function escapeXml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function getSceneDuration(sc, isShorts) {
    const raw = Number(sc.audioDurationSec) || Math.max(4.5, Math.min(14, ((sc.narration || '').length / 4.6)));
    if (isShorts) {
      return Math.max(4.0, Math.min(9.5, Number(sc.shortsDurationSec) || raw));
    }
    return Math.max(4.5, Math.min(18, raw));
  }

  // =========================================================================
  // 1. 한국어 SRT 자막 생성기
  // =========================================================================
  function buildSrtContent(scenes, options) {
    const isShorts = !!(options && options.isShorts);
    const openingSec = isShorts ? 2.5 : 4.0;
    let cursor = openingSec;
    const blocks = [];

    scenes.forEach((sc, idx) => {
      const dur = getSceneDuration(sc, isShorts);
      const startStr = formatSrtTime(cursor);
      const endStr = formatSrtTime(cursor + dur - 0.15);
      const text = (sc.subtitle || sc.narration || '').trim();
      blocks.push(`${idx + 1}\n${startStr} --> ${endStr}\n${text}\n`);
      cursor += dur;
    });

    return blocks.join('\n');
  }

  // =========================================================================
  // 2. 표준 FCPXML 타임라인 생성기 (CapCut · Premiere · DaVinci 공용)
  // =========================================================================
  function buildFcpxmlContent(project, scenes, options) {
    const isShorts = !!(options && options.isShorts);
    const w = isShorts ? 1080 : 1920;
    const h = isShorts ? 1920 : 1080;
    const title = `${project.title || '여백과결_일대기다큐'}${isShorts ? '_숏츠' : '_본편'}`;

    const resources = [];
    const spineClips = [];
    let offsetSec = 0;

    scenes.forEach((sc, idx) => {
      const dur = Number(getSceneDuration(sc, isShorts).toFixed(2));
      const resId = `r${idx + 2}`;
      const mediaFile = sc._bundledVideoName || sc._bundledImageName || `scene_${pad2(idx + 1)}.png`;
      resources.push(
        `    <asset id="${resId}" name="Scene_${pad2(idx + 1)}" src="file://./media/${escapeXml(mediaFile)}" start="0s" duration="${dur}s" hasVideo="1" format="r1"/>`
      );
      spineClips.push(
        `            <asset-clip name="Scene_${pad2(idx + 1)}_${escapeXml(sc.eraYear || '')}" ref="${resId}" offset="${offsetSec.toFixed(2)}s" duration="${dur}s" start="0s">` +
        `\n              <title name="Subtitle_${pad2(idx + 1)}" offset="${offsetSec.toFixed(2)}s" duration="${dur}s" lane="1"><text><text-style ref="ts1">${escapeXml(sc.subtitle || sc.narration || '')}</text-style></text></title>` +
        `\n            </asset-clip>`
      );
      offsetSec += dur;
    });

    return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.9">
  <resources>
    <format id="r1" name="FFVideoFormat${w}x${h}p30" frameDuration="1001/30000s" width="${w}" height="${h}"/>
${resources.join('\n')}
  </resources>
  <library>
    <event name="${escapeXml(title)}">
      <project name="${escapeXml(title)}">
        <sequence format="r1" duration="${offsetSec.toFixed(2)}s">
          <spine>
${spineClips.join('\n')}
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>`;
  }

  // =========================================================================
  // 3. CapCut 데스크톱 프로젝트(draft_content.json / draft_meta_info.json) 생성기
  // =========================================================================
  function buildCapCutDraft(project, scenes, projectFolderName, options) {
    const isShorts = !!(options && options.isShorts);
    const canvasW = isShorts ? 1080 : 1920;
    const canvasH = isShorts ? 1920 : 1080;
    const draftId = genUuid();
    const nowUs = Date.now() * 1000;
    const pathPlaceholder = `##_draftpath_placeholder_${draftId}_##`;

    const videoMaterials = [];
    const audioMaterials = [];
    const textMaterials = [];

    const videoSegments = [];
    const audioSegments = [];
    const textSegments = [];

    let cursorUs = 0;

    // 씬별 타임라인 조립
    scenes.forEach((sc, idx) => {
      const durSec = getSceneDuration(sc, isShorts);
      const durUs = Math.round(durSec * US_PER_SEC);
      const vMatId = genUuid();
      const vSegId = genUuid();
      const isVideoClip = !!sc._bundledVideoName;
      const mediaFileName = sc._bundledVideoName || sc._bundledImageName || `scene_${pad2(idx + 1)}.png`;
      const relMediaPath = `${pathPlaceholder}/media/${mediaFileName}`;

      videoMaterials.push({
        id: vMatId,
        type: isVideoClip ? 'video' : 'photo',
        material_name: `Scene_${pad2(idx + 1)}_${sc.eraYear || ''}`,
        path: relMediaPath,
        width: canvasW,
        height: canvasH,
        duration: durUs,
        local_material_id: ''
      });

      videoSegments.push({
        id: vSegId,
        material_id: vMatId,
        target_timerange: { start: cursorUs, duration: durUs },
        source_timerange: { start: 0, duration: durUs },
        speed: 1.0,
        volume: isVideoClip ? 0.2 : 1.0,
        clip: {
          alpha: 1.0,
          rotation: 0.0,
          scale: { x: 1.0, y: 1.0 },
          transform: { x: 0.0, y: 0.0 }
        },
        visible: true
      });

      // 나레이션 오디오 에셋이 있는 경우 A1 트랙 배치
      if (sc._bundledAudioName) {
        const aMatId = genUuid();
        audioMaterials.push({
          id: aMatId,
          type: 'extract_music',
          name: `Narration_${pad2(idx + 1)}`,
          path: `${pathPlaceholder}/media/${sc._bundledAudioName}`,
          duration: durUs
        });
        audioSegments.push({
          id: genUuid(),
          material_id: aMatId,
          target_timerange: { start: cursorUs, duration: durUs },
          source_timerange: { start: 0, duration: durUs },
          speed: 1.0,
          volume: 1.0,
          visible: true
        });
      }

      // 자막 텍스트 트랙 (T1)
      const subText = (sc.subtitle || sc.narration || '').trim();
      if (subText) {
        const tMatId = genUuid();
        const capcutTextPayload = JSON.stringify({
          text: subText,
          styles: [{
            fill: { content: { solid: { color: [1.0, 0.98, 0.92] } } },
            font: { id: '', path: '' },
            range: [0, subText.length],
            size: isShorts ? 8.5 : 6.2
          }]
        });

        textMaterials.push({
          id: tMatId,
          type: 'subtitle',
          content: capcutTextPayload,
          alignment: 1,
          background_alpha: 0.55,
          background_color: '#0e1f18',
          font_size: isShorts ? 8.5 : 6.2,
          text_color: '#fffbf0'
        });

        textSegments.push({
          id: genUuid(),
          material_id: tMatId,
          target_timerange: { start: cursorUs, duration: Math.max(US_PER_SEC, durUs - 150000) },
          clip: {
            alpha: 1.0,
            rotation: 0.0,
            scale: { x: 1.0, y: 1.0 },
            transform: { x: 0.0, y: isShorts ? -0.58 : -0.76 }
          },
          visible: true
        });
      }

      cursorUs += durUs;
    });

    const draftContent = {
      id: draftId,
      name: projectFolderName,
      version: 360000,
      new_version: '110.0.0',
      fps: 30.0,
      duration: cursorUs,
      canvas_config: {
        width: canvasW,
        height: canvasH,
        ratio: isShorts ? '9:16' : '16:9'
      },
      materials: {
        videos: videoMaterials,
        audios: audioMaterials,
        texts: textMaterials,
        transitions: [],
        effects: [],
        canvases: []
      },
      tracks: [
        { id: genUuid(), type: 'video', attribute: 0, flag: 0, segments: videoSegments },
        { id: genUuid(), type: 'audio', attribute: 0, flag: 0, segments: audioSegments },
        { id: genUuid(), type: 'text', attribute: 0, flag: 0, segments: textSegments }
      ]
    };

    const draftMetaInfo = {
      draft_id: draftId,
      draft_name: projectFolderName,
      draft_fold_path: '',
      draft_root_path: '',
      tm_draft_create: nowUs,
      tm_draft_modified: nowUs,
      tm_duration: cursorUs,
      draft_materials: [
        {
          type: 0,
          value: videoMaterials.map((v) => ({
            id: v.id,
            file_Path: v.path,
            extra_info: v.material_name,
            duration: v.duration,
            width: v.width,
            height: v.height,
            metetype: v.type
          }))
        }
      ]
    };

    return { draftContent, draftMetaInfo, totalDurationSec: Math.round(cursorUs / US_PER_SEC) };
  }

  // =========================================================================
  // 4. 미디어 URL/DataURL → Blob 변환 (이미지 없는 씬은 고품격 시네마틱 플레이스홀더 PNG 자동 생성)
  // =========================================================================
  function renderPlaceholderScenePng(scene, project, isShorts) {
    return new Promise((resolve) => {
      const canvas = document.createElement('canvas');
      canvas.width = isShorts ? 720 : 1280;
      canvas.height = isShorts ? 1280 : 720;
      const ctx = canvas.getContext('2d');

      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      grad.addColorStop(0, '#14281f');
      grad.addColorStop(0.6, '#1e3d2f');
      grad.addColorStop(1, '#0d1b14');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // 골드 프레임
      ctx.strokeStyle = 'rgba(201, 162, 75, 0.55)';
      ctx.lineWidth = 4;
      ctx.strokeRect(32, 32, canvas.width - 64, canvas.height - 64);

      ctx.fillStyle = '#e5c36a';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`SCENE ${pad2(scene.sceneNo || 1)} · ${scene.eraYear || ''} · ${scene.actLabel || ''}`, canvas.width / 2, canvas.height * 0.36);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px serif';
      const lines = wrapCanvasText(ctx, scene.visualDesc || scene.subtitle || scene.narration || '', canvas.width - 140);
      lines.slice(0, 4).forEach((ln, i) => {
        ctx.fillText(ln, canvas.width / 2, canvas.height * 0.48 + i * 48);
      });

      ctx.fillStyle = 'rgba(230, 217, 184, 0.8)';
      ctx.font = '20px sans-serif';
      ctx.fillText(`${project.title || '여백과 결 일대기 다큐'} (이미지 교체 가능)`, canvas.width / 2, canvas.height - 72);

      canvas.toBlob((blob) => resolve(blob), 'image/png');
    });
  }

  function wrapCanvasText(ctx, text, maxWidth) {
    const words = String(text || '').split(/\s+/);
    const lines = [];
    let current = '';
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = w;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  async function fetchAssetBlob(url) {
    if (!url) return null;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      return await res.blob();
    } catch (e) {
      return null;
    }
  }

  function inferExt(blob, url, fallback) {
    const type = (blob && blob.type) || '';
    if (type.includes('mp4')) return 'mp4';
    if (type.includes('webm')) return 'webm';
    if (type.includes('jpeg') || type.includes('jpg')) return 'jpg';
    if (type.includes('png')) return 'png';
    if (type.includes('webp')) return 'webp';
    if (type.includes('wav')) return 'wav';
    if (type.includes('mpeg') || type.includes('mp3')) return 'mp3';
    const clean = String(url || '').split('?')[0];
    const m = clean.match(/\.([a-z0-9]{2,5})$/i);
    return m ? m[1].toLowerCase() : fallback;
  }

  // =========================================================================
  // 5. 원클릭 CapCut 프로젝트 ZIP 패키징 & 다운로드
  // =========================================================================
  async function exportCapCutProjectZip(project, options, onProgress) {
    if (typeof global.JSZip !== 'function') {
      throw new Error('JSZip 라이브러리가 로드되지 않았습니다. 페이지를 새로고침해 주세요.');
    }

    const opts = Object.assign({ mode: 'full' }, options || {});
    const isShorts = opts.mode === 'shorts';
    const allScenes = Array.isArray(project.scenes) ? project.scenes : [];
    const targetScenes = isShorts
      ? allScenes.filter(s => s.shortsSelected).sort((a, b) => (a.shortsOrder || 999) - (b.shortsOrder || 999))
      : allScenes;

    if (!targetScenes.length) {
      throw new Error(isShorts ? '숏츠에 선택된 씬이 없습니다. 먼저 하이라이트 씬을 선택해 주세요.' : '시나리오 씬이 없습니다. 1단계에서 대본을 먼저 생성해 주세요.');
    }

    const zip = new global.JSZip();
    const baseName = safeFilename(`${(project.protagonist && project.protagonist.name) || '주인공'}_${isShorts ? '숏츠' : '일대기다큐'}`);
    const folderName = `${baseName}_CapCut`;
    const projFolder = zip.folder(folderName);
    const mediaFolder = projFolder.folder('media');
    const stdFolder = zip.folder('표준편집번들_SRT_FCPXML');

    const workingScenes = targetScenes.map(s => Object.assign({}, s));

    for (let i = 0; i < workingScenes.length; i++) {
      const sc = workingScenes[i];
      if (typeof onProgress === 'function') {
        onProgress(Math.round(((i + 1) / (workingScenes.length + 2)) * 90), `씬 ${i + 1}/${workingScenes.length} 미디어 패키징 중...`);
      }

      // 1) 영상 클립 또는 이미지 번들링
      let vBlob = sc.videoClipUrl ? await fetchAssetBlob(sc.videoClipUrl) : null;
      if (vBlob) {
        const ext = inferExt(vBlob, sc.videoClipUrl, 'mp4');
        const fname = `scene_${pad2(i + 1)}.${ext}`;
        mediaFolder.file(fname, vBlob);
        sc._bundledVideoName = fname;
      } else {
        let imgBlob = sc.imageUrl ? await fetchAssetBlob(sc.imageUrl) : null;
        if (!imgBlob) {
          imgBlob = await renderPlaceholderScenePng(sc, project, isShorts);
        }
        const ext = inferExt(imgBlob, sc.imageUrl, 'png');
        const fname = `scene_${pad2(i + 1)}.${ext}`;
        mediaFolder.file(fname, imgBlob);
        sc._bundledImageName = fname;
      }

      // 2) 나레이션 오디오 번들링
      if (sc.audioUrl) {
        const aBlob = await fetchAssetBlob(sc.audioUrl);
        if (aBlob) {
          const aExt = inferExt(aBlob, sc.audioUrl, 'mp3');
          const aName = `narration_${pad2(i + 1)}.${aExt}`;
          mediaFolder.file(aName, aBlob);
          sc._bundledAudioName = aName;
        }
      }
    }

    // CapCut 프로젝트 JSON
    const { draftContent, draftMetaInfo, totalDurationSec } = buildCapCutDraft(project, workingScenes, folderName, { isShorts });
    projFolder.file('draft_content.json', JSON.stringify(draftContent, null, 2));
    projFolder.file('draft_meta_info.json', JSON.stringify(draftMetaInfo, null, 2));

    // 표준 편집 번들 (SRT / FCPXML / 큐시트)
    const srtText = buildSrtContent(workingScenes, { isShorts });
    const fcpxmlText = buildFcpxmlContent(project, workingScenes, { isShorts });
    const cuesheetLines = [
      `# 🎬 ${project.title || '일대기 다큐드라마'} (${isShorts ? '9:16 숏츠' : '16:9 본편'}) 제작 큐시트`,
      `- 주인공: ${(project.protagonist && project.protagonist.name) || '-'}`,
      `- 총 씬 수: ${workingScenes.length}씬 · 예상 러닝타임: ${pad2(Math.floor(totalDurationSec / 60))}:${pad2(totalDurationSec % 60)}`,
      '',
      '| 씬 | 막/연도 | 연령대 | 길이(초) | 모션 · 연기 모드 | 캐릭터 연기 지시 | 나레이션 | 미디어 파일 |',
      '|---|---|---|---|---|---|---|---|'
    ];
    workingScenes.forEach((sc, i) => {
      const actTag = sc.actingStyle === 'dialogue_lip' ? '대사·립싱크' : sc.actingStyle === 'ambient_sound' ? '현장음 연기' : '무성 감정 연기';
      const actNote = ((sc.actingDirection || '-') + (sc.dialogueLine ? ` (“${sc.dialogueLine}”)` : '')).replace(/\|/g, ' ');
      cuesheetLines.push(
        `| ${i + 1} | ${sc.actLabel || ''} (${sc.eraYear || ''}) | ${sc.ageStage || ''} | ${getSceneDuration(sc, isShorts).toFixed(1)}s | ${sc.motionMode || 'ken_burns'} (${actTag}) | ${actNote} | ${(sc.narration || '').replace(/\|/g, ' ')} | ${sc._bundledVideoName || sc._bundledImageName || '-'} |`
      );
    });

    stdFolder.file('subtitles.srt', '\uFEFF' + srtText);
    stdFolder.file('timeline.fcpxml', fcpxmlText);
    stdFolder.file('큐시트_스토리보드.md', cuesheetLines.join('\n'));
    mediaFolder.file('subtitles.srt', '\uFEFF' + srtText);

    // Windows 원클릭 CapCut 프로젝트 등록 배치파일 (UTF-8)
    const batScript = [
      '@echo off',
      'chcp 65001 >nul',
      'echo ============================================================',
      'echo  여백과 결 - CapCut 데스크톱 프로젝트 원클릭 등록기',
      'echo ============================================================',
      `set "PROJ_NAME=${folderName}"`,
      'set "CAPCUT_DIR=%LOCALAPPDATA%\\CapCut\\User Data\\Projects\\com.lveditor.draft"',
      'if not exist "%CAPCUT_DIR%" (',
      '  echo [안내] CapCut PC 프로젝트 폴더를 찾지 못했습니다.',
      '  echo CapCut 데스크톱 앱을 1회 이상 실행하신 뒤 다시 시도하거나,',
      '  echo 표준편집번들_SRT_FCPXML 폴더의 미디어와 subtitles.srt를 직접 불러와 주세요.',
      '  pause',
      '  exit /b 1',
      ')',
      'echo [1/2] CapCut 프로젝트 폴더로 복사 중...',
      'xcopy /E /I /Y "%~dp0%PROJ_NAME%" "%CAPCUT_DIR%\\%PROJ_NAME%" >nul',
      'echo [2/2] 등록 완료! 이제 CapCut PC 앱을 열면 프로젝트 목록 맨 위에 나타납니다.',
      'echo       (※ CapCut 버전 차이로 타임라인이 비어 보일 경우, 미디어 폴더 + subtitles.srt를 드래그해 주세요.)',
      'pause'
    ].join('\r\n');

    const guideTxt = [
      '============================================================',
      '여백과 결 | 일대기 다큐드라마 CapCut(캡컷) 연결 가이드',
      '============================================================',
      '',
      '[방법 1] Windows PC 원클릭 자동 등록 (가장 빠름)',
      '  1. 이 ZIP 파일의 압축을 모두 풉니다.',
      '  2. "CapCut에_바로등록하기.bat" 파일을 더블클릭합니다.',
      '  3. CapCut 데스크톱 앱을 실행하면 내 프로젝트에 자동 등록되어 있습니다.',
      '',
      '[방법 2] Mac PC 수동 등록',
      `  1. "${folderName}" 폴더를 아래 경로로 복사합니다.`,
      '     ~/Movies/CapCut/User Data/Projects/com.lveditor.draft/',
      '  2. CapCut 앱을 재실행합니다.',
      '',
      '[방법 3] CapCut 버전 차이 / 모바일 CapCut 사용 시 (100% 호환)',
      `  1. "${folderName}/media" 폴더의 번호 정렬된 영상/이미지/오디오를 한 번에 가져옵니다.`,
      '  2. "표준편집번들_SRT_FCPXML/subtitles.srt" 파일을 자막으로 불러옵니다.',
      '  3. 필요 시 "timeline.fcpxml" 파일을 가져옵니다.',
      ''
    ].join('\r\n');

    zip.file('CapCut에_바로등록하기.bat', batScript);
    zip.file('CapCut_사용가이드.txt', guideTxt);

    if (typeof onProgress === 'function') {
      onProgress(96, 'ZIP 압축 파일 생성 중...');
    }

    const zipBlob = await zip.generateAsync({ type: 'blob' });
    triggerDownload(zipBlob, `${baseName}_CapCut패키지.zip`);

    if (typeof onProgress === 'function') {
      onProgress(100, 'CapCut 프로젝트 ZIP 다운로드 완료!');
    }
    return { ok: true, scenesCount: workingScenes.length, totalDurationSec };
  }

  function triggerDownload(blobOrText, filename, mimeType) {
    const blob = blobOrText instanceof Blob
      ? blobOrText
      : new Blob([blobOrText], { type: mimeType || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2500);
  }

  // =========================================================================
  // 6. 브라우저 내장 시네마틱 프리뷰 & WebM 즉시 녹화기 (16:9 본편 / 9:16 숏츠)
  // =========================================================================
  function loadHtmlImage(src) {
    return new Promise((resolve) => {
      if (!src) { resolve(null); return; }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  class DocuBrowserPlayer {
    constructor(canvasEl) {
      this.canvas = canvasEl;
      this.ctx = canvasEl.getContext('2d');
      this.rafId = null;
      this.stopped = true;
      this.recorder = null;
      this.recordedChunks = [];
    }

    stop() {
      this.stopped = true;
      if (this.rafId) cancelAnimationFrame(this.rafId);
      this.rafId = null;
      if ('speechSynthesis' in global) {
        try { global.speechSynthesis.cancel(); } catch (e) {}
      }
      if (this.recorder && this.recorder.state === 'recording') {
        try { this.recorder.stop(); } catch (e) {}
      }
    }

    async play(project, scenes, options) {
      this.stop();
      this.stopped = false;
      const opts = Object.assign({
        isShorts: false,
        speakTts: true,
        recordWebm: false,
        onSceneChange: null,
        onFinish: null
      }, options || {});

      const isShorts = !!opts.isShorts;
      this.canvas.width = isShorts ? 540 : 960;
      this.canvas.height = isShorts ? 960 : 540;
      const W = this.canvas.width;
      const H = this.canvas.height;
      const ctx = this.ctx;

      // 이미지 프리로드
      const loadedImages = await Promise.all(scenes.map(sc => loadHtmlImage(sc.imageUrl)));

      // WebM 녹화 시작 옵션
      this.recordedChunks = [];
      if (opts.recordWebm && typeof MediaRecorder !== 'undefined') {
        try {
          const stream = this.canvas.captureStream(30);
          const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
            ? 'video/webm;codecs=vp9'
            : 'video/webm';
          this.recorder = new MediaRecorder(stream, { mimeType: mime });
          this.recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) this.recordedChunks.push(ev.data);
          };
          this.recorder.onstop = () => {
            if (this.recordedChunks.length > 0) {
              const outBlob = new Blob(this.recordedChunks, { type: 'video/webm' });
              const fname = `${safeFilename(project.title)}_${isShorts ? '숏츠9x16' : '본편16x9'}_시사회본.webm`;
              triggerDownload(outBlob, fname);
            }
          };
          this.recorder.start();
        } catch (err) {
          console.warn('[WebM Recorder Init]', err);
        }
      }

      // 타임라인 세그먼트 구성 (오프닝 + 씬들 + 엔딩)
      const segments = [];
      segments.push({ type: 'opening', duration: isShorts ? 2.5 : 3.5 });
      scenes.forEach((sc, i) => {
        segments.push({
          type: 'scene',
          scene: sc,
          sceneIndex: i,
          img: loadedImages[i],
          duration: opts.recordWebm ? Math.min(getSceneDuration(sc, isShorts), 6.5) : getSceneDuration(sc, isShorts)
        });
      });
      segments.push({ type: 'ending', duration: isShorts ? 2.5 : 3.5 });

      let segIdx = 0;
      let segStartTs = performance.now();
      let lastSpokenIdx = -1;

      const drawFrame = (now) => {
        if (this.stopped) return;
        const seg = segments[segIdx];
        if (!seg) {
          this.stop();
          if (typeof opts.onFinish === 'function') opts.onFinish();
          return;
        }

        const elapsed = (now - segStartTs) / 1000;
        const progress = Math.min(1, elapsed / seg.duration);

        // TTS 음성 낭독 트리거
        if (seg.type === 'scene' && lastSpokenIdx !== seg.sceneIndex) {
          lastSpokenIdx = seg.sceneIndex;
          if (typeof opts.onSceneChange === 'function') opts.onSceneChange(seg.sceneIndex, seg.scene);
          if (opts.speakTts && 'speechSynthesis' in global && seg.scene.narration) {
            try {
              global.speechSynthesis.cancel();
              const u = new SpeechSynthesisUtterance(seg.scene.narration);
              u.lang = 'ko-KR';
              u.rate = isShorts ? 1.05 : 0.94;
              global.speechSynthesis.speak(u);
            } catch (e) {}
          }
        }

        // 화면 그리기
        ctx.fillStyle = '#0e1f18';
        ctx.fillRect(0, 0, W, H);

        if (seg.type === 'opening') {
          const alpha = Math.min(1, progress * 2.5);
          ctx.save();
          ctx.globalAlpha = alpha;
          const g = ctx.createRadialGradient(W * 0.5, H * 0.4, 20, W * 0.5, H * 0.5, W * 0.8);
          g.addColorStop(0, '#1e4635');
          g.addColorStop(1, '#0c1913');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, W, H);

          ctx.strokeStyle = '#c9a24b';
          ctx.lineWidth = 3;
          ctx.strokeRect(24, 24, W - 48, H - 48);

          ctx.fillStyle = '#e5c36a';
          ctx.font = `bold ${isShorts ? 18 : 20}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('YEBAEK ARCHIVE · 명문가문 일대기 다큐드라마', W / 2, H * 0.37);

          ctx.fillStyle = '#ffffff';
          ctx.font = `bold ${isShorts ? 30 : 38}px serif`;
          const tLines = wrapCanvasText(ctx, project.title || '일대기 다큐드라마', W - 80);
          tLines.slice(0, 3).forEach((ln, idx) => {
            ctx.fillText(ln, W / 2, H * 0.48 + idx * (isShorts ? 42 : 50));
          });

          ctx.fillStyle = '#d7c69a';
          ctx.font = `${isShorts ? 18 : 22}px serif`;
          const pName = (project.protagonist && project.protagonist.name) || '';
          const pBirth = (project.protagonist && project.protagonist.birthYear) || '';
          ctx.fillText(`${pName} (${pBirth} — 현재)`, W / 2, H * 0.68);
          ctx.restore();
        } else if (seg.type === 'scene') {
          // 켄번즈 줌/팬 애니메이션
          const motion = seg.scene.cameraMotion || 'slow_push_in';
          const scale = motion === 'slow_zoom_out' ? (1.14 - 0.12 * progress) : (1.02 + 0.12 * progress);
          const panX = motion === 'gentle_pan_right' ? (-25 + 50 * progress) : 0;

          if (seg.img) {
            const imgRatio = seg.img.width / seg.img.height;
            const canvasRatio = W / H;
            let drawW = W, drawH = H;
            if (imgRatio > canvasRatio) {
              drawH = H * scale;
              drawW = drawH * imgRatio;
            } else {
              drawW = W * scale;
              drawH = drawW / imgRatio;
            }
            // 얼굴 중심 보호: 세로(9:16)일 때 상단 인물 얼굴 영역 우선 프레이밍
            const dx = (W - drawW) / 2 + panX;
            const dy = isShorts ? (H - drawH) * 0.28 : (H - drawH) / 2;
            ctx.drawImage(seg.img, dx, dy, drawW, drawH);
          } else {
            const g = ctx.createLinearGradient(0, 0, W, H);
            g.addColorStop(0, '#1a382b');
            g.addColorStop(1, '#0d1b14');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = 'rgba(229,195,106,0.35)';
            ctx.font = `bold ${isShorts ? 24 : 28}px serif`;
            ctx.textAlign = 'center';
            ctx.fillText(seg.scene.eraYear || '회상 씬', W / 2, H * 0.45);
          }

          // 하단 시네마틱 그라디언트
          const botG = ctx.createLinearGradient(0, H * 0.58, 0, H);
          botG.addColorStop(0, 'rgba(0,0,0,0)');
          botG.addColorStop(1, 'rgba(8,18,14,0.88)');
          ctx.fillStyle = botG;
          ctx.fillRect(0, H * 0.55, W, H * 0.45);

          // 상단 숏츠 타이틀 띠 또는 좌상단 시대 배지
          if (isShorts) {
            ctx.fillStyle = 'rgba(14, 31, 24, 0.82)';
            ctx.fillRect(0, 0, W, 86);
            ctx.fillStyle = '#e5c36a';
            ctx.font = 'bold 16px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('여백과 결 · 일대기 하이라이트', W / 2, 34);
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 22px serif';
            ctx.fillText((project.protagonist && project.protagonist.name) || project.title, W / 2, 66);
          } else {
            ctx.fillStyle = 'rgba(14, 31, 24, 0.72)';
            ctx.fillRect(22, 20, 230, 34);
            ctx.fillStyle = '#e5c36a';
            ctx.font = 'bold 14px sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(`${seg.scene.eraYear || ''} · ${seg.scene.actLabel || ''}`, 34, 42);
          }

          // 하단 자막 렌더링
          const subRaw = (seg.scene.subtitle || seg.scene.narration || '').trim();
          const subLines = subRaw.includes('\n')
            ? subRaw.split('\n')
            : wrapCanvasText(ctx, subRaw, W - (isShorts ? 64 : 140));
          ctx.textAlign = 'center';
          ctx.font = `bold ${isShorts ? 24 : 23}px sans-serif`;
          const baseY = isShorts ? H - 150 : H - 68;
          subLines.slice(0, 3).forEach((ln, idx) => {
            const y = baseY + idx * (isShorts ? 34 : 32);
            ctx.lineWidth = 4;
            ctx.strokeStyle = 'rgba(0,0,0,0.8)';
            ctx.strokeText(ln, W / 2, y);
            ctx.fillStyle = (isShorts && idx === 0) ? '#f7de95' : '#ffffff';
            ctx.fillText(ln, W / 2, y);
          });

          // 페이드 인/아웃
          if (progress < 0.08) {
            ctx.fillStyle = `rgba(0,0,0,${1 - progress / 0.08})`;
            ctx.fillRect(0, 0, W, H);
          } else if (progress > 0.92) {
            ctx.fillStyle = `rgba(0,0,0,${(progress - 0.92) / 0.08})`;
            ctx.fillRect(0, 0, W, H);
          }
        } else if (seg.type === 'ending') {
          ctx.fillStyle = '#0e1f18';
          ctx.fillRect(0, 0, W, H);
          ctx.strokeStyle = '#c9a24b';
          ctx.lineWidth = 3;
          ctx.strokeRect(24, 24, W - 48, H - 48);
          ctx.fillStyle = '#e5c36a';
          ctx.font = `bold ${isShorts ? 22 : 26}px serif`;
          ctx.textAlign = 'center';
          ctx.fillText('“이 기록이 대를 이어 가문의 빛이 되기를 바랍니다”', W / 2, H * 0.45);
          ctx.fillStyle = '#ffffff';
          ctx.font = `${isShorts ? 16 : 18}px sans-serif`;
          ctx.fillText('여백과 결 · 리셋 아카이브 (yebaekarchive.kr)', W / 2, H * 0.58);
        }

        if (elapsed >= seg.duration) {
          segIdx += 1;
          segStartTs = now;
        }
        this.rafId = requestAnimationFrame(drawFrame);
      };

      this.rafId = requestAnimationFrame(drawFrame);
    }
  }

  global.YebaekCapCut = {
    buildSrtContent,
    buildFcpxmlContent,
    exportCapCutProjectZip,
    triggerDownload,
    DocuBrowserPlayer,
    getSceneDuration
  };
})(window);

"""
여백과 결 | 일대기 다큐드라마 백엔드 AI · 영상 렌더링 워커 (FastAPI + Cloud Run)
프론트엔드(coach-docu.html / admin.html)와 1:1 연동됩니다.
"""

from __future__ import annotations

import os
import tempfile
import uuid
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.services import ffmpeg_renderer, gemini_ai

app = FastAPI(
    title="여백과 결 일대기 다큐드라마 AI·영상 워커",
    version="1.0.0",
    description="자서전 → 시나리오 → 연령별 캐릭터 일관성 이미지 → TTS/I2V → 16:9 본편 & 9:16 숏츠 렌더링 API",
)

allowed_origins = [
    o.strip()
    for o in os.environ.get(
        "ALLOWED_ORIGINS",
        "https://yebaekarchive.kr,http://localhost:5500,http://127.0.0.1:5500,http://localhost:8000",
    ).split(",")
    if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins + ["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _verify_request_auth(x_worker_key: Optional[str]) -> None:
    expected = os.environ.get("WORKER_API_KEY", "").strip()
    if expected and (x_worker_key or "").strip() != expected:
        raise HTTPException(status_code=401, detail="유효하지 않은 워커 인증 키입니다.")


# ===================== 요청 스키마 =====================
class ScenarioReq(BaseModel):
    docu_id: str
    protagonist: Dict[str, Any]
    target_duration_sec: int = 240
    scene_count: int = 26
    visual_style: str = "korean_cinematic_film"
    memoir_text: str


class AnchorReq(BaseModel):
    docu_id: str
    age_stage: str
    age_num: int
    protagonist: Dict[str, Any]
    reference_photos: List[str] = Field(default_factory=list)
    visual_style: str = "korean_cinematic_film"


class SceneImageReq(BaseModel):
    docu_id: str
    scene_no: int
    age_stage: str
    era_year: str = ""
    acting_direction: str = ""
    include_protagonist: bool = True
    anchor_image_url: str = ""
    supporting_cast: List[Dict[str, Any]] = Field(default_factory=list)
    prompt_en: str
    visual_style: str = "korean_cinematic_film"
    aspect_ratio: str = "16:9"


class NarrationSceneItem(BaseModel):
    scene_no: int
    narration: str


class NarrationsReq(BaseModel):
    docu_id: str
    voice_mode: str = "standard_female"
    custom_voice_id: Optional[str] = None
    scenes: List[NarrationSceneItem]


class RenderVideoReq(BaseModel):
    docu_id: str
    title: str = "여백과 결 일대기 다큐드라마"
    protagonist: Dict[str, Any] = Field(default_factory=dict)
    bgm_theme: str = "warm_piano_strings"
    scenes: List[Dict[str, Any]]


# ===================== 엔드포인트 =====================
@app.get("/health")
def health_check():
    return {
        "ok": True,
        "service": "yebaek-docu-worker",
        "gemini_configured": bool(os.environ.get("GEMINI_API_KEY")),
        "models": {
            "scenario": gemini_ai.MODEL_SCENARIO,
            "image": gemini_ai.MODEL_IMAGE,
            "tts": gemini_ai.MODEL_TTS,
            "video": gemini_ai.MODEL_VIDEO,
        },
    }


@app.post("/api/v1/scenario/generate")
def api_generate_scenario(req: ScenarioReq, x_worker_key: Optional[str] = Header(default=None)):
    _verify_request_auth(x_worker_key)
    try:
        scenes = gemini_ai.generate_docu_scenario(
            protagonist=req.protagonist,
            memoir_text=req.memoir_text,
            target_duration_sec=req.target_duration_sec,
            scene_count=req.scene_count,
            visual_style=req.visual_style,
        )
        return {"ok": True, "docu_id": req.docu_id, "scenes": scenes}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"시나리오 생성 오류: {exc}")


@app.post("/api/v1/characters/anchors")
def api_generate_anchor(req: AnchorReq, x_worker_key: Optional[str] = Header(default=None)):
    _verify_request_auth(x_worker_key)
    try:
        img_bytes, mime = gemini_ai.generate_age_anchor_portrait(
            protagonist=req.protagonist,
            age_stage=req.age_stage,
            age_num=req.age_num,
            reference_photos=req.reference_photos,
            visual_style=req.visual_style,
        )
        ext = "jpg" if "jpeg" in mime else "png"
        remote = f"docu_anchors/{req.docu_id}/{req.age_stage}_{uuid.uuid4().hex[:6]}.{ext}"
        url = ffmpeg_renderer.upload_bytes_to_storage(img_bytes, remote, mime)
        return {"ok": True, "age_stage": req.age_stage, "image_url": url}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"연령별 캐릭터 시트 생성 오류: {exc}")


@app.post("/api/v1/scenes/images")
def api_generate_scene_image(req: SceneImageReq, x_worker_key: Optional[str] = Header(default=None)):
    _verify_request_auth(x_worker_key)
    try:
        img_bytes, mime = gemini_ai.generate_scene_image(
            anchor_image_url=req.anchor_image_url,
            prompt_en=req.prompt_en,
            age_stage=req.age_stage,
            visual_style=req.visual_style,
            aspect_ratio=req.aspect_ratio,
            include_protagonist=req.include_protagonist,
            supporting_cast=req.supporting_cast,
            era_year=req.era_year,
            acting_direction=req.acting_direction,
        )
        ext = "jpg" if "jpeg" in mime else "png"
        remote = f"docu_scenes/{req.docu_id}/scene_{req.scene_no:02d}_{uuid.uuid4().hex[:6]}.{ext}"
        url = ffmpeg_renderer.upload_bytes_to_storage(img_bytes, remote, mime)
        return {"ok": True, "scene_no": req.scene_no, "image_url": url}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"씬 이미지 생성 오류: {exc}")


@app.post("/api/v1/audio/narrations")
def api_generate_narrations(req: NarrationsReq, x_worker_key: Optional[str] = Header(default=None)):
    _verify_request_auth(x_worker_key)
    results = []
    try:
        for item in req.scenes:
            if not item.narration.strip():
                continue
            wav_bytes, mime = gemini_ai.generate_narration_wav(
                narration_text=item.narration,
                voice_mode=req.voice_mode,
                custom_voice_id=req.custom_voice_id,
            )
            # ffprobe로 정확한 나레이션 초 측정
            with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
                tf.write(wav_bytes)
                tmp_path = tf.name
            try:
                dur = ffmpeg_renderer.probe_media_duration(tmp_path, fallback=7.5)
            finally:
                if os.path.exists(tmp_path):
                    os.remove(tmp_path)

            remote = f"docu_audio/{req.docu_id}/nar_{item.scene_no:02d}_{uuid.uuid4().hex[:6]}.wav"
            audio_url = ffmpeg_renderer.upload_bytes_to_storage(wav_bytes, remote, mime)
            results.append({
                "scene_no": item.scene_no,
                "audio_url": audio_url,
                "duration_sec": dur,
            })
        return {"ok": True, "docu_id": req.docu_id, "results": results}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"나레이션 생성 오류: {exc}")


@app.post("/api/v1/video/render")
def api_render_full_video(req: RenderVideoReq, x_worker_key: Optional[str] = Header(default=None)):
    _verify_request_auth(x_worker_key)
    try:
        out = ffmpeg_renderer.assemble_documentary_mp4(
            docu_id=req.docu_id,
            scenes=req.scenes,
            is_shorts=False,
            i2v_generator=gemini_ai.generate_scene_video_i2v,
        )
        return {
            "ok": True,
            "docu_id": req.docu_id,
            "full_video_url": out["video_url"],
            "duration_sec": out["duration_sec"],
            "scenes_count": out["scenes_count"],
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"본편 영상 렌더링 오류: {exc}")


@app.post("/api/v1/shorts/render")
def api_render_shorts_video(req: RenderVideoReq, x_worker_key: Optional[str] = Header(default=None)):
    _verify_request_auth(x_worker_key)
    try:
        out = ffmpeg_renderer.assemble_documentary_mp4(
            docu_id=req.docu_id,
            scenes=req.scenes,
            is_shorts=True,
            i2v_generator=gemini_ai.generate_scene_video_i2v,
        )
        return {
            "ok": True,
            "docu_id": req.docu_id,
            "shorts_video_url": out["video_url"],
            "duration_sec": out["duration_sec"],
            "scenes_count": out["scenes_count"],
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"숏츠 영상 렌더링 오류: {exc}")

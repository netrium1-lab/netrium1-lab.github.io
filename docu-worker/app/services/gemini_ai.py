"""
여백과 결 일대기 다큐드라마 AI 생성 서비스 모듈
공식 google-genai (>= 2.30.1) Interactions API 단일 통합 스택:
  - 1단계 시나리오 대본: gemini-3.8-flash
  - 2단계 캐릭터 일관성 연령별 이미지: gemini-nano-banana-2.1 (최대 14장 멀티 참조)
  - 3단계 나레이션 성우 TTS / 보이스 복제: gemini-3.8-flash-tts (기본 WAV 출력)
  - 3단계 이미지 → 영상화 (I2V): gemini-omni-1.2-flash (3~15초 1080p)
"""

from __future__ import annotations

import base64
import json
import os
import re
import tempfile
import time
from typing import Any, Dict, List, Optional, Tuple

import httpx
from google import genai
from google.genai import types

MODEL_SCENARIO = "gemini-3.8-flash"
MODEL_IMAGE = "gemini-nano-banana-2.1"
MODEL_TTS = "gemini-3.8-flash-tts"
MODEL_VIDEO = "gemini-omni-1.2-flash"

STYLE_GUIDE = {
    "korean_cinematic_film": (
        "Korean prestige biographical documentary 35mm film photography, "
        "authentic Korean historical wardrobe and architecture, warm natural lighting, "
        "emotional cinema still, ultra-detailed"
    ),
    "warm_analog_film": (
        "Nostalgic warm analog Kodak Portra 400 film photography, gentle golden hour light, "
        "soft film grain, authentic Korean family memory atmosphere"
    ),
    "watercolor_editorial": (
        "High-end Korean editorial warm watercolor and gouache illustration, "
        "poetic nostalgic lighting, delicate brush textures, storybook dignity"
    ),
}


def _get_client(timeout_sec: int = 600) -> genai.Client:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY 환경변수가 설정되지 않았습니다.")
    return genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(timeout=timeout_sec * 1000),
    )


def _decode_image_input(url_or_data: str) -> Optional[Tuple[str, str]]:
    """DataURL 또는 HTTPS 이미지 URL을 (mime_type, base64_data) 튜플로 변환합니다."""
    if not url_or_data:
        return None
    if url_or_data.startswith("data:image/"):
        m = re.match(r"^data:(image/[a-zA-Z0-9.+-]+);base64,(.+)$", url_or_data, re.DOTALL)
        if m:
            return m.group(1), m.group(2)
        return None
    if url_or_data.startswith(("http://", "https://")):
        with httpx.Client(timeout=25.0, follow_redirects=True) as http:
            resp = http.get(url_or_data)
            resp.raise_for_status()
            mime = resp.headers.get("content-type", "image/jpeg").split(";")[0].strip()
            if not mime.startswith("image/"):
                mime = "image/jpeg"
            return mime, base64.b64encode(resp.content).decode("ascii")
    return None


def generate_docu_scenario(
    protagonist: Dict[str, Any],
    memoir_text: str,
    target_duration_sec: int = 240,
    scene_count: int = 26,
    visual_style: str = "korean_cinematic_film",
) -> List[Dict[str, Any]]:
    """자서전 원문을 3~5분 5막 다큐드라마 시나리오 JSON 배열로 변환합니다."""
    client = _get_client(timeout_sec=180)
    style_desc = STYLE_GUIDE.get(visual_style, STYLE_GUIDE["korean_cinematic_film"])
    gender_ko = "남성" if protagonist.get("gender") == "male" else "여성"

    prompt = f"""당신은 대한민국 최고 수준의 명문가문 일대기 다큐드라마 시나리오 작가입니다.
아래 자서전 원문을 바탕으로 총 {round(target_duration_sec / 60)}분 분량(정확히 {scene_count}개 씬, 5막 구성)의 감동적인 다큐드라마 시나리오를 순수 JSON 배열로만 출력하세요.

[주인공 정보]
- 성함: {protagonist.get('name', '어르신')}
- 성별: {gender_ko}
- 출생연도: {protagonist.get('birthYear', 1946)}년 (현재 {protagonist.get('currentAge', 80)}세)
- 화풍: {style_desc}

[자서전 원문]
{memoir_text[:15000]}

[출력 JSON 스키마 — 코드블록 없이 JSON 배열만 반환]
[
  {{
    "sceneNo": 1,
    "act": 1,
    "actLabel": "1막 · 고향과 유년",
    "eraYear": "1950년",
    "ageStage": "child",
    "narration": "한국어 다큐 나레이션 1~2문장 (35~55자, 약 8~10초)",
    "subtitle": "화면 하단 2줄 자막 (\\n으로 줄바꿈)",
    "visualDesc": "한국어 시대 배경·장소·소품 묘사",
    "actingDirection": "한국어 배우 연기 지시 (표정·눈빛·행동)",
    "actingPromptEn": "Detailed English character acting & micro-expression direction for video AI",
    "actingStyle": "silent_emotion",
    "dialogueLine": "",
    "imagePromptEn": "English cinema prompt keeping protagonist facial identity consistent with reference portrait for this age, strictly authentic South Korean historical period setting (never Japanese or Chinese), {style_desc}",
    "cameraMotion": "slow_push_in",
    "motionMode": "ai_i2v",
    "shortsSelected": true
  }}
]
규칙:
1. ageStage는 반드시 "child", "youth", "middle", "senior", "present" 중 하나를 연대기순으로 사용하세요.
2. actingStyle은 기본 "silent_emotion"(무성 감정·행동 연기), 현장음이 감동을 주는 3~4개 씬은 "ambient_sound", 에필로그 감동 한마디 1~2개 씬은 "dialogue_lip"(dialogueLine에 15자 이내 한국어 대사 기입)을 사용하세요.
3. 전체 씬 중 핵심 감정 씬 약 45~50%는 motionMode="ai_i2v", 나머지는 "ken_burns"로 배분하세요.
4. 1분~1분 30초 숏츠용 하이라이트(훅+인생 절정+후손에게 남기는 헌사)로 가장 감동적인 9~10개 씬만 shortsSelected=true로 지정하세요.
"""

    interaction = client.interactions.create(
        model=MODEL_SCENARIO,
        input=prompt,
        store=False,
    )
    raw_text = (interaction.output_text or "").strip()
    clean_json = re.sub(r"^```json\s*|\s*```$", "", raw_text, flags=re.IGNORECASE | re.DOTALL).strip()
    parsed = json.loads(clean_json)
    return parsed if isinstance(parsed, list) else parsed.get("scenes", [])


def generate_age_anchor_portrait(
    protagonist: Dict[str, Any],
    age_stage: str,
    age_num: int,
    reference_photos: List[str],
    visual_style: str = "korean_cinematic_film",
) -> Tuple[bytes, str]:
    """주인공 원본 사진을 참조하여 특정 연령대의 기준 캐릭터 초상화(Anchor Portrait)를 생성합니다."""
    client = _get_client(timeout_sec=180)
    gender_en = "male" if protagonist.get("gender") == "male" else "female"
    style_desc = STYLE_GUIDE.get(visual_style, STYLE_GUIDE["korean_cinematic_film"])

    input_parts: List[Dict[str, Any]] = []
    for photo_ref in (reference_photos or [])[:4]:
        decoded = _decode_image_input(photo_ref)
        if decoded:
            mime, b64 = decoded
            input_parts.append({"type": "image", "mime_type": mime, "data": b64})

    prompt = (
        f"Create a clean, front-facing upper-body character reference portrait of the EXACT SAME Korean {gender_en} person "
        f"shown in the reference photo(s), accurately depicted at age {age_num} ({age_stage} life stage). "
        f"Strictly preserve eye shape, eyebrow arch, nose bridge, jawline, and warm personal impression across aging/de-aging. "
        f"Period-appropriate modest Korean hairstyle and attire for their birth year {protagonist.get('birthYear', 1946) + age_num}. "
        f"Soft studio documentary lighting, {style_desc}. No text or watermark."
    )
    input_parts.append({"type": "text", "text": prompt})

    interaction = client.interactions.create(
        model=MODEL_IMAGE,
        input=input_parts,
        response_format={"type": "image", "aspect_ratio": "4:3"},
        store=False,
    )
    out_img = interaction.output_image
    if not out_img or not out_img.data:
        raise RuntimeError("연령별 기준 캐릭터 이미지가 반환되지 않았습니다.")
    return base64.b64decode(out_img.data), (out_img.mime_type or "image/png")


def _korean_era_context(era_year: str = "") -> str:
    m = re.search(r"(\d{4})", str(era_year or ""))
    yr = int(m.group(1)) if m else 1975
    if yr < 1960:
        return f"{yr} rural South Korea: traditional Korean hanok or thatched-roof mud-wall courtyard, gamasot hearth smoke, cotton hanbok and black gomusin rubber shoes (strictly Korean, never Japanese or Chinese)"
    if yr < 1970:
        return f"{yr} South Korea: vintage rural Korean train station, black student uniform or modest wool coat, old Korean street market and alleyways"
    if yr < 1980:
        return f"{yr} South Korea: 1970s Seoul alley or cozy single-room family home (dankanbang) with warm tungsten bulb, mother-of-pearl cabinet, modest 1970s Korean attire"
    if yr < 1990:
        return f"{yr} South Korea: 1980s red-brick Korean neighborhood or modest workshop office, warm family dinner table, authentic 1980s Korean wardrobe"
    if yr < 2010:
        return f"{yr} South Korea: modern Korean apartment living room or family gathering venue, warm lighting, 1990s-2000s Korean family attire"
    return f"{yr} contemporary South Korea: sunlit warm modern Korean home or serene hanok-inspired living room, dignified contemporary Korean attire"


def generate_scene_image(
    anchor_image_url: str,
    prompt_en: str,
    age_stage: str,
    visual_style: str = "korean_cinematic_film",
    aspect_ratio: str = "16:9",
    include_protagonist: bool = True,
    supporting_cast: Optional[List[Dict[str, Any]]] = None,
    era_year: str = "",
    acting_direction: str = "",
) -> Tuple[bytes, str]:
    """
    확정된 주인공 연령별 기준 얼굴 + 이 씬에 등장하는 가족/조연 인물(아내·자녀·부모 등) 사진을
    멀티-이미지 레퍼런스 퓨전으로 동시 참조하여 씬 이미지를 일관성 있게 생성합니다.
    """
    client = _get_client(timeout_sec=180)
    style_desc = STYLE_GUIDE.get(visual_style, STYLE_GUIDE["korean_cinematic_film"])

    input_parts: List[Dict[str, Any]] = []
    binding_lines: List[str] = []

    if include_protagonist and anchor_image_url:
        decoded = _decode_image_input(anchor_image_url)
        if decoded:
            mime, b64 = decoded
            img_no = len(input_parts) + 1
            input_parts.append({"type": "image", "mime_type": mime, "data": b64})
            binding_lines.append(
                f"- Reference Image {img_no} is the MAIN PROTAGONIST (depicted at {age_stage} stage). "
                f"Strictly preserve their exact face, identity, and age from Reference Image {img_no}."
            )

    for member in (supporting_cast or [])[:6]:
        m_url = member.get("image_url") or ""
        decoded = _decode_image_input(m_url)
        if decoded:
            mime, b64 = decoded
            img_no = len(input_parts) + 1
            input_parts.append({"type": "image", "mime_type": mime, "data": b64})
            m_name = member.get("name") or member.get("role") or "family member"
            m_role = member.get("role") or "family"
            m_note = f" ({member.get('appearance_note')})" if member.get("appearance_note") else ""
            binding_lines.append(
                f"- Reference Image {img_no} is supporting character '{m_name}' (role: {m_role}){m_note}. "
                f"Strictly preserve their exact face and likeness from Reference Image {img_no}."
            )

    binding_header = ""
    if binding_lines:
        binding_header = (
            "[MULTI-CHARACTER FACE CONSISTENCY — MUST FOLLOW STRICTLY]\n"
            + "\n".join(binding_lines)
            + "\nShow ALL referenced people naturally interacting together in the scene without swapping faces.\n\n"
        )

    era_ctx = _korean_era_context(era_year)
    pose_line = f"Character emotional pose: {acting_direction}. " if acting_direction else ""
    full_prompt = (
        f"{binding_header}"
        f"[AUTHENTIC SOUTH KOREAN HISTORICAL BACKGROUND ({era_year})]\n{era_ctx}\n"
        f"Scene description: {prompt_en}. {pose_line}"
        f"Visual style: {style_desc}. Cinematic framing, strictly authentic South Korean historical setting (never Japanese or Chinese), no text, no captions, no watermark."
    )
    input_parts.append({"type": "text", "text": full_prompt})

    interaction = client.interactions.create(
        model=MODEL_IMAGE,
        input=input_parts,
        response_format={"type": "image", "aspect_ratio": aspect_ratio},
        store=False,
    )
    out_img = interaction.output_image
    if not out_img or not out_img.data:
        raise RuntimeError("씬 이미지가 반환되지 않았습니다.")
    return base64.b64decode(out_img.data), (out_img.mime_type or "image/png")


def generate_narration_wav(
    narration_text: str,
    voice_mode: str = "standard_female",
    custom_voice_id: Optional[str] = None,
) -> Tuple[bytes, str]:
    """gemini-3.8-flash-tts를 사용해 한국어 다큐 나레이션 WAV 오디오를 생성합니다."""
    client = _get_client(timeout_sec=120)

    if voice_mode == "standard_male":
        speaker_name = custom_voice_id or "Orus"
        style_note = "따뜻하고 중후한 한국 TV 휴먼 다큐멘터리 남성 성우 톤, 차분하고 진심 어린 호흡"
    elif voice_mode == "cloned_elder" and custom_voice_id:
        speaker_name = custom_voice_id
        style_note = "온화하고 잔잔한 어르신의 진솔한 회고 육성 톤"
    else:
        speaker_name = custom_voice_id or "Kore"
        style_note = "따뜻하고 품격 있는 한국 휴먼 다큐멘터리 여성 성우 톤, 감동적이고 차분한 속도"

    interaction = client.interactions.create(
        model=MODEL_TTS,
        input=[
            {
                "type": "text",
                "text": narration_text.strip(),
                "annotations": [
                    {
                        "type": "speech_metadata",
                        "speaker": speaker_name,
                        "style": style_note,
                    }
                ],
            }
        ],
        response_format={"type": "audio", "mime_type": "audio/wav"},
        store=False,
    )
    out_audio = interaction.output_audio
    if not out_audio or not out_audio.data:
        raise RuntimeError("나레이션 오디오 생성 결과가 비어 있습니다.")
    return base64.b64decode(out_audio.data), (out_audio.mime_type or "audio/wav")


def generate_scene_video_i2v(
    image_path: str,
    prompt_en: str,
    camera_motion: str = "slow_push_in",
    duration_sec: int = 8,
    aspect_ratio: str = "16:9",
    resolution: str = "1080p",
    output_mp4_path: str = "",
    acting_direction: str = "",
    acting_prompt_en: str = "",
    acting_style: str = "silent_emotion",
    dialogue_line: str = "",
) -> str:
    """
    gemini-omni-1.2-flash (First-Frame-to-Video)를 사용해 씬 이미지의 캐릭터가
    시나리오 연기 지시(무성 감정 연기 / 현장음 연기 / 포인트 대사 립싱크)대로 실제 연기하는 영상을 생성합니다.
    """
    client = _get_client(timeout_sec=600)

    # 1. 시작 프레임 이미지를 Gemini Files API로 업로드하고 ACTIVE 대기
    uploaded = client.files.upload(file=image_path)
    for _ in range(30):
        info = client.files.get(name=uploaded.name)
        state = str(getattr(info, "state", "")).upper()
        if "ACTIVE" in state:
            uploaded = info
            break
        if "FAILED" in state:
            raise RuntimeError("Gemini Files API 이미지 처리 실패")
        time.sleep(1.5)

    clamped_dur = max(3, min(15, int(round(duration_sec))))
    motion_map = {
        "slow_push_in": "gentle slow camera push-in",
        "slow_zoom_out": "gentle slow camera pull-back",
        "gentle_pan_right": "smooth slow cinematic pan to the right",
        "gentle_pan_left": "smooth slow cinematic pan to the left",
    }
    motion_phrase = motion_map.get(camera_motion, "subtle poetic documentary camera movement")

    acting_core = (acting_prompt_en or acting_direction or "natural heartfelt emotional acting with genuine micro-expressions and subtle body movement").strip()
    if acting_style == "dialogue_lip" and dialogue_line.strip():
        audio_acting_note = (
            f"The character looks warmly and naturally speaks in Korean: \"{dialogue_line.strip()}\" "
            f"with accurate natural lip-sync, heartfelt vocal emotion, and quiet warm room ambiance."
        )
    elif acting_style == "ambient_sound":
        audio_acting_note = (
            "Generate realistic subtle Korean period ambient foley sound matching the scene "
            "(such as gentle rain, distant vintage train whistle, rustling wind, warm quiet family laughter) without music."
        )
    else:
        audio_acting_note = (
            "Perform a silent, deeply expressive cinematic documentary acting take suitable for voiceover narration, "
            "focusing on natural eye expressions, gentle gestures, and authentic atmosphere."
        )

    video_prompt = (
        f"Use this image as the starting frame. Scene context: {prompt_en}. "
        f"CHARACTER ACTING PERFORMANCE: {acting_core}. {audio_acting_note} "
        f"Camera movement: {motion_phrase}. "
        f"Strictly preserve every character's exact facial identity and age from the starting frame without morphing or distortion."
    )

    interaction = client.interactions.create(
        model=MODEL_VIDEO,
        input=[
            {
                "type": "image",
                "uri": uploaded.uri,
                "mime_type": uploaded.mime_type or "image/png",
            },
            {
                "type": "text",
                "text": video_prompt,
            },
        ],
        response_format={
            "type": "video",
            "delivery": "uri",
            "aspect_ratio": aspect_ratio,
            "duration": f"{clamped_dur}s",
            "resolution": resolution,
        },
        store=False,
    )

    out_video = interaction.output_video
    if not out_video or not out_video.uri:
        raise RuntimeError("gemini-omni-1.2-flash 영상 생성 결과가 반환되지 않았습니다.")

    video_bytes = client.files.download(file=out_video.uri)
    if not output_mp4_path:
        fd, output_mp4_path = tempfile.mkstemp(suffix=".mp4")
        os.close(fd)
    with open(output_mp4_path, "wb") as f:
        f.write(video_bytes)
    return output_mp4_path

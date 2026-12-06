"""
여백과 결 일대기 다큐드라마 FFmpeg 렌더링 & Firebase Storage 업로드 모듈
  - 씬별 이미지 2.5D 켄번즈 모션 클립화 & AI I2V 클립 정규화
  - 나레이션 WAV 정밀 길이 측정(ffprobe) 및 오디오-영상 싱크
  - 16:9 1080p 본편 다큐 MP4 합성 + 한국어 SRT 자막 번인
  - 9:16 1080x1920 세로 숏츠(상단 인물 얼굴 보호 크롭 + 타이틀/자막) 자동 렌더링
"""

from __future__ import annotations

import base64
import os
import re
import subprocess
import tempfile
import uuid
from typing import Any, Dict, List, Optional

import httpx

try:
    import firebase_admin
    from firebase_admin import credentials, storage as fb_storage
except ImportError:  # pragma: no cover
    firebase_admin = None
    fb_storage = None


_fb_initialized = False


def _ensure_firebase_bucket():
    global _fb_initialized
    if firebase_admin is None:
        return None
    bucket_name = os.environ.get("FIREBASE_STORAGE_BUCKET", "yebaek-bfa2c.firebasestorage.app").strip()
    if not _fb_initialized:
        try:
            if not firebase_admin._apps:
                cred_path = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS", "").strip()
                if cred_path and os.path.exists(cred_path):
                    firebase_admin.initialize_app(credentials.Certificate(cred_path), {"storageBucket": bucket_name})
                else:
                    # Cloud Run 환경에서는 기본 서비스 계정 ADC 자동 인증
                    firebase_admin.initialize_app(options={"storageBucket": bucket_name})
            _fb_initialized = True
        except Exception:
            return None
    try:
        return fb_storage.bucket()
    except Exception:
        return None


def upload_bytes_to_storage(data: bytes, remote_path: str, content_type: str) -> str:
    """Firebase Storage에 업로드하고 영구 공개 다운로드 URL을 반환합니다. 미설정 시 DataURL 폴백."""
    bucket = _ensure_firebase_bucket()
    if bucket is not None:
        token = str(uuid.uuid4())
        blob = bucket.blob(remote_path)
        blob.metadata = {"firebaseStorageDownloadTokens": token}
        blob.upload_from_string(data, content_type=content_type)
        encoded_path = remote_path.replace("/", "%2F")
        return f"https://firebasestorage.googleapis.com/v0/b/{bucket.name}/o/{encoded_path}?alt=media&token={token}"

    # 로컬 개발 테스트 폴백 (이미지/오디오만 DataURL 허용)
    b64 = base64.b64encode(data).decode("ascii")
    return f"data:{content_type};base64,{b64}"


def upload_file_to_storage(local_path: str, remote_path: str, content_type: str) -> str:
    with open(local_path, "rb") as f:
        return upload_bytes_to_storage(f.read(), remote_path, content_type)


def probe_media_duration(file_path: str, fallback: float = 8.0) -> float:
    """ffprobe로 오디오/영상의 정확한 초 단위 길이를 측정합니다."""
    try:
        out = subprocess.check_output(
            [
                "ffprobe",
                "-v", "error",
                "-show_entries", "format=duration",
                "-of", "default=noprint_wrappers=1:nokey=1",
                file_path,
            ],
            stderr=subprocess.DEVNULL,
            text=True,
        ).strip()
        val = float(out)
        return round(val, 2) if val > 0 else fallback
    except Exception:
        return fallback


def download_or_decode_to_file(url_or_data: str, dest_path: str) -> bool:
    if not url_or_data:
        return False
    if url_or_data.startswith("data:"):
        m = re.match(r"^data:[^;]+;base64,(.+)$", url_or_data, re.DOTALL)
        if not m:
            return False
        with open(dest_path, "wb") as f:
            f.write(base64.b64decode(m.group(1)))
        return True
    if url_or_data.startswith(("http://", "https://")):
        with httpx.Client(timeout=45.0, follow_redirects=True) as http:
            resp = http.get(url_or_data)
            resp.raise_for_status()
            with open(dest_path, "wb") as f:
                f.write(resp.content)
        return True
    return False


def _run_ffmpeg(cmd: List[str]) -> None:
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg 실행 실패: {proc.stderr[-500:]}")


def make_ken_burns_clip(
    image_path: str,
    duration_sec: float,
    output_mp4: str,
    is_shorts: bool = False,
    camera_motion: str = "slow_push_in",
) -> str:
    """정지 씬 이미지를 부드러운 2.5D 다큐 켄번즈 모션 MP4로 변환합니다."""
    w, h = (1080, 1920) if is_shorts else (1920, 1080)
    fps = 30
    frames = max(30, int(round(duration_sec * fps)))

    # 세로(9:16) 숏츠일 때 상단 인물 얼굴 영역 보호(y=(ih-oh)*0.25)
    if is_shorts:
        crop_filter = f"scale=-2:{h}:force_original_aspect_ratio=increase,crop={w}:{h}:(iw-{w})/2:(ih-{h})*0.25"
    else:
        crop_filter = f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}"

    if camera_motion == "slow_zoom_out":
        zoom_expr = f"max(1.0,1.14-0.14*on/{frames})"
    else:
        zoom_expr = f"min(1.14,1.0+0.14*on/{frames})"

    vf = (
        f"{crop_filter},"
        f"zoompan=z='{zoom_expr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={w}x{h}:fps={fps},"
        f"fade=t=in:st=0:d=0.45,fade=t=out:st={max(0.5, duration_sec - 0.45):.2f}:d=0.45,"
        f"format=yuv420p"
    )

    _run_ffmpeg([
        "ffmpeg", "-y",
        "-loop", "1", "-i", image_path,
        "-t", f"{duration_sec:.2f}",
        "-vf", vf,
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "21",
        "-an", output_mp4,
    ])
    return output_mp4


def normalize_video_clip(
    input_mp4: str,
    duration_sec: float,
    output_mp4: str,
    is_shorts: bool = False,
    keep_audio: bool = False,
) -> str:
    """AI 생성 영상 클립(I2V)을 본편(16:9) 또는 숏츠(9:16 인물 중심 크롭) 규격으로 정규화합니다."""
    w, h = (1080, 1920) if is_shorts else (1920, 1080)
    if is_shorts:
        vf = (
            f"scale=-2:{h}:force_original_aspect_ratio=increase,"
            f"crop={w}:{h}:(iw-{w})/2:(ih-{h})*0.25,fps=30,format=yuv420p"
        )
    else:
        vf = f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},fps=30,format=yuv420p"

    cmd = [
        "ffmpeg", "-y",
        "-i", input_mp4,
        "-t", f"{duration_sec:.2f}",
        "-vf", vf,
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "21",
    ]
    if keep_audio:
        cmd += ["-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2"]
    else:
        cmd += ["-an"]
    cmd.append(output_mp4)
    _run_ffmpeg(cmd)
    return output_mp4


def format_srt_timestamp(sec: float) -> str:
    ms_total = max(0, int(round(sec * 1000)))
    h = ms_total // 3600000
    m = (ms_total % 3600000) // 60000
    s = (ms_total % 60000) // 1000
    ms = ms_total % 1000
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def assemble_documentary_mp4(
    docu_id: str,
    scenes: List[Dict[str, Any]],
    is_shorts: bool = False,
    i2v_generator=None,
) -> Dict[str, Any]:
    """
    모든 씬의 영상/이미지 + 나레이션 WAV + SRT 자막을 합성해 완성 MP4를 생성하고 Storage에 업로드합니다.
    """
    work_dir = tempfile.mkdtemp(prefix=f"yebaek_{docu_id}_")
    clip_entries: List[str] = []
    srt_lines: List[str] = []
    cursor_sec = 0.0

    for idx, sc in enumerate(scenes):
        dur = float(sc.get("audioDurationSec") or 8.0)
        if is_shorts:
            dur = max(4.0, min(9.0, dur))

        img_path = os.path.join(work_dir, f"scene_{idx:02d}.jpg")
        raw_vid_path = os.path.join(work_dir, f"scene_{idx:02d}_raw.mp4")
        norm_vid_path = os.path.join(work_dir, f"scene_{idx:02d}_norm.mp4")
        audio_path = os.path.join(work_dir, f"nar_{idx:02d}.wav")
        muxed_path = os.path.join(work_dir, f"scene_{idx:02d}_mux.mp4")

        has_audio = download_or_decode_to_file(sc.get("audioUrl", ""), audio_path)
        if has_audio:
            dur = probe_media_duration(audio_path, fallback=dur)

        has_video = download_or_decode_to_file(sc.get("videoClipUrl", ""), raw_vid_path)
        has_image = download_or_decode_to_file(sc.get("imageUrl", ""), img_path)

        acting_style = sc.get("actingStyle") or "silent_emotion"
        keep_native_audio = acting_style in ("ambient_sound", "dialogue_lip")

        # AI 모션(I2V) 지정 씬이고 아직 클립이 없으면 gemini-omni-1.2-flash 호출 (실제 연기 지시 전달)
        if not has_video and has_image and sc.get("motionMode") == "ai_i2v" and i2v_generator is not None:
            try:
                i2v_generator(
                    image_path=img_path,
                    prompt_en=sc.get("imagePromptEn") or sc.get("visualDesc") or "Korean documentary scene",
                    camera_motion=sc.get("cameraMotion", "slow_push_in"),
                    duration_sec=int(round(dur)),
                    aspect_ratio="9:16" if is_shorts else "16:9",
                    output_mp4_path=raw_vid_path,
                    acting_direction=sc.get("actingDirection", ""),
                    acting_prompt_en=sc.get("actingPromptEn", ""),
                    acting_style=acting_style,
                    dialogue_line=sc.get("dialogueLine", ""),
                )
                has_video = os.path.exists(raw_vid_path)
            except Exception:
                has_video = False

        if has_video:
            normalize_video_clip(raw_vid_path, dur, norm_vid_path, is_shorts=is_shorts, keep_audio=keep_native_audio)
        elif has_image:
            make_ken_burns_clip(
                img_path,
                dur,
                norm_vid_path,
                is_shorts=is_shorts,
                camera_motion=sc.get("cameraMotion", "slow_push_in"),
            )
        else:
            # 이미지가 비어있는 씬은 다크 포레스트 배경 생성
            w, h = (1080, 1920) if is_shorts else (1920, 1080)
            _run_ffmpeg([
                "ffmpeg", "-y",
                "-f", "lavfi", "-i", f"color=c=0x14281f:s={w}x{h}:d={dur:.2f}:r=30",
                "-c:v", "libx264", "-pix_fmt", "yuv420p", norm_vid_path,
            ])

        # 오디오 합성 (현장음/대사 연기 씬은 I2V 원음과 나레이션 자연 믹싱)
        if has_video and keep_native_audio and acting_style == "dialogue_lip":
            # 포인트 직접 대사 씬: 캐릭터 원음 대사 우선 (오디오 스트림 없을 때만 나레이션 폴백)
            try:
                _run_ffmpeg([
                    "ffmpeg", "-y",
                    "-i", norm_vid_path,
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                    muxed_path,
                ])
            except Exception:
                if has_audio:
                    _run_ffmpeg(["ffmpeg", "-y", "-i", norm_vid_path, "-i", audio_path, "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", "-shortest", muxed_path])
                else:
                    _run_ffmpeg(["ffmpeg", "-y", "-i", norm_vid_path, "-f", "lavfi", "-t", f"{dur:.2f}", "-i", "anullsrc=r=48000:cl=stereo", "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-shortest", muxed_path])
        elif has_video and keep_native_audio and has_audio:
            # 현장음 포함 연기 씬: 현장음 28% + 나레이션 100% 믹싱
            try:
                _run_ffmpeg([
                    "ffmpeg", "-y",
                    "-i", norm_vid_path, "-i", audio_path,
                    "-filter_complex", "[0:a]volume=0.28[amb];[1:a]volume=1.0[nar];[amb][nar]amix=inputs=2:duration=shortest:dropout_transition=1[aout]",
                    "-map", "0:v:0", "-map", "[aout]",
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                    "-shortest", muxed_path,
                ])
            except Exception:
                _run_ffmpeg(["ffmpeg", "-y", "-i", norm_vid_path, "-i", audio_path, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", "-shortest", muxed_path])
        elif has_audio:
            _run_ffmpeg([
                "ffmpeg", "-y",
                "-i", norm_vid_path, "-i", audio_path,
                "-map", "0:v:0", "-map", "1:a:0",
                "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                "-shortest", muxed_path,
            ])
        else:
            _run_ffmpeg([
                "ffmpeg", "-y",
                "-i", norm_vid_path,
                "-f", "lavfi", "-t", f"{dur:.2f}", "-i", "anullsrc=r=48000:cl=stereo",
                "-map", "0:v:0", "-map", "1:a:0",
                "-c:v", "copy", "-c:a", "aac", "-b:a", "128k",
                "-shortest", muxed_path,
            ])

        clip_entries.append(f"file '{muxed_path}'")

        sub_txt = (sc.get("subtitle") or sc.get("narration") or "").strip()
        if sub_txt:
            srt_lines.append(
                f"{idx + 1}\n"
                f"{format_srt_timestamp(cursor_sec)} --> {format_srt_timestamp(cursor_sec + max(0.5, dur - 0.12))}\n"
                f"{sub_txt}\n"
            )
        cursor_sec += dur

    concat_list_path = os.path.join(work_dir, "concat.txt")
    with open(concat_list_path, "w", encoding="utf-8") as f:
        f.write("\n".join(clip_entries))

    merged_mp4 = os.path.join(work_dir, "merged.mp4")
    _run_ffmpeg([
        "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", concat_list_path,
        "-c", "copy", merged_mp4,
    ])

    # SRT 자막 번인 (한국어 Noto Sans CJK)
    srt_path = os.path.join(work_dir, "subtitles.srt")
    with open(srt_path, "w", encoding="utf-8") as f:
        f.write("\n".join(srt_lines))

    final_mp4 = os.path.join(work_dir, f"final_{'shorts' if is_shorts else 'full'}.mp4")
    font_size = 18 if is_shorts else 22
    margin_v = 88 if is_shorts else 36
    sub_style = f"FontName=Noto Sans CJK KR,FontSize={font_size},PrimaryColour=&H00F8FAFC,OutlineColour=&H000E1F18,BorderStyle=1,Outline=2,Shadow=1,MarginV={margin_v}"

    try:
        escaped_srt = srt_path.replace("\\", "/").replace(":", "\\:")
        _run_ffmpeg([
            "ffmpeg", "-y", "-i", merged_mp4,
            "-vf", f"subtitles='{escaped_srt}':force_style='{sub_style}'",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
            "-c:a", "copy", "-movflags", "+faststart", final_mp4,
        ])
    except Exception:
        final_mp4 = merged_mp4

    suffix = "shorts_9x16" if is_shorts else "full_16x9"
    remote_path = f"docu_renders/{docu_id}/{suffix}_{uuid.uuid4().hex[:8]}.mp4"
    video_url = upload_file_to_storage(final_mp4, remote_path, "video/mp4")

    return {
        "video_url": video_url,
        "duration_sec": round(cursor_sec, 1),
        "scenes_count": len(scenes),
    }

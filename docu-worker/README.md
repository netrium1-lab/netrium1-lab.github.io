# 🎬 여백과 결 | 일대기 다큐드라마 AI·영상 렌더링 워커 (`docu-worker`)

기존 정적 웹사이트(`https://yebaekarchive.kr`)와 Firebase(`yebaek-bfa2c`)에 연결하여 **단 하나의 `GEMINI_API_KEY`만으로** 시나리오 대본·연령별 캐릭터 일관성 이미지·성우/어르신 육성 나레이션·I2V 영상화·FFmpeg 1080p 본편(3~5분) 및 9:16 숏츠(1~1.5분) 렌더링을 자동 실행하는 Google Cloud Run 백엔드 서버입니다.

## 1. 사용 중인 최신 Gemini 통합 모델 스택
- **1단계 시나리오 대본**: `gemini-3.8-flash`
- **2단계 주인공 사진 참조 · 연령별 캐릭터 시트 & 씬 이미지**: `gemini-nano-banana-2.1` (멀티 이미지 참조 퓨전)
- **3단계 나레이션 음성 & 보이스 복제**: `gemini-3.8-flash-tts` (WAV 출력)
- **3단계 이미지 → 영상화 (I2V)**: `gemini-omni-1.2-flash` (3~15초 1080p)
- **영상 합성 · 9:16 숏츠 크롭 · 한국어 자막 번인**: `FFmpeg` + `Noto Sans CJK KR`

## 2. Google Cloud Run 원클릭 배포 방법 (약 3분 소요)

```bash
# 1. docu-worker 폴더로 이동
cd docu-worker

# 2. 기존 여백과 결 Firebase/GCP 프로젝트 선택
gcloud config set project yebaek-bfa2c

# 3. Cloud Run 배포 (서울 리전 asia-northeast3, FFmpeg 렌더링용 메모리 4Gi 권장)
gcloud run deploy yebaek-docu-worker \
  --source . \
  --region asia-northeast3 \
  --allow-unauthenticated \
  --memory 4Gi \
  --cpu 2 \
  --timeout 900 \
  --set-env-vars "GEMINI_API_KEY=여기에_제미나이_API키,FIREBASE_STORAGE_BUCKET=yebaek-bfa2c.firebasestorage.app,WORKER_API_KEY=원하는_관리자_보안키"
```

## 3. 배포 후 대시보드 연결
1. 배포 완료 시 출력되는 URL(예: `https://yebaek-docu-worker-xxxxx-du.a.run.app`)을 복사합니다.
2. 관리자홈(`admin.html`) → **04. 디지털 자서전 → 4-4. 일대기 다큐 스튜디오 → ⚙️ 백엔드 워커 연결 설정**에 붙여넣고 저장합니다.
3. 즉시 모든 공인 코치의 `coach-docu.html` 스튜디오에서 풀 자동화 AI 파이프라인이 활성화됩니다!

## 4. 로컬 테스트 실행
```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
set GEMINI_API_KEY=여기에_제미나이_API키
uvicorn app.main:app --reload --port 8080
```

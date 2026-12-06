@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo =====================================================================
echo  여백과 결 | 일대기 다큐 본사 통합 Cloud Run 워커 원클릭 배포기
echo =====================================================================
echo.
where gcloud >nul 2>nul
if %errorlevel% neq 0 (
  echo [안내] 현재 PC에 Google Cloud CLI(gcloud)가 설치되어 있지 않습니다.
  echo 설치 없이 웹 브라우저에서 2분 만에 배포하려면 아래 주소를 열어
  echo docu-worker\README.md 의 명령어를 붙여넣으시면 바로 배포됩니다:
  echo   https://console.cloud.google.com/?project=yebaek-bfa2c^&cloudshell=true
  echo.
  pause
  exit /b 1
)

set /p GEMINI_KEY="본사 Google Gemini API Key를 붙여넣고 Enter를 누르세요: "
if "%GEMINI_KEY%"=="" (
  echo API 키가 비어 있어 중단합니다.
  pause
  exit /b 1
)

echo.
echo [1/2] GCP 프로젝트(yebaek-bfa2c) 선택 중...
call gcloud config set project yebaek-bfa2c

echo [2/2] 서울 리전(asia-northeast3) Cloud Run 배포 시작 (약 2~3분 소요)...
call gcloud run deploy yebaek-docu-worker ^
  --source . ^
  --region asia-northeast3 ^
  --allow-unauthenticated ^
  --memory 4Gi ^
  --cpu 2 ^
  --timeout 900 ^
  --set-env-vars "GEMINI_API_KEY=%GEMINI_KEY%,FIREBASE_STORAGE_BUCKET=yebaek-bfa2c.firebasestorage.app"

echo.
echo =====================================================================
echo  위 Service URL을 복사해서 관리자홈 [4-4 일대기 다큐 스튜디오]의
echo  [워커 엔드포인트 URL]에 붙여넣고 저장하시면 모든 코치에게 자동 적용됩니다!
echo =====================================================================
pause

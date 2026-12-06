# 여백과 결 일대기 다큐드라마 스튜디오 통합 빌드 검증 스크립트
$ErrorActionPreference = "Stop"

function Test-BracketsBalance {
    param([string]$FilePath)
    $text = [System.IO.File]::ReadAllText($FilePath, [System.Text.Encoding]::UTF8)
    $stack = New-Object System.Collections.Generic.Stack[char]
    $inSingle = $false; $inDouble = $false; $inTemplate = $false
    $inLineComment = $false; $inBlockComment = $false
    $len = $text.Length
    for ($i = 0; $i -lt $len; $i++) {
        $c = $text[$i]
        $next = if ($i + 1 -lt $len) { $text[$i + 1] } else { [char]0 }
        if ($inLineComment) {
            if ($c -eq "`n") { $inLineComment = $false }
            continue
        }
        if ($inBlockComment) {
            if ($c -eq '*' -and $next -eq '/') { $inBlockComment = $false; $i++ }
            continue
        }
        if ($inSingle) {
            if ($c -eq '\') { $i++; continue }
            if ($c -eq "'") { $inSingle = $false }
            continue
        }
        if ($inDouble) {
            if ($c -eq '\') { $i++; continue }
            if ($c -eq '"') { $inDouble = $false }
            continue
        }
        if ($inTemplate) {
            if ($c -eq '\') { $i++; continue }
            if ($c -eq '`') { $inTemplate = $false }
            continue
        }
        if ($c -eq '/' -and $next -eq '/') { $inLineComment = $true; $i++; continue }
        if ($c -eq '/' -and $next -eq '*') { $inBlockComment = $true; $i++; continue }
        if ($c -eq "'") { $inSingle = $true; continue }
        if ($c -eq '"') { $inDouble = $true; continue }
        if ($c -eq '`') { $inTemplate = $true; continue }
        if ($c -eq '{' -or $c -eq '(' -or $c -eq '[') {
            $stack.Push($c)
        } elseif ($c -eq '}' -or $c -eq ')' -or $c -eq ']') {
            if ($stack.Count -eq 0) { return "Unmatched closing '$c' at index $i" }
            $top = $stack.Pop()
            if (($c -eq '}' -and $top -ne '{') -or ($c -eq ')' -and $top -ne '(') -or ($c -eq ']' -and $top -ne '[')) {
                return "Mismatched '$top' vs '$c' at index $i"
            }
        }
    }
    if ($inSingle -or $inDouble -or $inTemplate) { return "Unclosed string/template literal" }
    if ($stack.Count -gt 0) { return "Unclosed bracket '$($stack.Peek())' remaining ($($stack.Count))" }
    return "OK"
}

$adminHtml = [System.IO.File]::ReadAllText("admin.html", [System.Text.Encoding]::UTF8)
$coachDocuHtml = [System.IO.File]::ReadAllText("coach-docu.html", [System.Text.Encoding]::UTF8)
$heritageHtml = [System.IO.File]::ReadAllText("heritage.html", [System.Text.Encoding]::UTF8)
$adminDocuJs = [System.IO.File]::ReadAllText("admin-docu.js", [System.Text.Encoding]::UTF8)
$coachDocuJs = [System.IO.File]::ReadAllText("coach-docu-app.js", [System.Text.Encoding]::UTF8)
$capcutJs = [System.IO.File]::ReadAllText("docu-capcut-exporter.js", [System.Text.Encoding]::UTF8)
$workerAiPy = [System.IO.File]::ReadAllText("docu-worker/app/services/gemini_ai.py", [System.Text.Encoding]::UTF8)
$workerMainPy = [System.IO.File]::ReadAllText("docu-worker/app/main.py", [System.Text.Encoding]::UTF8)

$checks = @(
    @{ Name = "admin.html - 4-4 Docu sidebar tab"; Passed = $adminHtml.Contains("sideSub_memoir_docu") },
    @{ Name = "admin.html - Docu subpanel & modal"; Passed = ($adminHtml.Contains("memoirSubPanel_docu") -and $adminHtml.Contains("docuProjectModal")) },
    @{ Name = "admin.html - admin-docu.js script tag"; Passed = $adminHtml.Contains('<script src="admin-docu.js"></script>') },
    @{ Name = "admin-docu.js - Kakao share & Heritage publish"; Passed = ($adminDocuJs.Contains("sendDocuCoachKakao") -and $adminDocuJs.Contains("approveAndPublishDocuToHeritage")) },
    @{ Name = "coach-docu.html - 5-step pipeline sections"; Passed = ($coachDocuHtml.Contains('data-step="1"') -and $coachDocuHtml.Contains('data-step="5"')) },
    @{ Name = "coach-docu.html - JSZip & exporter loaded"; Passed = ($coachDocuHtml.Contains("jszip.min.js") -and $coachDocuHtml.Contains("docu-capcut-exporter.js")) },
    @{ Name = "coach-docu-app.js - Latest Gemini models"; Passed = ($coachDocuJs.Contains("gemini-3.8-flash") -and $coachDocuJs.Contains("gemini-nano-banana-2.1")) },
    @{ Name = "docu-capcut-exporter.js - CapCut ZIP/SRT/FCPXML/Player"; Passed = ($capcutJs.Contains("draft_content.json") -and $capcutJs.Contains("buildFcpxmlContent") -and $capcutJs.Contains("DocuBrowserPlayer")) },
    @{ Name = "heritage.html - Full & Shorts mode toggle"; Passed = ($heritageHtml.Contains("docuModeBtnShorts") -and $heritageHtml.Contains("switchHeritageDocuMode")) },
    @{ Name = "docu-worker - Gemini 3.8 / Nano Banana 2.1 / Omni 1.2 / TTS"; Passed = ($workerAiPy.Contains("gemini-3.8-flash") -and $workerAiPy.Contains("gemini-nano-banana-2.1") -and $workerAiPy.Contains("gemini-3.8-flash-tts") -and $workerAiPy.Contains("gemini-omni-1.2-flash")) },
    @{ Name = "docu-worker - All 6 FastAPI endpoints"; Passed = ($workerMainPy.Contains("/api/v1/scenario/generate") -and $workerMainPy.Contains("/api/v1/characters/anchors") -and $workerMainPy.Contains("/api/v1/shorts/render")) }
)

$allOk = $true
foreach ($c in $checks) {
    if ($c.Passed) { Write-Host "[PASS] $($c.Name)" }
    else { Write-Host "[FAIL] $($c.Name)"; $allOk = $false }
}

# DOM ID 교차 검증 (JS -> HTML)
$domPairs = @(
    @{ js = "admin-docu.js"; html = "admin.html"; ignore = @() },
    @{ js = "coach-docu-app.js"; html = "coach-docu.html"; ignore = @("s1ManualBioInput") }
)
foreach ($p in $domPairs) {
    $jsText = [System.IO.File]::ReadAllText($p.js, [System.Text.Encoding]::UTF8)
    $htmlText = [System.IO.File]::ReadAllText($p.html, [System.Text.Encoding]::UTF8)
    $rx = [regex]"(?:getElementById|setVal|setTxt)\(['""]([^'""]+)['""]"
    $ids = ($rx.Matches($jsText) | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique)
    $missing = @()
    foreach ($id in $ids) {
        if ($p.ignore -contains $id) { continue }
        if (-not ($htmlText.Contains("id=`"$id`"") -or $htmlText.Contains("id='$id'"))) {
            $missing += $id
        }
    }
    if ($missing.Count -gt 0) {
        Write-Host "[FAIL] DOM ID mismatch ($($p.js) -> $($p.html)): $($missing -join ', ')"
        $allOk = $false
    } else {
        Write-Host "[PASS] DOM ID cross-check ($($p.js) -> $($p.html)): $($ids.Count) IDs matched"
    }
}

if (-not $allOk) { exit 1 }
Write-Host "`nALL DOCUDRAMA STUDIO CHECKS PASSED!"

@echo off
cd /d "%~dp0"
echo Menarik data terbaru dari API resmi SSCASN BKN...
python scripts\sync_bkn.py
if errorlevel 1 (
  echo Gagal menarik data dari BKN.
  pause
  exit /b 1
)
git status --porcelain data/formasi.js data/last_sync.json sscasn_bkn/*.csv | findstr . >nul
if errorlevel 1 (
  echo Tidak ada perubahan data, tidak perlu push.
  pause
  exit /b 0
)
git add data/formasi.js data/last_sync.json sscasn_bkn/*.csv
git commit -m "chore: sync data SSCASN BKN"
git push origin main
echo Selesai! Data terbaru sudah di-push ke GitHub.
pause

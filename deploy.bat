@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo === Kiểm tra thay đổi code (data.json và ảnh upload đã được .gitignore bảo vệ) ===
git status -s
echo.

git diff --quiet --cached
git add -A

git diff --cached --quiet
if %errorlevel%==0 (
  echo Không có thay đổi code nào để đẩy lên GitHub.
  pause
  exit /b 0
)

set "MSG=%~1"
if "%MSG%"=="" (
  for /f "tokens=1-4 delims=/ " %%a in ("%date%") do set "D=%%d-%%b-%%c"
  set "MSG=Update code (%date% %time:~0,5%)"
)

git commit -m "%MSG%"
if errorlevel 1 (
  echo Commit thất bại.
  pause
  exit /b 1
)

git push
if errorlevel 1 (
  echo Push thất bại. Kiểm tra lại remote GitHub hoặc kết nối mạng.
  pause
  exit /b 1
)

echo.
echo [OK] Đã đẩy code lên GitHub! PythonAnywhere sẽ tự động git pull và reload sau vài giây.
pause

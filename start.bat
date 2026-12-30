@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Dang khoi chay server Mau Phim Studio tai http://127.0.0.1:5050 ...
start "" "http://127.0.0.1:5050"
python server.py
pause

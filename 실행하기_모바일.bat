@echo off
chcp 65001 >nul
cd /d %~dp0
where python >nul 2>nul
if %errorlevel%==0 (
  python run.py --lan
) else (
  py run.py --lan
)
pause

@echo off
cd /d "%~dp0"
"C:\Users\20132\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" node_modules\vite\bin\vite.js --port 5289 --host 127.0.0.1
pause
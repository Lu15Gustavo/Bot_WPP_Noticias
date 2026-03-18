@echo off
cd /d "C:\Users\luisb\OneDrive\Documentos\WPP_BOT\Bot_WPP_Noticias"
call npx pm2 resurrect
if errorlevel 1 (
  call npx pm2 start ecosystem.config.cjs --update-env
  call npx pm2 save
)

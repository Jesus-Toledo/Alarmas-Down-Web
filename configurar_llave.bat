@echo off
chcp 65001 >nul
setlocal
rem Se corre UNA sola vez: despues actualizar.bat ya no pide contraseña.
set VM_USER=megajero
set VM_HOST=10.10.65.153
set LLAVE=%USERPROFILE%\.ssh\id_ed25519

if not exist "%USERPROFILE%\.ssh" mkdir "%USERPROFILE%\.ssh"
if not exist "%LLAVE%" (
  echo Creando tu llave ^(deja la contraseña vacia: solo presiona Enter dos veces^)...
  ssh-keygen -t ed25519 -f "%LLAVE%" -N ""
)
echo.
echo Copiando la llave a la VM ^(te pedira tu contraseña una vez^)...
type "%LLAVE%.pub" | ssh %VM_USER%@%VM_HOST% "mkdir -p ~/.ssh && chmod 700 ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys"
if errorlevel 1 (echo ERROR. & pause & exit /b 1)
echo.
echo Listo. Prueba con actualizar.bat
pause

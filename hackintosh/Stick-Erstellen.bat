@echo off
rem Doppelklick startet das PowerShell-Script und fragt nach Admin-Rechten.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Stick-Erstellen.ps1" %*
pause

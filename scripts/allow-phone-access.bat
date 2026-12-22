@echo off
REM Run once as administrator: lets phones on your private network reach the three DineFlow apps.
netsh advfirewall firewall delete rule name="DineFlow dev (phone testing)" >nul 2>&1
netsh advfirewall firewall add rule name="DineFlow dev (phone testing)" dir=in action=allow protocol=TCP localport=5173-5175 profile=private
echo Done. Ports 5173-5175 are open on private networks only. Set your Wi-Fi to "Private" if the phone still cannot connect.
pause

#!/bin/bash
# Вмикає в Simulator справжній зовнішній екран 1080p і знімає, що на ньому показує застосунок.
set -x
udid=$1
# У Xcode 27 окремої програми Simulator уже нема: другий екран вмикаємо самим simctl.
xcrun simctl io "$udid" enumerate | tee external-enumerate.txt
xcrun simctl io "$udid" screenConfig --display=external power on
xcrun simctl io "$udid" screenConfig --display=external geometry 1920x1080
sleep 5
app=$(find build/Build/Products -name Spivnyk.app -maxdepth 2 | head -1)
xcrun simctl install "$udid" "$app"
xcrun simctl launch --terminate-running-process "$udid" com.vladkanava.lyrics -demo
tv() { xcrun simctl io "$udid" screenshot --display=external "external-$1.png"; }
phone() { xcrun simctl io "$udid" screenshot --display=internal "external-$1.png"; }
flip() { xcrun simctl io "$udid" screenConfig --display=external power "$1"; }
sleep 40; tv 1a-увімкнений-до-запуску; phone 1b
# Двічі відключаємо й підключаємо, поки застосунок працює.
flip off; sleep 8; phone 2-відключено
flip on; sleep 25; tv 3-знову
flip off; sleep 8; flip on; sleep 25; tv 4-ще-раз; phone 4b
# Журнал сцен: лише рядки, де щось змінилося.
awk '{ k=$0; sub(/^[0-9]+с/,"",k); if (k!=p) print; p=k }' "$(xcrun simctl get_app_container "$udid" com.vladkanava.lyrics data)/Documents/scenes.txt"

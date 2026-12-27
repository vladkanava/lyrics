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
sleep 40; tv 1a; phone 1b; sleep 30; tv 1c
# Відключаємо й підключаємо, поки застосунок працює.
xcrun simctl io "$udid" screenConfig --display=external power off; sleep 8; phone 2
xcrun simctl io "$udid" screenConfig --display=external power on
sleep 15; tv 3a; sleep 30; tv 3b; phone 3c
xcrun simctl spawn "$udid" log show --last 10m --style compact --predicate 'process == "Spivnyk" AND eventMessage CONTAINS "СЦЕНА"' | tail -30
ls -la external*

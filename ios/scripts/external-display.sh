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
sleep 30
tv() { xcrun simctl io "$udid" screenshot --display=external "external-$1.png"; }
tv 1-song
xcrun simctl io "$udid" screenshot --display=internal external-2-phone.png
# Відключаємо й підключаємо посеред пісні.
xcrun simctl io "$udid" screenConfig --display=external power off; sleep 5
xcrun simctl io "$udid" screenshot --display=internal external-3-phone-alone.png
xcrun simctl io "$udid" screenConfig --display=external power on; sleep 12
tv 4-again
xcrun simctl io "$udid" screenshot --display=internal external-5-phone.png
ls -la external*

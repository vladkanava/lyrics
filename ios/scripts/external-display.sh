#!/bin/bash
# Вмикає в Simulator справжній зовнішній екран 1080p і знімає, що на ньому показує застосунок.
set -x
udid=$1
ls "$(xcode-select -p)/Applications"
xcrun simctl help io | head -60
xcrun simctl help 2>&1 | grep -iE 'display|screen'
perl -e 'alarm 30; exec @ARGV' open -a Simulator --args -CurrentDeviceUDID "$udid"; sleep 15
perl -e 'alarm 60; exec @ARGV' osascript <<'AS' 2>&1 | tee external-menu.txt
tell application "Simulator" to activate
delay 2
tell application "System Events" to tell process "Simulator"
  set m to menu 1 of menu bar item "I/O" of menu bar 1
  set names to name of menu items of m
  log names
  set sub1 to menu 1 of menu item "External Displays" of m
  log (name of menu items of sub1 as list)
  click (first menu item of sub1 whose name contains "1080")
end tell
AS
sleep 5
app=$(find build/Build/Products -name Spivnyk.app -maxdepth 2 | head -1)
xcrun simctl install "$udid" "$app"
xcrun simctl launch --terminate-running-process "$udid" com.vladkanava.lyrics -demo
sleep 15
xcrun simctl io "$udid" enumerate > external-enumerate.txt
xcrun simctl io "$udid" screenshot --display=external external-tv.png
xcrun simctl io "$udid" screenshot --display=internal external-phone.png
ls -la external*

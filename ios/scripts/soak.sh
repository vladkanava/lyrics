#!/bin/bash
# Раз на 20 секунд пише пам'ять (МБ) і процесор застосунку та його сторінок у симуляторі.
while true; do
  echo "$(date +%T) $(ps -axo rss=,%cpu=,command= | grep -E 'Spivnyk.app/Spivnyk|com.apple.WebKit.(WebContent|GPU)' | grep -v grep | awk '{n=$3; sub(/.*\//,"",n); printf "%s %d МБ %s%% | ", n, $1/1024, $2}')"
  sleep 20
done

#!/usr/bin/env bash
# CI emülatör testi: bağlantı paylaşır, videonun kaydedildiğini doğrular.
set -u
A=com.videoindir.app
mkdir -p test-cikti
adb install "$1" || exit 1
adb shell pm grant $A android.permission.POST_NOTIFICATIONS

paylas() { # $1 = bağlantı, $2 = bekleme (sn); video sayısı artarsa başarılı
  local once; once=$(say)
  adb shell "am start -W -n $A/.ShareActivity -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'Bak: $1'"
  for _ in $(seq $(($2 / 3))); do
    sleep 3
    [ "$(say)" -gt "$once" ] && { adb logcat -d -s VideoIndir | grep -i sayfa; adb logcat -c; return 0; }
    adb logcat -d -s VideoIndir | grep -q "indirilemedi" && break
  done
  adb logcat -d -s VideoIndir AndroidRuntime | grep -v 'W VideoIndir: .at ' | tail -30
  adb logcat -c
  return 1
}
say() { adb shell "ls '/sdcard/Movies/Video İndir' 2>/dev/null" | grep -c mp4; }

adb shell am start -W -n $A/.MainActivity; sleep 3
adb exec-out screencap -p > test-cikti/1-bos.png
paylas "https://www.w3schools.com/html/mov_bbb.mp4" 240; sonuc=$?
# Siteler sunucu adreslerini sık engeller; bunlar yalnızca bilgi içindir.
for u in "https://www.instagram.com/reel/DhA7fJ5iqZM/" \
         "https://www.instagram.com/reel/DhHG7NUtSC0/" \
         "https://www.tiktok.com/@leenabhushan/video/6748451240264420610" \
         "https://twitter.com/captainamerica/status/719944021058060289" \
         "https://www.youtube.com/watch?v=jNQXAC9IVRw"; do
  if paylas "$u" 120; then echo "SITE TAMAM $u"; else echo "SITE OLMADI $u"; fi
done
adb shell am start -W -n $A/.MainActivity; sleep 4
adb exec-out screencap -p > test-cikti/2-dolu.png
adb shell "ls -la '/sdcard/Movies/Video İndir'"
adb pull "/sdcard/Movies/Video İndir" test-cikti/videolar
adb shell "run-as $A sh -c 'ls -la no_backup/youtubedl-android/yt-dlp; cat shared_prefs/ayar.xml'" | tee test-cikti/guncelleme.txt
grep -q gecelikGuncelleme test-cikti/guncelleme.txt || { echo "GUNCELLEME BASARISIZ"; sonuc=1; }
# Her videoda ses (mp4a) ve görüntü (avc1/hvc1/vp09) kaydı olmalı.
for v in test-cikti/videolar/*.mp4; do
  if grep -aq mp4a "$v" && grep -aqE "avc1|hvc1|hev1|vp09|av01" "$v"; then echo "SES VAR $v"; else echo "SES YOK $v"; sonuc=1; fi
done
[ $sonuc = 0 ] && echo "TEST TAMAM" || echo "TEST BASARISIZ"
exit $sonuc

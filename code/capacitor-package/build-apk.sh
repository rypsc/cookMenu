#!/bin/bash
# 一键编译 APK（Capacitor 本地打包）
set -e

export JAVA_HOME="C:/Users/1/AppData/Local/jdk17/jdk-17.0.2"
export ANDROID_HOME="C:/Users/1/AppData/Local/Android/Sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$JAVA_HOME/bin:$PATH"

cd "$(dirname "$0")"

echo "======================================"
echo "  菜谱大全 APK 编译"
echo "  JAVA_HOME: $JAVA_HOME"
echo "  ANDROID_HOME: $ANDROID_HOME"
echo "======================================"

# 同步 web 资产
npx cap sync android

# 编译 debug APK
cd android
./gradlew assembleDebug --no-daemon

echo ""
echo "======================================"
echo "  编译完成！"
APK_PATH="app/build/outputs/apk/debug/app-debug.apk"
if [ -f "$APK_PATH" ]; then
  echo "  APK: $(pwd)/$APK_PATH"
  echo "  大小: $(ls -lh "$APK_PATH" | awk '{print $5}')"
fi
echo "======================================"

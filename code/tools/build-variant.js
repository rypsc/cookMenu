/**
 * 构建指定功能变体的 APK。
 * 用法：node tools/build-variant.js --version=1.0 --code=10 --skin=false --video=false
 * 构建后自动恢复源码到全功能状态（config 全开、版本 1.2/12）。
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const arg = (name, def) => {
  const hit = process.argv.find(a => a.startsWith('--' + name + '='));
  return hit ? hit.split('=').slice(1).join('=') : def;
};
const VERSION = arg('version', '1.2');
const CODE = arg('code', '12');
const SKIN = arg('skin', 'true') === 'true';
const VIDEO = arg('video', 'true') === 'true';

const FILES = {
  config: path.join(ROOT, 'public/js/config.js'),
  html: path.join(ROOT, 'public/index.html'),
  gradle: path.join(ROOT, 'capacitor-package/android/app/build.gradle'),
  main: path.join(ROOT, 'capacitor-package/android/app/src/main/java/com/internal/recipe/book/MainActivity.java')
};
const backup = {};
const moved = [];
function save(k) { backup[k] = fs.readFileSync(FILES[k], 'utf8'); }
function moveAside(src, tag) {
  if (!fs.existsSync(src)) return;
  const dest = path.join(ROOT, 'release', '.bak-' + tag);
  if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true });
  fs.renameSync(src, dest);
  moved.push({ src, dest });
}
function restore() {
  Object.keys(backup).forEach(k => fs.writeFileSync(FILES[k], backup[k], 'utf8'));
  moved.forEach(m => { if (fs.existsSync(m.dest)) fs.renameSync(m.dest, m.src); });
}
function edit(k, fn) { fs.writeFileSync(FILES[k], fn(fs.readFileSync(FILES[k], 'utf8'))); }
function removeTemplate(html, id) {
  const start = html.indexOf('<template id="' + id + '">');
  if (start < 0) return html;
  const end = html.indexOf('</template>', start);
  if (end < 0) return html;
  return html.slice(0, start) + html.slice(end + '</template>'.length);
}

try {
  Object.keys(FILES).forEach(save);

  // 功能开关
  edit('config', s => s
    .replace(/skin:\s*(true|false)/, 'skin: ' + SKIN)
    .replace(/video:\s*(true|false)/, 'video: ' + VIDEO));

  // HTML：版本号、按功能移除模板与脚本
  edit('html', s => {
    s = s.replace(/v\d+(?:\.\d+){1,2}/g, 'v' + VERSION);
    if (!VIDEO) {
      s = s.replace(/<script src="\.\/js\/vendor\/hls\.min\.js[^>]*><\/script>\s*/g, '');
      s = removeTemplate(s, 'tpl-video');
    }
    if (!SKIN) s = removeTemplate(s, 'tpl-skin');
    return s;
  });

  // Gradle：版本号 + 需要排除的资源
  edit('gradle', s => {
    s = s.replace(/versionCode\s+\d+/, 'versionCode ' + CODE);
    s = s.replace(/versionName\s+"[^"]+"/, 'versionName "' + VERSION + '"');
    // 用 packagingOptions 排除 library AAR 里的资产，aapt ignoreAssetsPattern 对 capacitor-app 的资源无效
    const excludes = [];
    if (!SKIN) excludes.push("        exclude 'assets/public/images/skins/**'");
    if (!VIDEO) excludes.push("        exclude 'assets/public/js/vendor/hls.min.js'");
    if (excludes.length) {
      const block = '    packagingOptions {\n' + excludes.join('\n') + '\n    }\n';
      s = s.replace(/(\n\s*buildTypes\s*\{)/, '\n' + block + '$1');
    }
    return s;
  });

  // 原生：无视频版本不注入视频桥
  if (!VIDEO) {
    edit('main', s => s.replace(
      /(^\s*)webView\.addJavascriptInterface\(new SaveVideoInterface\(this, webView\), "XHVideo"\);/m,
      '$1// 1.0 无视频版本：不注入视频桥'
    ));
  }

  // 真去掉资源：构建期间把资源从三处移走，构建后恢复
  if (!SKIN) {
    ['public/images/skins', 'capacitor-package/www/images/skins',
     'capacitor-package/android/app/src/main/assets/public/images/skins']
      .forEach((p, i) => moveAside(path.join(ROOT, p), 'skins-' + i));
  }
  if (!VIDEO) {
    ['public/js/vendor/hls.min.js', 'capacitor-package/www/js/vendor/hls.min.js',
     'capacitor-package/android/app/src/main/assets/public/js/vendor/hls.min.js']
      .forEach((p, i) => moveAside(path.join(ROOT, p), 'hls-' + i));
  }

  // 同步三处 web 资产
  const sync = spawnSync('bash', ['-c',
    'for f in index.html css/app.css js/app.js js/config.js; do ' +
    'cp "public/$f" "capacitor-package/www/$f"; ' +
    'cp "public/$f" "capacitor-package/android/app/src/main/assets/public/$f"; done'
  ], { cwd: ROOT, encoding: 'utf8' });
  if (sync.status !== 0) throw new Error('同步失败: ' + sync.stderr);

  // 编译
  const build = spawnSync('bash', ['-c',
    'export JAVA_HOME="C:/Users/1/AppData/Local/jdk17/jdk-17.0.2"; ' +
    'export ANDROID_HOME="C:/Users/1/AppData/Local/Android/Sdk"; ' +
    './gradlew assembleDebug --no-daemon'
  ], { cwd: path.join(ROOT, 'capacitor-package/android'), encoding: 'utf8' });
  process.stdout.write(build.stdout || '');
  if (build.status !== 0) throw new Error('编译失败: ' + build.stderr);

  const src = path.join(ROOT, 'capacitor-package/android/app/build/outputs/apk/debug/app-debug.apk');
  const releaseDir = path.join(ROOT, 'release');
  if (!fs.existsSync(releaseDir)) fs.mkdirSync(releaseDir, { recursive: true });
  const out = path.join(releaseDir, 'cookmenu-v' + VERSION + '.apk');
  fs.copyFileSync(src, out);
  console.log('OK ->', out, 'skin=' + SKIN, 'video=' + VIDEO, 'code=' + CODE);
} finally {
  restore();
  // 恢复后同步三处，保持源码为全功能 1.2
  spawnSync('bash', ['-c',
    'for f in index.html css/app.css js/app.js js/config.js; do ' +
    'cp "public/$f" "capacitor-package/www/$f"; ' +
    'cp "public/$f" "capacitor-package/android/app/src/main/assets/public/$f"; done'
  ], { cwd: ROOT });
}

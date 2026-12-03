# 菜谱大全（内部版）— HBuilderX 打包 APK 指南

> 适配增强版 v3.0（免后端直连）｜ 2026-11-20
> 目标：用 HBuilderX 5+App 方式打包 APK，且**无需部署任何后端服务**

---

## 〇、架构说明（v3 重大更新：免后端）

**好消息：不需要部署后端了。** 利用 HBuilderX 5+App 的原生网络能力，App 可以直接请求香哈网官网接口。

```
安卓 App（前端 + 直连模块） ──原生XHR──> 香哈网官网接口 (www.xiangha.cn)
        (整个 public/ 打进 APK)              (无需任何中间层)
```

### 为什么可以免后端？
实测发现官网接口有两个"门禁"，在普通浏览器里绕不过，但在 5+App 里可以：

| 门禁 | 浏览器直连 | 5+App 直连（本方案） |
|---|---|---|
| CORS 跨域限制 | ❌ 无 CORS 头被拦截 | ✅ `plus.net.XMLHttpRequest` 原生支持跨域 |
| 手机 UA 反爬（302 跳 m 站） | ❌ 手机 UA 被踢走 | ✅ manifest 全局覆盖为 PC UA |

两者结合，App 内就能直连官网，字段清洗也在前端完成（`public/js/direct.js`）。

### 双模式自动切换（已实现）
- **打包成 APK 后**：自动进入直连模式，不依赖任何后端 ✅
- **本地浏览器开发**：自动回退到本地 `node server/app.js` 后端，方便调试
- App 会检测 `window.plus` 自动判断，无需手动切换

---

## 一、打包步骤（免后端，最简单）

### 第 1 步：用 HBuilderX 打开项目
1. 打开 HBuilderX → 菜单「文件 → 导入 → 从本地目录导入」
2. 选择本项目的 `public/` 目录（已含全套配置）
3. 项目结构：
   ```
   菜谱大全/
   ├── manifest.json        ← 已配好 PC UA + 跨域权限
   ├── index.html
   ├── css/
   ├── js/
   │   ├── vendor/vue.min.js
   │   ├── config.js        ← API 配置（直连模式下留空即可）
   │   ├── direct.js        ← 官网直连模块 ⭐
   │   └── app.js           ← 主逻辑（自动双模式）
   ├── manifest.webmanifest
   └── sw.js
   ```

### 第 2 步：确认 manifest 关键配置（已配好，核对即可）
打开 `manifest.json`，确认以下配置存在（本项目已写入）：

```json
"plus": {
  "useragent_android": {
    "value": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "concatenate": false
  },
  "useragent_ios": { "...同上 PC UA..." },
  "permissions": {
    "Network": { "description": "..." },
    "XMLHttpRequest": { "description": "跨域请求（免后端直连必需）" }
  }
}
```
> 这两项是整个免后端方案的核心：**PC UA 过反爬 + XHR 权限过跨域**。缺一不可。

### 第 3 步：App 图标（已配好）
`public/images/` 目录下已生成全套图标：48/72/96/144/192/512px 的 PNG（橙色圆角背景 + 碗筷图案），并已在 `manifest.json` 中登记。无需再准备图标，直接打包即可。
> 如需更换图标样式，运行 `node tools/make-icons.js` 可重新生成（修改脚本里的 SVG 即可定制）。

### 第 4 步：云打包
1. 选中项目根目录 →「发行 → 原生App-云打包」
2. 平台选 Android，测试用 DCloud 公共证书 / 正式用自己的签名证书
3. 包名、版本号已配好（com.xiangha.pure.recipe / 2.0.0）
4. 点「打包」，几分钟后下载 APK

### 第 5 步：安装验证
- [ ] 首页能加载分类和菜谱图片（验证直连生效）
- [ ] 搜索"红烧肉"出结果
- [ ] 详情页用料、步骤完整
- [ ] 收藏、返回键、横竖屏正常

> ⚠️ 验证直连是否生效：在 App「我的」页，接口地址应保持为空。若为空仍能看到菜谱数据，说明直连成功。

---

## 二、备选方案（如官网反爬升级导致直连失效）

如果将来官网加强了防护（比如增加签名校验），直连可能失效。届时有两条退路：

### 备选 1：部署代理后端（原来的方案）
把 `server/` 目录部署到任意 Node 主机，在 App「我的」页填入地址即可。前端会自动从直连切回后端模式。代码已保留，随时可用。

### 备选 2：在线壳
把前端 + 后端一起部署到公网域名，App 用 webview 加载该网址。详见旧版指南附录（如需可提供）。

---

## 三、风险与注意事项（如实告知）

1. **依赖官网接口稳定性**：直连本质是直接调用官网内部接口，若官网调整接口参数/字段/防护，App 需同步更新。这是免后端的代价。
2. **PC UA 覆盖的影响**：全局 UA 改为 PC 后，App 内 webview 打开的任何网页都会被认为是 PC 浏览器。本 App 无外链，不受影响。
3. **网络权限**：打包时确保勾选了网络访问相关权限（manifest 已配置 Network + XMLHttpRequest）。
4. **HTTPS**：官网接口是 HTTPS，无需额外配置明文流量许可。
5. **图片水印**：图片来自官网 CDN，带官方水印，App 用渐变蒙层做了弱化但无法去除（尊重版权）。

---

## 四、代码结构说明（便于后续维护）

| 文件 | 作用 |
|---|---|
| `js/direct.js` | 官网直连核心：原生 XHR + PC UA + 字段清洗 + 缓存。**免后端的关键** |
| `js/app.js` | 主逻辑，`api()` 自动判断直连/后端模式 |
| `js/config.js` | API 地址配置，直连模式下保持默认（空）即可 |
| `manifest.json` | 含 PC UA 覆盖 + XHR 跨域权限 |

**数据清洗一致性**：`direct.js` 的清洗逻辑与 `server/services/xiangha.js` 完全一致，因此无论走哪种模式，App 收到的数据结构都相同，上层组件无需区分。

---

## 五、常见问题

**Q：打包后一直是"加载失败"？**
A：① 确认 manifest 的 `useragent_android` 已设为 PC UA；② 确认 `XMLHttpRequest` 权限已勾选；③ 用 HBuilderX 真机运行看 console 报错。

**Q：本地开发时为什么走后端？**
A：本地浏览器没有 `plus` 对象，无法用原生跨域 XHR，所以自动回退到 `node server/app.js`。这是设计如此，方便调试。

**Q：能不能同时保留两种模式？**
A：已经保留了。APK 里优先直连，直连失败且有配置后端地址时才回退。你在「我的」页填后端地址作为兜底也行。

**Q：官网接口变了怎么办？**
A：只需改 `direct.js` 里 `queryOfficial()` 的 URL 和清洗函数，与改后端 `xiangha.js` 一样，一处改动。

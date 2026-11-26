# 菜谱大全

一款轻量、无登录、无广告的安卓菜谱应用。打开即可按分类浏览菜谱、搜索食材或菜名、查看图文步骤；部分版本还提供视频教程和主题换肤。

本仓库仅用于存放**安装包、版本清单和说明文档**，不包含软件源代码。

## 版本下载

打开版本下载页面，按需选择：

```text
https://qq_40739261.gitcode.io/cookMenu/
```

也可以直接点击下面链接：

- 1.0 纯图文版：[下载 APK](https://raw.atomgit.com/qq_40739261/cookMenu/blobs/9814496d12ed7741b05d418a7715efc77abc5c7a/release/cookmenu-v1.0.apk)
- 1.1 视频版：[下载 APK](https://raw.atomgit.com/qq_40739261/cookMenu/blobs/288f08682bb4f3fab646d387ab9c1aa4085c60be/release/cookmenu-v1.1.apk)
- 1.2 完整版：[下载 APK](https://raw.atomgit.com/qq_40739261/cookMenu/blobs/81151b4a1bcf1e709a36bce9654a310ba9743707/release/cookmenu-v1.2.apk)

| 版本 | versionCode | 功能 |
|---|---:|---|
| 1.0 | 10 | 图文菜谱、搜索、收藏、保存长图；无视频、无换肤 |
| 1.1 | 11 | 在 1.0 基础上增加视频播放、全屏、快进快退、视频下载 |
| 1.2 | 12 | 在 1.1 基础上增加 20 套主题皮肤 |

## 仓库内容

```text
index.html                  版本下载页面
README.md                   本说明
docs/详细介绍.md             产品与版本说明
release/
├── version.json            版本清单
├── cookmenu-v1.0.apk
├── cookmenu-v1.1.apk
└── cookmenu-v1.2.apk
```

## 安装

1. 下载需要的 APK 到手机。
2. 点击安装；若系统提示「未知来源」，按提示允许后继续。
3. 安装完成后打开「菜谱大全」即可使用。

> 应用需要联网获取菜谱数据；部分功能需要视频或存储权限。

## 应用内更新

应用启动时会自动检查新版本，也可以在「我的 → 检查更新」手动检查。

发现新版本时只弹窗询问「发现新版本，是否更新？」，提供中文按钮「是 / 否」，不在弹窗里展示更新内容。各版本具体变化可在「我的 → 历史版本」查看，每张卡片右上角有下载按钮。

## 版本清单

`release/version.json` 描述当前最新版本：

```json
{
  "versionCode": 12,
  "versionName": "1.2",
  "apkName": "cookmenu-v1.2.apk",
  "apkUrl": "https://.../cookmenu-v1.2.apk",
  "size": 5947798,
  "md5": "2d2748ff53d3789d089cdf85a6eec415",
  "changelog": "版本说明",
  "force": false
}
```

| 字段 | 说明 |
|---|---|
| `versionCode` | 安卓版本号，必须比旧版大才会提示更新 |
| `versionName` | 展示给用户的版本名 |
| `apkName` | 安装包文件名，客户端通过它获取最新下载地址 |
| `apkUrl` | 安装包页面地址 |
| `size` | 安装包字节数 |
| `md5` | 安装包校验值 |
| `changelog` | 版本说明，仅在历史版本页展示 |
| `force` | 是否强制更新 |

## 权限说明

| 权限 | 用途 |
|---|---|
| 网络访问 | 获取菜谱数据、图片和视频 |
| 存储 / 相册 | 保存图文长图和下载的视频 |
| 安装未知应用 | 安装新版本时需要用户确认 |

应用不会要求登录，也不会收集账号信息。

## 详细说明

- [产品介绍与常见问题](docs/详细介绍.md)
- [项目实现总结](docs/项目实现总结.md)
- [开发需求说明书](docs/开发需求说明书.md)
- [下载与更新技术实现](docs/下载与更新技术实现.md)

<p align="center">
  <img src="logo/logo.jpg" width="120" alt="FileYao" />
</p>

<h1 align="center">FileYao</h1>

<p align="center">免注册、免登录的临时文件与消息传递工具。发送方上传文件或写下消息，接收方通过一次性接收码或二维码打开内容。</p>

<p align="center">
  <a href="https://fileyao.jenseny.cn">立即使用</a> ·
  <a href="https://github.com/Jensen-Yao/FileYao/releases">下载软件</a> ·
  <a href="https://jensen-yao.github.io/FileYao/">项目主页</a>
</p>

---

## 在线使用

- 主域名：[fileyao.jenseny.cn](https://fileyao.jenseny.cn)
- 备用域名：[fileyao.jenseny.top](https://fileyao.jenseny.top)

打开网页即可使用，不需要注册账号，也不需要安装客户端。

## 下载客户端

| 平台 | 下载 | 说明 |
| :--- | :--- | :--- |
| Android | [FileYao-Android.apk](https://fileyao.jenseny.cn/downloads/FileYao-Android.apk) | WebView 应用，支持扫码接收 |
| HarmonyOS | [FileYao-HarmonyOS.app](https://fileyao.jenseny.cn/downloads/FileYao-HarmonyOS.app) | ArkTS 应用，开发包需自行签名 |
| 全部版本 | [GitHub Releases](https://github.com/Jensen-Yao/FileYao/releases) | 包含校验文件和历史版本 |

两个客户端都是轻量 WebView 应用，打开即进入 FileYao 网页，不在客户端保存云端密钥。

## 它能做什么

- **临时传文件**：支持拖放和多文件上传，适合照片、文档、压缩包等日常资料。
- **传递消息**：可以只发送一段文字，不需要额外注册账号或建立联系人。
- **二维码接收**：发送方分享二维码，接收方点击"扫码接收"即可在弹出的扫码框中读取。
- **多端使用**：网页、Android 和 HarmonyOS 软件使用同一套接收流程。

## 使用方法

### 发送内容

1. 打开 [FileYao](https://fileyao.jenseny.cn)，选择"发送"。
2. 添加文件，或输入要传递的消息。
3. 点击发送，页面会生成一次性接收码和二维码。
4. 将接收码告诉对方，或直接分享二维码链接。

### 接收内容

1. 打开 FileYao，选择"接收"。
2. 输入 8 位接收码，或者点击"扫码接收"并允许摄像头权限。
3. 扫描发送方的二维码后确认内容，文件会通过临时下载地址获取。

接收端的扫码框只在需要时弹出，不会占用接收页面的常规布局。扫码功能需要浏览器或 App 获得摄像头权限。

## 有效期与隐私

- FileYao 不要求创建账号，也不收集联系人列表。
- 接收码和下载地址用于临时访问，内容默认在 24 小时后失效；服务端会按清理策略删除过期对象。
- 文件存储在私有对象存储中，浏览器只获得短时下载地址；Android 和 HarmonyOS 客户端不包含阿里云 AccessKey 或 Secret。
- 请不要上传违法、侵权或包含高敏感个人信息的内容，也不要把接收码公开发布到不受信任的地方。

## 软件说明

### Android

Android 版是轻量 WebView 应用，打开即进入 FileYao 网页，不在客户端保存云端密钥。当前提供可直接安装的 APK，首次安装时系统可能显示"未知来源"提示，请确认来源后安装。

### HarmonyOS

HarmonyOS 版使用 ArkTS WebView，并支持调用摄像头完成扫码接收。网站提供的是已构建但未使用个人签名证书签名的 `.app` 开发包，适合开发者在 DevEco Studio 或 AppGallery Connect 流程中继续签名和安装；它不是可直接提交应用市场的最终包。

## 开发与部署

如果你要自行运行、配置 OSS、构建移动端或部署 Cloudflare Pages，请阅读 [开发与部署说明](docs/development.md)。仓库不会提交任何云服务密钥、签名证书或密码文件。

## 许可证

本项目当前用于个人和小范围文件传递。代码和部署方式以仓库实际内容为准，二次部署前请自行检查存储、访问控制和数据保留策略。
# FileYao 开发与部署说明

这份文档面向维护者和需要自行部署 FileYao 的开发者。普通用户请先阅读仓库根目录的 [README](../README.md)。

## 技术结构

- `src/`：React + Vite 前端，包含发送、接收、二维码展示和扫码接收交互。
- `functions/`：Cloudflare Pages Functions，负责接收码、D1 会话记录以及 OSS 表单签名。
- `server/`：本地开发与自托管时使用的 Express API，使用 Node 内置 SQLite 适配。
- `android/`：Android WebView 工程，包名 `com.github.jensenyao.fileyao`。
- `harmony/`：HarmonyOS ArkTS WebView 工程，bundleName `io.github.jensenyao.fileyao`。
- `public/downloads/`：网页公开下载产物；Release 资产在 GitHub Release 中单独维护。

## 本地运行

要求 Node.js 22.5 或更高版本。后端本地模式使用 Node 内置 SQLite，生产 Cloudflare 模式使用 D1。

```powershell
npm install
npm run dev
```

默认前端地址为 `http://localhost:5173`，本地 API 地址为 `http://localhost:8787`。端口被占用时可以覆盖环境变量：

```powershell
$env:PORT='8899'
$env:API_PROXY='http://localhost:8899'
npm run dev:web -- --port 5174
```

生产构建与检查：

```powershell
npm test
npm run build
npm start
```

## OSS 配置

复制 `.env.example` 为 `.env`，仅填写本机或部署平台的环境变量：

```dotenv
STORAGE_DRIVER=oss-cli
OSS_BUCKET=your-private-bucket
OSS_ENDPOINT=oss-cn-hangzhou.aliyuncs.com
ALIYUN_PROFILE=your-cli-profile
ALIYUN_CLI_PATH=aliyun
```

服务端调用已经登录的阿里云 CLI。不要把 AccessKey、STS Token、CLI 配置文件、`阿里云通行密钥.txt` 或任何 Secret 提交到仓库。生产账号应使用最小权限的 RAM 身份，仅允许指定 Bucket 的 `transfers/*` 前缀执行上传、读取和删除。

## Cloudflare Pages 部署

生产站点使用 Cloudflare Pages 承载前端和 Functions，阿里云 DNS 负责域名解析，文件仍保存在私有阿里云 OSS 中：

- `https://fileyao.jenseny.cn`
- `https://fileyao.jenseny.top`

`wrangler.jsonc` 中包含 D1 绑定和 OSS 相关变量。OSS 密钥必须通过 Pages Secret 配置，不能写入源码。首次部署前执行迁移：

```powershell
npm run db:migrate
npm run deploy
```

Bucket CORS 应只允许生产域名和本地开发地址。默认接收码有效期为 24 小时，清理任务会按服务端策略删除 `transfers/` 前缀下的过期对象和会话数据。

## 移动端构建

### Android

在 `android/` 中使用 Gradle 构建：

```powershell
.\gradlew.bat assembleDebug
```

应用只加载 `https://fileyao.jenseny.cn`，并在用户点击扫码时请求摄像头权限。发布版本应使用自己的签名密钥，不要提交 keystore 或密码。

### HarmonyOS

在 DevEco Studio 中打开 `harmony/`，使用 `assembleApp` 构建。当前 `.app` 为未签名开发包，正式分发需要在 AppGallery Connect 创建应用、配置 Profile 和证书后重新签名。不要把 `.p12`、Profile、证书密码或其他签名材料提交到 GitHub。

## Release 与下载

GitHub Release `v1.0.0` 包含：

- `FileYao-Android.apk`
- `FileYao-HarmonyOS.app.zip`（GitHub 不接受直接上传 `.app` 扩展名，因此使用 ZIP 保存）

普通用户的下载按钮指向 `fileyao.jenseny.cn/downloads/`，这样不依赖私有仓库的访问权限。更新安装包时，同时更新 `public/downloads/`、Release 资产和根目录 README 中的版本说明。

## 验证清单

部署前至少检查：

1. `npm test` 和 `npm run build` 通过。
2. `GET /api/health` 返回 `ok: true`，并显示正确的存储和数据库驱动。
3. 发送文件、接收码接收、二维码接收和过期提示均可用。
4. Android APK 可安装，HarmonyOS 包在签名后可安装。
5. 两个生产域名和 `/downloads/` 下的安装包返回 HTTP 200。

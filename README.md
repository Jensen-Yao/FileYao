# FileYao

免注册、免登录的临时文件与消息传递工具。发送端创建一次性接收码，文件保存到私有阿里云 OSS Bucket，接收端通过接收码获取短时签名下载地址。

## 功能

- 8 位一次性接收码
- 文件拖拽、多文件上传和消息传递
- 私有 OSS Bucket 与短时签名下载地址
- 管理令牌只保存在发送端浏览器
- 默认 24 小时过期，后台定时清理 OSS 对象和会话数据
- 响应式桌面与移动端界面
- 本地存储驱动，便于离线开发和测试
- Cloudflare Pages Functions + D1 生产适配，公网文件直传 OSS

## 本地运行

要求 Node.js 22.5 或更高版本，后端使用 Node 内置 SQLite。

```powershell
npm install
npm run dev
```

默认地址：

- 前端：`http://localhost:5173`
- API：`http://localhost:8787`

端口被占用时可以覆盖：

```powershell
$env:PORT='8899'
$env:API_PROXY='http://localhost:8899'
npm run dev:web -- --port 5174
```

## OSS 配置

复制 `.env.example` 为 `.env`，设置：

```dotenv
STORAGE_DRIVER=oss-cli
OSS_BUCKET=your-private-bucket
OSS_ENDPOINT=oss-cn-hangzhou.aliyuncs.com
ALIYUN_PROFILE=your-cli-profile
ALIYUN_CLI_PATH=aliyun
```

服务端调用已登录的阿里云 CLI。不要把 AccessKey、STS Token、CLI 配置文件或 `.env` 提交到仓库。

生产部署建议使用 RAM 最小权限账号，仅允许指定 Bucket 下的 `transfers/*` 前缀执行上传、读取和删除操作。

## 公网部署

生产站点使用 Cloudflare Pages 承载前端和 Functions，阿里云 DNS 仅负责解析，文件仍然保存于阿里云 OSS：

- `https://fileyao.jenseny.cn`
- `https://fileyao.jenseny.top`

Pages 生产环境使用 `wrangler.jsonc` 中的 D1 绑定和 OSS 变量，OSS 密钥通过 Pages Secret 保存。浏览器先从 Function 获取一次性 OSS 表单签名，再直传到 `transfers/` 前缀，不经过应用服务器。

部署命令：

```powershell
npm run db:migrate
npm run deploy
```

Bucket 已配置 CORS，仅允许 Pages 地址和本地开发地址；生命周期规则会在 4 天后清理 `transfers/` 对象，应用层传输码默认 24 小时过期。

## 生产运行

```powershell
npm run build
npm start
```

Express 会同时提供 API 和 `dist` 静态文件。SQLite 数据库默认位于 `data/fileyao.sqlite`，部署时必须为 `data` 配置持久磁盘。

## 验证

```powershell
npm test
npm run build
```

## 移动端

仓库包含两个不依赖云端密钥的移动端 WebView 工程：

- `android/`：原生 Android，包名 `com.github.jensenyao.fileyao`
- `harmony/`：HarmonyOS ArkTS，bundleName `io.github.jensenyao.fileyao`

网页底部提供 Android 与鸿蒙下载按钮，当前产物位于 `public/downloads/`。Android 下载包是可安装的调试 APK；鸿蒙下载包是已验证构建流程的未签名 `.app`，需要在 AppGallery Connect 为上述 bundleName 创建应用和发布 Profile 后重新签名，不能直接作为商店包发布。

移动端均只加载 `https://fileyao.jenseny.cn`，文件仍由网页端通过一次性 OSS 签名完成上传和下载，客户端不包含 AccessKey、Secret 或其他云端凭据。

接收端点击“扫码接收”后才会请求摄像头权限；二维码扫描器以弹层打开，不占用接收页面的常规布局。

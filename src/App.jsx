import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  Clipboard,
  Clock3,
  Copy,
  Download,
  FileArchive,
  FileImage,
  FileText,
  FileVideo,
  LoaderCircle,
  MessageSquareText,
  Paperclip,
  Plus,
  QrCode,
  RefreshCw,
  ScanLine,
  Send,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

const SESSION_KEY = 'fileyao-active-transfer';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const unit = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** unit).toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function formatTime(iso) {
  return new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

function formatRemaining(iso) {
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return '已过期';
  const hours = Math.floor(diff / 3_600_000);
  const minutes = Math.max(1, Math.floor((diff % 3_600_000) / 60_000));
  return hours ? `剩余 ${hours} 小时 ${minutes} 分钟` : `剩余 ${minutes} 分钟`;
}

function fileIcon(name) {
  const extension = name.split('.').pop()?.toLowerCase();
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(extension)) return FileImage;
  if (['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(extension)) return FileVideo;
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(extension)) return FileArchive;
  if (['txt', 'md', 'doc', 'docx', 'pdf'].includes(extension)) return FileText;
  return FileText;
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options.headers || {}),
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || '请求失败');
  return payload;
}

function useClipboard() {
  const [copied, setCopied] = useState(false);
  const copy = async (value) => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  return { copied, copy };
}

function TransferFiles({ files, onRemove, onDownload, sending }) {
  if (!files.length) return null;
  return (
    <div className="file-list" aria-label="文件列表">
      {files.map((file) => {
        const Icon = fileIcon(file.name || file.originalName);
        return (
          <div className="file-row" key={file.id || file.localId}>
            <span className="file-type"><Icon size={18} strokeWidth={1.8} /></span>
            <span className="file-details">
              <strong title={file.name || file.originalName}>{file.name || file.originalName}</strong>
              <small>{formatBytes(file.size)}{file.status === 'uploading' ? ' · 上传中' : ''}</small>
            </span>
            {file.status === 'uploading' ? (
              <LoaderCircle className="spin" size={16} aria-label="上传中" />
            ) : sending ? null : onDownload ? (
              <button className="icon-button" onClick={() => onDownload(file)} title="下载文件" aria-label={`下载 ${file.name}`}>
                <ArrowDownToLine size={17} />
              </button>
            ) : (
              <button className="icon-button muted-icon" onClick={() => onRemove(file.localId)} title="移除文件" aria-label={`移除 ${file.name}`}>
                <X size={17} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function CodeBadge({ code, onCopy }) {
  const { copied, copy } = useClipboard();
  const handleCopy = () => {
    copy(code);
    onCopy?.();
  };
  return (
    <div className="code-badge">
      <span className="code-label">接收码</span>
      <strong>{code}</strong>
      <button className="code-copy" onClick={handleCopy} title="复制接收码" aria-label="复制接收码">
        {copied ? <Check size={16} /> : <Copy size={16} />}
      </button>
    </div>
  );
}

function SendView({ config, onToast }) {
  const inputRef = useRef(null);
  const [session, setSession] = useState(() => {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; }
  });
  const [files, setFiles] = useState([]);
  const [message, setMessage] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [creating, setCreating] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (session?.code && new Date(session.expiresAt).getTime() <= Date.now()) {
      localStorage.removeItem(SESSION_KEY);
      setSession(null);
      return;
    }
    if (session?.code) {
      api(`/api/transfers/${session.code}`)
        .then((payload) => setFiles(payload.files.map((file) => ({ ...file, status: 'ready' }))))
        .catch(() => {
          localStorage.removeItem(SESSION_KEY);
          setSession(null);
        });
    }
  }, []);

  const sessionUrl = useMemo(() => {
    if (!session) return '';
    return `${window.location.origin}/?receive=${session.code}`;
  }, [session]);

  const createSession = async () => {
    setCreating(true);
    try {
      const created = await api('/api/transfers', { method: 'POST', body: JSON.stringify({}) });
      setSession(created);
      localStorage.setItem(SESSION_KEY, JSON.stringify(created));
      onToast('接收码已生成');
      return created;
    } catch (error) {
      onToast(error.message, 'error');
      return null;
    } finally {
      setCreating(false);
    }
  };

  const ensureSession = async () => session || createSession();

  const uploadFiles = async (selectedFiles) => {
    if (!selectedFiles.length) return;
    const activeSession = await ensureSession();
    if (!activeSession) return;
    const pending = selectedFiles.map((file) => ({ localId: crypto.randomUUID(), name: file.name, size: file.size, status: 'uploading' }));
    setFiles((current) => [...current, ...pending]);

    for (let index = 0; index < selectedFiles.length; index += 1) {
      const file = selectedFiles[index];
      const localId = pending[index].localId;
      try {
        let result;
        if (config.directUpload) {
          const presigned = await api(`/api/transfers/${activeSession.code}/files/presign`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${activeSession.manageToken}` },
            body: JSON.stringify({ name: file.name, type: file.type, size: file.size }),
          });
          const formData = new FormData();
          Object.entries(presigned.fields).forEach(([key, value]) => formData.append(key, value));
          formData.append('file', file);
          const uploadResponse = await fetch(presigned.uploadUrl, { method: 'POST', body: formData });
          if (!uploadResponse.ok) throw new Error('OSS 上传失败，请重试');
          result = await api(`/api/transfers/${activeSession.code}/files/${presigned.fileId}/complete`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${activeSession.manageToken}` },
            body: JSON.stringify({}),
          });
        } else {
          const formData = new FormData();
          formData.append('file', file);
          result = await api(`/api/transfers/${activeSession.code}/files`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${activeSession.manageToken}` },
            body: formData,
          });
        }
        setFiles(result.files.map((remoteFile) => ({ ...remoteFile, status: 'ready' })));
        onToast(`${file.name} 已上传`);
      } catch (error) {
        setFiles((current) => current.filter((item) => item.localId !== localId));
        onToast(error.message, 'error');
      }
    }
  };

  const sendMessage = async () => {
    const body = message.trim();
    if (!body) return;
    const activeSession = await ensureSession();
    if (!activeSession) return;
    setSendingMessage(true);
    try {
      await api(`/api/transfers/${activeSession.code}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeSession.manageToken}` },
        body: JSON.stringify({ body }),
      });
      setMessage('');
      onToast('消息已发送');
    } catch (error) {
      onToast(error.message, 'error');
    } finally {
      setSendingMessage(false);
    }
  };

  const resetSession = () => {
    localStorage.removeItem(SESSION_KEY);
    setSession(null);
    setFiles([]);
    setMessage('');
  };

  return (
    <div className="send-layout">
      <section className="compose-column">
        <div className="section-heading">
          <div>
            <p className="eyebrow">发送内容</p>
            <h1>把文件交给对方。</h1>
          </div>
          <span className="secure-mark"><ShieldCheck size={15} /> 临时加密通道</span>
        </div>

        <div
          className={`dropzone ${dragging ? 'is-dragging' : ''}`}
          onDragEnter={(event) => { event.preventDefault(); setDragging(true); }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => { event.preventDefault(); setDragging(false); uploadFiles([...event.dataTransfer.files]); }}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click(); }}
        >
          <span className="drop-icon"><UploadCloud size={25} strokeWidth={1.7} /></span>
          <strong>拖入文件，或点击选择</strong>
          <span>单个文件不超过 {config.maxFileSizeMb} MB · 最多 {config.maxFilesPerTransfer} 个</span>
          <input ref={inputRef} type="file" multiple hidden onChange={(event) => uploadFiles([...event.target.files])} />
        </div>

        <div className="message-compose">
          <div className="input-title"><MessageSquareText size={17} /> 留一句话</div>
          <textarea
            value={message}
            maxLength={5000}
            placeholder="把说明、密码或上下文一起发过去"
            onChange={(event) => setMessage(event.target.value)}
            onKeyDown={(event) => { if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') sendMessage(); }}
          />
          <div className="composer-footer">
            <span>{message.length}/5000</span>
            <button className="primary-button compact" onClick={sendMessage} disabled={sendingMessage || !message.trim()}>
              {sendingMessage ? <LoaderCircle className="spin" size={16} /> : <Send size={16} />}
              发送消息
            </button>
          </div>
        </div>

        <TransferFiles files={files} sending />
      </section>

      <aside className="session-column">
        {session ? (
          <>
            <div className="session-panel active-panel">
              <div className="panel-topline"><span className="live-dot" /> 传输已就绪</div>
              <p>把这个码发给接收方</p>
              <CodeBadge code={session.displayCode} onCopy={() => onToast('接收码已复制')} />
              <div className="qr-wrap"><QRCodeSVG value={sessionUrl} size={150} bgColor="#ffffff" fgColor="#172120" includeMargin /></div>
              <button className="secondary-button" onClick={() => navigator.clipboard.writeText(sessionUrl).then(() => onToast('接收链接已复制'))}>
                <Clipboard size={16} /> 复制接收链接
              </button>
              <div className="expiry"><Clock3 size={15} /> {formatRemaining(session.expiresAt)}</div>
            </div>
            <button className="text-button" onClick={resetSession}><RefreshCw size={14} /> 新建一次传输</button>
          </>
        ) : (
          <div className="session-panel empty-panel">
            <span className="panel-number">01</span>
            <h2>先生成一个接收码</h2>
            <p>接收码只对这一次传输有效，过期后文件会自动清理。</p>
            <button className="primary-button" onClick={createSession} disabled={creating}>
              {creating ? <LoaderCircle className="spin" size={17} /> : <Plus size={17} />}
              生成接收码
            </button>
          </div>
        )}
        <div className="mini-note"><QrCode size={16} /><span>扫码也能直接打开接收页面</span></div>
      </aside>
    </div>
  );
}

function parseScannedCode(value) {
  const text = String(value || '').trim();
  try {
    const url = new URL(text);
    const pathCode = url.pathname.split('/').filter(Boolean).at(-1);
    const receiveCode = url.searchParams.get('receive') || url.searchParams.get('code') || (pathCode && pathCode.length >= 8 ? pathCode : '');
    if (receiveCode) return receiveCode.replace(/[^a-z0-9]/gi, '').toUpperCase();
  } catch {
    // QR codes can contain a plain transfer code as well as a full receive URL.
  }
  return text.replace(/[^a-z0-9]/gi, '').toUpperCase();
}

function ScanModal({ onClose, onCode }) {
  const videoRef = useRef(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let controls;
    let cancelled = false;
    const startScanner = async () => {
      try {
        const { BrowserQRCodeReader } = await import('@zxing/browser');
        if (cancelled) return;
        const reader = new BrowserQRCodeReader();
        controls = await reader.decodeFromConstraints(
          { audio: false, video: { facingMode: { ideal: 'environment' } } },
          videoRef.current,
          (result, _decodeError, scannerControls) => {
            controls = scannerControls;
            if (cancelled || !result) return;
            controls.stop();
            onCode(parseScannedCode(result.getText()));
          },
        );
        if (cancelled) controls.stop();
      } catch (scanError) {
        if (!cancelled) setError(scanError?.name === 'NotAllowedError' ? '请允许摄像头权限后重试。' : '无法打开摄像头，请检查设备权限。');
      }
    };
    startScanner();

    return () => {
      cancelled = true;
      controls?.stop();
    };
  }, [onCode]);

  return (
    <div className="scanner-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="scanner-dialog" role="dialog" aria-modal="true" aria-labelledby="scanner-title">
        <div className="scanner-header">
          <div>
            <p className="eyebrow">扫码接收</p>
            <h2 id="scanner-title">对准二维码</h2>
          </div>
          <button className="icon-button scanner-close" type="button" onClick={onClose} title="关闭扫码" aria-label="关闭扫码">
            <X size={19} />
          </button>
        </div>
        <div className="scanner-viewport">
          <video ref={videoRef} muted playsInline autoPlay aria-label="二维码摄像头预览" />
          <span className="scanner-corner top-left" />
          <span className="scanner-corner top-right" />
          <span className="scanner-corner bottom-left" />
          <span className="scanner-corner bottom-right" />
          {error && <div className="scanner-error"><ScanLine size={22} /><span>{error}</span></div>}
        </div>
        <p className="scanner-hint">将 FileYao 接收二维码放入取景框内，识别后会自动打开内容。</p>
        <button className="secondary-button" type="button" onClick={onClose}>取消</button>
      </section>
    </div>
  );
}

function ReceiveView({ onToast }) {
  const [code, setCode] = useState(() => new URLSearchParams(window.location.search).get('receive') || '');
  const [transfer, setTransfer] = useState(null);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);

  const receive = async (event, nextCode = code) => {
    event?.preventDefault();
    const normalized = parseScannedCode(nextCode);
    if (normalized.length < 8) {
      onToast('请输入完整的 8 位接收码', 'error');
      return;
    }
    setLoading(true);
    setHasSearched(true);
    try {
      const payload = await api(`/api/transfers/${normalized}`);
      setTransfer(payload);
    } catch (error) {
      setTransfer(null);
      onToast(error.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleScannedCode = (scannedCode) => {
    setScanOpen(false);
    if (scannedCode.length < 8) {
      onToast('二维码中没有找到有效的接收码', 'error');
      return;
    }
    setCode(scannedCode);
    receive(undefined, scannedCode);
  };

  return (
    <div className="receive-layout">
      <section className="receive-intro">
        <p className="eyebrow">接收内容</p>
        <h1>输入接收码，<br />拿到对方发来的内容。</h1>
        <p className="intro-copy">文件不会出现在公开列表里。只有拿到接收码的人，才能打开这次临时传输。</p>
        <div className="intro-rule" />
        <div className="intro-meta"><ShieldCheck size={16} /> 无账号 · 无广告 · 自动过期</div>
      </section>

      <section className="receive-column">
        <form className="code-form" onSubmit={receive}>
          <label htmlFor="transfer-code">接收码</label>
          <div className="code-input-wrap">
            <input
              id="transfer-code"
              value={code}
              autoFocus
              inputMode="text"
              autoComplete="off"
              maxLength={9}
              placeholder="ABCD-EFGH"
              onChange={(event) => setCode(event.target.value.toUpperCase())}
            />
            <div className="code-actions">
              <button className="primary-button compact" type="submit" disabled={loading}>
                {loading ? <LoaderCircle className="spin" size={16} /> : <ArrowDownToLine size={16} />}
                查看内容
              </button>
              <button className="scan-button" type="button" onClick={() => setScanOpen(true)} disabled={loading}>
                <ScanLine size={16} />
                扫码接收
              </button>
            </div>
          </div>
        </form>

        {transfer ? (
          <div className="received-content">
            <div className="content-header">
              <div><span className="live-dot" /> 内容已准备好</div>
              <span>{formatRemaining(transfer.expiresAt)}</span>
            </div>
            {transfer.messages.length > 0 && (
              <div className="message-list">
                {transfer.messages.map((item) => <p key={item.id}>{item.body}<time>{formatTime(item.createdAt)}</time></p>)}
              </div>
            )}
            <TransferFiles files={transfer.files} onDownload={(file) => { window.location.href = file.downloadUrl; onToast('正在准备下载'); }} />
            {!transfer.messages.length && !transfer.files.length && <div className="empty-content">发送方还没有添加内容。</div>}
          </div>
        ) : hasSearched ? (
          <div className="empty-content error-empty"><RefreshCw size={18} /> 输入正确的接收码后，内容会显示在这里。</div>
        ) : (
          <div className="receive-placeholder"><QrCode size={30} strokeWidth={1.4} /><span>接收码通常是 8 位字母和数字</span></div>
        )}
      </section>
      {scanOpen && <ScanModal onClose={() => setScanOpen(false)} onCode={handleScannedCode} />}
    </div>
  );
}

function DownloadBand() {
  return (
    <section className="download-band" aria-labelledby="download-title">
      <div className="download-band-inner">
        <div>
          <p className="eyebrow">随身使用</p>
          <h2 id="download-title">把 FileYao 带到手机上</h2>
          <p>打开 App 后即可继续使用同一套免注册传输服务。</p>
        </div>
        <div className="download-actions">
          <a className="download-button" href="/downloads/FileYao-Android.apk" download>
            <Download size={16} />
            Android 版
          </a>
          <a className="download-button secondary-download" href="/downloads/FileYao-HarmonyOS.app" download>
            <Download size={16} />
            鸿蒙版
          </a>
        </div>
      </div>
    </section>
  );
}

export default function App() {
  const [mode, setMode] = useState(() => new URLSearchParams(window.location.search).has('receive') ? 'receive' : 'send');
  const [config, setConfig] = useState({ maxFileSizeMb: 1024, maxFilesPerTransfer: 20, directUpload: false });
  const [toast, setToast] = useState(null);
  const isMobileShell = new URLSearchParams(window.location.search).has('shell') || /FileYao(Android|Harmony)/.test(navigator.userAgent);

  useEffect(() => {
    api('/api/config').then(setConfig).catch(() => {});
  }, []);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    window.setTimeout(() => setToast(null), 2800);
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <a className="brand" href="/" aria-label="FileYao 首页">
          <span className="brand-mark"><ArrowUpFromLine size={18} /><ArrowDownToLine size={13} /></span>
          <span>FileYao</span>
        </a>
        <nav className="mode-switch" aria-label="传输模式">
          <button className={mode === 'send' ? 'selected' : ''} onClick={() => setMode('send')}><ArrowUpFromLine size={16} />发送</button>
          <button className={mode === 'receive' ? 'selected' : ''} onClick={() => setMode('receive')}><ArrowDownToLine size={16} />接收</button>
        </nav>
        <div className="header-status"><span className="status-pip" />免注册使用</div>
      </header>

      <main>{mode === 'send' ? <SendView config={config} onToast={showToast} /> : <ReceiveView onToast={showToast} />}</main>

      {!isMobileShell && <DownloadBand />}

      <footer className="app-footer">
        <span>FileYao / 临时文件与消息传递</span>
        <span><Clock3 size={14} /> 内容默认 24 小时后删除</span>
      </footer>

      {toast && <div className={`toast ${toast.type}`} role="status">{toast.type === 'success' ? <Check size={16} /> : <X size={16} />}{toast.message}</div>}
    </div>
  );
}

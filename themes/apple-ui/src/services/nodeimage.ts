import type { AppleUiSettings } from '../types/nodeseek';

interface GmRequestOptions {
  method: 'GET' | 'POST';
  url: string;
  headers?: Record<string, string>;
  data?: FormData | string;
  timeout?: number;
  onload: (res: { status: number; responseText: string }) => void;
  onerror: (err: unknown) => void;
  ontimeout?: () => void;
}

declare function GM_xmlhttpRequest(details: GmRequestOptions): void;

const NODEIMAGE_API_KEY_URL = 'https://api.nodeimage.com/api/user/api-key';
const NODEIMAGE_UPLOAD_URL = 'https://api.nodeimage.com/api/upload';

function gmRequest(opts: Omit<GmRequestOptions, 'onload' | 'onerror' | 'ontimeout'>): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    if (typeof GM_xmlhttpRequest === 'function') {
      GM_xmlhttpRequest({
        ...opts,
        timeout: opts.timeout ?? 30000,
        onload: (res) => resolve({ status: res.status, text: res.responseText }),
        onerror: (err) => reject(new Error(String(err || '网络请求失败'))),
        ontimeout: () => reject(new Error('请求超时')),
      });
      return;
    }
    // Non-GM fallback (e.g., dev preview)
    const timeoutMs = opts.timeout ?? 30000;
    const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(timeoutMs)
      : undefined;
    fetch(opts.url, {
      method: opts.method,
      headers: opts.headers,
      body: opts.data,
      credentials: 'include',
      signal,
    })
      .then(async (r) => resolve({ status: r.status, text: await r.text() }))
      .catch(reject);
  });
}

export async function fetchNodeImageApiKey(): Promise<string> {
  const res = await gmRequest({
    method: 'GET',
    url: NODEIMAGE_API_KEY_URL,
    headers: { Accept: 'application/json' },
    timeout: 15000,
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error('未检测到 NodeImage 登录态，请先登录 nodeimage.com 或在设置中手动填写 API Key');
  }

  let data: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(res.text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('invalid');
    }
    data = parsed as Record<string, unknown>;
  } catch {
    throw new Error('获取 NodeImage API Key 失败，请先访问 nodeimage.com 登录');
  }

  const key =
    (typeof data.api_key === 'string' && data.api_key) ||
    (typeof data.apiKey === 'string' && data.apiKey) ||
    (typeof (data.data as Record<string, unknown> | undefined)?.api_key === 'string' &&
      ((data.data as Record<string, unknown>).api_key as string)) ||
    '';

  if (!key) {
    throw new Error(
      (typeof data.message === 'string' && data.message) ||
        (typeof data.error === 'string' && data.error) ||
        '未能自动获取 API Key，请前往 nodeimage.com 登录后重试'
    );
  }
  return key;
}

export interface NodeImageUploadResult {
  directUrl: string;
  markdown: string;
  usedApiKey?: string;
}

export async function uploadToNodeImage(
  file: File | Blob,
  settings: AppleUiSettings,
  onNewApiKey?: (key: string) => void
): Promise<NodeImageUploadResult> {
  let apiKey = (settings.nodeImageApiKey || '').trim();

  if (!apiKey && settings.nodeImageAutoFetchKey) {
    apiKey = await fetchNodeImageApiKey();
    if (apiKey && onNewApiKey) onNewApiKey(apiKey);
  }

  if (!apiKey) {
    throw new Error('请先在设置中配置 NodeImage API Key，或先登录 nodeimage.com 后开启自动获取');
  }

  const doUpload = async (key: string) => {
    const fd = new FormData();
    const filename =
      file instanceof File && file.name
        ? file.name
        : `paste-${Date.now()}.${(file.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`;
    fd.append('image', file, filename);

    return gmRequest({
      method: 'POST',
      url: NODEIMAGE_UPLOAD_URL,
      headers: {
        'X-API-Key': key,
        Accept: 'application/json',
      },
      data: fd,
      timeout: 45000,
    });
  };

  let res = await doUpload(apiKey);

  // If saved key expired and auto-fetch is enabled, refresh key once and retry
  if ((res.status === 401 || res.status === 403) && settings.nodeImageAutoFetchKey) {
    const freshKey = await fetchNodeImageApiKey();
    if (freshKey && freshKey !== apiKey) {
      apiKey = freshKey;
      if (onNewApiKey) onNewApiKey(freshKey);
      res = await doUpload(freshKey);
    }
  }

  let data: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(res.text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('invalid');
    }
    data = parsed as Record<string, unknown>;
  } catch {
    throw new Error(`NodeImage 上传异常 (HTTP ${res.status})`);
  }

  const links = (data.links || {}) as Record<string, string | undefined>;
  const directUrl =
    links.direct ||
    (typeof data.url === 'string' ? data.url : '') ||
    (typeof (data.data as Record<string, unknown> | undefined)?.url === 'string'
      ? ((data.data as Record<string, unknown>).url as string)
      : '');
  const markdown = links.markdown || (directUrl ? `![image](${directUrl})` : '');

  if (res.status >= 200 && res.status < 300 && (data.success !== false) && directUrl) {
    return { directUrl, markdown, usedApiKey: apiKey };
  }

  throw new Error(
    (typeof data.error === 'string' && data.error) ||
      (typeof data.message === 'string' && data.message) ||
      `上传失败 (HTTP ${res.status})`
  );
}

export function extractImagesFromDataTransfer(dt: DataTransfer | null): File[] {
  if (!dt) return [];
  const files: File[] = [];
  if (dt.items && dt.items.length > 0) {
    for (let i = 0; i < dt.items.length; i++) {
      const item = dt.items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
  }
  if (files.length === 0 && dt.files && dt.files.length > 0) {
    for (let i = 0; i < dt.files.length; i++) {
      const f = dt.files[i];
      if (f.type.startsWith('image/')) files.push(f);
    }
  }
  return files;
}

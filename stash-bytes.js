const STASH_ATTACHMENT_LIMIT = 50_000_000;

function isGeminiImageHost(host) {
  return /(^|\.)googleusercontent\.com$/i.test(host) || host === 'lh3.google.com';
}

async function fetchGeminiStashImage(rawUrl, limit) {
  const url = new URL(rawUrl);
  if (url.protocol !== 'https:' || !isGeminiImageHost(url.hostname) ||
      url.username || url.password || url.port) throw Error('该图片地址不受支持。');
  if (!Number.isSafeInteger(limit) || limit <= 0 || limit > STASH_ATTACHMENT_LIMIT) throw Error('图片超过暂存容量。');
  let response;
  try {
    response = await fetch(url, {credentials:'include', redirect:'follow', signal:AbortSignal.timeout(5000)});
    const finalUrl = new URL(response.url || url.href);
    if (finalUrl.protocol !== 'https:' || !isGeminiImageHost(finalUrl.hostname)) {
      await response.body?.cancel().catch(() => {});
      throw Error('图片请求转到了 Google 图片域名之外。');
    }
  } catch (error) {
    if (error.message.includes('域名之外')) throw error;
    throw Error(error.name === 'TimeoutError' ? 'Google 图片请求超时。' : '浏览器无法完成 Google 图片读取请求。');
  }
  if (!response.ok) throw Error('Google 图片服务器拒绝读取（HTTP ' + response.status + '）。');
  return readStashResponse(response, limit, true);
}

async function encodeStashResponse(response, limit) {
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) throw Error('附件超出本次暂存容量。');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const parts = [];
  for (const chunk of chunks) {
    for (let i=0; i<chunk.length; i+=8192) parts.push(String.fromCharCode(...chunk.subarray(i,i+8192)));
  }
  return {data:btoa(parts.join('')), size};
}

const STASH_IMAGE_EXTENSIONS = Object.freeze({
  'image/jpeg':'jpg', 'image/png':'png', 'image/webp':'webp',
  'image/gif':'gif', 'image/bmp':'bmp', 'image/avif':'avif'
});

function identifyStashImage(data) {
  const head = atob(data.slice(0,88));
  const bytes = (...signature) => signature.every((byte,index) => head.charCodeAt(index) === byte);
  if (bytes(0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a)) return 'image/png';
  if (bytes(0xff,0xd8,0xff)) return 'image/jpeg';
  if (head.startsWith('RIFF') && head.slice(8,12) === 'WEBP') return 'image/webp';
  if (head.startsWith('GIF87a') || head.startsWith('GIF89a')) return 'image/gif';
  if (head.startsWith('BM')) return 'image/bmp';
  if (head.slice(4,8) === 'ftyp') {
    const brands = [head.slice(8,12)];
    for (let offset=16; offset+4<=head.length && offset+4<=head.charCodeAt(3); offset+=4) {
      brands.push(head.slice(offset,offset+4));
    }
    if (brands.includes('avif') || brands.includes('avis')) return 'image/avif';
  }
  return null;
}

async function readStashResponse(response, limit, image) {
  if (!response.ok) throw Error('资源服务器拒绝读取（HTTP ' + response.status + '）。');
  if (!response.body) throw Error('服务器没有返回文件内容。');
  const declared = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() || 'application/octet-stream';
  if (declared === 'text/html' || declared === 'application/xhtml+xml') {
    await response.body.cancel().catch(() => {});
    throw Error('服务器返回的是网页，未提供文件内容。');
  }
  const asset = await encodeStashResponse(response, limit);
  const mime = image ? identifyStashImage(asset.data) : declared;
  if (!mime) throw Error('已经下载资源，但内容不是支持的图片格式。');
  return {mime, ...asset};
}

function isDoubaoMediaHost(hostname) {
  return /(?:^|\.)(?:byteimg\.com|doubaoimg\.com)$/i.test(hostname);
}

async function fetchDoubaoAsset(rawUrl, limit, image) {
  const url = new URL(rawUrl);
  if (url.protocol !== 'https:' || !isDoubaoMediaHost(url.hostname) || url.username || url.password || url.port) {
    throw Error('豆包附件地址不受支持。');
  }
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > STASH_ATTACHMENT_LIMIT) throw Error('附件超过暂存容量。');
  const response = await fetch(url,{signal:AbortSignal.timeout(5000), credentials:'omit', redirect:'error'});
  return readStashResponse(response,limit,image === true);
}

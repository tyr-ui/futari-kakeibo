// Same-origin OCR, adapted from MealLife receiptImageOcr.ts. No image upload.
export const maxOcrBytes = 12 * 1024 * 1024
export function checkReceiptImage(file) {
  if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw Error('JPEG・PNG・WebP画像を選んでください。HEICはテキスト認識表示をご利用ください。')
  if (file.size <= 0 || file.size > maxOcrBytes) throw Error('画像は12MB以下にしてください。')
}

function bounded(promise, signal, ms) {
  return new Promise((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); signal.removeEventListener('abort', cancel) }
    const cancel = () => { cleanup(); reject(Error('読み取りを中止しました。')) }
    const timer = setTimeout(() => { cleanup(); reject(Error('読み取りが時間内に完了しませんでした。')) }, ms)
    signal.addEventListener('abort', cancel, { once: true })
    if (signal.aborted) cancel()
    promise.then(value => { cleanup(); resolve(value) }, error => { cleanup(); reject(error) })
  })
}

let loader
function loadApi(base) {
  if (!loader) loader = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const timeout = setTimeout(() => fail(), 20000)
    function fail() { clearTimeout(timeout); script.remove(); reject(Error('OCRエンジンを読み込めません。通信を確認してください。')) }
    script.src = new URL('tesseract.min.js', base).href
    script.onload = () => {
      clearTimeout(timeout)
      const api = window.Tesseract
      if (!api) fail()
      else resolve(api)
    }
    script.onerror = fail
    document.head.append(script)
  }).catch(error => { loader = undefined; throw error })
  return loader
}

export async function recognizeReceiptImage(file, signal) {
  checkReceiptImage(file)
  const base = new URL('/ocr/', window.location.origin)
  if (base.origin !== window.location.origin) throw Error('同一配信元のOCR資材だけを使用します。')
  const api = await bounded(loadApi(base), signal, 25000)
  let worker
  let accepting = true
  const initialization = api.createWorker('jpn', 1, {
    workerPath: new URL('worker.min.js', base).href,
    corePath: new URL('core/', base).href,
    langPath: new URL('lang', base).href,
    workerBlobURL: false, cacheMethod: 'none', gzip: true,
  })
  void initialization.then(w => { if (!accepting) void w.terminate().catch(() => undefined) }, () => undefined)
  try {
    worker = await bounded(initialization, signal, 60000)
    if (signal.aborted) throw Error('読み取りを中止しました。')
    const result = await bounded(worker.recognize(file), signal, 90000)
    const text = result.data.text.trim()
    if (!text) throw Error('文字が認識できませんでした。')
    if (text.length > 20000) throw Error('認識結果が長すぎます。画像を分けてください。')
    return text
  } finally {
    accepting = false
    if (worker) void worker.terminate().catch(() => undefined)
  }
}

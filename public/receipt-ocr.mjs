// Same-origin OCR, adapted from MealLife receiptImageOcr.ts. No image upload.
import {receiptText} from './core.mjs';
import {receiptItems} from './receipt-items.mjs';

export function hasReceiptMoney(text){
  if(receiptText(text).amount!==null)return true;
  try{return receiptItems(text).length>0}catch{return false}
}
export const maxOcrBytes = 12 * 1024 * 1024
export const receiptImageAccept = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'
const supportedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const imageFormatError = () => Error('JPEG・PNG・WebP画像を選んでください。HEICはテキスト認識表示をご利用ください。')
export function checkReceiptImage(file) {
  if (!file || (!supportedImageTypes.has(file.type) && file.type !== '' && file.type !== 'application/octet-stream')) throw imageFormatError()
  if (file.size <= 0 || file.size > maxOcrBytes) throw Error('画像は12MB以下にしてください。')
}
export function receiptImageType(header) {
  const matches = (bytes, start=0) => bytes.every((byte, i) => header[start+i] === byte)
  if (matches([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])) return 'image/png'
  if (matches([0xff,0xd8,0xff])) return 'image/jpeg'
  if (matches([0x52,0x49,0x46,0x46]) && matches([0x57,0x45,0x42,0x50],8)) return 'image/webp'
  return ''
}
async function imageWithKnownType(file,signal) {
  checkReceiptImage(file)
  const header = new Uint8Array(await bounded(file.slice(0,12).arrayBuffer(),signal,5000))
  const type = receiptImageType(header)
  if (!type) throw imageFormatError()
  // The iPhone Files picker may leave the type unset. Only infer it from the
  // supported file signatures, never from an arbitrary filename or suffix.
  return file.type === type ? file : file.slice(0,file.size,type)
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
  const image=await imageWithKnownType(file,signal)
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
    const result = await bounded(worker.recognize(image), signal, 90000)
    let text = result.data.text.trim()
    // A sparse layout can recover receipts with widely separated text.
    // Only retry if neither a total nor a product amount was found.
    // Keep the first text unless a useful alternate also preserves its recognized date.
    if (text.length<=20000 && !hasReceiptMoney(text) && typeof worker.setParameters === 'function') {
      try {
        await bounded(worker.setParameters({tessedit_pageseg_mode:'11'}), signal, 5000)
        const retry = await bounded(worker.recognize(image), signal, 35000)
        const alternate=retry.data.text.trim(),date=receiptText(text).date;
        if(alternate.length<=20000&&alternate&&(!text||(hasReceiptMoney(alternate)&&(!date||receiptText(alternate).date===date))))text=alternate
      } catch (error) {
        if (signal.aborted) throw error
      }
    }
    if (signal.aborted) throw Error('読み取りを中止しました。')
    if (!text) throw Error('文字が認識できませんでした。')
    if (text.length > 20000) throw Error('認識結果が長すぎます。画像を分けてください。')
    return text
  } finally {
    accepting = false
    if (worker) void worker.terminate().catch(() => undefined)
  }
}

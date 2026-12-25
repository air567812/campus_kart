import React, { useRef, useState } from 'react';
import {
  Camera,
  Upload,
  Sparkles,
  Trash2,
  Plus,
  CheckCircle2,
  Loader2,
  FileText,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { Button, Card, Modal } from './ui';
import { apiRequest } from '../lib/api';
import { useCampusKart } from '../lib/store';
import type { Vendor } from '../lib/types';

export interface ScannedMenuItem {
  name: string;
  category: string;
  description: string;
  price: number;
  facultyPrice?: number;
  isVeg: boolean;
  prepTimeMins: number;
}

// Resize large phone camera photos so they stay well under backend limits & improve OCR clarity
async function prepareMenuImage(file: File): Promise<{ uploadDataUrl: string; ocrDataUrl: string; mimeType: string; kb: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('The selected file is not a valid image. Use JPG, PNG, or WebP.'));
      img.onload = () => {
        const maxDim = 1600;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));

        // 1. Clean resized JPEG for upload / Gemini Vision
        const c1 = document.createElement('canvas');
        c1.width = w;
        c1.height = h;
        const ctx1 = c1.getContext('2d');
        if (!ctx1) return reject(new Error('Image processing is not supported in this browser.'));
        ctx1.fillStyle = '#FFFFFF';
        ctx1.fillRect(0, 0, w, h);
        ctx1.drawImage(img, 0, 0, w, h);
        const uploadDataUrl = c1.toDataURL('image/jpeg', 0.82);

        // 2. High-contrast grayscale version for better Tesseract OCR accuracy
        const c2 = document.createElement('canvas');
        c2.width = w;
        c2.height = h;
        const ctx2 = c2.getContext('2d');
        let ocrDataUrl = uploadDataUrl;
        if (ctx2) {
          ctx2.drawImage(c1, 0, 0);
          try {
            const imgData = ctx2.getImageData(0, 0, w, h);
            const d = imgData.data;
            for (let i = 0; i < d.length; i += 4) {
              const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
              const boosted = Math.max(0, Math.min(255, (gray - 128) * 1.45 + 128));
              d[i] = boosted;
              d[i + 1] = boosted;
              d[i + 2] = boosted;
            }
            ctx2.putImageData(imgData, 0, 0);
            ocrDataUrl = c2.toDataURL('image/png');
          } catch {
            ocrDataUrl = uploadDataUrl;
          }
        }

        const kb = Math.round((uploadDataUrl.length * 0.75) / 1024);
        resolve({ uploadDataUrl, ocrDataUrl, mimeType: 'image/jpeg', kb });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function MenuImageScanner({
  open,
  onClose,
  vendor,
  onPublished,
}: {
  open: boolean;
  onClose: () => void;
  vendor: Vendor;
  onPublished: () => Promise<void>;
}) {
  const { toast } = useCampusKart();
  const uploadRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);

  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [ocrDataUrl, setOcrDataUrl] = useState<string>('');
  const [imageKb, setImageKb] = useState<number>(0);
  const [mimeType, setMimeType] = useState('image/jpeg');
  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState('');
  const [scanError, setScanError] = useState('');
  const [scanWarning, setScanWarning] = useState('');
  const [ocrText, setOcrText] = useState('');
  const [showRawText, setShowRawText] = useState(false);
  const [items, setItems] = useState<ScannedMenuItem[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [engineLabel, setEngineLabel] = useState('');

  const handleFilePick = async (file?: File) => {
    if (!file) return;
    setScanError('');
    setScanWarning('');
    if (!file.type.startsWith('image/')) {
      setScanError('Please pick a valid image file (JPG, PNG, or WebP).');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setScanError('Selected file is larger than 20 MB. Please choose a smaller photo.');
      return;
    }
    try {
      const prepared = await prepareMenuImage(file);
      setImageDataUrl(prepared.uploadDataUrl);
      setOcrDataUrl(prepared.ocrDataUrl);
      setMimeType(prepared.mimeType);
      setImageKb(prepared.kb);
      setItems([]);
      setOcrText('');
      setEngineLabel('');
    } catch (err: any) {
      setScanError(err?.message || 'Could not process the image.');
    }
  };

  const runScan = async () => {
    if (!imageDataUrl && !ocrText.trim()) {
      setScanError('Upload a menu photo, take a camera photo, or paste menu text first.');
      return;
    }
    setScanning(true);
    setScanError('');
    setScanWarning('');
    try {
      let extractedText = ocrText.trim();
      let ocrClientFailed = '';

      // Run in-browser OCR via tesseract.js when an image is provided
      if (imageDataUrl && !extractedText) {
        try {
          setScanStatus('Loading OCR scanner...');
          const { createWorker } = await import('tesseract.js');
          const worker = await createWorker('eng', 1, {
            logger: (m: any) => {
              if (m.status === 'recognizing text') {
                setScanStatus(`Reading menu text... ${Math.round((m.progress || 0) * 100)}%`);
              }
            },
          });
          const result = await worker.recognize(ocrDataUrl || imageDataUrl);
          extractedText = (result?.data?.text || '').trim();
          await worker.terminate();
          setOcrText(extractedText);
        } catch (ocrErr: any) {
          ocrClientFailed = ocrErr?.message || 'Browser OCR could not load.';
        }
      }

      setScanStatus('Extracting menu names, prices & veg labels...');
      const res = await apiRequest<{
        engine: string;
        geminiConfigured?: boolean;
        warning?: string;
        items: ScannedMenuItem[];
      }>('/api/vendor/menu-from-image', {
        method: 'POST',
        body: JSON.stringify({
          vendorId: vendor.id,
          imageBase64: imageDataUrl,
          mimeType,
          ocrText: extractedText,
        }),
      });

      setEngineLabel(res.engine === 'gemini-vision' ? 'AI Vision' : 'Built-in OCR');
      if (res.warning) setScanWarning(res.warning);

      if (res.items && res.items.length > 0) {
        setItems(res.items);
        toast(`Found ${res.items.length} menu item(s)!`, 'success', 'Review names, prices & Veg/Non-Veg labels before saving.');
      } else {
        setShowRawText(true);
        if (ocrClientFailed && !res.geminiConfigured) {
          setScanError(`Could not run OCR in this browser (${ocrClientFailed}). Paste your menu lines below or ask Admin to configure GEMINI_API_KEY on the backend.`);
        } else {
          setScanError('No prices could be detected automatically. Check/edit the extracted text below (e.g. "Paneer Tikka - 160") and tap Extract, or add rows manually.');
        }
      }
    } catch (err: any) {
      setScanError(err?.message || 'Menu scan failed. Try a clearer photo or paste menu lines below.');
      setShowRawText(true);
      toast('Menu scan failed', 'error', err?.message);
    } finally {
      setScanning(false);
      setScanStatus('');
    }
  };

  const reparseText = async () => {
    if (!ocrText.trim()) return;
    setScanning(true);
    setScanError('');
    try {
      const res = await apiRequest<{ items: ScannedMenuItem[]; engine: string; warning?: string }>('/api/vendor/menu-from-image', {
        method: 'POST',
        body: JSON.stringify({ vendorId: vendor.id, ocrText }),
      });
      setItems(res.items || []);
      setEngineLabel('Built-in OCR');
      if (res.warning) setScanWarning(res.warning);
      if (!res.items?.length) {
        setScanError('Still no items matched. Put one item per line with a price, e.g. "Veg Momos - 90".');
      } else {
        toast(`Parsed ${res.items.length} items from text`, 'success');
      }
    } catch (err: any) {
      setScanError(err?.message || 'Could not parse text.');
    } finally {
      setScanning(false);
    }
  };

  const updateItem = (idx: number, patch: Partial<ScannedMenuItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const addBlankRow = () => {
    setItems((prev) => [
      ...prev,
      { name: '', category: 'Specials', description: '', price: 99, facultyPrice: 90, isVeg: true, prepTimeMins: 15 },
    ]);
  };

  const publishAll = async () => {
    const valid = items.filter((i) => i.name.trim().length > 0 && Number(i.price) > 0);
    if (valid.length === 0) {
      setScanError('Add at least one item with a name and a positive price before saving.');
      return;
    }
    setPublishing(true);
    setScanError('');
    try {
      const res = await apiRequest<{ count: number }>('/api/vendor/products/bulk', {
        method: 'POST',
        body: JSON.stringify({ vendorId: vendor.id, items: valid }),
      });
      toast(`Published ${res.count} menu items!`, 'success', 'Now live & orderable in the Customer App.');
      setItems([]);
      setImageDataUrl('');
      setOcrDataUrl('');
      setOcrText('');
      setImageKb(0);
      await onPublished();
      onClose();
    } catch (err: any) {
      setScanError(err?.message || 'Could not save menu items.');
      toast('Could not publish menu', 'error', err?.message);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Menu by Image"
      subtitle={`Upload or take a photo of ${vendor.name}'s menu — review names, prices & Veg/Non-Veg labels, then save.`}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Two separate inputs: gallery file upload + direct camera capture */}
        <input
          ref={uploadRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            handleFilePick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            handleFilePick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        {/* Preview area */}
        <div
          onClick={() => uploadRef.current?.click()}
          className="rounded-2xl border-2 border-dashed border-indigo-300 dark:border-indigo-700 bg-indigo-50/50 dark:bg-indigo-500/10 p-5 text-center cursor-pointer hover:bg-indigo-50 transition"
        >
          {imageDataUrl ? (
            <div className="space-y-2">
              <img src={imageDataUrl} alt="Uploaded menu preview" className="max-h-56 mx-auto rounded-xl object-contain shadow" />
              <div className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                Optimized for scanning ({imageKb} KB) · Tap to replace
              </div>
            </div>
          ) : (
            <div className="space-y-2 py-2">
              <div className="h-12 w-12 rounded-2xl bg-indigo-600 text-white mx-auto flex items-center justify-center shadow-lg">
                <Camera className="h-6 w-6" />
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">Upload or Take a Menu Photo</div>
              <div className="text-[11px] text-slate-500">Large phone photos are automatically resized &amp; sharpened before scanning.</div>
            </div>
          )}
        </div>

        {/* Distinct Upload / Camera / Text buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <Button variant="outline" size="sm" onClick={() => uploadRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" /> Upload Photo
          </Button>
          <Button variant="outline" size="sm" onClick={() => cameraRef.current?.click()}>
            <Camera className="h-3.5 w-3.5" /> Take Photo
          </Button>
          <Button variant="ghost" size="sm" className="col-span-2 sm:col-span-1" onClick={() => setShowRawText((v) => !v)}>
            <FileText className="h-3.5 w-3.5" /> {showRawText ? 'Hide Text' : 'Paste Text'}
          </Button>
        </div>

        <Button
          variant="indigo"
          size="lg"
          className="w-full"
          onClick={runScan}
          disabled={scanning || (!imageDataUrl && !ocrText.trim())}
        >
          {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {scanning ? scanStatus || 'Scanning...' : 'Scan Image & Extract Menu'}
        </Button>

        {/* Clear Error / Warning Display */}
        {scanError && (
          <div role="alert" className="rounded-xl border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{scanError}</span>
            </div>
            {(imageDataUrl || ocrText.trim()) && (
              <Button size="sm" variant="outline" onClick={runScan} disabled={scanning}>
                <RefreshCw className="h-3 w-3" /> Retry
              </Button>
            )}
          </div>
        )}

        {scanWarning && !scanError && (
          <div className="rounded-xl border border-amber-300/70 dark:border-amber-600/40 bg-amber-50 dark:bg-amber-950/40 p-2.5 text-[11px] text-amber-900 dark:text-amber-200">
            {scanWarning}
          </div>
        )}

        {/* Raw OCR / Manual Paste Editor */}
        {showRawText && (
          <Card className="p-3 space-y-2 bg-slate-50 dark:bg-slate-800/60">
            <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
              Menu text (one item + price per line, e.g. <span className="font-mono">Paneer Tikka - 160</span>)
            </div>
            <textarea
              rows={5}
              value={ocrText}
              onChange={(e) => setOcrText(e.target.value)}
              placeholder={'STARTERS\nVeg Momos - 90\nChicken Momos (NV) - 130\nBEVERAGES\nCold Coffee - 85\nMasala Chai - 25'}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-xs font-mono"
            />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={reparseText} disabled={scanning}>
                Extract Items from Text
              </Button>
              <Button size="sm" variant="outline" onClick={addBlankRow}>
                <Plus className="h-3.5 w-3.5" /> Add Manual Row
              </Button>
            </div>
          </Card>
        )}

        {/* Editable Extracted Items List */}
        {items.length > 0 && (
          <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                {items.length} Item(s) Ready {engineLabel && <span className="rounded-full bg-indigo-500/10 text-indigo-600 px-2 py-0.5 text-[10px]">{engineLabel}</span>}
              </div>
              <Button size="sm" variant="ghost" onClick={addBlankRow}>
                <Plus className="h-3.5 w-3.5" /> Add Row
              </Button>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-1.5 items-center rounded-xl border border-slate-200 dark:border-slate-800 p-2 bg-white dark:bg-slate-900">
                  <input
                    value={item.name}
                    onChange={(e) => updateItem(idx, { name: e.target.value })}
                    placeholder="Dish / Item name"
                    className="col-span-5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1.5 text-xs font-semibold"
                  />
                  <input
                    value={item.category}
                    onChange={(e) => updateItem(idx, { category: e.target.value })}
                    placeholder="Category"
                    className="col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    value={item.price}
                    onChange={(e) => updateItem(idx, { price: Number(e.target.value) })}
                    className="col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1.5 text-xs font-bold"
                    aria-label="Item price"
                  />
                  <button
                    type="button"
                    onClick={() => updateItem(idx, { isVeg: !item.isVeg })}
                    className={`col-span-2 h-7 rounded-lg text-[10px] font-extrabold cursor-pointer ${
                      item.isVeg ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    }`}
                    title="Toggle Veg / Non-Veg"
                  >
                    {item.isVeg ? 'VEG' : 'NON-VEG'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 text-slate-400 hover:text-rose-500 flex justify-center cursor-pointer"
                    aria-label="Remove item"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <Button variant="emerald" size="lg" className="w-full" onClick={publishAll} disabled={publishing}>
              {publishing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {publishing ? 'Saving to Customer Menu...' : `Save ${items.length} Items to Menu`}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

import React, { useRef, useState } from 'react';
import {
  Camera,
  Image as ImageIcon,
  Sparkles,
  Trash2,
  Plus,
  CheckCircle2,
  Loader2,
  FileText,
  AlertCircle,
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

const MAX_DIMENSION = 1600;
const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

/**
 * Resize & compress large phone photos so they never hit HTTP 413 payload limits,
 * and produce a contrast-boosted grayscale copy for sharper OCR text recognition.
 */
function prepareMenuImage(file: File): Promise<{ previewDataUrl: string; ocrDataUrl: string; mimeType: string; sizeKB: number }> {
  return new Promise((resolve, reject) => {
    if (!ALLOWED_TYPES.includes(file.type.toLowerCase())) {
      reject(new Error('Unsupported format. Please select a JPG, PNG, or WebP menu photo.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Image appears corrupted. Please choose another photo.'));
      img.onload = () => {
        const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas image processor unavailable in this browser.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const previewDataUrl = canvas.toDataURL('image/jpeg', 0.82);

        // Contrast-boosted grayscale pass for sharper Tesseract OCR
        const imageData = ctx.getImageData(0, 0, w, h);
        const d = imageData.data;
        for (let i = 0; i < d.length; i += 4) {
          const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          const boosted = Math.max(0, Math.min(255, (gray - 128) * 1.45 + 132));
          d[i] = boosted;
          d[i + 1] = boosted;
          d[i + 2] = boosted;
        }
        ctx.putImageData(imageData, 0, 0);
        const ocrDataUrl = canvas.toDataURL('image/png');

        const base64Bytes = Math.floor((previewDataUrl.split(',')[1]?.length || 0) * 0.75);
        resolve({
          previewDataUrl,
          ocrDataUrl,
          mimeType: 'image/jpeg',
          sizeKB: Math.round(base64Bytes / 1024),
        });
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
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [ocrImageUrl, setOcrImageUrl] = useState<string>('');
  const [mimeType, setMimeType] = useState('image/jpeg');
  const [imageSizeKB, setImageSizeKB] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState('');
  const [scanError, setScanError] = useState('');
  const [ocrText, setOcrText] = useState('');
  const [showRawText, setShowRawText] = useState(false);
  const [items, setItems] = useState<ScannedMenuItem[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [engineLabel, setEngineLabel] = useState('');

  const handleFilePick = async (file?: File) => {
    if (!file) return;
    setScanError('');
    try {
      const prepared = await prepareMenuImage(file);
      setMimeType(prepared.mimeType);
      setImageDataUrl(prepared.previewDataUrl);
      setOcrImageUrl(prepared.ocrDataUrl);
      setImageSizeKB(prepared.sizeKB);
      setItems([]);
      setOcrText('');
      setEngineLabel('');
    } catch (err: any) {
      setScanError(err?.message || 'Could not process image.');
      toast('Image upload failed', 'error', err?.message);
    }
  };

  const runScan = async () => {
    if (!imageDataUrl && !ocrText.trim()) {
      toast('Capture or choose a menu photo first', 'info');
      return;
    }
    setScanning(true);
    setScanError('');
    try {
      let extractedText = ocrText.trim();

      if (imageDataUrl) {
        setScanStatus('Running OCR text extraction...');
        try {
          const { createWorker } = await import('tesseract.js');
          const worker = await createWorker('eng', 1, {
            logger: (m: any) => {
              if (m.status === 'recognizing text') {
                setScanStatus(`Reading menu text... ${Math.round((m.progress || 0) * 100)}%`);
              }
            },
          });
          const result = await worker.recognize(ocrImageUrl || imageDataUrl);
          extractedText = (result?.data?.text || '').trim();
          await worker.terminate();
          setOcrText(extractedText);
        } catch (ocrErr: any) {
          console.warn('Browser OCR error:', ocrErr?.message);
          // Still continue to backend in case Gemini Vision API key is configured!
        }
      }

      setScanStatus('Extracting structured items & prices...');
      const res = await apiRequest<{
        engine: string;
        geminiConfigured?: boolean;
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

      setEngineLabel(res.engine === 'gemini-vision' ? 'Gemini Vision AI' : 'Smart OCR');
      if (res.items && res.items.length > 0) {
        setItems(res.items);
        toast(
          `Extracted ${res.items.length} item(s) for review`,
          'success',
          'Check every name, price, and Veg/Non-Veg label before publishing.'
        );
      } else {
        setShowRawText(true);
        const hint = res.geminiConfigured
          ? 'No clear item + price lines were detected. Try a brighter, closer photo or edit the text below.'
          : 'OCR could not detect prices automatically (Gemini Vision key not configured on server). Edit the scanned text below or add rows manually.';
        setScanError(hint);
        toast('Review required', 'info', 'Edit the text or add rows manually below.');
      }
    } catch (err: any) {
      const msg = err?.message || 'Could not extract menu items. Try a clearer photo or paste menu lines.';
      setScanError(msg);
      toast('Menu scan failed', 'error', msg);
      setShowRawText(true);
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
      const res = await apiRequest<{ items: ScannedMenuItem[]; engine: string }>('/api/vendor/menu-from-image', {
        method: 'POST',
        body: JSON.stringify({ vendorId: vendor.id, ocrText }),
      });
      setItems(res.items || []);
      setEngineLabel('Smart OCR');
      toast(`Parsed ${res.items?.length || 0} items from text`, res.items?.length ? 'success' : 'info');
    } catch (err: any) {
      setScanError(err?.message || 'Parse failed');
      toast('Parse failed', 'error', err?.message);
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
      toast('Add at least one valid item with name and price', 'error');
      return;
    }
    setPublishing(true);
    try {
      const res = await apiRequest<{ count: number }>('/api/vendor/products/bulk', {
        method: 'POST',
        body: JSON.stringify({ vendorId: vendor.id, items: valid }),
      });
      toast(`Saved ${res.count} verified menu item(s)!`, 'success', 'Now live in the Customer App.');
      setItems([]);
      setImageDataUrl('');
      setOcrImageUrl('');
      setOcrText('');
      setScanError('');
      await onPublished();
      onClose();
    } catch (err: any) {
      toast('Could not save menu', 'error', err?.message);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Menu by Image"
      subtitle={`Capture or upload a menu photo for ${vendor.name}. Extracted items are never saved automatically — review and confirm first.`}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Separate Camera & Gallery Inputs so Android WebView supports BOTH cleanly */}
        <input
          ref={cameraRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            handleFilePick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            handleFilePick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        {/* Preview Dropzone */}
        <div className="rounded-2xl border-2 border-dashed border-indigo-300 dark:border-indigo-700 bg-indigo-50/40 dark:bg-indigo-500/10 p-5 text-center">
          {imageDataUrl ? (
            <div className="space-y-2">
              <img src={imageDataUrl} alt="Menu preview" className="max-h-56 mx-auto rounded-xl object-contain shadow" />
              <div className="text-[11px] text-slate-600 dark:text-slate-300">
                Optimized for upload ({imageSizeKB} KB JPEG)
              </div>
            </div>
          ) : (
            <div className="space-y-2 py-2">
              <div className="h-12 w-12 rounded-2xl bg-indigo-600 text-white mx-auto flex items-center justify-center shadow">
                <Camera className="h-6 w-6" />
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">Choose how to add your menu photo</div>
              <div className="text-[11px] text-slate-500">Large camera photos are automatically resized for fast, reliable upload.</div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => cameraRef.current?.click()}>
              <Camera className="h-3.5 w-3.5" /> Take Photo
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => galleryRef.current?.click()}>
              <ImageIcon className="h-3.5 w-3.5" /> Choose from Gallery
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowRawText((v) => !v)}>
              <FileText className="h-3.5 w-3.5" /> {showRawText ? 'Hide Text' : 'Edit / Paste Text'}
            </Button>
          </div>
        </div>

        <Button
          variant="indigo"
          className="w-full"
          size="lg"
          onClick={runScan}
          disabled={scanning || (!imageDataUrl && !ocrText.trim())}
        >
          {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {scanning ? scanStatus || 'Extracting...' : 'Extract Menu Items for Review'}
        </Button>

        {scanError && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-300/80 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{scanError}</span>
          </div>
        )}

        {showRawText && (
          <Card className="p-3 space-y-2 bg-slate-50 dark:bg-slate-800/60">
            <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
              Raw OCR / Manual menu text (one item + price per line, e.g. <span className="font-mono">Paneer Tikka - 160</span>)
            </div>
            <textarea
              rows={5}
              value={ocrText}
              onChange={(e) => setOcrText(e.target.value)}
              placeholder={'STARTERS\nVeg Momos - 90\nChicken Tikka - 180\nBEVERAGES\nCold Coffee - 85'}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-xs font-mono"
            />
            <Button size="sm" variant="secondary" onClick={reparseText} disabled={scanning}>
              Extract Items from Text
            </Button>
          </Card>
        )}

        {/* Vendor Review & Edit Table — NEVER auto-saved */}
        {items.length > 0 && (
          <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                Review {items.length} Extracted Item(s)
                {engineLabel && (
                  <span className="rounded-full bg-indigo-500/10 text-indigo-600 px-2 py-0.5 text-[10px] font-semibold">
                    {engineLabel}
                  </span>
                )}
              </div>
              <Button size="sm" variant="ghost" onClick={addBlankRow}>
                <Plus className="h-3.5 w-3.5" /> Add Row
              </Button>
            </div>
            <p className="text-[11px] text-slate-500">
              Verify every name, INR price, and <strong>V (Veg) / NV (Non-Veg)</strong> tag before saving to your menu.
            </p>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center rounded-xl border border-slate-200 dark:border-slate-800 p-2 bg-white dark:bg-slate-900">
                  <input
                    value={item.name}
                    onChange={(e) => updateItem(idx, { name: e.target.value })}
                    placeholder="Dish name"
                    className="col-span-5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1.5 text-xs font-semibold"
                  />
                  <input
                    value={item.category}
                    onChange={(e) => updateItem(idx, { category: e.target.value })}
                    placeholder="Category"
                    className="col-span-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    value={item.price}
                    onChange={(e) => updateItem(idx, { price: Number(e.target.value) })}
                    className="col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1.5 text-xs font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => updateItem(idx, { isVeg: !item.isVeg })}
                    className={`col-span-1 h-7 rounded-lg text-[10px] font-bold cursor-pointer ${
                      item.isVeg ? 'bg-emerald-500/15 text-emerald-700' : 'bg-rose-500/15 text-rose-700'
                    }`}
                    title="Toggle Veg / Non-Veg"
                  >
                    {item.isVeg ? 'V' : 'NV'}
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
              {publishing ? 'Saving to Menu...' : `Confirm & Save ${items.length} Item(s)`}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

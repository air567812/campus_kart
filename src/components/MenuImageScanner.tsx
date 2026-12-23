import React, { useRef, useState } from 'react';
import { Camera, Upload, Sparkles, Trash2, Plus, CheckCircle2, Loader2, FileText } from 'lucide-react';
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
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [mimeType, setMimeType] = useState('image/jpeg');
  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState('');
  const [ocrText, setOcrText] = useState('');
  const [showRawText, setShowRawText] = useState(false);
  const [items, setItems] = useState<ScannedMenuItem[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [engineLabel, setEngineLabel] = useState('');

  const handleFilePick = (file?: File) => {
    if (!file) return;
    setMimeType(file.type || 'image/jpeg');
    const reader = new FileReader();
    reader.onload = () => {
      setImageDataUrl(String(reader.result || ''));
      setItems([]);
      setOcrText('');
      setEngineLabel('');
    };
    reader.readAsDataURL(file);
  };

  const runScan = async () => {
    if (!imageDataUrl && !ocrText.trim()) {
      toast('Upload a menu photo or paste menu text first', 'info');
      return;
    }
    setScanning(true);
    try {
      let extractedText = ocrText.trim();

      // Run real in-browser OCR via tesseract.js when an image is provided
      if (imageDataUrl) {
        setScanStatus('Loading OCR engine...');
        const { createWorker } = await import('tesseract.js');
        const worker = await createWorker('eng', 1, {
          logger: (m: any) => {
            if (m.status === 'recognizing text') {
              setScanStatus(`Reading menu text... ${Math.round((m.progress || 0) * 100)}%`);
            }
          },
        });
        const result = await worker.recognize(imageDataUrl);
        extractedText = (result?.data?.text || '').trim();
        await worker.terminate();
        setOcrText(extractedText);
      }

      setScanStatus('Building structured menu items...');
      const res = await apiRequest<{
        engine: string;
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

      setEngineLabel(res.engine === 'gemini-vision' ? 'AI Vision' : 'Smart OCR');
      if (res.items && res.items.length > 0) {
        setItems(res.items);
        toast(`Found ${res.items.length} menu item(s)!`, 'success', 'Review prices below, then click Publish.');
      } else {
        setShowRawText(true);
        toast('Could not detect prices automatically', 'info', 'Edit the scanned text or add rows manually below.');
      }
    } catch (err: any) {
      toast('Menu scan failed', 'error', err?.message || 'Try a clearer photo or paste menu lines.');
      setShowRawText(true);
    } finally {
      setScanning(false);
      setScanStatus('');
    }
  };

  const reparseText = async () => {
    if (!ocrText.trim()) return;
    setScanning(true);
    try {
      const res = await apiRequest<{ items: ScannedMenuItem[]; engine: string }>('/api/vendor/menu-from-image', {
        method: 'POST',
        body: JSON.stringify({ vendorId: vendor.id, ocrText }),
      });
      setItems(res.items || []);
      setEngineLabel('Smart OCR');
      toast(`Parsed ${res.items?.length || 0} items from text`, res.items?.length ? 'success' : 'info');
    } catch (err: any) {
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
      toast('Add at least one item with a name and price', 'error');
      return;
    }
    setPublishing(true);
    try {
      const res = await apiRequest<{ count: number }>('/api/vendor/products/bulk', {
        method: 'POST',
        body: JSON.stringify({ vendorId: vendor.id, items: valid }),
      });
      toast(`Published ${res.count} menu items!`, 'success', 'Now live & orderable in the Customer App.');
      setItems([]);
      setImageDataUrl('');
      setOcrText('');
      await onPublished();
      onClose();
    } catch (err: any) {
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
      subtitle={`Upload a photo of your menu board or price list for ${vendor.name} — we convert it into orderable items automatically`}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Upload / Camera Dropzone */}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => handleFilePick(e.target.files?.[0])}
        />

        <div
          onClick={() => fileRef.current?.click()}
          className="rounded-2xl border-2 border-dashed border-indigo-300 dark:border-indigo-700 bg-indigo-50/50 dark:bg-indigo-500/10 p-5 text-center cursor-pointer hover:bg-indigo-50 transition"
        >
          {imageDataUrl ? (
            <div className="space-y-2">
              <img src={imageDataUrl} alt="Uploaded menu preview" className="max-h-56 mx-auto rounded-xl object-contain shadow" />
              <div className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">Tap to choose a different photo</div>
            </div>
          ) : (
            <div className="space-y-2 py-2">
              <div className="h-12 w-12 rounded-2xl bg-indigo-600 text-white mx-auto flex items-center justify-center shadow-lg">
                <Camera className="h-6 w-6" />
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">Take Photo or Upload Menu Image</div>
              <div className="text-[11px] text-slate-500">JPG, PNG, or WebP of printed menus, flyers, or price lists</div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="indigo" className="flex-1" onClick={runScan} disabled={scanning || (!imageDataUrl && !ocrText.trim())}>
            {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {scanning ? scanStatus || 'Scanning...' : 'Scan Image & Build Menu'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" /> Pick Image
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setShowRawText((v) => !v)}>
            <FileText className="h-3.5 w-3.5" /> {showRawText ? 'Hide Text' : 'Paste Text'}
          </Button>
        </div>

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
              placeholder={'STARTERS\nVeg Momos - 90\nCrispy Fries - 70\nBEVERAGES\nCold Coffee - 85\nMasala Chai - 25'}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-xs font-mono"
            />
            <Button size="sm" variant="secondary" onClick={reparseText} disabled={scanning}>
              Extract Items from Text
            </Button>
          </Card>
        )}

        {/* Editable Extracted Items List */}
        {items.length > 0 && (
          <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="flex items-center justify-between">
              <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                {items.length} Menu Item(s) Ready {engineLabel && <span className="rounded-full bg-indigo-500/10 text-indigo-600 px-2 py-0.5 text-[10px]">{engineLabel}</span>}
              </div>
              <Button size="sm" variant="ghost" onClick={addBlankRow}>
                <Plus className="h-3.5 w-3.5" /> Add Row
              </Button>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center rounded-xl border border-slate-200 dark:border-slate-800 p-2 bg-white dark:bg-slate-900">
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
                    onClick={() => updateItem(idx, { isVeg: !item.isVeg })}
                    className={`col-span-1 h-7 rounded-lg text-[10px] font-bold cursor-pointer ${
                      item.isVeg ? 'bg-emerald-500/15 text-emerald-700' : 'bg-rose-500/15 text-rose-700'
                    }`}
                    title="Toggle Veg / Non-Veg"
                  >
                    {item.isVeg ? 'V' : 'NV'}
                  </button>
                  <button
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
              {publishing ? 'Publishing to Customer App...' : `Publish ${items.length} Items to Customer Menu`}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

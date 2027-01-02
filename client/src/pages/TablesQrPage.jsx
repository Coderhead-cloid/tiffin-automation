import { useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Printer, Copy, Check, UtensilsCrossed } from 'lucide-react';

export default function TablesQrPage() {
  const [baseUrl, setBaseUrl] = useState(window.location.origin);
  const [tableCount, setTableCount] = useState(8);
  const [copiedTable, setCopiedTable] = useState(null);

  const cleanBase = baseUrl.replace(/\/+$/, '');
  const tables = Array.from(
    { length: Math.min(Math.max(Number(tableCount) || 1, 1), 50) },
    (_, i) => i + 1
  );

  const handleCopy = async (num, url) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedTable(num);
      setTimeout(() => setCopiedTable(null), 2000);
    } catch {
      // Clipboard ignored
    }
  };

  return (
    <div className="space-y-6">
      <div className="card space-y-4 p-5 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-stone-900">NFC &amp; QR Table Card Generator</h2>
            <p className="text-xs text-stone-500">
              Uses your portal URL automatically — print QR tents or copy URLs for NTAG215 NFC cards
            </p>
          </div>
          <button type="button" onClick={() => window.print()} className="btn-primary">
            <Printer className="h-4 w-4" />
            <span>Print Cards</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 border-t border-stone-100 pt-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-stone-600">
              Base Portal URL
            </label>
            <input
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-600">
              Number of Tables (1–50)
            </label>
            <input
              type="number"
              min="1"
              max="50"
              value={tableCount}
              onChange={(e) => setTableCount(e.target.value)}
              className="input-field"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {tables.map((num) => {
          const url = `${cleanBase}/table/${num}`;
          const isCopied = copiedTable === num;

          return (
            <div
              key={num}
              className="flex break-inside-avoid flex-col items-center rounded-2xl border-2 border-stone-200 bg-white p-6 text-center shadow-sm"
            >
              <div className="mb-2 flex items-center gap-2 text-brand-600">
                <UtensilsCrossed className="h-5 w-5" />
                <span className="text-base font-extrabold tracking-tight text-stone-900">
                  Tiffin Box
                </span>
              </div>

              <span className="mb-4 rounded-full bg-stone-900 px-4 py-1 text-sm font-extrabold text-white">
                Table #{num}
              </span>

              <div className="rounded-2xl border border-stone-200 bg-white p-3">
                <QRCodeCanvas value={url} size={156} level="M" />
              </div>

              <p className="mt-3 text-xs font-semibold text-stone-600">
                Tap NFC Card or Scan to Order
              </p>
              <p className="mt-1 max-w-full truncate text-[10px] text-stone-400">{url}</p>

              <button
                type="button"
                onClick={() => handleCopy(num, url)}
                className="btn-secondary mt-4 w-full py-2 text-xs print:hidden"
              >
                {isCopied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="text-emerald-700">NFC URL Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy NFC URL</span>
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

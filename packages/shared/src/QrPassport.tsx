'use client';
import { QRCodeSVG } from 'qrcode.react';

export function QrPassport({ data, size = 190, title = 'Trauma Passport', sub }: { data: Record<string, unknown>; size?: number; title?: string; sub?: string }) {
  const incident = (data as any)?.incident as string | undefined;
  return (
    <div className="flex flex-col items-center rounded-3xl border border-neutral-200 bg-white p-5 text-center shadow-card">
      <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-400">SafeDrive</div>
      <div className="mt-0.5 text-base font-extrabold tracking-tight text-neutral-900">{title}</div>
      <div className="mt-4 rounded-2xl border-2 border-dashed border-neutral-200 p-3">
        <QRCodeSVG value={JSON.stringify(data)} size={size} level="M" fgColor="#171717" />
      </div>
      <div className="mt-3 font-mono text-xs font-semibold text-neutral-700">{incident ?? sub ?? 'offline record'}</div>
      <div className="mt-1 text-[10px] text-neutral-400">Scan to verify &amp; admit</div>
    </div>
  );
}

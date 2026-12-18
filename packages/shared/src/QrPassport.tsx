'use client';
import { QRCodeSVG } from 'qrcode.react';

export function QrPassport({ data, size = 180 }: { data: Record<string, unknown>; size?: number }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl bg-white p-4">
      <QRCodeSVG value={JSON.stringify(data)} size={size} level="M" />
      <span className="text-xs font-semibold text-neutral-500">Trauma Passport</span>
    </div>
  );
}

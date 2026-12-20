'use client';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Btn, Modal, rpc } from '@setu/shared';
import { PhoneCall } from 'lucide-react';

/**
 * Demo mode is on by default outside production builds; the real tel:112 link is rendered only in production.
 * Set NEXT_PUBLIC_SETU_DEMO_CALL=0 to force the dialler, or =1 to keep the mock dialog in a production build.
 */
export const TEL112_DEMO = process.env.NEXT_PUBLIC_SETU_DEMO_CALL
  ? process.env.NEXT_PUBLIC_SETU_DEMO_CALL === '1'
  : process.env.NODE_ENV !== 'production';

export function Call112Button({ incidentId, className }: { incidentId?: string | null; className?: string }) {
  const [open, setOpen] = useState(false);
  const [logged, setLogged] = useState(false);

  if (!TEL112_DEMO) {
    return (
      <a href="tel:112" className={className}>
        <PhoneCall size={20} strokeWidth={2.2} />
        Call 112
      </a>
    );
  }

  const openMockCall = () => {
    setOpen(true);
    if (!logged) {
      setLogged(true);
      try {
        rpc.logNotification({
          incident_id: incidentId ?? null,
          recipient_type: '112',
          recipient: '112 Emergency Control',
          channel: 'call',
          status: 'mock',
        });
      } catch {
        /* non-fatal: the dialog still opens */
      }
    }
  };

  return (
    <>
      <button type="button" onClick={openMockCall} className={className}>
        <PhoneCall size={20} strokeWidth={2.2} />
        Call 112
      </button>
      {open && typeof document !== 'undefined' && createPortal(
        <Modal
          open={open}
          onClose={() => setOpen(false)}
          title="Call 112"
          size="sm"
          footer={<Btn variant="dark" className="w-full" onClick={() => setOpen(false)}>Close</Btn>}
        >
          <div className="flex flex-col items-center gap-3 py-2 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-50 text-red-600">
              <PhoneCall size={28} />
            </div>
            <div>
              <p className="text-sm font-bold text-neutral-900">112 Emergency Response</p>
              <p className="mt-1 text-xs text-neutral-500">Demo mode — no call is placed.</p>
            </div>
          </div>
        </Modal>,
        document.body,
      )}
    </>
  );
}

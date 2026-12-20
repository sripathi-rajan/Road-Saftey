'use client';
import { useEffect, useState } from 'react';
import { Btn, Chip, Field, Modal, toast, rpc } from '@setu/shared';
import { Info, Plus } from 'lucide-react';

export default function AddUnitModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [type, setType] = useState<'ALS' | 'BLS'>('ALS');
  const [driverName, setDriverName] = useState('');
  const [unitCode, setUnitCode] = useState('');

  useEffect(() => {
    if (open) {
      setType('ALS');
      setDriverName('');
      setUnitCode('');
    }
  }, [open]);

  const submit = () => {
    try {
      const u = rpc.addUnit({
        type,
        unit_code: unitCode.trim() || undefined,
        driver_name: driverName.trim() || undefined,
      });
      toast(`Unit ${u.unit_code} added`, 'success');
      onClose();
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add ambulance unit"
      footer={
        <div className="flex gap-2">
          <Btn variant="outline" className="flex-1" onClick={onClose}>Cancel</Btn>
          <Btn variant="dark" className="flex-1" icon={Plus} onClick={submit}>Add unit</Btn>
        </div>
      }
    >
      <div className="space-y-3">
        <div>
          <span className="text-xs font-semibold text-neutral-600">Unit type</span>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <Chip label="ALS · Advanced life support" active={type === 'ALS'} onClick={() => setType('ALS')} />
            <Chip label="BLS · Basic life support" active={type === 'BLS'} onClick={() => setType('BLS')} />
          </div>
        </div>
        <Field label="Driver name" value={driverName} onChange={setDriverName} placeholder="e.g. K. Rajesh" maxLength={60} />
        <Field
          label="Unit code (optional)"
          value={unitCode}
          onChange={setUnitCode}
          placeholder="Auto · e.g. AMB-106"
          hint="Leave blank to auto-assign the next AMB number."
          maxLength={20}
        />
        <p className="flex items-start gap-2 rounded-2xl bg-neutral-50 px-3 py-2.5 text-[11px] text-neutral-500">
          <Info size={14} className="mt-0.5 shrink-0 text-neutral-400" />
          New units join the fleet as available and appear on the live map near the city centre.
        </p>
      </div>
    </Modal>
  );
}

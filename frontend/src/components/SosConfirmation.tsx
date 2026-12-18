import React from 'react';
import { CheckCircle2, Radio } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import type { SosEventOut } from '../services/api';

/** Simplified unambiguous confirmation indicator after an SOS dispatch. */
export const SosConfirmation: React.FC<{ sos: SosEventOut; onCancel: () => void }> = ({
  sos,
  onCancel,
}) => {
  const { t } = useLanguage();
  const reached = sos.notified_contacts_count > 0 || sos.incident_logged !== false;

  return (
    <div
      role="alert"
      className="mt-4 p-4 rounded-xl border-2 border-safe bg-white text-left text-on-surface space-y-3"
    >
      <div className="flex items-center gap-2.5 rounded-lg bg-safe-container px-3.5 py-2.5 text-on-safe-container">
        <CheckCircle2 className="w-5 h-5 shrink-0 text-safe" aria-hidden="true" />
        <p className="font-extrabold text-sm">
          {reached
            ? 'SOS Dispatched Successfully — Emergency alert sent to Shore Command & emergency contacts.'
            : t.sosFailed}
        </p>
      </div>

      <p className="flex items-center gap-2 font-bold text-xs text-primary">
        <Radio className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>
          Incident ID: {sos.id.slice(0, 8)} · Logged {new Date(sos.triggered_at).toLocaleString()}
          {sos.nearest_harbour ? ` · Nearest harbour: ${sos.nearest_harbour}` : ''}
        </span>
      </p>

      {sos.lat == null && <p className="text-sm font-medium">{t.sosNoLocationSent}</p>}
      <p className="text-xs font-medium text-on-surface-variant">{sos.disclaimer}</p>
      <button
        type="button"
        onClick={onCancel}
        className="min-h-[44px] px-4 py-2 rounded-md bg-white text-primary font-label font-bold border border-outline-variant"
      >
        {t.sosCancelBtn}
      </button>
    </div>
  );
};

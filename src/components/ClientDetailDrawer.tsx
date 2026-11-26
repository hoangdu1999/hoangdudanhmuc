import React, { useEffect } from 'react';
import {
  ClientPortfolio,
  ClientSupportStatus,
  Recommendation,
} from '../domain/types';
import { ClientPortfolioInspector } from './ClientPortfolioInspector';

interface ClientDetailDrawerProps {
  client: ClientPortfolio | null;
  recByTicker: Map<string, Recommendation>;
  defaultHideOddLots: boolean;
  onClose: () => void;
  onEdit: (client: ClientPortfolio) => void;
  onDelete?: (clientId: string) => Promise<void>;
  onSelectRecommendation: (rec: Recommendation) => void;
  onQuickSupportUpdate: (
    clientId: string,
    payload: {
      supportStatus: ClientSupportStatus;
      lastContactedAt: string;
      notes: string;
    }
  ) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const ClientDetailDrawer: React.FC<ClientDetailDrawerProps> = ({
  client,
  recByTicker,
  defaultHideOddLots,
  onClose,
  onEdit,
  onDelete,
  onSelectRecommendation,
  onQuickSupportUpdate,
  onNotify,
}) => {
  useEffect(() => {
    if (!client) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [client, onClose]);

  if (!client) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="client-detail-drawer-title"
    >
      <div
        className="fixed inset-0"
        aria-hidden="true"
        onClick={onClose}
      />

      <aside
        data-testid="client-detail-drawer"
        className="relative z-10 flex h-[100dvh] max-h-[100dvh] w-full max-w-4xl flex-col overflow-hidden bg-white shadow-2xl"
      >
        <ClientPortfolioInspector
          client={client}
          recByTicker={recByTicker}
          defaultHideOddLots={defaultHideOddLots}
          showCloseButton
          onClose={onClose}
          onEdit={onEdit}
          onDelete={onDelete}
          onSelectRecommendation={onSelectRecommendation}
          onQuickSupportUpdate={onQuickSupportUpdate}
          onNotify={onNotify}
        />
      </aside>
    </div>
  );
};

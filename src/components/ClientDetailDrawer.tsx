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
  quoteVndByTicker?: Record<string, number>;
  defaultHideOddLots: boolean;
  onClose: () => void;
  onEdit: (client: ClientPortfolio) => void;
  onDelete?: (clientId: string) => Promise<void>;
  onSelectRecommendation: (rec: Recommendation) => void;
  onOpenMarginAccount?: (baseAccountNumber: string) => void;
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
  quoteVndByTicker,
  defaultHideOddLots,
  onClose,
  onEdit,
  onDelete,
  onSelectRecommendation,
  onOpenMarginAccount,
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
      className="apple-sheet-backdrop fixed inset-0 z-50 flex justify-end"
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
        className="relative z-10 flex h-[100dvh] max-h-[100dvh] w-full max-w-4xl flex-col overflow-hidden border-l border-white/[0.1] bg-[#1C1C1E] shadow-2xl"
      >
        <ClientPortfolioInspector
          client={client}
          recByTicker={recByTicker}
          quoteVndByTicker={quoteVndByTicker}
          defaultHideOddLots={defaultHideOddLots}
          showCloseButton
          onClose={onClose}
          onEdit={onEdit}
          onDelete={onDelete}
          onSelectRecommendation={onSelectRecommendation}
          onOpenMarginAccount={onOpenMarginAccount}
          onQuickSupportUpdate={onQuickSupportUpdate}
          onNotify={onNotify}
        />
      </aside>
    </div>
  );
};

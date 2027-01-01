import { useEffect, useRef } from 'react';
import { ticketsApi } from '@/api/tickets';

export function useTicketAttachment(url: string, onFailure: () => void) {
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const download = async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    try {
      const attachment = await ticketsApi.downloadAttachment(url, controller.signal);
      if (controller.signal.aborted) return;
      if (!attachment) {
        onFailure();
        return;
      }
      const link = document.createElement('a');
      link.download = attachment.filename;
      link.href = URL.createObjectURL(attachment.file);
      try {
        link.click();
      } finally {
        URL.revokeObjectURL(link.href);
      }
    } catch {
      if (!controller.signal.aborted) onFailure();
    } finally {
      request.current = null;
    }
  };

  return download;
}

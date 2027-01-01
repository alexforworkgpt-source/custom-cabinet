import type { TicketMediaItem } from '../types';

export const mediaTypes: Record<string, TicketMediaItem['type']> = {
  'image/jpeg': 'photo',
  'image/png': 'photo',
  'image/gif': 'photo',
  'image/webp': 'photo',
  'video/mp4': 'video',
  'video/webm': 'video',
  'video/quicktime': 'video',
  'application/pdf': 'document',
  'application/msword': 'document',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'document',
  'text/plain': 'document',
  'application/zip': 'document',
  'application/x-rar-compressed': 'document',
};

export function ticketFiles(files: FileList | null, count: number) {
  return Array.from(files ?? [])
    .filter(
      (file) =>
        Object.prototype.hasOwnProperty.call(mediaTypes, file.type) &&
        file.size <= 10 * 1024 * 1024,
    )
    .slice(0, Math.max(0, 10 - count));
}

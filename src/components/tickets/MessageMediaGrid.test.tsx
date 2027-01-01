// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { AdminTicketMessage } from '@/api/admin';
import type { TicketMessage } from '@/types';
import { MessageMediaGrid } from './MessageMediaGrid';

afterEach(cleanup);

it('shows signed Telegram attachments and captions without requesting unsigned media', () => {
  const message: Pick<AdminTicketMessage, 'media_items'> & Pick<TicketMessage, 'media_items'> = {
    media_items: [
      { type: 'photo', file_id: 'one', caption: 'Screen', token: 'a+/=' },
      { type: 'voice', file_id: 'two', caption: 'Voice', token: 'b' },
      { type: 'new_kind', file_id: 'three', caption: 'Other', token: 'c' },
      { type: 'document', file_id: 'missing', caption: 'Notes', token: null },
    ],
  };
  render(<MessageMediaGrid message={message} translateError="Unavailable" />);
  expect(screen.getAllByRole('link')).toHaveLength(2);
  expect(screen.getByText('Unavailable')).toBeTruthy();
  expect(screen.getByText('Notes')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Voice' }).getAttribute('href')).toContain(
    '/media/two?token=b',
  );
  expect(screen.getByRole('link', { name: 'Other' }).getAttribute('href')).toContain(
    '/media/three?token=c',
  );
  expect(screen.getByText('Screen')).toBeTruthy();
  expect(screen.getByRole('img').getAttribute('src')).toContain('/media/one?token=a%2B%2F%3D');
});

it('recovers the legacy photo when the ticket reloads with a new token', () => {
  const message: Pick<
    AdminTicketMessage,
    'media_type' | 'media_file_id' | 'media_token' | 'media_caption'
  > = {
    media_type: 'photo',
    media_file_id: 'pic',
    media_token: 'old',
    media_caption: 'Invoice',
  };
  const { rerender } = render(<MessageMediaGrid message={message} translateError="Unavailable" />);
  const image = screen.getByRole('img');
  expect(image.getAttribute('src')).toContain('/media/pic?token=old');
  fireEvent.error(image);
  expect(screen.queryByRole('img')).toBeNull();
  expect(screen.getByText('Unavailable')).toBeTruthy();
  expect(screen.getByText('Invoice')).toBeTruthy();
  rerender(
    <MessageMediaGrid message={{ ...message, media_token: 'new' }} translateError="Unavailable" />,
  );
  expect(screen.getByRole('img').getAttribute('src')).toContain('/media/pic?token=new');
  expect(screen.queryByText('Unavailable')).toBeNull();
});

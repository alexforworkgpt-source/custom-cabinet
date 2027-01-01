import { useCallback, useEffect, useRef, useState } from 'react';
import { usePermissionStore } from '@/store/permissions';
import {
  closePrivateWindow,
  openLiveChannel,
  openPrivateLookupWindow,
  recordLiveHide,
  type LiveChannelMessage,
} from './liveChannel';

export function useLivePrivateWindows(id: number, lookupId: number | null) {
  const canContacts = usePermissionStore((s) => s.hasAllPermissions('raffle:draw', 'raffle:pii'));
  const canProfile = usePermissionStore((s) => s.hasAllPermissions('raffle:pii', 'users:read'));
  const channel = useRef<BroadcastChannel | null>(null);
  const contacts = useRef<Window | null>(null);
  const profile = useRef<Window | null>(null);
  const previous = useRef(lookupId);
  const [contactsOpen, setContactsOpen] = useState(false);
  const hideAll = useCallback(() => {
    recordLiveHide(id);
    const message: LiveChannelMessage = { type: 'hide' };
    channel.current?.postMessage(message);
    closePrivateWindow(contacts.current);
    closePrivateWindow(profile.current);
    contacts.current = null;
    profile.current = null;
    setContactsOpen(false);
  }, [id]);
  useEffect(() => {
    channel.current = openLiveChannel(id);
    window.addEventListener('pagehide', hideAll);
    return () => {
      window.removeEventListener('pagehide', hideAll);
      hideAll();
      channel.current?.close();
      channel.current = null;
    };
  }, [id, hideAll]);
  useEffect(() => {
    if (previous.current !== lookupId) {
      if (previous.current !== null) hideAll();
      previous.current = lookupId;
    }
  }, [lookupId, hideAll]);
  useEffect(() => {
    if ((!canContacts && contacts.current) || (!canProfile && profile.current)) hideAll();
  }, [canContacts, canProfile, hideAll]);
  useEffect(() => {
    if (!contactsOpen) return;
    const interval = window.setInterval(() => {
      if (contacts.current?.closed) {
        contacts.current = null;
        setContactsOpen(false);
      }
    }, 500);
    return () => window.clearInterval(interval);
  }, [contactsOpen]);
  const showContacts = () => {
    if (
      lookupId == null ||
      !usePermissionStore.getState().hasAllPermissions('raffle:draw', 'raffle:pii')
    )
      return;
    contacts.current = openPrivateLookupWindow(id, lookupId, 'contacts');
    setContactsOpen(!!contacts.current);
  };
  const showProfile = () => {
    if (
      lookupId == null ||
      !usePermissionStore.getState().hasAllPermissions('raffle:pii', 'users:read')
    )
      return;
    profile.current = openPrivateLookupWindow(id, lookupId, 'profile');
  };
  return { canContacts, canProfile, contactsOpen, hideAll, showContacts, showProfile };
}

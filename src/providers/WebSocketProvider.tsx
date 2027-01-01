import { useEffect, useRef, useState, useCallback } from 'react';
import { useAuthStore } from '../store/auth';
import { WebSocketContext, type MessageHandler, type WSMessage } from './WebSocketContext';
import { WS } from '../config/constants';
import { isTokenExpired, tokenRefreshManager, tokenStorage } from '../utils/token';

// Re-export for backward compatibility
export type { WSMessage } from './WebSocketContext';

const isDev = import.meta.env.DEV;

function buildWebSocketUrl(accessToken: string): string {
  const apiUrl = String(import.meta.env.VITE_API_URL || '/api').trim();
  const windowWsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';

  const withToken = (base: string) => `${base}?token=${encodeURIComponent(accessToken)}`;

  if (apiUrl.startsWith('http://') || apiUrl.startsWith('https://')) {
    try {
      const api = new URL(apiUrl);
      const wsProtocol = api.protocol === 'https:' ? 'wss:' : 'ws:';
      const basePath = api.pathname.replace(/\/+$/, '');
      const wsPath = basePath.endsWith('/cabinet') ? `${basePath}/ws` : `${basePath}/cabinet/ws`;
      return withToken(`${wsProtocol}//${api.host}${wsPath}`);
    } catch {
      // fall through to relative-path handling
    }
  }

  const normalizedBasePath = `/${apiUrl}`.replace(/\/{2,}/g, '/').replace(/\/+$/, '');
  const wsPath = normalizedBasePath.endsWith('/cabinet')
    ? `${normalizedBasePath}/ws`
    : `${normalizedBasePath}/cabinet/ws`;
  return withToken(`${windowWsProtocol}//${window.location.host}${wsPath}`);
}

export function WebSocketProvider({ children }: { children: React.ReactNode }) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const generationRef = useRef(0);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const reconnectAttemptsRef = useRef(0);
  const authRetryUsedRef = useRef(false);

  // Store message handlers
  const handlersRef = useRef<Set<MessageHandler>>(new Set());

  const cleanup = useCallback(() => {
    generationRef.current++;
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    if (pingIntervalRef.current) {
      clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }
    if (wsRef.current) {
      const socket = wsRef.current;
      wsRef.current = null;
      socket.close();
    }
  }, []);

  const connect = useCallback(
    async (forceRefresh = false) => {
      if (!accessToken || !isAuthenticated) {
        return;
      }

      // Don't reconnect if already connected
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        return;
      }

      cleanup();
      const generation = generationRef.current;

      const scheduleReconnect = () => {
        if (reconnectAttemptsRef.current >= WS.MAX_RECONNECT_ATTEMPTS) return;
        const delay = Math.min(1000 * 2 ** reconnectAttemptsRef.current, WS.MAX_RECONNECT_DELAY_MS);
        reconnectTimeoutRef.current = setTimeout(() => {
          reconnectAttemptsRef.current++;
          void connect();
        }, delay);
      };

      const current = tokenStorage.getAccessToken() ?? accessToken;
      const canRefresh = Boolean(tokenStorage.getRefreshToken());
      if (forceRefresh && !canRefresh) return;
      const token =
        canRefresh &&
        (forceRefresh || tokenRefreshManager.isRefreshInProgress || isTokenExpired(current))
          ? await tokenRefreshManager.refreshAccessToken().catch(() => null)
          : current;
      if (generation !== generationRef.current) return;
      if (!token) {
        if (!tokenRefreshManager.lastFailureWasRejection) scheduleReconnect();
        return;
      }
      const wsUrl = buildWebSocketUrl(token);

      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (wsRef.current !== ws) return;
          if (isDev) console.log('[WS] Connected');
          setIsConnected(true);

          // Setup ping interval (every 25 seconds)
          pingIntervalRef.current = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, WS.PING_INTERVAL_MS);
        };

        ws.onmessage = (event) => {
          if (wsRef.current !== ws) return;
          try {
            const parsed = JSON.parse(event.data);
            if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') {
              if (isDev) console.warn('[WS] Invalid message format');
              return;
            }
            const message = parsed as WSMessage;

            // Opening the socket precedes authorization. Only this message resets both limits.
            if (message.type === 'connected') {
              reconnectAttemptsRef.current = 0;
              authRetryUsedRef.current = false;
              return;
            }
            if (message.type === 'pong') return;

            // Notify all subscribers
            handlersRef.current.forEach((handler) => {
              try {
                handler(message);
              } catch {
                if (isDev) console.error('[WS] Handler error');
              }
            });
          } catch {
            if (isDev) console.error('[WS] Failed to parse message');
          }
        };

        ws.onclose = (event) => {
          if (wsRef.current !== ws) return;
          wsRef.current = null;
          if (isDev) console.log('[WS] Disconnected:', event.code);
          setIsConnected(false);

          if (pingIntervalRef.current) {
            clearInterval(pingIntervalRef.current);
            pingIntervalRef.current = null;
          }

          if (event.code === 1008 && !authRetryUsedRef.current) {
            authRetryUsedRef.current = true;
            void connect(true);
            return;
          }

          if (event.code !== 1000) scheduleReconnect();
        };

        ws.onerror = () => {
          if (isDev) console.error('[WS] Error');
        };
      } catch {
        if (isDev) console.error('[WS] Failed to connect');
      }
    },
    [accessToken, isAuthenticated, cleanup],
  );

  // Connect when authenticated
  useEffect(() => {
    setIsConnected(false);
    if (!isAuthenticated || !accessToken) return;
    const signal = tokenStorage.sessionSignal;
    const disconnect = () => {
      cleanup();
      setIsConnected(false);
    };
    signal.addEventListener('abort', disconnect);
    reconnectAttemptsRef.current = 0;
    authRetryUsedRef.current = false;
    void connect();

    return () => {
      signal.removeEventListener('abort', disconnect);
      cleanup();
    };
  }, [isAuthenticated, accessToken, connect, cleanup]);

  // Subscribe function for components
  const subscribe = useCallback((handler: MessageHandler) => {
    handlersRef.current.add(handler);

    // Return unsubscribe function
    return () => {
      handlersRef.current.delete(handler);
    };
  }, []);

  return (
    <WebSocketContext.Provider value={{ isConnected, subscribe }}>
      {children}
    </WebSocketContext.Provider>
  );
}

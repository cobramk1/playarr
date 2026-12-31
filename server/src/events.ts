import type { Server } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';

let wss: WebSocketServer | null = null;

export interface EventMessage {
  type: string;
  payload: unknown;
  timestamp: string;
}

export function attachWebSocket(server: Server): WebSocketServer {
  wss = new WebSocketServer({ server, path: '/ws/events' });

  wss.on('connection', (socket) => {
    const welcome: EventMessage = {
      type: 'connected',
      payload: { ok: true },
      timestamp: new Date().toISOString(),
    };
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(welcome));
    }
  });

  return wss;
}

export function broadcast(type: string, payload: unknown): void {
  if (!wss) return;
  const msg: EventMessage = {
    type,
    payload,
    timestamp: new Date().toISOString(),
  };
  const encoded = JSON.stringify(msg);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(encoded);
    }
  }
}

export function closeWebSocket(): void {
  if (!wss) return;
  for (const client of wss.clients) {
    client.terminate();
  }
  wss.close();
  wss = null;
}

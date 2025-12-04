import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
// parse JSON bodies
app.use(express.json());

// In-memory SSE clients for waiter notifications
const waiterClients: Array<{ id: number; res: express.Response }> = [];

function broadcastToWaiters(data: any) {
  const payload = `data: ${JSON.stringify(data)}\n\n`;
  for (const c of waiterClients) {
    try {
      c.res.write(payload);
    } catch (e) {
      // ignore write errors; cleanup happens elsewhere
    }
  }
}
const angularApp = new AngularNodeAppEngine();

// default table list generator (shared with client default)
function defaultTables() {
  return [
    { id: 1, name: 'Window Table 1', seats: 4, occupied: false, cleaningRequired: false, order: [], status: 'FREE' },
    { id: 2, name: 'Window Table 2', seats: 2, occupied: true, cleaningRequired: false, order: [], status: 'OCCUPIED' },
    { id: 3, name: 'Booth A', seats: 6, occupied: false, cleaningRequired: true, order: [], status: 'NEEDS_CLEANING' },
    { id: 4, name: 'Booth B', seats: 4, occupied: true, cleaningRequired: true, order: [], status: 'NEEDS_CLEANING' },
    { id: 5, name: 'Patio 1', seats: 2, occupied: false, cleaningRequired: false, order: [], status: 'FREE' },
    { id: 6, name: 'Patio 2', seats: 4, occupied: true, cleaningRequired: false, order: [], status: 'OCCUPIED' },
    { id: 7, name: 'Bar Seat 1', seats: 6, occupied: false, cleaningRequired: true, order: [], status: 'NEEDS_CLEANING' },
    { id: 8, name: 'Bar Seat 2', seats: 4, occupied: false, cleaningRequired: false, order: [], status: 'FREE' },
    { id: 9, name: 'Corner Table 1', seats: 2, occupied: true, cleaningRequired: true, order: [], status: 'NEEDS_CLEANING' },
    { id: 10, name: 'Corner Table 2', seats: 8, occupied: false, cleaningRequired: false, order: [], status: 'FREE' },
    { id: 11, name: 'VIP Table', seats: 4, occupied: false, cleaningRequired: false, order: [], status: 'FREE' },
    { id: 12, name: 'Family Table', seats: 2, occupied: true, cleaningRequired: false, order: [], status: 'OCCUPIED' },
    { id: 13, name: 'High Top 1', seats: 6, occupied: false, cleaningRequired: true, order: [], status: 'NEEDS_CLEANING' },
    { id: 14, name: 'High Top 2', seats: 4, occupied: true, cleaningRequired: false, order: [], status: 'OCCUPIED' },
    { id: 15, name: 'Garden Table 1', seats: 2, occupied: false, cleaningRequired: true, order: [], status: 'NEEDS_CLEANING' },
    { id: 16, name: 'Garden Table 2', seats: 4, occupied: true, cleaningRequired: false, order: [], status: 'OCCUPIED' },
    { id: 17, name: 'Private Room 1', seats: 6, occupied: false, cleaningRequired: false, order: [], status: 'FREE' },
    { id: 18, name: 'Private Room 2', seats: 4, occupied: true, cleaningRequired: true, order: [], status: 'NEEDS_CLEANING' },
    { id: 19, name: 'Balcony 1', seats: 2, occupied: false, cleaningRequired: false, order: [], status: 'FREE' },
    { id: 20, name: 'Balcony 2', seats: 8, occupied: true, cleaningRequired: true, order: [], status: 'NEEDS_CLEANING' }
  ];
}

/**
 * Example Express Rest API endpoints can be defined here.
 * Uncomment and define endpoints as necessary.
 *
 * Example:
 * ```ts
 * app.get('/api/{*splat}', (req, res) => {
 *   // Handle API request
 * });
 * ```
 */

// SSE endpoint for waiter clients to receive live events
app.get('/api/events/waiter/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const id = Date.now();
  waiterClients.push({ id, res });

  req.on('close', () => {
    const idx = waiterClients.findIndex((c) => c.id === id);
    if (idx !== -1) waiterClients.splice(idx, 1);
  });
});

// POST endpoint for waiter actions (from waiter UI / curl)
app.post('/api/events/waiter', (req, res) => {
  const body = req.body as { tableId?: number; action?: string };
  if (!body || typeof body.tableId !== 'number' || typeof body.action !== 'string') {
    return res.status(400).json({ error: 'Invalid payload. Expect { tableId:number, action:string }' });
  }

  const allowed = ['MARK_WATER_SERVED', 'MARK_TABLE_CLEANED'];
  if (!allowed.includes(body.action)) {
    return res.status(400).json({ error: 'Action not allowed for waiter' });
  }

  // Broadcast the action to connected waiter clients
  broadcastToWaiters({ type: body.action, tableId: body.tableId, source: 'waiter-action' });

  return res.status(200).json({ ok: true });
});

// POST endpoint for sensor/automation events to notify waiters
app.post('/api/events/sensor', (req, res) => {
  const body = req.body as { tableId?: number; event?: string; details?: any };
  if (!body || typeof body.event !== 'string') {
    return res.status(400).json({ error: 'Invalid payload. Expect { event:string, tableId?:number }' });
  }

  const allowedEvents = [
    'PERSON_DETECTED','PERSON_NOT_DETECTED','GLASS_DETECTED','GLASS_EMPTY',
    'PLATE_DETECTED','FOOD_DETECTED','FOOD_FINISHED','NO_FEED','LOW_CONFIDENCE',
    'CALL_WAITER','REQUEST_WATER'
  ];
  if (!allowedEvents.includes(body.event)) {
    return res.status(400).json({ error: 'Unknown sensor event' });
  }

  broadcastToWaiters({ type: body.event, tableId: body.tableId, details: body.details, source: 'sensor' });
  return res.status(200).json({ ok: true });
});

// GET tables list for frontdesk
app.get('/api/tables', (req, res) => {
  try {
    return res.json(defaultTables());
  } catch (e) {
    return res.status(500).json({ error: 'Failed to load tables' });
  }
});

// Simple broadcast endpoint to push table events to websocket clients
app.post('/api/tables/event', (req, res) => {
  const body = req.body as { type?: string; tables?: any[]; table?: any };
  if (!body || typeof body.type !== 'string') return res.status(400).json({ error: 'Invalid payload' });

  // broadcast via WS if server has wsClients
  try {
    // lazy: if wsServer is available, broadcast
    // wsServer variable is defined later when server starts - use globalThis as carrier
    const wsSet = (globalThis as any).__wsClients as Set<any> | undefined;
    if (wsSet) {
      const payload = JSON.stringify(body);
      for (const s of wsSet) {
        try { s.send(payload); } catch (e) {}
      }
    }
  } catch (e) {}

  return res.json({ ok: true });
});

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) =>
      response ? writeResponseToNodeResponse(response, res) : next(),
    )
    .catch(next);
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';

if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  const server = http.createServer(app);

  // WebSocket server for /tables/events
  const wsServer = new WebSocketServer({ server, path: '/tables/events' });
  const wsClients = new Set<WebSocket>();
  // expose so endpoints can broadcast
  (globalThis as any).__wsClients = wsClients;

  wsServer.on('connection', (socket: WebSocket) => {
    wsClients.add(socket);
    // send initial table list when a client connects
    try { socket.send(JSON.stringify({ type: 'TABLE_LIST', tables: defaultTables() })); } catch (e) {}

    socket.on('message', (msg: any) => {
      // ignore for now, but could handle client-originated messages
      try {
        const data = typeof msg === 'string' ? JSON.parse(msg) : JSON.parse(msg.toString());
        // broadcast to other clients
        for (const s of wsClients) {
          if (s !== socket) {
            try { s.send(JSON.stringify(data)); } catch (e) {}
          }
        }
      } catch (e) {}
    });

    socket.on('close', () => wsClients.delete(socket));
    socket.on('error', () => wsClients.delete(socket));
  });

  server.listen(port, () => {
    console.log(`Node server (HTTP+WS) listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);

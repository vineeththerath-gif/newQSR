import { Injectable, NgZone } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { HttpClient } from '@angular/common/http';

export interface TableItem {
  id: number;
  name: string;
  seats: number;
  occupied: boolean;
  cleaningRequired: boolean;
  status?: string;
  order?: Array<{ id: string; name: string; qty: number; price: number }>;
}

export interface NotificationMessage {
  type: 'success' | 'error' | 'warning' | 'info';
  message: string;
  id: string;
}

@Injectable({ providedIn: 'root' })
export class TableService {
  private storageKey = 'qsr-tables';
  private tables$ = new BehaviorSubject<TableItem[]>(this.loadDefault());
  private wsConnected$ = new BehaviorSubject<boolean>(false);
  private notifications$ = new BehaviorSubject<NotificationMessage[]>([]);

  tables = this.tables$.asObservable();
  wsConnected = this.wsConnected$.asObservable();
  notifications = this.notifications$.asObservable();

  private ws: WebSocket | null = null;
  private readonly API_BASE = 'http://localhost:8080';
  private readonly WS_URL = 'ws://localhost:8080/tables/events';
  private shownNotifications = new Set<string>();

  constructor(private http: HttpClient, private ngZone: NgZone) {
    const saved = this.loadSaved();
    if (saved) {
      this.tables$.next(saved);
    }

    // fetch initial table list from API in browser only
    if (typeof window !== 'undefined') {
      this.fetchTablesFromAPI();
      this.connectWebSocket();
    }
  }

  // Public helper: trigger a refresh of tables from the API
  refreshTables() {
    this.fetchTablesFromAPI();
  }

  // Public helper: ensure websocket connection is established
  ensureWebSocket() {
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED) {
      this.connectWebSocket();
    }
  }

  private addNotification(type: 'success' | 'error' | 'warning' | 'info', message: string) {
    // only show once per unique message
    if (this.shownNotifications.has(message)) return;
    this.shownNotifications.add(message);

    const id = Date.now().toString();
    const notification: NotificationMessage = { type, message, id };

    this.ngZone.run(() => {
      const current = this.notifications$.getValue();
      this.notifications$.next([...current, notification]);

      // auto-remove after 5 seconds
      setTimeout(() => {
        this.ngZone.run(() => {
          const updated = this.notifications$.getValue().filter((n) => n.id !== id);
          this.notifications$.next(updated);
        });
      }, 5000);
    });
  }

  private fetchTablesFromAPI() {
    try {
      this.http.get<TableItem[]>(`${this.API_BASE}/api/tables`).subscribe({
        next: (tables) => {
          if (Array.isArray(tables) && tables.length > 0) {
            this.tables$.next(tables);
            this.save(tables);
            this.addNotification('success', `✓ Tables loaded successfully (${tables.length} tables)`);
          }
        },
        error: (err) => {
          console.error('Failed to fetch tables from API:', err);
          this.addNotification('error', `✗ Failed to load tables from API. Using local defaults.`);
        },
      });
    } catch (e) {
      console.error('Error fetching tables:', e);
      this.addNotification('error', `✗ Error fetching tables`);
    }
  }

  private connectWebSocket() {
    try {
      this.ws = new WebSocket(this.WS_URL);

      this.ws.onopen = () => {
        this.ngZone.run(() => {
          this.wsConnected$.next(true);
        });
        console.log('✓ WebSocket connected');
        this.addNotification('success', '✓ WebSocket connected to server');
      };

      this.ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (data && data.type === 'TABLE_LIST' && Array.isArray(data.tables)) {
            this.ngZone.run(() => {
              this.tables$.next(data.tables);
              this.save(data.tables);
            });
          } else if (data && data.type === 'TABLE_UPDATE' && data.table) {
            this.ngZone.run(() => {
              const list = this.getAll().map((t) => (t.id === data.table.id ? { ...t, ...data.table } : t));
              this.tables$.next(list);
              this.save(list);
            });
          }
        } catch (e) {
          console.error('Error parsing WebSocket message:', e);
        }
      };

      this.ws.onerror = (err) => {
        this.ngZone.run(() => {
          this.wsConnected$.next(false);
        });
        console.error('✗ WebSocket error:', err);
        this.addNotification('error', '✗ WebSocket connection error. Please check server availability.');
      };

      this.ws.onclose = () => {
        this.ngZone.run(() => {
          this.wsConnected$.next(false);
        });
        console.warn('✗ WebSocket closed');
        // attempt reconnect after 3 seconds
        setTimeout(() => {
          if (this.ws?.readyState === WebSocket.CLOSED) {
            console.log('Attempting to reconnect WebSocket...');
            this.connectWebSocket();
          }
        }, 3000);
      };
    } catch (e) {
      this.ngZone.run(() => {
        this.wsConnected$.next(false);
      });
      console.error('✗ Failed to create WebSocket:', e);
      this.addNotification('error', `✗ WebSocket connection failed`);
    }
  }

  private loadDefault(): TableItem[] {
    return [
      { id: 1, name: 'Window Table 1', seats: 4, occupied: false, cleaningRequired: false, status: 'FREE', order: [] },
      { id: 2, name: 'Window Table 2', seats: 2, occupied: true, cleaningRequired: false, status: 'OCCUPIED', order: [] },
      { id: 3, name: 'Booth A', seats: 6, occupied: false, cleaningRequired: true, status: 'NEEDS_CLEANING', order: [] },
      { id: 4, name: 'Booth B', seats: 4, occupied: true, cleaningRequired: true, status: 'NEEDS_CLEANING', order: [] },
      { id: 5, name: 'Patio 1', seats: 2, occupied: false, cleaningRequired: false, status: 'FREE', order: [] },
      { id: 6, name: 'Patio 2', seats: 4, occupied: true, cleaningRequired: false, status: 'OCCUPIED', order: [] },
      { id: 7, name: 'Bar Seat 1', seats: 6, occupied: false, cleaningRequired: true, status: 'NEEDS_CLEANING', order: [] },
      { id: 8, name: 'Bar Seat 2', seats: 4, occupied: false, cleaningRequired: false, status: 'FREE', order: [] },
      { id: 9, name: 'Corner Table 1', seats: 2, occupied: true, cleaningRequired: true, status: 'NEEDS_CLEANING', order: [] },
      { id: 10, name: 'Corner Table 2', seats: 8, occupied: false, cleaningRequired: false, status: 'FREE', order: [] },
      { id: 11, name: 'VIP Table', seats: 4, occupied: false, cleaningRequired: false, status: 'FREE', order: [] },
      { id: 12, name: 'Family Table', seats: 2, occupied: true, cleaningRequired: false, status: 'OCCUPIED', order: [] },
      { id: 13, name: 'High Top 1', seats: 6, occupied: false, cleaningRequired: true, status: 'NEEDS_CLEANING', order: [] },
      { id: 14, name: 'High Top 2', seats: 4, occupied: true, cleaningRequired: false, status: 'OCCUPIED', order: [] },
      { id: 15, name: 'Garden Table 1', seats: 2, occupied: false, cleaningRequired: true, status: 'NEEDS_CLEANING', order: [] },
      { id: 16, name: 'Garden Table 2', seats: 4, occupied: true, cleaningRequired: false, status: 'OCCUPIED', order: [] },
      { id: 17, name: 'Private Room 1', seats: 6, occupied: false, cleaningRequired: false, status: 'FREE', order: [] },
      { id: 18, name: 'Private Room 2', seats: 4, occupied: true, cleaningRequired: true, status: 'NEEDS_CLEANING', order: [] },
      { id: 19, name: 'Balcony 1', seats: 2, occupied: false, cleaningRequired: false, status: 'FREE', order: [] },
      { id: 20, name: 'Balcony 2', seats: 8, occupied: true, cleaningRequired: true, status: 'NEEDS_CLEANING', order: [] }
    ];
  }

  private loadSaved(): TableItem[] | null {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return null;
      return JSON.parse(raw) as TableItem[];
    } catch (e) {
      // ignore, keep defaults
      return null;
    }
  }

  private save(tables: TableItem[]) {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(this.storageKey, JSON.stringify(tables));
    } catch (e) {
      // ignore
    }
  }

  getAll(): TableItem[] {
    return this.tables$.getValue();
  }

  update(table: TableItem) {
    const list = this.getAll().map((t) => (t.id === table.id ? table : t));
    this.tables$.next(list);
    this.save(list);
  }

  toggleOccupied(id: number) {
    const list = this.getAll().map((t) => {
      if (t.id === id) {
        const occupied = !t.occupied;
        const status = occupied ? 'OCCUPIED' : 'FREE';
        return { ...t, occupied, cleaningRequired: occupied ? t.cleaningRequired : false, status };
      }
      return t;
    });
    this.tables$.next(list);
    this.save(list);
  }

  toggleCleaning(id: number) {
    const list = this.getAll().map((t) => (t.id === id ? { ...t, cleaningRequired: !t.cleaningRequired, status: !t.cleaningRequired ? 'NEEDS_CLEANING' : 'FREE' } : t));
    this.tables$.next(list);
    this.save(list);
  }

  addItemToTable(id: number, item: { id: string; name: string; qty: number; price: number }) {
    const list = this.getAll().map((t) => {
      if (t.id !== id) return t;
      const order = t.order ? [...t.order] : [];
      // merge item if exists
      const existing = order.find((o) => o.id === item.id);
      if (existing) {
        existing.qty += item.qty;
      } else {
        order.push(item);
      }
      return { ...t, order };
    });
    this.tables$.next(list);
    this.save(list);
  }

  clearOrder(id: number) {
    const list = this.getAll().map((t) => (t.id === id ? { ...t, order: [] } : t));
    this.tables$.next(list);
    this.save(list);
  }

  getSummary() {
    const all = this.getAll();
    const total = all.length;
    const available = all.filter((t) => t.status === 'FREE' || (!t.occupied && !t.cleaningRequired)).length;
    const occupied = all.filter((t) => t.status === 'OCCUPIED' || (t.occupied && !t.cleaningRequired)).length;
    const cleaning = all.filter((t) => t.status === 'NEEDS_CLEANING' || t.cleaningRequired).length;
    return { total, available, occupied, cleaning };
  }
}


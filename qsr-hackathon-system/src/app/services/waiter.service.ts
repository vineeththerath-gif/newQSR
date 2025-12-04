import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export type WaiterEvent = {
  type: string;
  tableId?: number;
  details?: any;
  source?: string;
};

@Injectable({ providedIn: 'root' })
export class WaiterService {
  public events$: Observable<WaiterEvent>;

  constructor(private http: HttpClient) {
    this.events$ = new Observable<WaiterEvent>((observer) => {
      const es = new EventSource('/api/events/waiter/stream');
      es.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data) as WaiterEvent;
          observer.next(data);
        } catch (e) {
          // ignore malformed
        }
      };
      es.onerror = (err) => {
        observer.error(err);
      };
      return () => es.close();
    });
  }

  sendAction(tableId: number, action: 'MARK_WATER_SERVED' | 'MARK_TABLE_CLEANED') {
    return this.http.post('/api/events/waiter', { tableId, action }).toPromise();
  }

  // helper for sensors/automation
  sendSensorEvent(event: string, tableId?: number, details?: any) {
    return this.http.post('/api/events/sensor', { event, tableId, details }).toPromise();
  }
}

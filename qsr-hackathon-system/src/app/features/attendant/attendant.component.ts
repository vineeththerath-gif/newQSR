import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TableService, TableItem } from '../../services/table.service';
import { WaiterService } from '../../services/waiter.service';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-attendant',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './attendant.component.html',
  styleUrls: ['./attendant.component.scss']
})
export class AttendantComponent {
  public tables: TableItem[] = [];
  public selected: TableItem | null = null;
  public wsConnected = false;

  private subs: Subscription[] = [];

  // small product catalog
  public catalog = [
    { id: 'p1', name: 'Burger', price: 8.5 },
    { id: 'p2', name: 'Fries', price: 3.5 },
    { id: 'p3', name: 'Soda', price: 1.99 },
    { id: 'p4', name: 'Salad', price: 6.0 }
  ];

  constructor(public tableService: TableService, private waiter: WaiterService) {
    // constructor kept light; initialization happens in ngOnInit
  }

  ngOnInit(): void {
    // ensure tables and websocket are active
    this.tableService.refreshTables();
    this.tableService.ensureWebSocket();

    // subscribe to table list changes
    this.subs.push(
      this.tableService.tables.subscribe((list) => {
        this.tables = list;
        // keep selected updated if present
        if (this.selected) this.selected = this.tables.find((t) => t.id === this.selected!.id) || null;
      })
    );

    // subscribe to WS status
    this.subs.push(
      this.tableService.wsConnected.subscribe((s) => {
        this.wsConnected = s;
      })
    );

    // subscribe to waiter events (SSE)
    this.subs.push(
      this.waiter.events$.subscribe({
        next: (ev) => {
          // update local table state for relevant events
          if (ev.type === 'MARK_TABLE_CLEANED' && typeof ev.tableId === 'number') {
            const existing = this.tableService.getAll().find((t) => t.id === ev.tableId);
            if (existing) {
              const updated = { ...existing, cleaningRequired: false };
              this.tableService.update(updated);
              if (this.selected && this.selected.id === updated.id) this.selected = updated;
            }
          }

          // log urgent events
          const notifyEvents = ['CALL_WAITER', 'REQUEST_WATER', 'NO_FEED', 'LOW_CONFIDENCE'];
          if (notifyEvents.includes(ev.type)) {
            // eslint-disable-next-line no-console
            console.log('Waiter event', ev);
          }
        },
        error: (err) => {
          // eslint-disable-next-line no-console
          console.warn('Waiter event stream error', err);
        },
      })
    );
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
  }

  select(t: TableItem | null) {
    this.selected = t;
  }

  toggleOccupied(t: TableItem) {
    this.tableService.toggleOccupied(t.id);
    this.tables = this.tableService.getAll();
    // after attendant marks table occupied/empty, return to empty-state
    if (this.selected && this.selected.id === t.id) this.selected = null;
  }

  toggleCleaning(t: TableItem) {
    this.tableService.toggleCleaning(t.id);
    this.tables = this.tableService.getAll();
    // after attendant marks table cleaned/dirty, return to empty-state
    if (this.selected && this.selected.id === t.id) this.selected = null;
  }

  addProduct(t: TableItem, product: any) {
    this.tableService.addItemToTable(t.id, { id: product.id, name: product.name, qty: 1, price: product.price });
    this.tables = this.tableService.getAll();
    // after adding product, keep the panel open (attendant may continue adding) - do not auto-close
    if (this.selected && this.selected.id === t.id) this.selected = this.tables.find(x=>x.id===t.id) || null;
  }

  totalFor(t: TableItem) {
    return (t.order || []).reduce((s, it) => s + it.qty * it.price, 0);
  }

  clearOrder(t: TableItem) {
    this.tableService.clearOrder(t.id);
    this.tables = this.tableService.getAll();
    // after clearing order, close the panel to show the empty-state message
    if (this.selected && this.selected.id === t.id) this.selected = null;
  }

  qrFor(t: TableItem) {
    const payload = encodeURIComponent(JSON.stringify({ id: t.id, name: t.name, order: t.order || [], total: this.totalFor(t) }));
    return `https://chart.googleapis.com/chart?chs=300x300&cht=qr&chl=${payload}`;
  }
}

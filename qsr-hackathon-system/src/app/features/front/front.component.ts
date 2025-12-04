import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TableService } from '../../services/table.service';

@Component({
  selector: 'app-front',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './front.component.html',
  styleUrls: ['./front.component.scss']
})
export class FrontComponent {
  constructor(public tableService: TableService) {}
}

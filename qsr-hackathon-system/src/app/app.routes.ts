import { Routes } from '@angular/router';
import { provideRouter } from '@angular/router';
import { FrontComponent } from './features/front/front.component';
import { AttendantComponent } from './features/attendant/attendant.component';

export const routes: Routes = [
	{ path: '', redirectTo: 'front', pathMatch: 'full' },
	{ path: 'front', component: FrontComponent },
	{ path: 'attendant', component: AttendantComponent }
];

export const appRouterProviders = [
	provideRouter(routes)
];

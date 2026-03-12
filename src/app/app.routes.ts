import { Routes } from '@angular/router';
import { PublisherComponent } from './publisher/publisher.component';

export const routes: Routes = [
  { path: '', redirectTo: 'publish', pathMatch: 'full' },
  { path: 'publish', component: PublisherComponent },
];

//import { ApplicationConfig } from '@angular/core';
//import { provideRouter } from '@angular/router';

//import { routes } from './app.routes';

//export const appConfig: ApplicationConfig = {
//  providers: [provideRouter(routes)]
//};


import { ApplicationConfig } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';

// Later, when you wire the Send() to an API, add:
// import { provideHttpClient } from '@angular/common/http';

export const appConfig: ApplicationConfig = {
  providers: [
    provideRouter(routes),
    // provideHttpClient(),   // <-- uncomment later when you POST to backend
  ],
};

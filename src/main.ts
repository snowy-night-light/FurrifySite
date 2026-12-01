// Must run before anything else: records whether this page load is Keycloak's login redirect.
import './shared/service/auth-callback';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));

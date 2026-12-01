import { Component, inject, OnInit, signal } from '@angular/core';
import {TranslatePipe} from '@ngx-translate/core';
import {AuthService} from '../../../shared/service/auth.service';
import {
    authCallbackRetryCount,
    LOADED_FROM_AUTH_CALLBACK,
    MAX_AUTH_CALLBACK_RETRIES,
    recordAuthCallbackRetry
} from '../../../shared/service/auth-callback';

@Component({
  selector: 'app-auth-login',
    imports: [
        TranslatePipe
    ],
  templateUrl: './auth-login.component.html',
  styleUrl: './auth-login.component.css',
})
export class AuthLoginComponent implements OnInit {
  private readonly authService = inject(AuthService);

  readonly callbackState = signal<'none' | 'retrying' | 'failed'>('none');

  ngOnInit() {
    if (LOADED_FROM_AUTH_CALLBACK && !this.authService.isAuthenticated()) {
      if (authCallbackRetryCount() < MAX_AUTH_CALLBACK_RETRIES) {
        recordAuthCallbackRetry();
        this.callbackState.set('retrying');
        setTimeout(() => this.authService.login(), 1500);
      } else {
        this.callbackState.set('failed');
      }
    }
  }

  login() {
    this.authService.login();
  }
}

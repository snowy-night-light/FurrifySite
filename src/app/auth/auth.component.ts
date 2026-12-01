import { Component } from '@angular/core';
import {AuthLoginComponent} from './auth-login/auth-login.component';
import {TranslatePipe} from '@ngx-translate/core';

@Component({
  selector: 'app-auth',
    imports: [
        AuthLoginComponent,
        TranslatePipe
    ],
  templateUrl: './auth.component.html',
  styleUrl: './auth.component.css',
})
export class AuthComponent {}

import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { LoginService } from 'app/services/login.service';
import { SwappService } from 'app/services/swapp.service';
import { ExtensionWalletService } from 'app/services/extension-wallet.service';
import * as alertFunctions from 'app/shared/data/sweet-alerts';

@Component({
    selector: 'app-login',
    templateUrl: './login.component.html',
    styleUrls: ['./login.component.scss'],
    standalone: false
})
export class LoginComponent implements OnInit {
    model: Login = new Login();
    extensionAvailable = false;
    connecting = false;
    constructor(public router: Router,
        public loginService: LoginService,
        public swappService: SwappService,
        private extensionWallet: ExtensionWalletService) { }

    ngOnInit() {
        this.extensionWallet.available().then((ok) => this.extensionAvailable = ok);
    }

    async loginWithExtension() {
        this.connecting = true;
        try {
            await this.loginService.loginWithExtension();
            this.swappService.loadSWApps();
            this.router.navigateByUrl('/dashboard');
            this.loginService.initSessionTimeout();
        } catch (e) {
            alertFunctions.InfoAlertBox('Error', String((e as Error).message || e), 'OK', 'error');
        } finally {
            this.connecting = false;
        }
    }

    loginToAccount = function () {
        let rememberSecret = true;//We are making it default now

        this.loginService.calculateAccountDetailsFromSecret(this.model.passPhrase, true);

        if (rememberSecret) {
            this.loginService.calculatePrivateKeyFromSecret(this.model.passPhrase, true);
        }
        this.swappService.loadSWApps();
        this.router.navigateByUrl('/dashboard');
        this.loginService.initSessionTimeout();
    };

    signUp() {
        this.router.navigateByUrl('/sign-up/step-1');
    }
}

class Login {
    constructor(public passPhrase: string = '') {
    }
}

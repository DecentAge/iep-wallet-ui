import { Component, OnInit } from '@angular/core';
import { SessionStorageService } from '../../../services/session-storage.service';
import { CryptoService } from '../../../services/crypto.service';
import { AccountService } from '../../account/account.service';
import { AppConstants } from '../../../config/constants';
import { ExtensionWalletService } from '../../../services/extension-wallet.service';
import * as alertFunctions from '../../../shared/data/sweet-alerts';

@Component({
    selector: 'app-generate-signature',
    templateUrl: './generate-signature.component.html',
    styleUrls: ['./generate-signature.component.scss'],
    standalone: false
})
export class GenerateSignatureComponent implements OnInit {

  generateSignatureForm:any = {
    input:'',
    output:''
  }
  constructor(public sessionStorageService: SessionStorageService,
              public cryptoService: CryptoService,
              public accountService: AccountService,
              public extensionWallet: ExtensionWalletService) { }

  get viaExtension(): boolean {
    return !this.sessionStorageService.getFromSession(AppConstants.loginConfig.SESSION_ACCOUNT_PRIVATE_KEY) && this.extensionWallet.isActive();
  }

  ngOnInit() {
  }

  async generateToken() {
    if (this.viaExtension) {
      try {
        this.generateSignatureForm.output = await this.extensionWallet.signMessage(this.generateSignatureForm.input);
      } catch (e) {
        const rejected = e && (e as any).code === 4001;
        alertFunctions.InfoAlertBox(rejected ? 'Not signed' : 'Error',
            rejected ? 'The signature was rejected in the IEP Wallet extension.' : String((e as Error).message || e),
            'OK', rejected ? 'info' : 'error');
      }
      return;
    }

    var accountPublicKey = this.accountService.getAccountDetailsFromSession('publicKey');
    var secretPhraseHex = this.sessionStorageService.getFromSession(AppConstants.loginConfig.SESSION_ACCOUNT_PRIVATE_KEY);
    // seconds since genesis; EPOCH is in ms
    var timestamp = this.cryptoService.getBlockTime(AppConstants.baseConfig.EPOCH / 1000);

    this.generateSignatureForm.output = this.cryptoService.generateToken(this.generateSignatureForm.input, secretPhraseHex, accountPublicKey, timestamp);

  };

}

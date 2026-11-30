import { Injectable } from '@angular/core';
import { CryptoService } from './crypto.service';
import { SessionStorageService } from './session-storage.service';
import { AppConstants } from '../config/constants';
import {Router} from '@angular/router';
import { ExtensionWalletService, SESSION_SIGNER_KEY } from './extension-wallet.service';

@Injectable()
export class LoginService {
  isExpertWallet = false;
  watchList : Array<any>;
  sessionTimeout = null;

  constructor(public cryptoService: CryptoService, public sessionStorageService: SessionStorageService, private router: Router,
              private extensionWallet: ExtensionWalletService) {
    this.watchList = [];
  }

  initSessionTimeout(){
      if (this.sessionTimeout === null) {
          this.sessionTimeout = setTimeout(() => {
              sessionStorage.clear();
              sessionStorage.setItem('session_timeout', JSON.stringify(true));
              this.router.navigate(['/welcome']);
          }, AppConstants.baseConfig.SESSION_STORAGE_EXPIRATION);
      }
  }

  generatePassPhrase(){
    return this.cryptoService.generatePassPhrase();
  }

  calculateAccountDetailsFromSecret(secret, storeToSession){
    this.sessionStorageService.deleteFromSession(AppConstants.loginConfig.SESSION_ACCOUNT_DETAILS_KEY);
    this.sessionStorageService.deleteFromSession(AppConstants.loginConfig.SESSION_ACCOUNT_PRIVATE_KEY);
    this.sessionStorageService.deleteFromSession(SESSION_SIGNER_KEY);

    var accountDetails = this.cryptoService.getAccountDetails(secret);

    if (storeToSession) {
        this.sessionStorageService.saveToSession(AppConstants.loginConfig.SESSION_ACCOUNT_DETAILS_KEY, accountDetails);
    }

    // $rootScope.$broadcast('reload-options');

    return accountDetails;
  }

  calculatePrivateKeyFromSecret(secret, storeToSession) {

    this.sessionStorageService.deleteFromSession(AppConstants.loginConfig.SESSION_ACCOUNT_PRIVATE_KEY);

    var privateKey = this.cryptoService.secretPhraseToPrivateKey(secret);

    if (storeToSession) {
      this.sessionStorageService.saveToSession(AppConstants.loginConfig.SESSION_ACCOUNT_PRIVATE_KEY, privateKey);
    }

    return privateKey;
  };

  /** Login through the IEP Wallet extension: public data only, the extension signs. */
  async loginWithExtension(): Promise<void> {
    const acc = await this.extensionWallet.connect();
    this.sessionStorageService.deleteFromSession(AppConstants.loginConfig.SESSION_ACCOUNT_PRIVATE_KEY);
    this.sessionStorageService.saveToSession(AppConstants.loginConfig.SESSION_ACCOUNT_DETAILS_KEY,
      { publicKey: acc.publicKey, accountId: acc.account, accountRs: acc.accountRS });
    this.sessionStorageService.saveToSession(SESSION_SIGNER_KEY, 'extension');
    this.watchExtension();
  }

  /** While logged in through the extension: log out when it disconnects or switches account or network. */
  watchExtension() {
    const details = this.sessionStorageService.getFromSession(AppConstants.loginConfig.SESSION_ACCOUNT_DETAILS_KEY);
    if (this.extensionWallet.isActive() && details) {
      this.extensionWallet.watch(details.accountId, () => {
        this.sessionStorageService.deleteFromSession(AppConstants.loginConfig.SESSION_ACCOUNT_DETAILS_KEY);
        this.sessionStorageService.deleteFromSession(SESSION_SIGNER_KEY);
        this.router.navigate(['/welcome']);
      });
    }
  }

  isExtensionLogin(): boolean {
    return this.extensionWallet.isActive();
  }

  pushToWatch(isExpertView,_this){
    this.watchList.push({_this:_this,isExpertView:isExpertView})
  }

  applyChanges(){
    var _this = this;
    this.watchList.forEach(view => {
      if(view.isExpertView){
          if(_this.isExpertWallet) {
              view._this.viewContainer.clear();
              view._this.viewContainer.createEmbeddedView(view._this.templateRef);
          }else{
              view._this.viewContainer.clear();
          }
      }else{
          
          if(typeof(view.isExpertView) == "undefined"){
            view._this.viewContainer.clear();
            view._this.viewContainer.createEmbeddedView(view._this.templateRef);
          }else{
              if(_this.isExpertWallet) {
                view._this.viewContainer.clear();
              }else{
                view._this.viewContainer.createEmbeddedView(view._this.templateRef);
              }
          }
      }
    });
  }

}

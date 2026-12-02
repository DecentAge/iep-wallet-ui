import { Injectable, NgZone } from '@angular/core';
import { AppConstants } from '../config/constants';
import { SessionStorageService } from './session-storage.service';

// IEP Wallet browser extension (window.iep): login without a passphrase, the
// extension signs after the user confirms in its own window.
export interface ExtensionAccount {
  account: string;
  accountRS: string;
  publicKey: string;
}

interface IepProvider {
  request(args: { method: string; params?: unknown }): Promise<any>;
  on(event: string, fn: (data: any) => void): void;
}

export const SESSION_SIGNER_KEY = 'account_signer';

@Injectable({ providedIn: 'root' })
export class ExtensionWalletService {
  private watching = false;
  private account?: string;

  constructor(private zone: NgZone, private sessionStorageService: SessionStorageService) {}

  private get provider(): IepProvider | undefined {
    return (window as any).iep;
  }

  /** window.iep appears at document start; wait briefly in case it is announced later. */
  available(timeoutMs = 500): Promise<boolean> {
    if (this.provider) {
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const done = () => resolve(!!this.provider);
      window.addEventListener('iep#initialized', done, { once: true });
      setTimeout(done, timeoutMs);
    });
  }

  isActive(): boolean {
    return this.sessionStorageService.getFromSession(SESSION_SIGNER_KEY) === 'extension';
  }

  private call<T>(method: string, params?: unknown): Promise<T> {
    const p = this.provider;
    if (!p) {
      return Promise.reject(new Error('The IEP Wallet extension is not available in this browser.'));
    }
    return new Promise<T>((resolve, reject) =>
      p.request({ method, params }).then(
        (r) => this.zone.run(() => resolve(r)),
        (e) => this.zone.run(() => reject(e instanceof Error ? e : new Error(String(e && e.message || e)))),
      ),
    );
  }

  /** Asks the extension for an account of the wallet's network. */
  async connect(): Promise<ExtensionAccount> {
    const { network } = await this.call<{ network: string }>('iep_network');
    const own = (AppConstants.DEFAULT_OPTIONS.NETWORK_ENVIRONMENT || '').toLowerCase();
    if (own && network !== own) {
      throw new Error(`The IEP Wallet extension is set to ${network}, this wallet runs on ${own}. Switch the network in the extension.`);
    }
    const accounts = await this.call<ExtensionAccount[]>('iep_requestAccounts');
    if (!accounts.length) {
      throw new Error('No account was shared by the IEP Wallet extension.');
    }
    return accounts[0];
  }

  async signTransaction(unsignedTransactionBytes: string): Promise<string> {
    const r = await this.call<{ transactionBytes: string }>('iep_signTransaction', { unsignedTransactionBytes });
    return r.transactionBytes;
  }

  /** A token as "Generate Signature" makes it, signed in the extension after the user approves it there. */
  async signMessage(message: string): Promise<string> {
    const r = await this.call<{ token: string }>('iep_signMessage', { message });
    return r.token;
  }

  /** Logs out when the extension disconnects the site, switches account or network. */
  watch(account: string, logout: () => void): void {
    const p = this.provider;
    this.account = account;
    const check = (accounts: ExtensionAccount[]) => {
      if (this.isActive() && !accounts.some((a) => a.account === this.account)) {
        this.zone.run(logout);
      }
    };
    if (!p || this.watching) {
      this.call<ExtensionAccount[]>('iep_accounts').then(check, () => undefined);
      return;
    }
    this.watching = true;
    p.on('accountsChanged', check);
    p.on('networkChanged', () => {
      if (this.isActive()) {
        this.zone.run(logout);
      }
    });
    this.call<ExtensionAccount[]>('iep_accounts').then(check, () => undefined);
  }

  async disconnect(): Promise<void> {
    await this.call('iep_disconnect').catch(() => undefined);
  }
}

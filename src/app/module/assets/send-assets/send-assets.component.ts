import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CryptoService } from '../../../services/crypto.service';
import { CommonService } from '../../../services/common.service';
import { Location } from '@angular/common';
import { SessionStorageService } from '../../../services/session-storage.service';
import { AmountToQuantPipe } from '../../../pipes/amount-to-quant.pipe';
import { ShareToQuantityPipe } from '../../../pipes/share-to-quantity.pipe';
import { AssetsService } from '../assets.service';
import * as alertFunctions from '../../../shared/data/sweet-alerts';
import { AppConstants } from '../../../config/constants';

@Component({
    selector: 'app-send-assets',
    templateUrl: './send-assets.component.html',
    styleUrls: ['./send-assets.component.scss'],
    standalone: false
})
export class SendAssetsComponent implements OnInit {
    openBookMarks: boolean = false;

    transactionBytes: any;
    validBytes: any;
    unsignedTx: boolean;

    sendAssetForm: any = {
        assetId: '',
        shares: '',
        recipientRS: '',
    };

    constructor(private commonService: CommonService,
        private route: ActivatedRoute,
        private router: Router,
        private sessionStorageService: SessionStorageService,
        private cryptoService: CryptoService,
        public amountToQuant: AmountToQuantPipe,
        public shareToQuantityPipe: ShareToQuantityPipe,
        private assetsService: AssetsService,
        private _location: Location) {
    }

    ngOnInit() {
    }

    sendAsset() {
        const publicKey = this.commonService.getAccountDetailsFromSession('publicKey');
        const secretPhraseHex = this.sessionStorageService.getFromSession(
            AppConstants.loginConfig.SESSION_ACCOUNT_PRIVATE_KEY
        );
        const fee = 1;

        // The form collects shares; the chain takes QNT = shares * 10^decimals.
        this.assetsService.getAsset(this.sendAssetForm.assetId).subscribe((asset: any) => {
            if (asset.errorCode) {
                const title: string = this.commonService.translateAlertTitle('Error');
                const errMsg: string = this.commonService.translateErrorMessageParams('sorry-error-occurred', asset);
                alertFunctions.InfoAlertBox(title, errMsg, 'OK', 'error');
                return;
            }

            const quantity = this.shareToQuantityPipe.transform(this.sendAssetForm.shares, asset.decimals);

            this.assetsService.transferAsset(
                publicKey,
                this.sendAssetForm.recipientRS,
                this.sendAssetForm.assetId,
                quantity,
                fee
            ).subscribe((success_) => {
                success_.subscribe(async (success) => {
                    if (!success.errorCode) {
                        const unsignedBytes = success.unsignedTransactionBytes;
                        this.transactionBytes = await this.cryptoService.signTransactionBytes(unsignedBytes, secretPhraseHex);
                        if (!this.transactionBytes) {
                            return;
                        }
                        this.validBytes = true;
                    } else {
                        const title: string = this.commonService.translateAlertTitle('Error');
                        const errMsg: string = this.commonService.translateErrorMessageParams('sorry-error-occurred', success);
                        alertFunctions.InfoAlertBox(title, errMsg, 'OK', 'error');
                    }
                });
            });
        });
    }

    broadcastTransaction(transactionBytes) {
        this.commonService.broadcastTransaction(transactionBytes)
            .subscribe((success) => {
                if (!success.errorCode) {
                    const title: string = this.commonService.translateAlertTitle('Success');
                    let msg: string = this.commonService.translateInfoMessage('success-broadcast-message');
                    msg += success.transaction;
                    alertFunctions.InfoAlertBox(title, msg, 'OK', 'success').then(() => {
                        this.router.navigate(['/assets/show-assets']);
                    });
                } else {
                    const title: string = this.commonService.translateAlertTitle('Error');
                    const errMsg: string = this.commonService.translateErrorMessage('unable-broadcast-transaction', success);
                    alertFunctions.InfoAlertBox(title, errMsg, 'OK', 'error');
                }
            });
    }

    loadBookmarkView() {
        this.openBookMarks = true;
    }

    goBack() {
        this._location.back();
    }
}

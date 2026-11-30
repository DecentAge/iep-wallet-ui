import {Component, ElementRef, OnInit} from '@angular/core';
import {DashboardService} from 'app/module/dashboard/dashboard.service';
import {SessionStorageService} from 'app/services/session-storage.service';
import {PeerService} from 'app/services/peer.service';
import {OptionsConfigurationService} from 'app/services/options-configuration.service';
import {AppConstants} from 'app/config/constants';
import {NodeConfig} from 'app/config/node-config';
import {RootScope} from 'app/config/root-scope';
import {AmountTqtPipe} from 'app/pipes/amount-tqt.pipe';
import {CommonService} from 'app/services/common.service';
import {OptionService} from 'app/services/option.service';
import {LocalhostService} from 'app/services/localhost.service';
import * as alertFunction from '../../shared/data/sweet-alerts';
import {BroadcastService} from 'app/services/broadcast.service';
import {LoginService} from 'app/services/login.service';

const fireRefreshEventOnWindow = function () {
    const evt = document.createEvent('HTMLEvents');
    evt.initEvent('resize', true, false);
    window.dispatchEvent(evt);
};

@Component({
    selector: 'app-full-layout',
    templateUrl: './full-layout.component.html',
    styleUrls: ['./full-layout.component.scss'],
    standalone: false
})

export class FullLayoutComponent implements OnInit {


    constructor(private elementRef: ElementRef,
        private sessionStorageService: SessionStorageService,
        private dashboardService: DashboardService,
        private peerService: PeerService,
        private optionsConfigurationService: OptionsConfigurationService,
        private amountTqtPipe: AmountTqtPipe,
        private commonService: CommonService,
        private optionService: OptionService,
        private localhostService: LocalhostService,
        private broadcastService: BroadcastService,
        private loginService: LoginService
    ) { }

    ngOnInit() {
        this.loginService.watchExtension();
        // sidebar toggle event listner
        // this.elementRef.nativeElement.querySelector('#sidebarToggle')
        //     .addEventListener('click', this.onClick.bind(this));
        // //customizer events
        // this.elementRef.nativeElement.querySelector('#cz-compact-menu')
        //     .addEventListener('click', this.onClick.bind(this));
        // this.elementRef.nativeElement.querySelector('#cz-sidebar-width')
        //     .addEventListener('click', this.onClick.bind(this));

        this.getAccountAssetsAndBalances();

        if (!this.sessionStorageService.getFromSession(NodeConfig.SESSION_PEER_NODES)) {
            this.peerService.getPeers().subscribe((response: any) => {
                this.sessionStorageService.saveToSession(NodeConfig.SESSION_PEER_NODES, response.peers);
                this.optionsConfigurationService.loadOptions();
            }, function (error) {
                const title: string = this.commonService.translateAlertTitle('Error');
                const msg: string = this.commonService.translateInfoMessage('unable-get-node');
                alertFunction.InfoAlertBox(title,
                    msg,
                    'OK',
                    'error');
            });
        }
        this.optionsConfigurationService.loadOptions();

        this.optionService.optionsChanged$.subscribe(res => {
            this.onOptionsChanged();
        });
    }

    onOptionsChanged() {
        this.localhostService.getPeerState(this.optionService.getOption('USER_NODE_URL', ''))
            .subscribe((response) => {
                const uri = new URL(this.optionService.getOption('USER_NODE_URL', ''));
                response._id = uri.hostname;
                this.sessionStorageService.saveToSession(NodeConfig.SESSION_LOCAL_NODE, response);
                this.sessionStorageService.saveToSession(NodeConfig.SESSION_HAS_LOCAL, true);
                this.getAccountAssetsAndBalances();
            }, function (error) {
                this.sessionStorageService.saveToSession(NodeConfig.SESSION_HAS_LOCAL, false);
                this.getAccountAssetsAndBalances();
            });
        this.peerService.getPeers().subscribe((response: any) => {
            this.sessionStorageService.saveToSession(NodeConfig.SESSION_PEER_NODES, response.peers);
            this.broadcastService.broadcast('peers-updated');
        });
    }

    getAccountAssetsAndBalances() {
        const accountRs = this.getAccountDetails('accountRs');
        this.dashboardService.getAccountAssetsAndBalances(accountRs)
            .subscribe((response) => {
                if (response.balanceTQT) {
                    RootScope.set({ balanceTQT: response.balanceTQT, accountRs })
                } else {
                    RootScope.set({ balanceTQT: 0, accountRs })
                }
            });
    };

    getAccountDetails(keyName) {
        const accountDetails = this.sessionStorageService.getFromSession(AppConstants.loginConfig.SESSION_ACCOUNT_DETAILS_KEY);
        if (keyName) {
            return accountDetails[keyName];
        }
        return accountDetails;
    }

    onClick(event) {
        // initialize window resizer event on sidebar toggle click event
        setTimeout(() => { fireRefreshEventOnWindow() }, 300);
    }

    public getEnvironmentClass(): string {
        return AppConstants.DEFAULT_OPTIONS.NETWORK_ENVIRONMENT === 'testnet' ||
        AppConstants.DEFAULT_OPTIONS.NETWORK_ENVIRONMENT === 'devnet' ?
          'testing' :
          '';
    }

}

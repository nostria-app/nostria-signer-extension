import { Component, ChangeDetectorRef, OnInit } from '@angular/core';
import { ActionService } from 'src/app/services/action.service';
import { AccountState, AccountStateStore } from 'src/shared';
import { PermissionStore } from 'src/shared/store/permission-store';
import { AppManager, NetworksService, UIState, WalletManager } from '../services';
import { TranslateService } from '@ngx-translate/core';
import { Router } from '@angular/router';
import { SigningUtilities } from '../../shared/identity/signing-utilities';
import { SettingsService } from '../services/settings.service';

@Component({
  selector: 'app-action',
  templateUrl: './action.component.html',
  styleUrls: ['./action.component.css'],
})
export class ActionComponent implements OnInit {
  accountState: AccountState;
  addresses: any[];
  accounts: any[];
  wallets: any[];
  subscription: any;
  subscription2: any;
  requestedKey: string;
  keySelectionDisabled = false;
  utility = new SigningUtilities();
  approvalDurationSeconds = 5 * 60;
  showAutoLockPrompt = false;
  pendingApprovalDurationSeconds: number = undefined;
  suggestedAutoLockTimeoutMinutes = 0;
  currentAutoLockTimeoutMinutes = 0;
  pendingApprovalDurationLabel = '';

  constructor(
    public translate: TranslateService,
    public uiState: UIState,
    private router: Router,
    private accountStateStore: AccountStateStore,
    private permissionStore: PermissionStore,
    public actionService: ActionService,
    private settingsService: SettingsService,
    public networkService: NetworksService,
    public walletManager: WalletManager,
    private manager: AppManager,
    private cd: ChangeDetectorRef
  ) {}

  async ngOnInit() {
    if (this.actionService.permissionLevel === 'wallet') {
      this.wallets = this.walletManager.getWallets();
      console.log('WALLETS:', this.wallets);

      // Make sure we listen to active account changes to perform updated list of keys.
      // TODO: Figure out why subscribing to this on the prompt makes it trigger twice. Perhaps there is some code elsewhere that
      // needs fixing to avoid running the operation twice.
      this.subscription2 = this.walletManager.activeWallet$.subscribe((a) => {
        console.log('WALLET CHANGED!!!', this.actionService.walletId);
        // Check if the newly selected wallet is unlocked, if not, go to home and unlock.
        if (this.actionService.walletId && !this.walletManager.isUnlocked(this.actionService.walletId)) {
          console.log('REDIRECT TO HOME!!!');
          // this.router.navigateByUrl('/home');
        }

        this.update();
      });

      if (!this.actionService.walletId) {
        this.actionService.walletId = this.walletManager.activeWalletId;
      }
    } else {
      // Improve this logic, just quickly select the key:
      const firstArgument = this.uiState.action.params[0];
      const requestedKey = firstArgument.key;

      this.accounts = this.walletManager.activeWallet.accounts;
      const filter = this.actionService.accountFilter;

      if (filter) {
        if (filter.types && filter.types.length > 0) {
          this.accounts = this.accounts.filter((a) => filter.types.includes(a.type));
        }

        if (filter.symbol && filter.symbol.length > 0) {
          this.accounts = this.accounts.filter((a) => {
            const network = this.networkService.getNetwork(a.networkType);
            return filter.symbol.includes(network.symbol);
          });
        }
      } else {
        this.accounts = this.walletManager.activeWallet.accounts;
      }

      this.actionService.accountId = this.walletManager.activeAccountId;

      if (requestedKey) {
        this.requestedKey = requestedKey;
      }

      // Make sure we listen to active account changes to perform updated list of keys.
      // TODO: Figure out why subscribing to this on the prompt makes it trigger twice. Perhaps there is some code elsewhere that
      // needs fixing to avoid running the operation twice.
      this.subscription = this.walletManager.activeAccount$.subscribe((a) => {
        this.update();
      });
    }

    const actionName = await this.translate.get('Action.' + this.uiState.action?.action).toPromise();
    this.uiState.title = 'Action: ' + actionName;

    if (this.uiState.action.verify === true) {
      this.verifyStatus = {
        icon: 'verified', // verified, new_releases, report_gmailerrorred, dangerous
        status: 'Verified App', // Verified App, Verification Status Unavailable, Reported and suspected app, Dangerous app. Proceed with extreme caution.
        color: 'positive-color', // negative-color, positive-color, other-color
      };
    } else if (this.uiState.action.verify === false) {
      // SHOULD NOT HAPPEN!
      this.verifyStatus = {
        icon: 'dangerous', // verified, new_releases, report_gmailerrorred, dangerous
        status: 'Dangerous app. Proceed with extreme caution.', // Verified App, Verification Status Unavailable, Reported and suspected app, Dangerous app. Proceed with extreme caution.
        color: 'negative-color', // negative-color, positive-color, other-color
      };
    } else {
      this.verifyStatus = {
        icon: 'new_releases', // verified, new_releases, report_gmailerrorred, dangerous
        status: 'Verification Status Unavailable', // Verified App, Verification Status Unavailable, Reported and suspected app, Dangerous app. Proceed with extreme caution.
        color: 'other-color', // negative-color, positive-color, other-color
      };
    }
  }

  verifyStatus = {
    icon: 'new_releases', // verified, new_releases, report_gmailerrorred, dangerous
    status: 'Verification Status Unavailable', // Verified App, Verification Status Unavailable, Reported and suspected app, Dangerous app. Proceed with extreme caution.
    color: 'other-color', // negative-color, positive-color, other-color
  };

  // actionStatus = {
  //   icon: 'verified_user',
  //   title: 'Permission Request',
  //   description: '"Sign data using your private key"',
  // };

  ngOnDestroy(): void {
    if (this.subscription) {
      this.subscription.unsubscribe();
    }

    if (this.subscription2) {
      this.subscription2.unsubscribe();
    }
  }

  update() {
    if (this.actionService.permissionLevel === 'wallet') {
      const account = this.walletManager.activeAccount;

      if (!account || !this.walletManager.activeWallet) {
        this.accountState = undefined as any;
        this.addresses = [];
        this.keySelectionDisabled = true;
        this.actionService.keyId = undefined;
        this.actionService.key = undefined;
        return;
      }

      this.accountState = this.accountStateStore.get(account.identifier);

      const walletNode = this.walletManager.getWalletNode(this.walletManager.activeWallet);

      const address = this.utility.getIdentifier(walletNode.publicKey);
      this.addresses = [{ address: address, keyId: null, key: address }];

      let keyIndex = 0;

      this.keySelectionDisabled = true;
      this.actionService.keyId = this.addresses[keyIndex].keyId;
      this.actionService.key = this.addresses[keyIndex].key;
    } else {
      const account = this.walletManager.activeAccount;

      if (!account) {
        this.accountState = undefined as any;
        this.addresses = [];
        this.keySelectionDisabled = true;
        this.actionService.keyId = undefined;
        this.actionService.key = undefined;
        return;
      }

      this.accountState = this.accountStateStore.get(account.identifier);

      if (account.singleAddress || account.type === 'identity') {
        const addressEntry = this.accountState.receive[0];
        let address = '';

        // Only do this for DIDs, not for Nostr.
        if (account.networkType === 'NOSTR') {
          address = this.utility.getNostrIdentifier(addressEntry.address);
          console.log(address);
        } else if (account.type === 'identity') {
          const network = this.networkService.getNetwork(account.networkType);
          address = `${network.symbol}:${addressEntry.address.substring(0, 5)}...${addressEntry.address.substring(addressEntry.address.length - 5)}`;
        } else {
          address = addressEntry.address;
        }

        this.addresses = [{ address: address, keyId: '0/0', key: addressEntry.address }];
      } else {
        const array1 = this.accountState.receive.map((r) => {
          return { address: `${r.address} (Receive: ${r.index})`, keyId: '0/' + r.index, key: r.address };
        });
        const array2 = this.accountState.change.map((r) => {
          return { address: `${r.address} (Change: ${r.index})`, keyId: '1/' + r.index, key: r.address };
        });
        this.addresses = [...array1, ...array2];
      }

      let keyIndex = 0;

      if (this.requestedKey) {
        keyIndex = this.addresses.findIndex((a) => a.key == this.requestedKey);

        if (keyIndex == -1) {
          keyIndex = 0;
        } else {
          this.keySelectionDisabled = true;
        }
      }

      this.actionService.keyId = this.addresses[keyIndex].keyId;
      this.actionService.key = this.addresses[keyIndex].key;
    }
  }

  async onAccountChanged() {
    await this.walletManager.setActiveAccount(this.actionService.accountId);

    // this.selectedNetwork = this.networkService.getNetwork(this.network);
    // this.derivationPath = this.getDerivationPath();
    // this.purposeAddress = this.selectedNetwork.purposeAddress ?? 44;
  }

  async onWalletChanged() {
    console.log('this.actionService.walletId:', this.actionService.walletId);

    if (this.actionService.walletId) {
      await this.walletManager.setActiveWallet(this.actionService.walletId);

      if (!this.walletManager.isUnlocked(this.actionService.walletId)) {
        this.router.navigateByUrl('/home');
        return;
      }

      const wallet = this.walletManager.activeWallet;

      if (wallet?.accounts?.length > 0) {
        const identityAccount = wallet.accounts.find((account) => account.type === 'identity' && account.networkType === 'NOSTR');
        const fallbackAccount = identityAccount ?? wallet.accounts[0];

        if (fallbackAccount) {
          await this.walletManager.setActiveAccount(fallbackAccount.identifier);
        }
      }
    }

    // this.selectedNetwork = this.networkService.getNetwork(this.network);
    // this.derivationPath = this.getDerivationPath();
    // this.purposeAddress = this.selectedNetwork.purposeAddress ?? 44;
  }

  onKeyChanged() {
    const address = this.addresses.find((a) => a.keyId == this.actionService.keyId);
    this.actionService.key = address.key;
  }

  setApprovalDuration(durationSeconds: number) {
    this.approvalDurationSeconds = durationSeconds;
  }

  isDurationApprovalAllowed() {
    return this.uiState.action?.action !== 'nostr.publickey';
  }

  async approveOnce() {
    await this.actionService.authorize('once');
  }

  async approveWithDuration(durationSeconds: number) {
    this.setApprovalDuration(durationSeconds);
    await this.approveSelectedDuration();
  }

  async approveForever() {
    await this.actionService.authorize('forever');
  }

  async approveSelectedDuration() {
    await this.requestApproval(this.approvalDurationSeconds);
  }

  private async requestApproval(permissionDurationSeconds: number) {
    if (this.shouldPromptForAutoLockIncrease(permissionDurationSeconds)) {
      this.pendingApprovalDurationSeconds = permissionDurationSeconds;
      this.pendingApprovalDurationLabel = this.getReadableDuration(permissionDurationSeconds);
      this.showAutoLockPrompt = true;
      return;
    }

    await this.actionService.authorize('expirable', permissionDurationSeconds);
  }

  async respondToAutoLockPrompt(increaseAutoLockTimeout: boolean) {
    const pendingApprovalDurationSeconds = this.pendingApprovalDurationSeconds;

    this.showAutoLockPrompt = false;
    this.pendingApprovalDurationSeconds = undefined;
    this.pendingApprovalDurationLabel = '';

    if (!pendingApprovalDurationSeconds) {
      return;
    }

    if (increaseAutoLockTimeout) {
      const settings = this.settingsService.values;

      if (settings && this.suggestedAutoLockTimeoutMinutes > settings.autoTimeout) {
        settings.autoTimeout = this.suggestedAutoLockTimeoutMinutes;
        await this.settingsService.save();
        await this.walletManager.resetTimer();
      }
    }

    await this.actionService.authorize('expirable', pendingApprovalDurationSeconds);
  }

  private shouldPromptForAutoLockIncrease(permissionDurationSeconds: number) {
    const settings = this.settingsService.values;

    if (!settings) {
      return false;
    }

    const permissionDurationMinutes = Math.ceil(permissionDurationSeconds / 60);
    const currentAutoTimeoutMinutes = settings.autoTimeout ?? 0;

    this.currentAutoLockTimeoutMinutes = currentAutoTimeoutMinutes;
    this.suggestedAutoLockTimeoutMinutes = permissionDurationMinutes;

    if (permissionDurationMinutes <= currentAutoTimeoutMinutes) {
      return false;
    }

    return true;
  }

  private getReadableDuration(durationSeconds: number): string {
    if (durationSeconds === 5 * 60) {
      return '5 minutes';
    }

    if (durationSeconds === 15 * 60) {
      return '15 minutes';
    }

    if (durationSeconds === 60 * 60) {
      return '1 hour';
    }

    if (durationSeconds === 24 * 60 * 60) {
      return '1 day';
    }

    const minutes = Math.ceil(durationSeconds / 60);
    return `${minutes} minutes`;
  }
}

import { Wallet } from './interfaces';
import { MessageService } from './message.service';
import { NetworkLoader } from './network-loader';
import { Network } from './networks';
import { StorageService } from './storage.service';
import { SettingStore, WalletStore } from './store';
import { AUTO_TIMEOUT, MINUTE } from '../app/shared/constants';

export class SharedManager {
  /** Contains the master seed for unlocked wallets. This object should never be persisted and only exists in memory. */
  private keys: Map<string, string> = new Map<string, string>();
  private allNetworks: Network[];

  constructor(private storage: StorageService, private store: WalletStore, public networkLoader: NetworkLoader, public message: MessageService) {
    this.allNetworks = this.networkLoader.getAllNetworks();
  }

  getPrivateKey(key: string) {
    return this.keys.get(key);
  }

  unlocked(key: string) {
    return this.keys.get(key) != null;
  }

  async getWallet(walletId: string) {
    /** Always reload the store when getting a wallet in the SharedManager */
    await this.store.load();

    return this.store.get(walletId);
  }

  getAccount(wallet: Wallet, accountId: string) {
    return wallet.accounts.find((a) => a.identifier == accountId);
  }

  getNetwork(networkType: string) {
    return this.allNetworks.find((w) => w.id == networkType);
  }

  // Secure can be supplied to load the keys from secure storage instead of storage service.
  async loadPrivateKeys(secure: any = null) {
    if (secure) {
      this.keys = secure.keys;

    } else {
      let keys = await this.storage.get('keys', false);

      if (keys != null && Object.keys(keys).length > 0) {
        this.keys = new Map<string, string>(Object.entries(keys));
      } else {
        this.keys = new Map<string, string>();
      }
    }
  }

  async checkLockTimeout() {
    // Read the same setting as the UI, even after a service worker restart.
    const settings = new SettingStore();
    await settings.load();
    const active = await this.storage.get('active', true);
    // Older versions saved minutes as a string from a text input.
    const timeoutMs = Number(settings.get().autoTimeout ?? AUTO_TIMEOUT) * MINUTE;
    const elapsed = Date.now() - Date.parse(active);

    if (Number.isFinite(timeoutMs) && elapsed < timeoutMs) {
      return false;
    }

    await this.storage.removeSession('keys');
    if (active) {
      this.message.send(this.message.createMessage('timeout', {}, 'background'));
    }
    return true;
  }
}

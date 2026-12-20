import * as browser from 'webextension-polyfill';
import { RuntimeService } from './runtime.service';

// Last activity is persisted, unlocked wallet keys are session-only.
export class StorageService {
  constructor(public runtime: RuntimeService) {}

  private extensionArea(persisted: boolean): browser.Storage.StorageArea {
    // The installed polyfill types predate MV3 session storage.
    const storage = browser.storage as typeof browser.storage & { session: browser.Storage.StorageArea };
    return persisted ? storage.local : storage.session;
  }

  async set(key: string, value: unknown, persisted: boolean) {
    if (this.runtime.isExtension) {
      await this.extensionArea(persisted).set({ [key]: value });
    } else {
      const area = persisted ? globalThis.localStorage : globalThis.sessionStorage;
      area.setItem(key, JSON.stringify({ [key]: value }));
    }
  }

  async get(key: string, persisted: boolean) {
    if (this.runtime.isExtension) {
      const items = await this.extensionArea(persisted).get([key]);
      return items[key];
    }

    const area = persisted ? globalThis.localStorage : globalThis.sessionStorage;
    const item = area.getItem(key);
    return item == null ? null : JSON.parse(item)[key];
  }

  async removeSession(key: string) {
    if (this.runtime.isExtension) {
      await this.extensionArea(false).remove(key);
    } else {
      globalThis.sessionStorage.removeItem(key);
    }
  }
}

import { preferences } from '@kit.ArkData';
import { common } from '@kit.AbilityKit';
import { AbilityContextHolder } from '../entryability/EntryAbility';
import { SafeLogger } from './SafeLogger';

const STORE_NAME: string = 'map_settings';
const AGREED_KEY: string = 'tencent_map_privacy_agreed';

function validContext(context: common.Context): common.Context {
  const holder = AbilityContextHolder.get();
  return holder !== undefined ? holder : context;
}

export class MapPrivacyStorage {
  static async load(context: common.Context): Promise<boolean> {
    try {
      const store = await preferences.getPreferences(validContext(context), { name: STORE_NAME });
      return await store.get(AGREED_KEY, false) as boolean;
    } catch (error) {
      SafeLogger.error('MapPrivacyStorage', 'load_failed');
      return false;
    }
  }

  static async save(context: common.Context, agreed: boolean): Promise<boolean> {
    try {
      const store = await preferences.getPreferences(validContext(context), { name: STORE_NAME });
      await store.put(AGREED_KEY, agreed);
      await store.flush();
      return true;
    } catch (error) {
      SafeLogger.error('MapPrivacyStorage', 'save_failed');
      return false;
    }
  }
}

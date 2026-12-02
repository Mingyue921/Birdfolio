import { common } from '@kit.AbilityKit';
import { preferences } from '@kit.ArkData';
import { fileIo as fs } from '@kit.CoreFileKit';
import { AuthStorage } from './AuthStorage';
import { BirdfolioDatabase } from '../persistence/BirdfolioDatabase';

const LOCAL_STORES: string[] = [
  'birdfolio_store',
  'birdfolio_journals',
  'birdfolio_community',
  'birdfolio_profile',
  'birdfolio_species',
  'birdfolio_sync',
  'birdfolio_backend',
  'birdfolio_privacy',
  'map_settings'
];

export class LocalDataCleanupService {
  static async clear(context: common.UIAbilityContext): Promise<boolean> {
    let success = await AuthStorage.clear(context);
    try { await BirdfolioDatabase.clear(context); } catch (_error) { success = false; }
    if (!LocalDataCleanupService.removeDirectory(context.filesDir + '/media')) success = false;
    for (const name of LOCAL_STORES) {
      try { await preferences.deletePreferences(context, name); } catch (_error) { success = false; }
    }
    return success;
  }

  static storeNames(): string[] { return LOCAL_STORES.slice(); }

  private static removeDirectory(path: string): boolean {
    let names: string[] = [];
    try { names = fs.listFileSync(path); } catch (_error) { return true; }
    let success = true;
    names.forEach((name: string) => {
      const child = path + '/' + name;
      try {
        if (fs.statSync(child).isDirectory()) {
          if (!LocalDataCleanupService.removeDirectory(child)) success = false;
        } else {
          fs.unlinkSync(child);
        }
      } catch (_error) { success = false; }
    });
    try { fs.rmdirSync(path); } catch (_error) { success = false; }
    return success;
  }
}

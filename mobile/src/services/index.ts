/**
 * KEIOL Mobile Services Entrypoint
 */

export { default as httpClient, httpClient as http } from './httpClient';
export { default as animeDonghuaService, animeDonghuaService as animeDonghua } from './animeDonghuaService';
export { default as filmSeriesService, filmSeriesService as filmSeries } from './filmSeriesService';
export { default as lk21Service, lk21Service as lk21 } from './lk21Service';
export { default as komikService, komikService as komik } from './komikService';
export { default as comixService, comixService as comix } from './comixService';
export { default as doujindesuService, doujindesuService as doujindesu } from './doujindesuService';
export { default as nhentaiService, nhentaiService as nhentai } from './nhentaiService';
export { default as aniSkipService, aniSkipService as aniSkip } from './aniSkipService';
export { default as historyStorage, historyStorage as history } from './historyStorage';
export { default as downloadManager, downloadManager as downloads } from './downloadManager';
export { keiolBridge } from './keiolBridge';
export { mobileLicenseService } from './licenseService';

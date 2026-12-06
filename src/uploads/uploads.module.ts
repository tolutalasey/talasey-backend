import { Inject, Module, type OnApplicationBootstrap } from '@nestjs/common';
import { ContentModule } from '../content/content.module.js';
import { MediaFoldersController } from '../media/media-folders.controller.js';
import { MediaFoldersRepository } from '../media/media-folders.repository.js';
import { MediaFoldersService } from '../media/media-folders.service.js';
import { MediaController } from '../media/media.controller.js';
import { MediaRepository } from '../media/media.repository.js';
import { MediaService } from '../media/media.service.js';
import { OldSiteFilesService } from '../media/old-site-files.service.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/config.schema.js';
import { FILE_STORAGE, type FileStorage } from './file-storage.js';
import { LocalFileStorage } from './local-file-storage.js';
import { MovingFileStorage } from './moving-file-storage.js';
import { R2FileStorage } from './r2-file-storage.js';
import { UploadsController } from './uploads.controller.js';

// Uploads and the media library share the file storage.
@Module({
  imports: [ContentModule],
  controllers: [UploadsController, MediaController, MediaFoldersController],
  providers: [
    MediaRepository,
    MediaService,
    MediaFoldersRepository,
    MediaFoldersService,
    OldSiteFilesService,
    {
      provide: FILE_STORAGE,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        config.R2_ACCOUNT_ID &&
        config.R2_BUCKET &&
        config.R2_ACCESS_KEY_ID &&
        config.R2_SECRET_ACCESS_KEY
          ? new MovingFileStorage(
              new R2FileStorage({
                accountId: config.R2_ACCOUNT_ID,
                bucket: config.R2_BUCKET,
                accessKeyId: config.R2_ACCESS_KEY_ID,
                secretAccessKey: config.R2_SECRET_ACCESS_KEY,
              }),
              new LocalFileStorage(config.UPLOAD_DIR),
            )
          : new LocalFileStorage(config.UPLOAD_DIR),
    },
  ],
  exports: [FILE_STORAGE, MediaService, MediaRepository],
})
export class UploadsModule implements OnApplicationBootstrap {
  constructor(@Inject(FILE_STORAGE) private readonly storage: FileStorage) {}

  // Runs in the background after start-up, so the API answers straight away.
  onApplicationBootstrap() {
    if (this.storage instanceof MovingFileStorage) void this.storage.moveAll();
  }
}

import { Global, Module } from '@nestjs/common';
import { DiskFileStorage, FileStorage, MemoryFileStorage } from './file-storage';

@Global()
@Module({
  providers: [
    {
      provide: FileStorage,
      useFactory: () => (process.env.UPLOAD_DIR ? new DiskFileStorage(process.env.UPLOAD_DIR) : new MemoryFileStorage()),
    },
  ],
  exports: [FileStorage],
})
export class StorageModule {}

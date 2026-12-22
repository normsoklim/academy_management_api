export interface VideoStorageService {
  upload(storageKey: string, file: Express.Multer.File): Promise<void>;
  getPlaybackUrl(storageKey: string): Promise<string>;
  delete(storageKey: string): Promise<void>;
}

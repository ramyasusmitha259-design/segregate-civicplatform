/**
 * Service interface for media and image storage.
 * Prepared for Firebase Storage or Cloud Object Storage.
 */

export interface UploadProgress {
  bytesTransferred: number;
  totalBytes: number;
  percentage: number;
}

export interface IStorageService {
  /**
   * Uploads an image blob to secure cloud storage.
   */
  uploadWasteImage(
    file: Blob,
    userId: string,
    onProgress?: (progress: UploadProgress) => void
  ): Promise<{ downloadUrl: string; storagePath: string }>;

  /**
   * Deletes a stored file if user withdraws action.
   */
  deleteFile(storagePath: string): Promise<void>;
}

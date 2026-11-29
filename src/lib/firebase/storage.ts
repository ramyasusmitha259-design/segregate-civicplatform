/**
 * Firebase Storage adapter implementing IStorageService.
 */

import { getStorage, ref, uploadBytesResumable, getDownloadURL, deleteObject } from 'firebase/storage';
import { app, isFirebaseReady } from './config';
import { IStorageService, UploadProgress } from '../../core/services/IStorageService';

export class FirebaseStorageAdapter implements IStorageService {
  private getStorageInstance() {
    if (!app || !isFirebaseReady) {
      throw new Error('Firebase Storage is not initialized.');
    }
    return getStorage(app);
  }

  async uploadWasteImage(
    file: Blob,
    userId: string,
    onProgress?: (progress: UploadProgress) => void
  ): Promise<{ downloadUrl: string; storagePath: string }> {
    const storage = this.getStorageInstance();
    const timestamp = Date.now();
    const storagePath = `waste-captures/${userId}/${timestamp}.jpg`;
    const storageRef = ref(storage, storagePath);

    return new Promise((resolve, reject) => {
      const uploadTask = uploadBytesResumable(storageRef, file, {
        contentType: 'image/jpeg',
      });

      uploadTask.on(
        'state_changed',
        (snapshot) => {
          if (onProgress && snapshot.totalBytes > 0) {
            onProgress({
              bytesTransferred: snapshot.bytesTransferred,
              totalBytes: snapshot.totalBytes,
              percentage: Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100),
            });
          }
        },
        (error) => {
          console.error('Storage upload error:', error);
          reject(error);
        },
        async () => {
          try {
            const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
            resolve({ downloadUrl, storagePath });
          } catch (err) {
            reject(err);
          }
        }
      );
    });
  }

  async deleteFile(storagePath: string): Promise<void> {
    const storage = this.getStorageInstance();
    const storageRef = ref(storage, storagePath);
    await deleteObject(storageRef);
  }
}

export const storageService = new FirebaseStorageAdapter();

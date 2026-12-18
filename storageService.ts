import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { AUTHORIZED_ADMIN_EMAIL, auth, storage } from '../firebase';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB

function sanitizeSegment(input: string): string {
  return input.replace(/[^a-zA-Z0-9_\-.]/g, '_').slice(0, 80) || 'item';
}

function assertAuthorizedAdminForStorage(): void {
  const email = auth.currentUser?.email?.toLowerCase();
  if (!auth.currentUser || email !== AUTHORIZED_ADMIN_EMAIL.toLowerCase()) {
    throw new Error('Only the authorized administrator can upload images to Firebase Storage.');
  }
}

function validateImageFile(file: File): void {
  if (!file.type.startsWith('image/')) {
    throw new Error(`"${file.name}" is not a valid image file.`);
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(`"${file.name}" exceeds the 8 MB image size limit.`);
  }
}

export async function uploadProductImagesToStorage(params: {
  categoryId: string;
  productId: string;
  files: File[];
}): Promise<string[]> {
  assertAuthorizedAdminForStorage();
  const safeCat = sanitizeSegment(params.categoryId);
  const safeProd = sanitizeSegment(params.productId);
  const urls: string[] = [];

  for (let i = 0; i < params.files.length; i += 1) {
    const file = params.files[i];
    validateImageFile(file);
    const safeFileName = sanitizeSegment(file.name);
    const storagePath = `products/${safeCat}/${safeProd}/${Date.now()}_${i}_${safeFileName}`;
    const storageRef = ref(storage, storagePath);
    await uploadBytes(storageRef, file, {
      contentType: file.type,
      customMetadata: {
        categoryId: safeCat,
        productId: safeProd,
      },
    });
    const url = await getDownloadURL(storageRef);
    urls.push(url);
  }

  return urls;
}

export async function uploadCategoryImageToStorage(params: {
  categoryId: string;
  file: File;
}): Promise<string> {
  assertAuthorizedAdminForStorage();
  validateImageFile(params.file);
  const safeCat = sanitizeSegment(params.categoryId);
  const safeFileName = sanitizeSegment(params.file.name);
  const storagePath = `categories/${safeCat}/${Date.now()}_${safeFileName}`;
  const storageRef = ref(storage, storagePath);
  await uploadBytes(storageRef, params.file, {
    contentType: params.file.type,
    customMetadata: {
      categoryId: safeCat,
    },
  });
  return getDownloadURL(storageRef);
}

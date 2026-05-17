import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult } from 'firebase/auth';
import { getFirestore, collection, addDoc, getDocs, query, orderBy, limit, serverTimestamp, doc, getDocFromServer, deleteDoc } from 'firebase/firestore';
import { getStorage, ref, uploadString, getDownloadURL, uploadBytesResumable } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();

console.log("[FIREBASE_INIT] Bucket:", firebaseConfig.storageBucket);

export const login = async () => {
  try {
    // Try popup first as it is more seamless if allowed
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error: any) {
    console.error("Login Error details:", error);
    
    // If popup is blocked, we can try redirect or just inform the user
    if (error.code === 'auth/popup-blocked' || error.code === 'auth/cancelled-popup-request') {
      const useRedirect = confirm("ポップアップがブロックされました。リダイレクト方式でログインを試みますか？\n（注：現在の作業内容がリセットされる場合があります。または、右上のアイコンから別タブで開いてください）");
      if (useRedirect) {
        await signInWithRedirect(auth, googleProvider);
      }
    }
    throw error;
  }
};

export const handleRedirectResult = async () => {
  try {
    const result = await getRedirectResult(auth);
    return result?.user;
  } catch (error) {
    console.error("Redirect Login Error", error);
    return null;
  }
};

export const logout = () => auth.signOut();

export const deleteExhibition = async (id: string) => {
  try {
    await deleteDoc(doc(db, 'exhibitions', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `exhibitions/${id}`);
  }
};

/**
 * Uploads a base64 data URL to Firebase Storage using server-side proxy for maximum reliability.
 * Version: 5.0 (Server-Proxy-Resilient)
 */
export const uploadBase64ToStorage = async (
  base64String: string, 
  path: string, 
  onProgress?: (progress: number) => void
) => {
  console.log(`[STORAGE_V5.0] Starting server-side proxy upload to path: ${path}`);
  try {
    if (onProgress) onProgress(10);

    const user = auth.currentUser;
    if (!user) {
      throw new Error("User not authenticated for upload");
    }

    const idToken = await user.getIdToken();
    if (onProgress) onProgress(30);

    // Extract mimeType for metadata
    const match = base64String.match(/^data:(image\/[a-zA-Z+]+);base64,/);
    const contentType = match ? match[1] : "image/png";

    const response = await fetch('/api/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${idToken}`
      },
      body: JSON.stringify({
        image: base64String,
        path: path,
        contentType: contentType
      })
    });

    if (onProgress) onProgress(70);

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || `Server Upload Error: ${response.status}`);
    }

    if (onProgress) onProgress(100);
    console.log("[STORAGE_V5.0] Success! URL:", data.url);
    return data.url;

  } catch (error: any) {
    console.error("[STORAGE_V5.0] Error:", error);
    
    // FALLBACK: If server-side fails for some reason, try the client-side approach again as a last resort
    console.warn("[STORAGE_V5.0] Falling back to client-side upload...");
    return await fallbackClientUpload(base64String, path, onProgress);
  }
};

/**
 * Legacy client-side upload as fallback
 */
async function fallbackClientUpload(base64String: string, path: string, onProgress?: (progress: number) => void) {
  const storageRef = ref(storage, path);
  const response = await fetch(base64String);
  const blob = await response.blob();
  
  const uploadTask = uploadBytesResumable(storageRef, blob, {
    contentType: blob.type
  });

  return new Promise<string>((resolve, reject) => {
    uploadTask.on('state_changed', 
      (snapshot) => {
        const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
        if (onProgress) onProgress(progress);
      },
      (error) => reject(error),
      async () => {
        const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
        resolve(downloadURL);
      }
    );
  });
}

// Error handling helper
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
  UPLOAD = 'upload',
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Test connection
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if(error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
testConnection();

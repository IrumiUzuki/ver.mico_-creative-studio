/**
 * クライアントサイドで画像をリサイズおよび圧縮します。
 * @param base64Str 元のBase64文字列
 * @param maxWidth 最大幅 (デフォルト 1600px)
 * @param maxHeight 最大高さ (デフォルト 1600px)
 * @param quality 圧縮品質 (0.0 〜 1.0)
 * @returns 圧縮されたBase64文字列
 */
export const compressImage = async (
  base64Str: string,
  maxWidth: number = 1600,
  maxHeight: number = 1600,
  quality: number = 0.8
): Promise<string> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.src = base64Str;
    img.onload = () => {
      let width = img.width;
      let height = img.height;

      // リサイズの計算
      if (width > height) {
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
      } else {
        if (height > maxHeight) {
          width = Math.round((width * maxHeight) / height);
          height = maxHeight;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context could not be created'));
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      
      // JPEG形式で圧縮
      const compressedBase64 = canvas.toDataURL('image/jpeg', quality);
      resolve(compressedBase64);
    };
    img.onerror = (err) => reject(err);
  });
};

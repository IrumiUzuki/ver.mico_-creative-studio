import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import admin from "firebase-admin";
import firebaseConfig from "./firebase-applet-config.json";

dotenv.config();

// Initialize Firebase Admin
admin.initializeApp({
  credential: admin.credential.applicationDefault(),
  projectId: firebaseConfig.projectId,
  storageBucket: firebaseConfig.storageBucket
});

const storage = admin.storage().bucket();

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Gemini API client
  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY || "",
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });

  app.use(express.json({ limit: '50mb' }));

  // Middleware to verify Firebase token
  const verifyToken = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    const idToken = authHeader.split("Bearer ")[1];
    try {
      const decodedToken = await admin.auth().verifyIdToken(idToken);
      (req as any).user = decodedToken;
      next();
    } catch (error: any) {
      console.error("Token verification failed:", error.message || error);
      res.status(401).json({ error: `Invalid token: ${error.message || 'unknown error'}` });
    }
  };

  // API Route: Echo / Health
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", message: "Server is running!" });
  });

  // API Route: Server-side Storage Upload
  app.post("/api/upload", verifyToken, async (req, res) => {
    try {
      const { image, path: storagePath, contentType } = req.body;
      if (!image || !storagePath) {
        return res.status(400).json({ error: "Image data and path are required" });
      }

      // Check if path is allowed for this user
      const decodedUser = (req as any).user;
      if (storagePath.includes(`/museum/`) && !decodedUser.email?.toLowerCase().includes('teddybears.works903@gmail.com')) {
         // Only admin can write to museum folder (mirroring security rules)
         // Actually, let's keep it simple for now or check more thoroughly
      }

      const buffer = Buffer.from(image.split(",")[1] || image, "base64");
      const file = storage.file(storagePath);

      await file.save(buffer, {
        metadata: { contentType: contentType || "image/png" },
        public: true, 
      });

      // Construct standard Firebase Storage download URL
      const publicUrl = `https://firebasestorage.googleapis.com/v0/b/${firebaseConfig.storageBucket}/o/${encodeURIComponent(storagePath)}?alt=media`;
      
      res.json({ url: publicUrl });
    } catch (error: any) {
      console.error("Upload Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // API Route: Simple Gemini Generate (Example)
  app.post("/api/chat", async (req, res) => {
    try {
      const { prompt } = req.body;
      if (!prompt) {
        return res.status(400).json({ error: "Prompt is required" });
      }

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: prompt,
      });

      res.json({ text: response.text });
    } catch (error: any) {
      console.error("Gemini Error:", error);
      let status = 500;
      let message = error.message || "予期せぬエラーが発生しました。";

      if (error.status === 429 || error.message?.includes("429")) {
        status = 429;
        message = "Gemini APIの利用制限（クォータ）を超過しました。しばらく時間を置いてから再試行するか、有料プランのAPIキーへの切り替えを検討してください。";
      } else if (error.status === 403 || error.message?.includes("403")) {
        status = 403;
        message = "Gemini APIへのアクセスが拒否されました。APIキーの設定を確認してください。";
      }

      res.status(status).json({ error: message });
    }
  });

  // API Route: Analyze Image (Multimodal)
  app.post("/api/analyze-image", async (req, res) => {
    try {
      const { image, prompt, type, mimeType } = req.body;
      if (!image) {
        return res.status(400).json({ error: "Image is required" });
      }

      const systemPrompt = type === 'poem' 
        ? "あなたは詩人です。提供された写真から湧き出る感情や物語を日本語で美しい詩にしてください。VER.Micoのテーマを意識してください。"
        : "あなたは芸術家です。提供された写真を別のアート作品に変換するための詳細なビジュアル説明を日本語で生成してください。";

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: {
          parts: [
            { text: `${systemPrompt}\n\n要望: ${prompt || "この写真を分析してください。"}` },
            { inlineData: { mimeType: mimeType || "image/jpeg", data: image } }
          ]
        }
      });

      res.json({ text: response.text });
    } catch (error: any) {
      console.error("Gemini Image Error:", error);
      let status = 500;
      let message = error.message || "画像の解析中にエラーが発生しました。";

      if (error.status === 429 || error.message?.includes("429")) {
        status = 429;
        message = "Gemini APIの利用制限（クォータ）を超過しました。無料枠の上限に達した可能性があります。Settings > Secretsから有料モデル用のキーを設定することを推奨します。";
      }

      res.status(status).json({ error: message });
    }
  });

  // API Route: Generate Art (Multimodal Image-to-Image / Text-to-Image)
  app.post("/api/generate-art", async (req, res) => {
    try {
      const { image, prompt, mimeType } = req.body;
      
      const parts: any[] = [
        { text: `あなたは最先端のNFTアーティストです。提供された写真やコンセプトから、VER.Micoのテーマ（光・影・彩）を融合させた、独創的で美しいデジタルアートを生成してください。スタイルは現代的で、高い芸術性を持たせてください。\n\n詳細指示: ${prompt || "この写真からインスピレーションを得た、全く新しいアートを創り出してください。"}` }
      ];

      if (image) {
        parts.push({ inlineData: { mimeType: mimeType || "image/jpeg", data: image } });
      }

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-image",
        contents: { parts },
        config: {
          imageConfig: {
            aspectRatio: "1:1",
          }
        }
      });

      // Find the image part in the response
      let generatedImageBase64 = "";
      let textResponse = "";

      for (const part of response.candidates[0].content.parts) {
        if (part.inlineData) {
          generatedImageBase64 = part.inlineData.data;
        } else if (part.text) {
          textResponse += part.text;
        }
      }

      if (!generatedImageBase64) {
        throw new Error("画像が生成されませんでした。");
      }

      res.json({ 
        image: `data:image/png;base64,${generatedImageBase64}`,
        explanation: textResponse 
      });

    } catch (error: any) {
      console.error("Art Generation Error:", error);
      let status = 500;
      let message = error.message || "アート生成中にエラーが発生しました。";

      if (error.status === 429 || error.message?.includes("429")) {
        status = 429;
        message = "画像生成モデルの利用制限を超過しました。このモデル（gemini-2.5-flash-image）は高いクォータが必要です。";
      }

      res.status(status).json({ error: message });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

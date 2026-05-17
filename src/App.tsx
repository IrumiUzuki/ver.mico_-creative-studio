import { useState, useEffect, useRef, ChangeEvent, MouseEvent, DragEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Sparkles, 
  Code2, 
  Camera, 
  Image as ImageIcon, 
  BookOpen, 
  Palette, 
  Layers, 
  ChevronRight, 
  History,
  Info,
  Maximize2,
  Upload,
  Cpu,
  Feather,
  LogIn,
  LogOut,
  Save,
  X,
  Trash2
} from 'lucide-react';
import { auth, db, storage, login, logout, handleFirestoreError, OperationType, handleRedirectResult, deleteExhibition, uploadBase64ToStorage } from './lib/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { ref } from 'firebase/storage';
import { collection, query, orderBy, getDocs, addDoc, serverTimestamp } from 'firebase/firestore';
import { compressImage } from './lib/imageUtils';

// --- Types ---
type Tab = 'vitrarium' | 'workshop' | 'assets';
type Category = 'Prologue' | 'Fragments' | 'Etheray' | 'Transcendent';

const LOADING_MESSAGES = [
  "ひかりがインスピレーションを探してるよ...",
  "影ちゃんが構造を分析中...",
  "光と影をブレンドしてるよ...",
  "彩耀くんのセンスをAIに伝えてるんだ！",
  "あと少し！素敵な物語が生まれる予感..."
];

interface GalleryItem {
  id: string;
  title: string;
  imageUrl: string;
  description: string;
  type: 'photo' | 'art';
  category?: Category;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('vitrarium');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<string>('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [loadingMessage, setLoadingMessage] = useState(LOADING_MESSAGES[0]);
  const [workshopType, setWorkshopType] = useState<'art' | 'poem' | 'nft'>('poem');
  const [generatedArt, setGeneratedArt] = useState<string | null>(null);
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<Category | 'All'>('All');
  const [saveCategory, setSaveCategory] = useState<Category>('Fragments');
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedItem, setSelectedItem] = useState<GalleryItem | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const ADMIN_EMAIL = 'teddybears.works903@gmail.com';

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      // Case-insensitive check just in case
      setIsAdmin(u?.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase());
    });
    // Check for redirect result
    handleRedirectResult().then(user => {
      if (user) {
        console.log("Logged in via redirect:", user.email);
      }
    });
    // Check Storage initialization
    const checkStorage = async () => {
      try {
        console.log("[DEBUG] Checking storage connection with storage object:", storage ? "Exists" : "Missing");
        if (storage) {
          const testRef = ref(storage, 'connection_check.txt');
          console.log("[DEBUG] Storage reference 'ref' created successfully.");
        }
      } catch (err) {
        console.error("[DEBUG] Storage check failed:", err);
      }
    };
    checkStorage();

    return () => unsub();
  }, []);

  useEffect(() => {
    let interval: any;
    if (isAnalyzing) {
      let i = 0;
      setLoadingMessage(LOADING_MESSAGES[0]);
      interval = setInterval(() => {
        i = (i + 1) % LOADING_MESSAGES.length;
        setLoadingMessage(LOADING_MESSAGES[i]);
      }, 2500);
    }
    return () => clearInterval(interval);
  }, [isAnalyzing]);

  useEffect(() => {
    fetchGallery();
  }, []);

  const fetchGallery = async () => {
    try {
      const q = query(collection(db, 'exhibitions'), orderBy('createdAt', 'desc'));
      const snapshot = await getDocs(q);
      const items = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as GalleryItem));
      setGalleryItems(items);
    } catch (err) {
      console.error("Fetch Gallery Error", err);
    }
  };

  const processFile = (file: File) => {
    if (file && file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64 = reader.result as string;
        // アップロード時に即座にリサイズしてメモリと通信を節約
        const resized = await compressImage(base64, 1000, 1000, 0.7);
        setSelectedImage(resized);
        setGeneratedArt(null);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  };

  const handleDragOver = (e: DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const runAnalysis = async () => {
    if (!selectedImage) return;
    setIsAnalyzing(true);
    setAnalysisProgress(0);
    setAnalysisResult('');
    setGeneratedArt(null);

    let currentPos = 0;
    const updateProgress = async (target: number, message: string, duration: number) => {
      setLoadingMessage(message);
      const steps = 12;
      const start = currentPos;
      const amount = target - start;
      const increment = amount / steps;
      
      for (let i = 1; i <= steps; i++) {
        currentPos += increment;
        setAnalysisProgress(currentPos);
        await new Promise(r => setTimeout(r, duration / steps));
      }
    };

    try {
      setAnalysisProgress(0);
      await updateProgress(15, "データの断片を抽出中...", 600);
      
      // Extract mimeType and base64
      const match = selectedImage.match(/^data:(image\/[a-zA-Z+]+);base64,(.+)$/);
      if (!match) {
        setAnalysisResult('画像データの解析に失敗しました。');
        return;
      }
      const mimeType = match[1];
      const base64 = match[2];

      await updateProgress(35, "光と影の干渉を解析中...", 1200);

      const endpoint = workshopType === 'nft' ? '/api/generate-art' : '/api/analyze-image';

      const promptInstructions = `
        VER.Micoの4大テーマ:
        - Prologue: すべての始まり。静寂と可能性の領域。
        - Fragments: 感情によって切り取られた瞬間の断片。
        - Etheray: 儚く不安定な光の現象。曖昧な自己。
        - Transcendent: 変化の先にある到達点。

        この作品がどのテーマに最も適合するか分析し、回答の冒頭に必ず "CATEGORY: [テーマ名]" の形式で1行目に記載してください。
        その後に、詳細なコンセプトや詩を続けてください。
      `;

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image: base64,
          mimeType: mimeType,
          type: workshopType,
          prompt: workshopType === 'poem' 
            ? `${promptInstructions}\n\nこの写真から物語的な詩を生成してください。` 
            : workshopType === 'art'
            ? `${promptInstructions}\n\nこの写真から、抽象的で洗練されたアート作品のコンセプトを生成してください。`
            : `${promptInstructions}\n\nこの写真をベースに、VER.Micoの世界観を表現したNFTアート画像を一枚生成してください。`
        })
      });
      
      await updateProgress(70, "物語の構成を再構築中...", 2000);

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `HTTP error! status: ${response.status}`);
      }

      let fullText = '';
      if (workshopType === 'nft') {
        // AI生成画像も即座にリサイズ・圧縮して高速化
        const optimizedArt = await compressImage(data.image, 1000, 1000, 0.7);
        setGeneratedArt(optimizedArt);
        fullText = data.explanation || 'CATEGORY: Prologue\n\n新たな光が誕生しました。';
        setAnalysisResult(fullText);
      } else {
        fullText = data.text;
        setAnalysisResult(fullText);
      }

      // Parse Category
      const catMatch = fullText.match(/^CATEGORY:\s*(Prologue|Fragments|Etheray|Transcendent)/i);
      if (catMatch) {
        const detectedCat = catMatch[1].charAt(0).toUpperCase() + catMatch[1].slice(1).toLowerCase() as Category;
        setSaveCategory(detectedCat);
        // Remove the category line from the displayed result
        setAnalysisResult(fullText.replace(/^CATEGORY:.*\n?/, '').trim());
      } else if (workshopType === 'nft') {
        setSaveCategory('Prologue');
      }

      await updateProgress(100, "シンクロ完了。", 500);

      // Log to Firestore if user is logged in
      if (user) {
        saveToLogs(workshopType, selectedImage, data.text || data.explanation || '', data.image || null);
      }

    } catch (err: any) {
      console.error("Analysis Error:", err);
      const errorMsg = err.message || String(err);
      
      if (errorMsg.includes('429') || errorMsg.includes('クォータ')) {
        setAnalysisResult(`【制限エラー】Gemini APIの無料枠の制限に達しました。\n\n詳細: ${errorMsg}\n\n対策：\n1. しばらく待ってから（通常1分〜数分）再試行してください。\n2. Settings > Secrets から有料モデル用のAPIキーを設定すると、この制限が緩和されます。`);
      } else {
        setAnalysisResult(`解析中にエラーが発生しました。\n\n詳細: ${errorMsg}\n\nブラウザを更新して再試行してください。`);
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const saveToLogs = async (type: string, inputImg: string, text: string, outputImg: string | null) => {
    if (!user) return;
    try {
      const timestamp = Date.now();
      let inputUrl = inputImg;
      let outputUrl = outputImg;

      // Upload input image to storage if it's base64 (Optimize first)
      if (inputImg.startsWith('data:')) {
        const optimized = await compressImage(inputImg, 800, 800, 0.6);
        inputUrl = await uploadBase64ToStorage(optimized, `logs/${user.uid}/${timestamp}_input.jpg`);
      }

      // Upload output image to storage if it exists and is base64 (Optimize first)
      if (outputImg && outputImg.startsWith('data:')) {
        const optimized = await compressImage(outputImg, 800, 800, 0.6);
        outputUrl = await uploadBase64ToStorage(optimized, `logs/${user.uid}/${timestamp}_output.jpg`);
      }

      await addDoc(collection(db, `users/${user.uid}/workshop_logs`), {
        userId: user.uid,
        type,
        originalImageUrl: inputUrl,
        generatedText: text,
        generatedImageUrl: outputUrl,
        createdAt: serverTimestamp()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/workshop_logs`);
    }
  };

  const saveToMuseum = async () => {
    if (!user || !isAdmin || !analysisResult) return;
      setIsSaving(true);
      
      let currentPos = 0;
      const updateSaveProgress = async (target: number, message: string, duration: number) => {
        setLoadingMessage(message);
        const steps = 15;
        const start = currentPos;
        const amount = target - start;
        const increment = amount / steps;
        
        for (let i = 1; i <= steps; i++) {
          currentPos += increment;
          setAnalysisProgress(currentPos);
          await new Promise(r => setTimeout(r, duration / steps));
        }
      };

      try {
        setAnalysisProgress(0);
        await updateSaveProgress(20, "データの統合中...", 500);
        
        const getThemeTitle = (cat: Category) => {
          const titles: Record<Category, string[]> = {
            'Prologue': ['Silent Beginning', 'Prime Resonance', 'Aura Origins'],
            'Fragments': ['Frozen Emotion', 'Transience Piece', 'Mind Fragment'],
            'Etheray': ['Ephemeral Phenomenon', 'Light Drift', 'Mirror Soul'],
            'Transcendent': ['Evolution Peak', 'Metamorphosis', 'Beyond the Light']
          };
          const pool = titles[cat];
          return pool[Math.floor(Math.random() * pool.length)];
        };

        const title = getThemeTitle(saveCategory);
        const img = generatedArt || selectedImage;
        if (!img) return;

        await updateSaveProgress(60, "クラウドへ同期中...", 400);
        const timestamp = Date.now();
        let museumImgUrl = img;

        // Upload to Storage if it's base64
        // Ensure user is authenticated before attempting storage upload
        if (!auth.currentUser) {
          throw new Error('認証が解除されています。再ログインしてください。');
        }

        if (img.startsWith('data:')) {
          setLoadingMessage("イメージを同期中...");
          const categoryFolder = saveCategory.toLowerCase();
          const storagePath = `museum/${categoryFolder}/${user.uid}/${timestamp}.png`;
          
          console.log("[STORAGE_V5] Preparing museum upload to:", storagePath);
          
          // Ensure image is optimized one last time specifically for museum
          const museumOptimized = await compressImage(img, 1200, 1200, 0.8);
          
          museumImgUrl = await uploadBase64ToStorage(museumOptimized, storagePath, (p) => {
            const totalP = 60 + (p * 0.35);
            setAnalysisProgress(totalP);
          });
          currentPos = 95; 
        }

        await updateSaveProgress(100, "アーカイブを確立中...", 400);
        await addDoc(collection(db, 'exhibitions'), {
        title,
        imageUrl: museumImgUrl,
        description: analysisResult,
        type: workshopType === 'poem' ? 'photo' : 'art',
        category: saveCategory,
        ownerId: user.uid,
        createdAt: serverTimestamp()
      });
      
      setIsSaving(false);
      fetchGallery();
      setAnalysisResult('');
      setSelectedImage(null);
      setGeneratedArt(null);
      setActiveTab('vitrarium');
      // Toast-style notification would be better than alert, but alert for simplicity if needed
    } catch (err: any) {
      setIsSaving(false);
      console.error("Save Error:", err);
      
      // Detailed error for UI
      const errorMsg = err instanceof Error ? err.message : String(err);
      setLoadingMessage(`ERROR_V4.2: ${errorMsg.slice(0, 40)}...`);
      
      let msg = '保存に失敗しました。';
      if (errorMsg.includes('v4.2')) {
         msg += '\n最新版でも失敗しました。ブラウザ全体を再読込(F5)して再試行してください。';
      }
      
      if (errorMsg.toLowerCase().includes('permission-denied') || errorMsg.includes('403')) {
        msg += '\n原因：権限エラー（403）。管理者として承認されていないか、セキュリティルールによりブロックされました。';
      } else if (errorMsg.includes('storage/') || errorMsg.includes('timeout')) {
        msg += '\n原因：ストレージ同期エラー。タイムアウトまたは通信が遮断されました。';
      } else {
        msg += `\n詳細: ${errorMsg}`;
      }
      alert(msg);
    }
  };

  const handleDelete = async (e: MouseEvent, id: string) => {
    e.stopPropagation();
    if (!window.confirm('この作品を美術館から削除してもよろしいですか？')) return;
    try {
      await deleteExhibition(id);
      if (selectedItem?.id === id) setSelectedItem(null);
      fetchGallery();
    } catch (err) {
      console.error("Delete Error", err);
    }
  };

  return (
    <div className="min-h-screen bg-[#050508] text-white font-sans selection:bg-blue-500/30 overflow-x-hidden">
      {/* Crystalline Background Atmosphere */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        {/* Light beams */}
        <div className="absolute top-[-20%] left-[-10%] w-[60%] h-[60%] bg-blue-500/10 blur-[150px] rounded-full animate-pulse" />
        <div className="absolute top-[20%] right-[-10%] w-[50%] h-[50%] bg-purple-500/5 blur-[150px] rounded-full" />
        <div className="absolute -bottom-[20%] left-[20%] w-[40%] h-[60%] bg-cyan-500/5 blur-[120px] rounded-full" />
        
        {/* Crystal-like shards (SVG pattern) */}
        <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg width='100' height='100' viewBox='0 0 100 100' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M50 0L100 50L50 100L0 50Z' fill='white'/%3E%3C/svg%3E")`, backgroundSize: '200px 200px' }} />
      </div>

      {/* Persistent Navigators: Hikari & Kage */}
      <div className="fixed bottom-8 right-8 z-[100] flex flex-col gap-4 items-end">
        <div className="group relative">
          <div className="absolute right-full mr-4 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-all duration-500 translate-x-4 group-hover:translate-x-0 bg-white/5 backdrop-blur-xl px-4 py-2 rounded-2xl border border-white/10 whitespace-nowrap text-sm font-medium">
            「彩耀くん、次は何を創る？」
          </div>
          <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-cyan-400 to-blue-400 p-[1px] cursor-pointer hover:scale-110 transition-transform shadow-[0_0_20px_rgba(34,211,238,0.2)]">
            <div className="w-full h-full rounded-full bg-[#0a0a0b] flex items-center justify-center">
              <Sparkles className="w-6 h-6 text-cyan-400" />
            </div>
          </div>
        </div>
        <div className="group relative">
          <div className="absolute right-full mr-4 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-all duration-500 translate-x-4 group-hover:translate-x-0 bg-white/5 backdrop-blur-xl px-4 py-2 rounded-2xl border border-white/10 whitespace-nowrap text-sm font-medium">
            「彩耀、実装の準備はできているわ」
          </div>
          <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-slate-400 to-slate-600 p-[1px] cursor-pointer hover:scale-110 transition-transform shadow-lg shadow-black/40">
            <div className="w-full h-full rounded-full bg-[#0a0a0b] flex items-center justify-center">
              <Code2 className="w-6 h-6 text-slate-400" />
            </div>
          </div>
        </div>
      </div>

      {/* Main Container */}
      <div className="relative z-10 max-w-7xl mx-auto px-6 pt-8 pb-32">
        {/* Header */}
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-16">
          <div>
            <motion.div 
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              className="flex items-center gap-3 mb-2"
            >
              <div className="px-3 py-1 bg-blue-500/10 border border-blue-400/20 rounded-full text-[10px] uppercase tracking-[0.3em] text-blue-300 font-bold backdrop-blur-md">
                VER.Mico Studio
              </div>
            </motion.div>
            <motion.h1 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="font-display text-6xl md:text-8xl font-extrabold tracking-tighter leading-none"
            >
              Vitrarium
            </motion.h1>
          </div>

          <nav className="bg-white/5 backdrop-blur-2xl border border-white/10 p-1 rounded-full flex gap-1 shadow-2xl">
            {(['vitrarium', 'workshop', 'assets'] as Tab[]).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-8 py-2.5 rounded-full text-xs font-bold uppercase tracking-widest transition-all relative ${
                  activeTab === tab 
                    ? 'bg-white text-black shadow-[0_0_20px_rgba(255,255,255,0.4)] scale-105 z-10' 
                    : 'text-white/40 hover:text-white/80 hover:bg-white/5'
                }`}
              >
                {tab}
                {tab === 'workshop' && user && galleryItems.length === 0 && (
                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-blue-400 rounded-full border-2 border-[#050508] animate-ping" />
                )}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-4">
            {!user && (
              <span className="hidden lg:block text-[10px] text-white/20 italic">
                Popup blocked? Use "Open in new tab"
              </span>
            )}
            {user ? (
              <div className="flex items-center gap-3">
                <img src={user.photoURL || ''} className="w-8 h-8 rounded-full border border-white/10" alt="Profile" />
                <button onClick={logout} className="p-2 hover:bg-white/10 rounded-lg transition-colors">
                  <LogOut className="w-5 h-5 text-white/40" />
                </button>
              </div>
            ) : (
              <button 
                onClick={login}
                className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full text-xs transition-all"
              >
                <LogIn className="w-3 h-3" /> Login
              </button>
            )}
          </div>
        </header>

        {/* Content Tabs */}
        <AnimatePresence mode="wait">
          {activeTab === 'vitrarium' && (
            <motion.section
              key="vitrarium"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-12"
            >
              <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-8">
                <div className="max-w-2xl">
                  <h2 className="font-display text-4xl font-bold mb-4 flex items-center gap-4">
                    <Layers className="text-blue-400 w-8 h-8" />
                    Vitrarium Exhibition
                  </h2>
                  <div className="space-y-4">
                    <p className="text-white/40 leading-relaxed font-light text-lg">
                      「Vitrarium」へようこそ。ここでは彩耀くんの作品が、光と影の干渉によって新しい命を与えられる、ガラスの空間。
                    </p>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-2">
                       {[
                         { name: 'Prologue', desc: '静寂と始まりの領域' },
                         { name: 'Fragments', desc: '感情の断片と気づき' },
                         { name: 'Etheray', desc: '儚く不安定な光の現象' },
                         { name: 'Transcendent', desc: '変化の先にある更新' }
                       ].map(phase => (
                         <div key={phase.name} className="border-l border-white/10 pl-3">
                           <p className="text-[9px] font-bold text-blue-300 uppercase tracking-widest mb-1">{phase.name}</p>
                           <p className="text-[10px] text-white/30 leading-tight">{phase.desc}</p>
                         </div>
                       ))}
                    </div>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-6">
                  <div className="flex flex-col items-end gap-3">
                    <div className="flex gap-2 p-1 bg-white/5 rounded-full border border-white/5 backdrop-blur-md">
                      {(['All', 'Prologue', 'Fragments', 'Etheray', 'Transcendent'] as const).map(cat => (
                        <button
                          key={cat}
                          onClick={() => setSelectedCategory(cat)}
                          className={`px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all ${
                            selectedCategory === cat 
                              ? 'bg-blue-600 text-white shadow-lg' 
                              : 'text-white/30 hover:text-white/60'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                    {selectedCategory !== 'All' && (
                      <motion.p 
                        initial={{ opacity: 0, x: 20 }}
                        animate={{ opacity: 1, x: 0 }}
                        className="text-[10px] text-blue-300/50 uppercase tracking-widest font-medium"
                      >
                        {selectedCategory === 'Prologue' && 'Beginning // Silence & Potential'}
                        {selectedCategory === 'Fragments' && 'Emotion // Fragments of Moments'}
                        {selectedCategory === 'Etheray' && 'Phenomena // Ephemeral & Unstable'}
                        {selectedCategory === 'Transcendent' && 'Evolution // Arrival & Passage'}
                      </motion.p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-white/30 uppercase tracking-[0.3em] font-bold">Exhibition</p>
                    <p className="font-display text-2xl font-light text-blue-200">Vol. 01: Origins</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10">
                {galleryItems.filter(item => selectedCategory === 'All' || item.category === selectedCategory).length > 0 ? (
                  galleryItems
                    .filter(item => selectedCategory === 'All' || item.category === selectedCategory)
                    .map((item, idx) => (
                    <motion.div
                      key={item.id}
                      initial={{ opacity: 0, y: 40 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.1, duration: 0.8 }}
                      whileHover={{ y: -10, transition: { duration: 0.4 } }}
                      onClick={() => setSelectedItem(item)}
                      className="group relative h-[500px] rounded-[32px] overflow-hidden border border-white/5 bg-white/[0.02] backdrop-blur-md cursor-pointer transition-colors hover:border-white/20"
                    >
                      <img 
                        src={item.imageUrl} 
                        alt={item.title} 
                        className="absolute inset-0 w-full h-full object-cover opacity-60 group-hover:opacity-90 group-hover:scale-105 transition-all duration-[1.5s] ease-out"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#050508] via-[#050508]/10 to-transparent" />
                      
                      <div className="absolute inset-0 p-10 flex flex-col justify-end">
                        <div className="flex justify-between items-end">
                          <div className="space-y-1">
                            <p className="text-[10px] text-blue-400 font-bold uppercase tracking-[0.4em]">
                              {item.category || item.type}
                            </p>
                            <h3 className="font-display text-3xl font-bold group-hover:text-white transition-colors uppercase tracking-tight">
                              {item.title}
                            </h3>
                          </div>
                          {isAdmin && (
                            <button 
                              onClick={(e) => handleDelete(e, item.id)}
                              className="p-3 bg-red-500/5 hover:bg-red-500 text-red-400 hover:text-white rounded-full transition-all opacity-0 group-hover:opacity-100 mb-2 border border-red-500/10"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        <p className="text-white/40 text-sm font-light leading-relaxed mt-4 transform translate-y-4 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 transition-all duration-500 line-clamp-2">
                          {item.description}
                        </p>
                      </div>

                      <div className="absolute top-10 right-10 opacity-0 group-hover:opacity-100 transition-opacity translate-x-4 group-hover:translate-x-0 duration-500">
                        <div className="w-12 h-12 rounded-full bg-white/10 backdrop-blur-2xl flex items-center justify-center border border-white/10">
                          <Maximize2 className="w-5 h-5 text-blue-300" />
                        </div>
                      </div>
                    </motion.div>
                  ))
                ) : (
                  <div className="col-span-full py-32 border border-dashed border-white/5 rounded-[60px] flex flex-col items-center justify-center text-center bg-white/[0.02] backdrop-blur-sm">
                    <div className="w-20 h-20 rounded-full bg-blue-500/5 flex items-center justify-center mb-8 border border-blue-500/10">
                      <Palette className="w-10 h-10 text-blue-400" />
                    </div>
                    <p className="font-display text-3xl font-bold mb-3 text-white/90">美術館はまだ準備中よ。</p>
                    <p className="text-lg text-white/30 mb-12 font-light italic">彩耀くん、Workshopで最初の作品を創ってみない？</p>
                    {user ? (
                      <button 
                        onClick={() => setActiveTab('workshop')}
                        className="px-12 py-4 bg-blue-600 hover:bg-blue-500 text-white rounded-full text-xs font-bold uppercase tracking-[0.2em] transition-all shadow-[0_0_30px_rgba(37,99,235,0.3)] flex items-center gap-3 group"
                      >
                        <Sparkles className="w-4 h-4 group-hover:rotate-12 transition-transform" /> Workshopへ行く
                      </button>
                    ) : (
                      <button onClick={login} className="px-12 py-4 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full text-xs font-bold uppercase tracking-[0.2em] transition-all backdrop-blur-md">
                        管理者としてログイン
                      </button>
                    )}
                  </div>
                )}
              </div>
            </motion.section>
          )}

          {activeTab === 'workshop' && (
            <motion.section
              key="workshop"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="grid lg:grid-cols-2 gap-12"
            >
              {/* Workshop Controller */}
              <div className="space-y-10">
                <div>
                  <h2 className="font-display text-4xl font-bold mb-4 flex items-center gap-4 uppercase tracking-tighter">
                    <Palette className="text-blue-400 w-8 h-8" />
                    Workshop
                  </h2>
                  <p className="text-white/40 font-light text-lg">
                    アップロードした写真から、新しいアートのコンセプトや詩を生成します。
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-5">
                  <button
                    onClick={() => setWorkshopType('poem')}
                    className={`p-6 rounded-[24px] border transition-all text-left group ${
                      workshopType === 'poem' 
                        ? 'bg-blue-500/10 border-blue-500/40 shadow-[0_0_20px_rgba(59,130,246,0.1)]' 
                        : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.05]'
                    }`}
                  >
                    <Feather className={`w-7 h-7 mb-3 transition-colors ${workshopType === 'poem' ? 'text-blue-400' : 'text-white/20'}`} />
                    <h4 className="font-bold text-[10px] uppercase tracking-widest">Poem Script</h4>
                  </button>
                  <button
                    onClick={() => setWorkshopType('art')}
                    className={`p-6 rounded-[24px] border transition-all text-left group ${
                      workshopType === 'art' 
                        ? 'bg-purple-500/10 border-purple-500/40 shadow-[0_0_20px_rgba(168,85,247,0.1)]' 
                        : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.05]'
                    }`}
                  >
                    <ImageIcon className={`w-7 h-7 mb-3 transition-colors ${workshopType === 'art' ? 'text-purple-400' : 'text-white/20'}`} />
                    <h4 className="font-bold text-[10px] uppercase tracking-widest">Metamorph</h4>
                  </button>
                  <button
                    onClick={() => setWorkshopType('nft')}
                    className={`p-6 rounded-[24px] border transition-all text-left group ${
                      workshopType === 'nft' 
                        ? 'bg-cyan-500/10 border-cyan-500/40 shadow-[0_0_20px_rgba(6,182,212,0.1)]' 
                        : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.05]'
                    }`}
                  >
                    <Sparkles className={`w-7 h-7 mb-3 transition-colors ${workshopType === 'nft' ? 'text-cyan-400' : 'text-white/20'}`} />
                    <h4 className="font-bold text-[10px] uppercase tracking-widest">Genesis AI</h4>
                  </button>
                </div>

                <div 
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`relative h-80 border border-white/10 rounded-[40px] flex flex-col items-center justify-center cursor-pointer hover:bg-white/5 transition-all group overflow-hidden bg-white/[0.01] ${
                    isDragging ? 'border-blue-500/50 bg-blue-500/5 scale-[1.02]' : ''
                  }`}
                >
                  <input 
                    type="file" 
                    className="hidden" 
                    ref={fileInputRef} 
                    onChange={handleImageUpload}
                    accept="image/*"
                  />
                  {selectedImage ? (
                    <motion.img 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 0.4 }}
                      src={selectedImage} 
                      className="absolute inset-0 w-full h-full object-cover" 
                      alt="Preview" 
                    />
                  ) : null}
                  <div className="relative z-10 flex flex-col items-center group-hover:scale-105 transition-transform duration-500">
                    <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center mb-4 border border-white/10 backdrop-blur-xl">
                      <Upload className="w-8 h-8 text-blue-300/50" />
                    </div>
                    <p className="text-white/40 text-sm font-medium tracking-tight">Drop fragments here, or click to upload</p>
                  </div>
                </div>

                <button
                  disabled={!selectedImage || isAnalyzing}
                  onClick={runAnalysis}
                  className="w-full py-5 rounded-full bg-white text-black font-extrabold tracking-[0.3em] text-xs uppercase shadow-[0_0_30px_rgba(255,255,255,0.2)] hover:scale-[1.02] hover:shadow-[0_0_40px_rgba(255,255,255,0.3)] active:scale-95 transition-all disabled:opacity-50 disabled:grayscale disabled:scale-100 flex items-center justify-center gap-4"
                >
                  {isAnalyzing ? (
                    <>
                      <div className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" />
                      <span className="animate-pulse">{loadingMessage}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Activate Analysis</span>
                    </>
                  )}
                </button>
              </div>

              {/* Output Pane */}
              <div className="bg-white/[0.03] backdrop-blur-3xl border border-white/10 rounded-[60px] p-12 min-h-[600px] flex flex-col relative overflow-hidden group">
                <div className="absolute top-0 right-0 p-8 opacity-[0.02] group-hover:opacity-[0.05] transition-opacity pointer-events-none">
                  <Palette className="w-64 h-64 rotate-12" />
                </div>

                <div className="flex items-center gap-4 mb-10 pb-10 border-b border-white/5 relative z-10">
                  <div className="w-12 h-12 rounded-2xl bg-blue-500/10 flex items-center justify-center border border-blue-500/20">
                    <BookOpen className="w-6 h-6 text-blue-400" />
                  </div>
                  <div className="flex-1">
                    <h3 className="font-display text-xl font-bold tracking-tight">Crystalline Resonance</h3>
                    {(isAnalyzing || isSaving) ? (
                      <div className="flex items-center gap-3 mt-1">
                        <div className="flex-1 h-1 bg-white/5 rounded-full overflow-hidden">
                          <motion.div 
                            className="h-full bg-gradient-to-r from-blue-500 to-cyan-400"
                            initial={{ width: 0 }}
                            animate={{ width: `${analysisProgress}%` }}
                            transition={{ ease: "easeOut" }}
                          />
                        </div>
                        <span className="text-[9px] text-blue-400 font-bold w-8">{Math.round(analysisProgress)}%</span>
                      </div>
                    ) : (
                      <p className="text-[10px] text-white/20 uppercase tracking-[0.3em] font-bold">Processed by Gemini Fragment</p>
                    )}
                  </div>
                </div>

                {(isAnalyzing || isSaving) && (
                  <div className="absolute top-32 left-12 right-12 z-20 text-center space-y-4">
                    <motion.p 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="text-xs text-blue-300 font-medium tracking-[0.2em] uppercase animate-pulse"
                    >
                      {loadingMessage}
                    </motion.p>
                  </div>
                )}

                <div className="flex-1 overflow-y-auto custom-scrollbar pr-4 relative z-10">
                  {generatedArt && (
                    <motion.div 
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.8, ease: "easeOut" }}
                      className="mb-12 rounded-[32px] overflow-hidden border border-white/10 shadow-2xl"
                    >
                      <img src={generatedArt} alt="Generated Art" className="w-full h-auto" referrerPolicy="no-referrer" />
                    </motion.div>
                  )}
                  {analysisResult ? (
                    <motion.div 
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="leading-relaxed text-white/70 whitespace-pre-wrap text-lg font-light italic"
                    >
                      {analysisResult}
                    </motion.div>
                  ) : (
                     <div className="h-full flex flex-col items-center justify-center text-center py-20">
                        <div className="w-20 h-20 rounded-full border border-dashed border-white/10 flex items-center justify-center mb-6 opacity-20">
                          <Feather className="w-10 h-10" />
                        </div>
                        <p className="text-sm text-white/20 tracking-widest uppercase font-medium">Awaiting input fragment...</p>
                     </div>
                  )}
                </div>

                {analysisResult && !isAnalyzing && isAdmin && (
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="mt-10 flex flex-col items-end gap-5 relative z-10"
                  >
                    <div className="flex flex-col items-end gap-2">
                      <p className="text-[9px] text-blue-400 font-bold uppercase tracking-[0.3em] mr-2 flex items-center gap-2">
                        Suggested Theme
                        <span className="inline-block px-1.5 py-0.5 bg-blue-500/20 rounded text-[7px] border border-blue-400/20 animate-pulse">AUTO</span>
                      </p>
                      <div className="flex gap-2 p-1 bg-white/5 rounded-full border border-white/5 backdrop-blur-md">
                        {(['Prologue', 'Fragments', 'Etheray', 'Transcendent'] as Category[]).map(cat => (
                          <button
                            key={cat}
                            onClick={() => setSaveCategory(cat)}
                            className={`px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all ${
                              saveCategory === cat 
                                ? 'bg-blue-600 text-white shadow-lg' 
                                : 'text-white/30 hover:text-white/60'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    </div>
                    <button 
                      onClick={saveToMuseum}
                      disabled={isSaving}
                      className="flex items-center gap-3 px-10 py-4 bg-blue-600 hover:bg-blue-500 text-white rounded-full text-[10px] font-bold uppercase tracking-[0.3em] transition-all disabled:opacity-50 shadow-[0_10px_30px_rgba(37,99,235,0.2)] active:scale-95 min-w-[240px] justify-center"
                    >
                      <Save className={`w-4 h-4 ${isSaving ? 'animate-pulse' : ''}`} /> 
                      {isSaving ? `${loadingMessage} (${Math.round(analysisProgress)}% v4.2)` : 'Archive in Museum'}
                    </button>
                  </motion.div>
                )}
              </div>
            </motion.section>
          )}

          {activeTab === 'assets' && (
            <motion.section
              key="assets"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-16"
            >
              <div className="max-w-xl">
                <h2 className="font-display text-4xl font-bold mb-4 flex items-center gap-4 uppercase tracking-tighter">
                  <Cpu className="text-blue-400 w-8 h-8" />
                  Assets context
                </h2>
                <p className="text-white/40 italic text-lg font-light">
                  彩耀くんのクリエイティブを支えるマテリアル。これら一式が、あなたの武器よ。
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[
                  { label: 'Camera Body', value: 'α6400, α7R4', icon: Camera, color: 'text-blue-400' },
                  { label: 'Prime Lens', value: 'super takumar F1.8 50mm', icon: ImageIcon, color: 'text-purple-400' },
                  { label: 'G Master', value: '18-35GM, 70-200GM2', icon: Layers, color: 'text-cyan-400' },
                  { label: 'Workstation', value: 'MacBook Pro M1', icon: Cpu, color: 'text-slate-400' },
                  { label: 'Post Process', value: 'Adobe Lightroom', icon: Palette, color: 'text-indigo-400' },
                  { label: 'Infra', value: 'Docker, GitHub', icon: Code2, color: 'text-blue-300' },
                ].map((asset, i) => (
                  <div key={i} className="bg-white/[0.02] border border-white/5 rounded-3xl p-8 flex items-start gap-6 backdrop-blur-sm hover:border-white/10 transition-colors group">
                    <div className="w-12 h-12 rounded-2xl bg-white/5 flex items-center justify-center shrink-0 border border-white/5 group-hover:scale-110 transition-transform">
                      <asset.icon className={`w-6 h-6 ${asset.color}`} />
                    </div>
                    <div>
                      <p className="text-[10px] text-white/20 uppercase tracking-[0.3em] font-bold mb-2">{asset.label}</p>
                      <p className="font-display text-lg font-medium text-white/90">{asset.value}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-12 rounded-[60px] bg-gradient-to-br from-blue-500/10 via-transparent to-purple-500/10 border border-white/5 relative overflow-hidden group">
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/stardust.png')] opacity-5 pointer-events-none" />
                <div className="flex flex-col md:flex-row items-center gap-12 justify-between relative z-10">
                  <div className="text-center md:text-left max-w-lg">
                    <h3 className="font-display text-4xl font-bold mb-4 tracking-tight uppercase">Archive Nexus</h3>
                    <p className="text-lg text-white/50 mb-10 font-light leading-relaxed">VER.Micoのすべての記録がここに集約されています。光と影の物語の続きを、こちらで。</p>
                    <a 
                      href="https://vermico.jp/work" 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-4 px-12 py-4 rounded-full bg-white text-black font-extrabold text-xs uppercase tracking-[0.3em] transform hover:scale-105 transition-all shadow-[0_10px_40px_rgba(255,255,255,0.2)]"
                    >
                      Visit Workspace <ChevronRight className="w-4 h-4" />
                    </a>
                  </div>
                  <div className="w-64 h-64 rounded-full border border-white/5 flex items-center justify-center relative">
                    <div className="absolute inset-0 rounded-full border border-blue-500/10 animate-pulse" />
                    <div className="absolute inset-4 rounded-full border border-purple-500/10 animate-[spin_20s_linear_infinite]" />
                    <div className="absolute inset-8 rounded-full border border-cyan-500/10 animate-[spin_15s_linear_infinite_reverse]" />
                    <Info className="w-16 h-16 text-white/10" />
                  </div>
                </div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {/* Footer */}
        <footer className="mt-48 pb-20 pt-12 border-t border-white/5 flex flex-col md:flex-row justify-between items-center gap-8 text-[10px] text-white/20 font-bold uppercase tracking-[0.5em]">
          <p className="hover:text-white transition-colors cursor-default tracking-[0.3em]">© 2026 VER.Mico Project - Admin: IRUMI</p>
          <div className="flex gap-10">
            {['Instagram', 'X', 'Behance'].map(social => (
              <span key={social} className="hover:text-blue-400 cursor-pointer transition-colors tracking-[0.4em]">{social}</span>
            ))}
          </div>
        </footer>
      </div>

      <AnimatePresence>
        {selectedItem && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[200] flex items-center justify-center p-4 md:p-12 bg-[#050508]/95 backdrop-blur-2xl"
            onClick={() => setSelectedItem(null)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 40 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 40 }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="relative max-w-7xl w-full max-h-[90vh] bg-white/[0.03] rounded-[48px] overflow-hidden border border-white/10 shadow-[0_0_100px_rgba(37,99,235,0.1)] flex flex-col md:flex-row"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Close Button */}
              <button 
                onClick={() => setSelectedItem(null)}
                className="absolute top-8 right-8 z-50 p-3 bg-white/5 hover:bg-white/10 rounded-full text-white/50 hover:text-white transition-all backdrop-blur-3xl border border-white/10 group"
              >
                <X className="w-6 h-6 group-hover:rotate-90 transition-transform" />
              </button>

              {/* Image Area */}
              <div className="md:flex-[1.4] h-[400px] md:h-auto bg-black/40 relative overflow-hidden group/img">
                 <img 
                   src={selectedItem.imageUrl} 
                   alt={selectedItem.title} 
                   className="w-full h-full object-contain relative z-10 p-4 md:p-0"
                   referrerPolicy="no-referrer"
                 />
                 <div className="absolute inset-0 bg-gradient-to-tr from-blue-500/5 to-purple-500/5 z-0" />
                 
                 {isAdmin && (
                   <button 
                     onClick={(e) => handleDelete(e, selectedItem.id)}
                     className="absolute bottom-8 left-8 z-20 flex items-center gap-2 px-6 py-3 bg-red-500/10 hover:bg-red-500 text-red-500 hover:text-white rounded-full transition-all border border-red-500/20 text-xs font-bold uppercase tracking-widest shadow-2xl"
                   >
                     <Trash2 className="w-4 h-4" /> Delete Fragment
                   </button>
                 )}
              </div>

              {/* Info Area */}
              <div className="flex-1 p-10 md:p-20 overflow-y-auto custom-scrollbar bg-white/[0.01] border-l border-white/5">
                <p className="text-[10px] text-blue-400 font-bold uppercase tracking-[0.5em] mb-6">
                  {selectedItem.category ? `${selectedItem.category} // ARCHIVED` : (selectedItem.type === 'photo' ? 'ARCHIVED SCRIPT' : 'GENESIS RESONANCE')}
                </p>
                <h2 className="font-display text-4xl md:text-7xl font-extrabold mb-12 uppercase tracking-tighter leading-[0.9] text-white">
                  {selectedItem.title}
                </h2>
                <div className="space-y-8 text-white/60 leading-relaxed whitespace-pre-wrap text-xl font-light italic border-l-2 border-blue-500/20 pl-8 py-2">
                  {selectedItem.description}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <style dangerouslySetInnerHTML={{ __html: `
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.1);
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(255, 255, 255, 0.2);
        }
      `}} />
    </div>
  );
}


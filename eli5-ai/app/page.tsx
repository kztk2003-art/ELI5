"use client";

import { useState, useEffect } from "react";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface LessonLog {
  id: string;
  title: string;
  contextInfo: string;
  messages: Message[];
  summaryText: string;
  createdAt: string;
}

export default function Page() {
  const [currentScreen, setCurrentScreen] = useState<"home" | "status" | "history" | "chat" | "summary" | "detail">("home");
  const [inputType, setInputType] = useState<"text" | "isbn" | "pdf">("text");
  
  // ユーザーのステータス（LocalStorageで永続化）
  const [streak, setStreak] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("eli5_streak");
      return saved ? parseInt(saved, 10) : 3;
    }
    return 3;
  });

  const [level, setLevel] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("eli5_level");
      return saved ? parseInt(saved, 10) : 2;
    }
    return 2;
  });

  const [exp, setExp] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("eli5_exp");
      return saved ? parseInt(saved, 10) : 45;
    }
    return 45;
  });

  // レベルアップ演出用のポップアップ状態
  const [showLevelUpModal, setShowLevelUpModal] = useState(false);
  const [leveledUpInfo, setLeveledUpInfo] = useState({ oldLevel: 2, newLevel: 2 });

  // 過去のレッスン履歴の保存（LocalStorage）
  const [lessonLogs, setLessonLogs] = useState<LessonLog[]>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("eli5_lesson_logs");
      return saved ? JSON.parse(saved) : [];
    }
    return [];
  });

  // 現在選択している詳細表示用の履歴オブジェクト
  const [selectedLog, setSelectedLog] = useState<LessonLog | null>(null);

  useEffect(() => {
    localStorage.setItem("eli5_streak", streak.toString());
    localStorage.setItem("eli5_level", level.toString());
    localStorage.setItem("eli5_exp", exp.toString());
  }, [streak, level, exp]);

  useEffect(() => {
    localStorage.setItem("eli5_lesson_logs", JSON.stringify(lessonLogs));
  }, [lessonLogs]);

  const [isbnRegion, setIsbnRegion] = useState<"japan" | "world">("japan");
  const [isbnValue, setIsbnValue] = useState("");
  const [bookData, setBookData] = useState<any | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [textValue, setTextValue] = useState("");

  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [contextInfo, setContextInfo] = useState(""); 
  const [displayTitle, setDisplayTitle] = useState("");
  const [summaryText, setSummaryText] = useState("");
  const [isSummarizing, setIsSummarizing] = useState(false);

  // レベルに応じた称号やセリフのバリエーション
  const getStudentTitle = (lvl: number) => {
    if (lvl >= 5) return "天才エリートまめっ子";
    if (lvl >= 3) return "すくすく成長中まめっ子";
    return "はじめてのまめっ子";
  };

  const handleSearchBook = async () => {
    if (!isbnValue.trim()) return alert("ISBNを入力してください");
    setIsSearching(true);
    setBookData(null);
    
    try {
      const cleanIsbn = isbnValue.replace(/-/g, "");
      let foundBook: any | null = null;

      if (isbnRegion === "japan") {
        const res = await fetch(`https://api.openbd.jp/v1/get?isbn=${cleanIsbn}`);
        const data = await res.json();
        if (data && data[0]) {
          foundBook = {
            title: data[0].summary.title,
            author: data[0].summary.author,
            thumbnail: data[0].summary.cover || "",
          };
        }
      }

      if (!foundBook) {
        const res = await fetch(`https://www.googleapis.com/books/v1/volumes?q=isbn:${cleanIsbn}`);
        const data = await res.json();
        if (data.items && data.items.length > 0) {
          const info = data.items[0].volumeInfo;
          foundBook = {
            title: info.title,
            author: info.authors?.join(", ") || "著者不明",
            thumbnail: info.imageLinks?.thumbnail || "",
          };
        }
      }

      if (foundBook) setBookData(foundBook);
      else alert("本の情報が見つかりませんでした。");
    } catch (err) {
      alert("検索中にエラーが発生しました。");
    } finally {
      setIsSearching(false);
    }
  };

  const handleStartTeaching = () => {
    let contextStr = "";
    let title = "";

    if (inputType === "isbn") {
      if (!bookData) return;
      contextStr = `【対象書籍】${bookData.title} (著者: ${bookData.author})`;
      title = bookData.title;
    } else if (inputType === "pdf") {
      if (!pdfFile) return alert("PDFファイルを選択してください");
      contextStr = `【対象】PDFファイル: ${pdfFile.name}`;
      title = pdfFile.name;
    } else {
      if (!textValue.trim()) return alert("テキストを入力してください");
      contextStr = `【対象】入力テキスト: \n${textValue}`;
      title = "テキスト教材";
    }

    setContextInfo(contextStr);
    setDisplayTitle(title);
    setCurrentScreen("chat");

    const greeting = level >= 3 
      ? `こんにちは、先生！今日は「${title}」ですね。私、もっと賢くなっているので何でも教えてください✨`
      : `こんにちは！先生、今日は「${title}」について教えてください！私、ちゃんと理解できるかドキドキですが頑張ります✨`;

    setMessages([
      {
        role: "assistant",
        content: greeting,
      },
    ]);
  };

  const handleBackToHome = () => {
    setCurrentScreen("home");
    setMessages([]);
    setContextInfo("");
    setSummaryText("");
    setSelectedLog(null);
  };

  // 授業終了（まとめ作成 ＆ レベルアップ判定）
  const handleGenerateSummary = async () => {
    setIsSummarizing(true);
    try {
      const res = await fetch("/api/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          history: messages, 
          contextInfo: contextInfo,
          action: "summary"
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "まとめの生成に失敗しました");

      const generatedSummary = data.text;
      setSummaryText(generatedSummary);
      setCurrentScreen("summary");

      const newLog: LessonLog = {
        id: Date.now().toString(),
        title: displayTitle,
        contextInfo: contextInfo,
        messages: messages,
        summaryText: generatedSummary,
        createdAt: new Date().toLocaleDateString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }),
      };

      setLessonLogs((prev) => [newLog, ...prev]);

      const newExp = exp + 30;
      const currentLevel = level;
      if (newExp >= 100) {
        const nextLvl = currentLevel + 1;
        setLevel(nextLvl);
        setExp(newExp - 100);
        setLeveledUpInfo({ oldLevel: currentLevel, newLevel: nextLvl });
        setShowLevelUpModal(true);
      } else {
        setExp(newExp);
      }
      setStreak((prev) => prev + 1);

    } catch (err: any) {
      alert(`エラー: ${err.message}`);
    } finally {
      setIsSummarizing(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userMessage = input;
    setInput("");
    
    const currentHistory = [...messages];
    setMessages((prev) => [...prev, { role: "user", content: userMessage }]);
    setLoading(true);

    try {
      const res = await fetch("/api/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          history: currentHistory, 
          newMessage: userMessage, 
          contextInfo: contextInfo 
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "エラーが発生しました");

      setMessages((prev) => [...prev, { role: "assistant", content: data.text }]);
    } catch (err: any) {
      setMessages((prev) => [...prev, { role: "assistant", content: `エラー: ${err.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  // 履歴をクリックしたとき（詳細画面へ）
  const handleViewLog = (log: LessonLog) => {
    setSelectedLog(log);
    setDisplayTitle(log.title);
    setContextInfo(log.contextInfo);
    setMessages(log.messages);
    setSummaryText(log.summaryText);
    setCurrentScreen("detail");
  };

  // 🌟 過去の履歴からチャットを再開する
  const handleResumeChat = () => {
    setCurrentScreen("chat");
  };

  // 1. ホーム・「連続記録＆育成」画面・履歴一覧画面
  if (currentScreen === "home" || currentScreen === "status" || currentScreen === "history") {
    return (
      <main className="min-h-screen bg-gradient-to-b from-emerald-50/60 to-white flex flex-col items-center justify-between p-6 pb-24 relative">
        
        {/* レベルアップお祝いモーダル */}
        {showLevelUpModal && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
            <div className="bg-white rounded-3xl p-8 max-w-sm w-full text-center space-y-4 shadow-2xl border-4 border-emerald-400">
              <div className="text-5xl animate-bounce">🎉</div>
              <h2 className="text-2xl font-black text-gray-800">LEVEL UP!</h2>
              <p className="text-sm text-emerald-600 font-bold">
                まめっ子が <span className="text-lg">Lv.{leveledUpInfo.newLevel}</span> になりました！
              </p>
              <p className="text-xs text-gray-500 bg-emerald-50 p-3 rounded-2xl">
                「先生のおかげで、ボクすごく賢くなりました！これからもたくさん教えてくださいね✨」
              </p>
              <button
                onClick={() => setShowLevelUpModal(false)}
                className="w-full bg-emerald-600 text-white font-extrabold py-3.5 rounded-2xl shadow-md hover:bg-emerald-700 transition cursor-pointer"
              >
                やったね！
              </button>
            </div>
          </div>
        )}

        <div className="w-full max-w-xl space-y-6 mt-6">
          
          {/* 上部ステータスカード */}
          <div className="bg-white rounded-3xl p-5 shadow-sm border border-emerald-100 flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 flex items-center justify-center text-2xl shadow-inner">
                🌱
              </div>
              <div>
                <div className="text-xs font-bold text-emerald-600 uppercase tracking-wider">{getStudentTitle(level)}</div>
                <div className="text-lg font-extrabold text-gray-800">Lv.{level} まめっ子</div>
              </div>
            </div>
            
            <div className="flex items-center space-x-6 text-right">
              <div>
                <div className="text-xs text-gray-400">連続学習</div>
                <div className="text-base font-bold text-orange-500">🔥 {streak} 日連続</div>
              </div>
              <div className="border-l pl-4 border-gray-100">
                <div className="text-xs text-gray-400">EXP</div>
                <div className="text-base font-bold text-gray-700">{exp} / 100</div>
              </div>
            </div>
          </div>

          {/* ホーム画面 */}
          {currentScreen === "home" && (
            <div className="bg-white rounded-3xl shadow-sm border border-emerald-100 p-8 space-y-6 animate-in fade-in duration-200">
              <div className="text-center space-y-2">
                <h1 className="text-2xl font-extrabold text-gray-800">AIに教える（ELI5）</h1>
                <p className="text-sm text-gray-500">あなたが先生になって教えることで、知識が定着します。</p>
              </div>

              <div className="flex p-1 bg-gray-100 rounded-2xl">
                {(["text", "isbn", "pdf"] as const).map((type) => (
                  <button
                    key={type}
                    onClick={() => setInputType(type)}
                    className={`flex-1 py-3 text-sm font-bold rounded-xl transition-all cursor-pointer ${
                      inputType === type
                        ? "bg-white text-emerald-600 shadow-sm"
                        : "text-gray-500 hover:text-gray-700"
                    }`}
                  >
                    {type === "text" ? "📝 テキスト入力" : type === "isbn" ? "📚 ISBN" : "📄 PDF"}
                  </button>
                ))}
              </div>

              <div className="min-h-[220px]">
                {inputType === "text" && (
                  <div className="space-y-4">
                    <div className="flex justify-between items-center">
                      <label className="text-xs font-bold text-gray-600">教えたい文章や要点を貼り付け</label>
                      <button
                        onClick={() => setTextValue("電子商取引法におけるダークパターンとは、消費者を欺いて意図しない購入や契約をさせるウェブサイトのデザイン手法のことです。例えば、解約ボタンを極端に分かりにくくする手口などがあります。")}
                        className="text-xs font-bold text-emerald-600 hover:underline cursor-pointer bg-emerald-50 px-2.5 py-1 rounded-lg"
                      >
                        ✨ サンプル文章を挿入
                      </button>
                    </div>
                    <textarea
                      placeholder="ここに法律の条文、本の要約、まとめたいノートの文章などを貼り付けてください..."
                      value={textValue}
                      onChange={(e) => setTextValue(e.target.value)}
                      className="w-full h-40 border border-gray-200 rounded-2xl p-4 focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-gray-50/50 resize-none text-sm leading-relaxed"
                    />
                    <button
                      onClick={handleStartTeaching}
                      disabled={!textValue.trim()}
                      className="w-full bg-emerald-600 text-white font-extrabold py-4 rounded-2xl shadow-md shadow-emerald-600/20 hover:bg-emerald-700 transition duration-200 cursor-pointer disabled:opacity-50"
                    >
                      この内容で教え始める →
                    </button>
                  </div>
                )}

                {inputType === "isbn" && (
                  <div className="space-y-6">
                    <div className="flex gap-2">
                      <select
                        value={isbnRegion}
                        onChange={(e) => setIsbnRegion(e.target.value as "japan" | "world")}
                        className="border border-gray-200 rounded-2xl px-3 py-3 bg-gray-50 text-gray-700 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 shrink-0"
                      >
                        <option value="japan">日本の本</option>
                        <option value="world">世界の本</option>
                      </select>
                      <input
                        type="text"
                        placeholder="ISBNコードを入力"
                        value={isbnValue}
                        onChange={(e) => setIsbnValue(e.target.value)}
                        className="flex-1 border border-gray-200 rounded-2xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-gray-50 text-sm"
                      />
                      <button
                        onClick={handleSearchBook}
                        disabled={isSearching}
                        className="bg-gray-800 text-white px-6 py-3 rounded-2xl font-bold hover:bg-gray-700 transition disabled:opacity-50 shrink-0 cursor-pointer text-sm"
                      >
                        {isSearching ? "検索中..." : "検索"}
                      </button>
                    </div>

                    {bookData && (
                      <div className="p-4 border border-emerald-100 bg-emerald-50/30 rounded-2xl flex gap-4 items-center">
                        {bookData.thumbnail ? (
                          <img src={bookData.thumbnail} alt="表紙" className="w-16 h-auto object-cover rounded shadow-sm" />
                        ) : (
                          <div className="w-16 h-24 bg-gray-200 rounded flex items-center justify-center text-xs text-gray-500 shadow-sm">No Image</div>
                        )}
                        <div className="flex-1">
                          <h3 className="font-bold text-gray-800 line-clamp-2 text-sm">{bookData.title}</h3>
                          <p className="text-xs text-gray-500 mt-1">{bookData.author}</p>
                        </div>
                      </div>
                    )}

                    {bookData && (
                      <button
                        onClick={handleStartTeaching}
                        className="w-full bg-emerald-600 text-white font-extrabold py-4 rounded-2xl shadow-md shadow-emerald-600/20 hover:bg-emerald-700 transition duration-200 cursor-pointer"
                      >
                        この本について教える →
                      </button>
                    )}
                  </div>
                )}

                {inputType === "pdf" && (
                  <div className="space-y-6">
                    <div className="border-2 border-dashed border-gray-200 rounded-2xl p-8 text-center bg-gray-50/50 hover:bg-gray-100/50 transition">
                      <input
                        type="file"
                        accept=".pdf"
                        onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                        className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 cursor-pointer"
                      />
                    </div>
                    {pdfFile && (
                      <button
                        onClick={handleStartTeaching}
                        className="w-full bg-emerald-600 text-white font-extrabold py-4 rounded-2xl shadow-md shadow-emerald-600/20 hover:bg-emerald-700 transition duration-200 cursor-pointer"
                      >
                        このPDFについて教える →
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 連続記録とキャラクター育成をまとめた統合画面 */}
          {currentScreen === "status" && (
            <div className="space-y-6 animate-in fade-in duration-200">
              
              {/* 連続記録セクション */}
              <div className="bg-white rounded-3xl shadow-sm border border-orange-100 p-6 text-center space-y-3">
                <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-orange-100 text-3xl shadow-inner">
                  🔥
                </div>
                <h2 className="text-xl font-extrabold text-gray-800">連続学習ストリーク</h2>
                <div className="p-4 bg-orange-50 border border-orange-100 rounded-2xl space-y-1">
                  <div className="text-xs font-bold text-orange-600 uppercase">現在の連続記録</div>
                  <div className="text-3xl font-black text-orange-500">{streak} 日連続達成中！</div>
                  <p className="text-xs text-gray-500">毎日AI生徒に教えることで習慣化が進みます。</p>
                </div>
              </div>

              {/* キャラクター育成セクション */}
              <div className="bg-white rounded-3xl shadow-sm border border-emerald-100 p-6 text-center space-y-4">
                <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-emerald-100 text-3xl shadow-inner">
                  🌱
                </div>
                <h2 className="text-xl font-extrabold text-gray-800">AI生徒：まめっ子</h2>
                <div className="p-4 bg-emerald-50 border border-emerald-100 rounded-2xl space-y-3 text-left">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-bold text-gray-700">現在の称号</span>
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-full">{getStudentTitle(level)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-bold text-gray-700">現在のレベル</span>
                    <span className="text-lg font-extrabold text-emerald-600">Lv. {level}</span>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-gray-500">
                      <span>次のレベルまで</span>
                      <span>{exp} / 100 EXP</span>
                    </div>
                    <div className="w-full bg-gray-200 h-3 rounded-full overflow-hidden">
                      <div className="bg-emerald-500 h-full transition-all duration-300" style={{ width: `${exp}%` }}></div>
                    </div>
                  </div>
                  <p className="text-xs text-gray-500 pt-2 border-t border-emerald-100">
                    先生（あなた）が丁寧に教えるほど、AI生徒の理解度が上がりもっと賢く成長します！
                  </p>
                </div>
              </div>

            </div>
          )}

          {/* 学習履歴一覧画面 */}
          {currentScreen === "history" && (
            <div className="bg-white rounded-3xl shadow-sm border border-emerald-100 p-6 space-y-4 animate-in fade-in duration-200">
              <div className="text-center space-y-1">
                <h2 className="text-xl font-extrabold text-gray-800">学習の足跡（履歴）</h2>
                <p className="text-xs text-gray-500">この端末に保存された過去の授業ログ一覧です。</p>
              </div>

              {lessonLogs.length === 0 ? (
                <div className="text-center py-10 text-gray-400 text-sm">
                  まだ授業の記録がありません。<br />教材を教えて「授業を終わる」を押すとここに保存されます！
                </div>
              ) : (
                <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                  {lessonLogs.map((log) => (
                    <div
                      key={log.id}
                      onClick={() => handleViewLog(log)}
                      className="p-4 border border-emerald-100 bg-emerald-50/20 rounded-2xl hover:bg-emerald-50 transition cursor-pointer flex justify-between items-center"
                    >
                      <div className="space-y-1 pr-2">
                        <div className="text-xs text-emerald-600 font-bold">{log.createdAt}</div>
                        <div className="text-sm font-extrabold text-gray-800 truncate max-w-[260px]">{log.title}</div>
                      </div>
                      <span className="text-xs bg-emerald-600 text-white font-bold px-3 py-1.5 rounded-xl shrink-0">確認する →</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

        </div>

        {/* 画面下部の固定切り替えボタン */}
        <nav className="fixed bottom-0 left-0 right-0 max-w-xl mx-auto bg-white/90 backdrop-blur-md border-t border-gray-100 p-2 flex justify-around items-center shadow-lg rounded-t-3xl z-40">
          <button
            onClick={() => setCurrentScreen("home")}
            className={`flex flex-col items-center flex-1 py-2 text-[11px] font-bold transition cursor-pointer ${
              currentScreen === "home" ? "text-emerald-600" : "text-gray-400 hover:text-gray-600"
            }`}
          >
            <span className="text-lg mb-0.5">📚</span>
            <span>教える</span>
          </button>

          <button
            onClick={() => setCurrentScreen("status")}
            className={`flex flex-col items-center flex-1 py-2 text-[11px] font-bold transition cursor-pointer ${
              currentScreen === "status" ? "text-orange-500" : "text-gray-400 hover:text-gray-600"
            }`}
          >
            <span className="text-lg mb-0.5">🔥🌱</span>
            <span>連続記録 & 育成</span>
          </button>

          <button
            onClick={() => setCurrentScreen("history")}
            className={`flex flex-col items-center flex-1 py-2 text-[11px] font-bold transition cursor-pointer ${
              currentScreen === "history" ? "text-emerald-600" : "text-gray-400 hover:text-gray-600"
            }`}
          >
            <span className="text-lg mb-0.5">📜</span>
            <span>学習履歴</span>
          </button>
        </nav>
      </main>
    );
  }

  // 2. チャット画面
  if (currentScreen === "chat") {
    return (
      <main className="flex flex-col h-screen max-w-2xl mx-auto bg-white shadow-sm border-x border-gray-100">
        <header className="flex items-center justify-between px-6 py-4 border-b bg-white">
          <button
            onClick={handleBackToHome}
            className="text-gray-500 font-bold text-sm hover:text-gray-700 flex items-center cursor-pointer"
          >
            ← 終了
          </button>
          <div className="text-center">
            <h1 className="text-xs font-bold text-emerald-600 uppercase">AI生徒育成中 (Lv.{level})</h1>
            <h2 className="text-sm font-extrabold text-gray-800 truncate max-w-[200px]">{displayTitle}</h2>
          </div>
          <button
            onClick={handleGenerateSummary}
            disabled={isSummarizing}
            className="bg-emerald-600 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl hover:bg-emerald-700 transition cursor-pointer disabled:opacity-50 shadow-sm shadow-emerald-600/20"
          >
            {isSummarizing ? "まとめ中..." : "授業を終わる ✨"}
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-gray-50/40">
          {messages.map((msg, index) => (
            <div key={index} className={`flex items-start space-x-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
              {msg.role === "assistant" && (
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 flex items-center justify-center text-lg shadow-sm shrink-0 border border-emerald-200">🌱</div>
              )}
              <div className={`rounded-2xl p-4 max-w-[85%] text-sm md:text-base leading-relaxed whitespace-pre-wrap ${
                  msg.role === "user" ? "bg-emerald-600 text-white rounded-tr-sm shadow-md shadow-emerald-600/10" : "bg-white text-gray-800 shadow-sm border border-gray-100 rounded-tl-sm"
              }`}>
                {msg.role === "assistant" && <span className="font-bold text-emerald-700 block text-xs mb-1">AI生徒（まめっ子）</span>}
                {msg.content}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex items-start space-x-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-100 flex items-center justify-center text-lg shadow-sm shrink-0 border border-emerald-200">🌱</div>
              <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 text-gray-400 text-sm animate-pulse">
                AI生徒が一生懸命考えています...
              </div>
            </div>
          )}
        </div>

        <footer className="p-4 bg-white border-t">
          <form onSubmit={handleSendMessage} className="flex gap-3">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="AI生徒にわかりやすく教えてあげる..."
              className="flex-1 border border-gray-200 rounded-2xl px-5 py-3.5 text-sm md:text-base focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-gray-50/50"
            />
            <button
              type="submit"
              disabled={loading}
              className="bg-emerald-600 text-white px-8 py-3.5 rounded-2xl font-extrabold text-sm md:text-base hover:bg-emerald-700 transition disabled:opacity-50 cursor-pointer shadow-md shadow-emerald-600/20"
            >
              送信
            </button>
          </form>
        </footer>
      </main>
    );
  }

  // 3. まとめ（サマリー）画面
  if (currentScreen === "summary") {
    return (
      <main className="min-h-screen bg-gradient-to-b from-emerald-50/60 to-white flex flex-col items-center p-6 pb-12">
        <div className="w-full max-w-xl bg-white rounded-3xl shadow-sm border border-emerald-100 p-8 space-y-6 mt-6">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-emerald-100 mb-2 shadow-inner">
              <span className="text-4xl">🎉</span>
            </div>
            <h1 className="text-2xl font-extrabold text-gray-800">授業の振り返り・まとめ</h1>
            <p className="text-sm text-gray-500">この端末（ブラウザ）に安全に保存されました (+30 EXP獲得!)</p>
          </div>

          <div className="bg-emerald-50/50 border border-emerald-100 rounded-2xl p-6 text-sm text-gray-800 leading-relaxed whitespace-pre-wrap shadow-inner">
            {summaryText}
          </div>

          <button
            onClick={handleBackToHome}
            className="w-full bg-emerald-600 text-white font-extrabold py-4 rounded-2xl shadow-md shadow-emerald-600/20 hover:bg-emerald-700 transition duration-200 cursor-pointer"
          >
            ホームに戻る →
          </button>
        </div>
      </main>
    );
  }

  // 4. 🌟 履歴詳細画面（ここから「チャットの続きを再開する」ができます）
  return (
    <main className="min-h-screen bg-gradient-to-b from-emerald-50/60 to-white flex flex-col items-center p-6 pb-12">
      <div className="w-full max-w-xl bg-white rounded-3xl shadow-sm border border-emerald-100 p-8 space-y-6 mt-6">
        <div className="flex justify-between items-center">
          <button
            onClick={() => setCurrentScreen("history")}
            className="text-gray-500 font-bold text-sm hover:text-gray-700 cursor-pointer"
          >
            ← 履歴一覧に戻る
          </button>
          <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-3 py-1 rounded-full">
            {selectedLog?.createdAt}
          </span>
        </div>

        <div className="text-center space-y-1">
          <h1 className="text-xl font-extrabold text-gray-800">{displayTitle}</h1>
          <p className="text-xs text-gray-500">過去の授業のまとめと対話ログ</p>
        </div>

        <div className="bg-emerald-50/50 border border-emerald-100 rounded-2xl p-6 text-sm text-gray-800 leading-relaxed whitespace-pre-wrap shadow-inner">
          <span className="font-bold text-emerald-700 block mb-2 text-xs uppercase">【授業のまとめ】</span>
          {summaryText}
        </div>

        <div className="space-y-3 pt-2">
          <button
            onClick={handleResumeChat}
            className="w-full bg-emerald-600 text-white font-extrabold py-4 rounded-2xl shadow-md shadow-emerald-600/20 hover:bg-emerald-700 transition duration-200 cursor-pointer"
          >
            この授業のチャットの続きを再開する 💬 →
          </button>
          <button
            onClick={handleBackToHome}
            className="w-full bg-gray-100 text-gray-700 font-bold py-3 rounded-2xl hover:bg-gray-200 transition duration-200 cursor-pointer text-sm"
          >
            ホームに戻る
          </button>
        </div>
      </div>
    </main>
  );
}
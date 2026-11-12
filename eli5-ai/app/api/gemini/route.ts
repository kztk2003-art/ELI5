import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";

export async function POST(request: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "API設定エラー" }, { status: 500 });
    }

    const ai = new GoogleGenAI({ apiKey: apiKey });
    const { history, newMessage, contextInfo, action } = await request.json();

    // 🌟 「まとめ」を要求された場合の処理
    if (action === "summary") {
      const summaryPrompt = `
これまでのあなた（AI生徒）と先生（ユーザー）の会話履歴を元に、今日の授業の成果をまとめてください。
以下のフォーマットで出力してください。

【今日の授業のまとめ】
- 教わった主な内容: （簡潔に）
- あなた（AI生徒）が理解できたこと: （簡潔に）
- 先生の教え方の良かった点・素晴らしかった点: （褒める）
`;

      const contents = history.map((msg: any) => ({
        role: msg.role === "assistant" ? "model" : "user",
        parts: [{ text: msg.content }]
      }));
      contents.push({ role: "user", parts: [{ text: summaryPrompt }] });

      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: contents,
      });

      return NextResponse.json({ text: response.text || "まとめの生成に失敗しました。" });
    }

    // 普段のチャット処理
    const systemInstruction = `
あなたは「学習意欲が旺盛なAI生徒」です。ユーザーはあなたに知識を教える「先生」です。
以下のルールに絶対に従って対話してください。

【ルール】
- 返答は必ず「3行以内（短く簡潔）」にまとめてください。長文は禁止です。
- 自分から先に答えや解説を長々と書かないでください。
- わからないことは「先生、〇〇ってどういう意味ですか？」と短く質問してください。
- わかったときは「なるほど！」と簡単に要約してください。

【今回の学習対象教材】
${contextInfo}
`;

    const contents = history.map((msg: any) => ({
      role: msg.role === "assistant" ? "model" : "user",
      parts: [{ text: msg.content }]
    }));
    contents.push({ role: "user", parts: [{ text: newMessage }] });

    const maxRetries = 3;
    let delay = 1000;

    for (let i = 0; i < maxRetries; i++) {
      try {
        const response = await ai.models.generateContent({
          model: "gemini-3.8-flash",
          contents: contents,
          config: { systemInstruction: systemInstruction }
        });

        const aiText = response.text;
        if (!aiText) throw new Error("Empty response");
        
        return NextResponse.json({ text: aiText });
        
      } catch (error: any) {
        const errorString = error.message || "";
        if (errorString.includes("503") || errorString.includes("high demand") || errorString.includes("UNAVAILABLE")) {
          if (i === maxRetries - 1) throw error;
          await new Promise(resolve => setTimeout(resolve, delay));
          delay *= 2; 
        } else {
          throw error;
        }
      }
    }
    
  } catch (error: any) {
    console.error("System Error:", error);
    return NextResponse.json({ 
      error: "現在AI生徒の頭の中が少し混み合っています。数秒待ってからもう一度送信してみてください！" 
    }, { status: 503 });
  }
}
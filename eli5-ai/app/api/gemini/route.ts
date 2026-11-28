import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

async function generateWithRetry(params: any, maxRetries = 3, delayMs = 2000) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (error: any) {
      if (attempt === maxRetries || (error.status !== 503 && !error.message?.includes("503"))) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
    }
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { history, newMessage, contextInfo, action, questions, userAnswer } = body;

    if (action === "generate_test") {
      const prompt = `
これまでの授業のやり取りと教材の情報を基に、先生（ユーザー）が教えた内容が本当に身についているかを確認するための「確認テスト（記述式問題2〜3問）」を作成してください。

${contextInfo}

【これまでのチャット履歴】
${JSON.stringify(history)}
`;

      const response = await generateWithRetry({
        model: "gemini-3.8-flash",
        contents: prompt,
      });

      return NextResponse.json({ text: response.text });
    }

    if (action === "grade_test") {
      const prompt = `
以下の確認問題に対して、先生（ユーザー）が提出した解答を採点し、良かった点や分かりやすかった点、さらに理解を深めるためのアドバイスを、AI生徒（まめっ子）の視点または客観的な評価として丁寧かつ肯定的にフィードバックしてください。

【確認問題】
${questions}

【先生の解答】
${userAnswer}
`;

      const response = await generateWithRetry({
        model: "gemini-3.8-flash",
        contents: prompt,
      });

      return NextResponse.json({ text: response.text });
    }

    if (action === "summary") {
      const prompt = `
以下の授業のやり取りと教材の情報を基に、先生（ユーザー）が教えた内容の分かりやすい「まとめ」を作成してください。
AI生徒（まめっ子）が何を学び、どう理解したかの振り返りも含めてください。

${contextInfo}

【これまでのチャット履歴】
${JSON.stringify(history)}
`;

      const response = await generateWithRetry({
        model: "gemini-3.8-flash",
        contents: prompt,
      });

      return NextResponse.json({ text: response.text });
    }

    const systemInstruction = `
あなたは「まめっ子」という名前のAIの生徒です。
ユーザーは「先生」です。以下の教材やテーマについて、先生から教えてもらいます。

【今回の教材・コンテキスト情報】
${contextInfo}

【ルール】
- まだよく理解できていない素直で熱心な生徒として振る舞ってください。
- 先生（ユーザー）の解説に対して、「なるほど！そういうことですか！✨」「分かりやすいです！」など、生き生きとしたリアクションを返してください。
- 分からないところがあれば、素直に質問したり、自分の言葉で言い換えて理解を確認したりしてください。
`;

    const contents = [
      ...history.map((msg: any) => ({
        role: msg.role === "user" ? "user" : "model",
        parts: [{ text: msg.content }],
      })),
      {
        role: "user",
        parts: [{ text: newMessage }],
      },
    ];

    const response = await generateWithRetry({
      model: "gemini-3.8-flash",
      contents: contents,
      config: {
        systemInstruction: systemInstruction,
      },
    });

    return NextResponse.json({ text: response.text });
  } catch (error: any) {
    console.error("Gemini API Error:", error);
    return NextResponse.json({ error: error.message || "サーバーが混雑しています。数秒後に再度送信してください。" }, { status: 500 });
  }
}
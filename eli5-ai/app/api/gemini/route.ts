import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

async function generateWithRetry(
  params: Parameters<typeof ai.models.generateContent>[0],
  maxRetries = 3,
  delayMs = 2000
) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const res = await ai.models.generateContent(params);
      if (res) {
        return res;
      }
      throw new Error("Gemini API から空の応答が返りました。");
    } catch (error: any) {
      const status = error?.status ?? error?.response?.status;
      const message = String(error?.message ?? "");
      if (attempt === maxRetries || (status !== 503 && !message.includes("503"))) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
    }
  }
  throw new Error("APIリクエストの再試行上限に達しました。");
}

function buildContents(history: any[] | undefined, newMessage: string | undefined) {
  const contents: Array<{ role: string; parts: Array<{ text: string }> }> = [];

  if (Array.isArray(history)) {
    for (const item of history) {
      const role = item?.role === "model" || item?.role === "assistant" ? "model" : "user";
      const text =
        typeof item?.text === "string"
          ? item.text
          : typeof item?.content === "string"
          ? item.content
          : Array.isArray(item?.parts)
          ? item.parts.map((p: any) => p?.text ?? "").join("")
          : "";
      if (text.trim()) {
        contents.push({ role, parts: [{ text }] });
      }
    }
  }

  if (typeof newMessage === "string" && newMessage.trim()) {
    contents.push({ role: "user", parts: [{ text: newMessage }] });
  }

  return contents;
}

export async function POST(req: NextRequest) {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY が設定されていません。" },
        { status: 500 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { action, history, newMessage, topic, questions, userAnswer, systemInstruction } = body ?? {};

    if (action === "grade_test") {
      const prompt = `以下の確認問題と先生の解答をもとに、分かりやすく丁寧に採点とフィードバックを行ってください。

【確認問題】
${questions ?? ""}

【先生の解答】
${userAnswer ?? ""}`;

      const response = await generateWithRetry({
        model: "gemini-2.5-flash",
        contents: prompt,
        config: {
          systemInstruction:
            typeof systemInstruction === "string" && systemInstruction.trim()
              ? systemInstruction
              : "あなたは教わる側のAI生徒「まめっ子」です。先生（ユーザー）の説明や解答を受け取り、分かりやすく前向きにフィードバックしてください。",
        },
      });

      const text = response.text ?? "";
      return NextResponse.json({
        text,
        result: text,
      });
    }

    if (action === "summary") {
      const contents = buildContents(
        history,
        newMessage ??
          (topic
            ? `「${topic}」についてのこれまでのやり取りを、重要ポイントと次の学習ステップにまとめてください。`
            : "これまでのやり取りを分かりやすくまとめてください。")
      );

      const response = await generateWithRetry({
        model: "gemini-2.5-flash",
        contents: contents.length > 0 ? contents : "これまでのやり取りを分かりやすくまとめてください。",
        config: {
          systemInstruction:
            typeof systemInstruction === "string" && systemInstruction.trim()
              ? systemInstruction
              : "あなたは学習アシスタントです。会話内容から要点を整理し、簡潔で分かりやすいまとめを作成してください。",
        },
      });

      const text = response.text ?? "";
      return NextResponse.json({
        text,
        summary: text,
      });
    }

    const contents = buildContents(history, newMessage);
    if (contents.length === 0) {
      return NextResponse.json(
        { error: "送信するメッセージが空です。" },
        { status: 400 }
      );
    }

    const response = await generateWithRetry({
      model: "gemini-2.5-flash",
      contents,
      config: {
        systemInstruction:
          typeof systemInstruction === "string" && systemInstruction.trim()
            ? systemInstruction
            : "あなたは教わる側のAI生徒「まめっ子」です。先生（ユーザー）に教わりながら、噛み砕いて質問したり理解を確認したりしてください。",
      },
    });

    const text = response.text ?? "";
    return NextResponse.json({
      text,
      reply: text,
    });
  } catch (error: any) {
    console.error("Gemini API Error:", error);
    return NextResponse.json(
      { error: error?.message || "Gemini API の処理中にエラーが発生しました。" },
      { status: 500 }
    );
  }
}
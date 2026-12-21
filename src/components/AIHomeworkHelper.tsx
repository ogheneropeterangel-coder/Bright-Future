import React, { useState } from 'react';
import { GoogleGenAI, Type } from "@google/genai";
import { Send, Loader2, BookOpen, Lightbulb, MessageSquare } from 'lucide-react';
import ReactMarkdown from 'react-markdown';

export default function AIHomeworkHelper() {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<{ answer: string; examples: string[] } | null>(null);

  async function askAI() {
    if (!question.trim()) return;
    setLoading(true);
    setResponse(null);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const model = "gemini-3.1-pro-preview";

      const prompt = `You are a helpful Study Assistant for students.
      A student has asked the following question: "${question}"

      Please provide:
      1. A clear and simplified explanation that is easy for a student to understand.
      2. 2-3 practical, real-world examples that illustrate the concept.`;

      const result = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              answer: {
                type: Type.STRING,
                description: "A clear and simplified answer that is easy for a student to understand (markdown supported)."
              },
              examples: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "2-3 practical, real-world examples that illustrate the concept."
              }
            },
            required: ["answer", "examples"]
          }
        }
      });

      const text = result.text;
      if (text) {
        const parsed = JSON.parse(text);
        setResponse(parsed);
      }
    } catch (error) {
      console.error('AI Error:', error);
      setResponse({
        answer: "Unable to process your question right now. Please try again shortly.",
        examples: []
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-[#1B4FD8] rounded-lg flex items-center justify-center text-white shrink-0">
            <BookOpen className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#1E293B]">Study Assistant</h2>
            <p className="text-xs text-slate-500">Ask any subject question for clear explanations and examples.</p>
          </div>
        </div>
      </div>

      <div className="p-6 space-y-5">
        <div className="space-y-3">
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Type your question here (e.g., How do plants make food through photosynthesis?)"
            className="w-full h-28 p-3.5 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#1B4FD8]/20 focus:border-[#1B4FD8] focus:bg-white outline-none transition-all text-sm text-[#1E293B] placeholder:text-slate-400 resize-none"
          />
          <div className="flex justify-end">
            <button
              onClick={askAI}
              disabled={loading || !question.trim()}
              className="px-4 py-2 bg-[#1B4FD8] hover:bg-[#1846C2] text-white rounded-lg text-sm font-semibold transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>{loading ? 'Preparing Answer...' : 'Ask Question'}</span>
            </button>
          </div>
        </div>

        {loading && (
          <div className="flex items-center gap-3 py-6 justify-center text-sm text-slate-500 border-t border-slate-100">
            <Loader2 className="w-4 h-4 animate-spin text-[#1B4FD8]" />
            <span>Gathering explanation and examples...</span>
          </div>
        )}

        {response && (
          <div className="space-y-4 pt-4 border-t border-slate-200">
            <div className="p-5 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1B4FD8]">
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Explanation</span>
              </div>
              <div className="prose prose-sm max-w-none text-slate-700 leading-relaxed">
                <ReactMarkdown>{response.answer}</ReactMarkdown>
              </div>
            </div>

            {response.examples.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {response.examples.map((example, index) => (
                  <div
                    key={index}
                    className="p-4 bg-white border border-slate-200 rounded-lg space-y-1.5"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1B4FD8]">
                      <Lightbulb className="w-3.5 h-3.5" />
                      <span>Example {index + 1}</span>
                    </div>
                    <p className="text-sm text-slate-600 leading-relaxed">{example}</p>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end">
              <button
                onClick={() => {
                  setQuestion('');
                  setResponse(null);
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-200 transition-colors"
              >
                Ask Another Question
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

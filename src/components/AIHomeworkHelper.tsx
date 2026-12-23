import React, { useState } from 'react';
import { Send, Loader2, BookOpen, Lightbulb, MessageSquare, AlertCircle } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { supabase } from '../lib/supabase';

export default function AIHomeworkHelper() {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<{ answer: string; examples: string[] } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function askAI() {
    if (!question.trim()) return;
    setLoading(true);
    setResponse(null);
    setErrorMessage(null);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/ai/study-helper', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({ question: question.trim() }),
      });

      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || 'Unable to process your question right now.');
      }

      setResponse({
        answer: payload.answer || '',
        examples: Array.isArray(payload.examples) ? payload.examples : [],
      });
    } catch (error: any) {
      console.error('AI Error:', error);
      setErrorMessage(error?.message || 'Unable to process your question right now. Please try again.');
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

        {errorMessage && (
          <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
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
                  setErrorMessage(null);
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

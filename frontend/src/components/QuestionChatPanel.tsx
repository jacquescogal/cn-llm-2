import { useEffect, useRef, useState } from "react";
import { ChatMessage, sendQuestionChat } from "../api";
import { applyToneNumberInput } from "../utils/toneInput";

interface QuestionChatPanelProps {
  questionId: number;
  visible: boolean;
  onClose: () => void;
}

const QuestionChatPanel = ({ questionId, visible, onClose }: QuestionChatPanelProps) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setMessages([]);
    setInput("");
    setStatus("");
  }, [questionId]);

  useEffect(() => {
    if (!visible) {
      return;
    }
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, visible]);

  const handleSend = async () => {
    const trimmed = input.trim();
    if (!trimmed || loading) {
      return;
    }
    const next = [...messages, { role: "user", content: trimmed }];
    setMessages(next);
    setInput("");
    setStatus("");
    setLoading(true);
    try {
      const response = await sendQuestionChat(questionId, next);
      setMessages((prev) => [...prev, { role: "assistant", content: response.message }]);
    } catch (err) {
      setStatus("Chat unavailable right now.");
    } finally {
      setLoading(false);
    }
  };

  if (!visible) {
    return null;
  }

  return (
    <div className="absolute right-0 top-0 !mt-0 flex h-full w-80 translate-x-[calc(100%+16px)] flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold text-slate-800">Ask about this question</div>
        <button className="text-xs text-slate-500 hover:text-slate-700" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="mt-3 flex flex-1 flex-col overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
        <div className="flex-1 overflow-y-auto p-3 text-sm text-slate-700">
          {messages.length === 0 && (
            <div className="text-xs text-slate-500">Ask a follow-up about this card.</div>
          )}
          <div className="space-y-3">
            {messages.map((msg, idx) => (
              <div
                key={`${msg.role}-${idx}`}
                className={[
                  "max-w-[85%] rounded-lg px-3 py-2",
                  msg.role === "user"
                    ? "ml-auto bg-slate-900 text-white"
                    : "bg-white text-slate-700 shadow"
                ].join(" ")}
              >
                {msg.content}
              </div>
            ))}
            {loading && (
              <div className="w-fit rounded-lg bg-white px-3 py-2 text-xs text-slate-500 shadow">
                Thinking...
              </div>
            )}
            <div ref={endRef} />
          </div>
        </div>
        <div className="border-t border-slate-200 bg-white p-2">
          <textarea
            ref={inputRef}
            className="min-h-[64px] w-full rounded-md border border-slate-200 px-2 py-2 text-sm"
            placeholder="Ask a question..."
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              const handled = applyToneNumberInput(event, input, setInput, inputRef);
              if (handled) {
                return;
              }
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                event.stopPropagation();
                handleSend();
              }
            }}
          />
          <div className="mt-2 flex items-center justify-between">
            {status && <div className="text-xs text-rose-500">{status}</div>}
            <button
              className={[
                "ml-auto rounded-md px-3 py-2 text-xs font-semibold transition",
                loading || !input.trim()
                  ? "cursor-not-allowed bg-slate-200 text-slate-500"
                  : "bg-slate-900 text-white hover:bg-slate-700"
              ].join(" ")}
              onClick={handleSend}
              disabled={loading || !input.trim()}
            >
              Send
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default QuestionChatPanel;

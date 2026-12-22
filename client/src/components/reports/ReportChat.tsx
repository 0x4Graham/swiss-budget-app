import { useState, useRef, useEffect } from 'react';
import { Send, MessageCircle, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/utils/cn';
import { chatWithReport, type ChatMessage } from '@/api/reports';

interface Props {
  year: number;
  month: number;
  monthName: string;
}

const SUGGESTIONS = [
  'Where did most of my money go?',
  'How can I reduce spending?',
  'Am I saving enough?',
  'What subscriptions am I paying for?',
  'Compare my dining out vs groceries',
];

export function ReportChat({ year, month, monthName }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  // Reset chat when month changes (adjusting state during render avoids a stale extra render)
  const periodKey = `${year}-${month}`;
  const [chatPeriod, setChatPeriod] = useState(periodKey);
  if (chatPeriod !== periodKey) {
    setChatPeriod(periodKey);
    setMessages([]);
    setInput('');
  }

  async function handleSend(question?: string) {
    const q = question || input.trim();
    if (!q || isLoading) return;

    const userMsg: ChatMessage = { role: 'user', content: q };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
      const answer = await chatWithReport(year, month, q, messages);
      setMessages((prev) => [...prev, { role: 'assistant', content: answer }]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: 'Sorry, something went wrong. Check that the server and Ollama are running.' },
      ]);
    } finally {
      setIsLoading(false);
    }
  }

  if (!isOpen) {
    return (
      <Button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 right-6 z-50 gap-2 rounded-full px-5 py-6 shadow-lg"
      >
        <MessageCircle className="size-5" />
        Ask about {monthName}
      </Button>
    );
  }

  return (
    <div className="fixed bottom-6 right-6 z-50 w-[420px] max-w-[calc(100vw-2rem)]">
      <Card className="flex flex-col overflow-hidden border-stone-200 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-100 bg-stone-50 px-4 py-3">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-amber-500" />
            <span className="text-sm font-medium text-stone-700">
              {monthName} {year} Assistant
            </span>
          </div>
          <Button variant="ghost" size="icon" className="size-7" onClick={() => setIsOpen(false)}>
            <X className="size-4" />
          </Button>
        </div>

        {/* Messages */}
        <div ref={scrollRef} className="flex flex-col gap-3 overflow-y-auto p-4" style={{ maxHeight: '400px', minHeight: '200px' }}>
          {messages.length === 0 && !isLoading ? (
            <div className="space-y-3">
              <p className="text-center text-xs text-stone-400">
                Ask anything about your {monthName} finances
              </p>
              <div className="flex flex-wrap justify-center gap-1.5">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => handleSend(s)}
                    className="rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs text-stone-600 transition-colors hover:border-stone-300 hover:bg-stone-50"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {messages.map((msg, i) => (
            <div
              key={i}
              className={cn(
                'max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed',
                msg.role === 'user'
                  ? 'ml-auto bg-stone-800 text-white'
                  : 'mr-auto bg-stone-100 text-stone-700'
              )}
            >
              {msg.content}
            </div>
          ))}

          {isLoading && (
            <div className="mr-auto flex items-center gap-2 rounded-2xl bg-stone-100 px-3.5 py-2.5">
              <div className="flex gap-1">
                <span className="size-1.5 animate-bounce rounded-full bg-stone-400" style={{ animationDelay: '0ms' }} />
                <span className="size-1.5 animate-bounce rounded-full bg-stone-400" style={{ animationDelay: '150ms' }} />
                <span className="size-1.5 animate-bounce rounded-full bg-stone-400" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          )}
        </div>

        {/* Input */}
        <CardContent className="border-t border-stone-100 p-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a question..."
              disabled={isLoading}
              className="flex-1 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm outline-none placeholder:text-stone-400 focus:border-stone-300 focus:ring-1 focus:ring-stone-200 disabled:opacity-50"
            />
            <Button
              type="submit"
              size="icon"
              disabled={!input.trim() || isLoading}
              className="size-10 shrink-0 rounded-xl"
            >
              <Send className="size-4" />
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

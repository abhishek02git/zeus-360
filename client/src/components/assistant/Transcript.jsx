// Read-only Ask Zeus transcript: enquiry thread block (AST-034) and the admin drawer's whole conversation (AST-415).
import { useState } from 'react';
import { ChevronRight, ChevronDown } from 'lucide-react';
import { AnswerBlock, QuestionBubble } from './Answer.jsx';

export function Transcript({ messages = [] }) {
  let lastQ = '';
  return (
    <div className="space-y-5">
      {messages.map(m => {
        if (m.role === 'question') { lastQ = m.text; return <QuestionBubble key={m.id} m={{ ...m, key: m.id }} />; }
        if (m.role === 'answer') return <AnswerBlock key={m.id} a={{ ...m, question: m.question || lastQ }} readOnly canHandoff={false} />;
        return null;
      })}
    </div>
  );
}

/** Collapsed "Ask Zeus conversation · n questions" block, first item of an enquiry thread. */
export function ConversationBlock({ conversation }) {
  const [open, setOpen] = useState(false);
  if (!conversation) return null;
  const n = conversation.turns ?? conversation.messages?.filter(m => m.role === 'question').length ?? 0;
  return (
    <div className="my-3 rounded-md border border-line">
      <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-small font-medium text-ink-900 hover:bg-canvas">
        {open ? <ChevronDown size={16} className="text-ink-500" aria-hidden /> : <ChevronRight size={16} className="text-ink-500" aria-hidden />}
        Ask Zeus conversation · {n} {n === 1 ? 'question' : 'questions'}
      </button>
      {open && <div className="border-t border-line px-3 py-4"><Transcript messages={conversation.messages} /></div>}
    </div>
  );
}

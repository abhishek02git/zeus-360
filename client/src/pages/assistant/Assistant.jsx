// Ask Zeus full page (spec 4): /assistant (new conversation) and /assistant/:id. Same components as the panel.
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { PageHeader, Card, Button, cx } from '@/components/ui';
import { useAssistant } from '@/components/assistant/AssistantProvider.jsx';
import { Chat } from '@/components/assistant/Panel.jsx';
import { ConversationList } from '@/components/assistant/History.jsx';
import { useOrigin } from '@/lib/nav.js';

export default function AssistantPage() {
  const { id } = useParams(); const navigate = useNavigate(); const A = useAssistant();
  const [showList, setShowList] = useState(!id);
  const mounted = useRef(false);
  const origin = useOrigin();

  // /assistant starts a new conversation; /assistant/:id loads one (AST-300, 305).
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; if (!id && A.conv.messages.length) A.newChat(); }
    if (id && String(id) !== String(A.conv.id)) A.openConversation(id);
    if (id) setShowList(false);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  // A new conversation gets its ID from the stream: put it in the URL.
  useEffect(() => { if (!id && A.conv.id && A.conv.messages.length) navigate(`/assistant/${A.conv.id}`, { replace: true }); }, [A.conv.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const openInPanel = () => {
    if (origin) navigate(origin.delta); else navigate('/');
    setTimeout(() => A.setOpen(true), 0);
  };

  if (!A) return null;
  return (
    <>
      <PageHeader title="Ask Zeus" backLabel="Ask Zeus"
        crumbs={id ? [{ label: 'Ask Zeus', to: '/assistant' }, { label: A.conv.title || 'Conversation' }] : undefined} actions={<>
        <Button variant="tertiary" onClick={openInPanel}>Open in side panel</Button>
        <Button variant="secondary" onClick={() => { A.newChat(); navigate('/assistant'); }}>New chat</Button>
      </>} />
      <Card padded={false} className="flex h-[calc(100dvh-9.5rem)] min-h-[480px] overflow-hidden">
        <div className={cx('w-full shrink-0 flex-col border-line lg:flex lg:w-[320px] lg:border-r', showList ? 'flex' : 'hidden')}>
          <ConversationList className="h-full" currentId={A.conv.id} onOpen={cid => { setShowList(false); navigate(`/assistant/${cid}`); }}
            onDeleted={cid => { if (String(cid) === String(A.conv.id)) { A.newChat(); navigate('/assistant'); } }} />
        </div>
        <div className={cx('min-w-0 flex-1 flex-col', showList ? 'hidden lg:flex' : 'flex')}>
          <div className="flex h-10 shrink-0 items-center border-b border-line px-4 lg:hidden">
            <button type="button" className="inline-flex items-center gap-1 text-small font-medium text-ai-fg" onClick={() => setShowList(true)}><ArrowLeft size={14} aria-hidden />Conversations</button>
          </div>
          <Chat wide />
          <p className="sr-only" role="status" aria-live="polite">{A.announce}</p>
        </div>
      </Card>
    </>
  );
}

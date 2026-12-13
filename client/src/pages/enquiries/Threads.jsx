// Enquiries / Ask Zeus (spec 4.15): master–detail. /enquiries shows the ask box; /enquiries/:ref opens a thread.
import { useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { PageHeader, Button, Grid, Col, ErrorState, Card } from '@/components/ui';
import { listHref } from '@/lib/nav.js';
import { api } from '@/lib/api.js';
import { useApi, useListParams } from '@/lib/hooks.js';
import { ThreadList, Thread, AskBox, ThreadSkeleton } from '@/components/platform/Enquiry.jsx';
import { linkTo } from '@/lib/links.js';

export default function Threads() {
  const { ref } = useParams(); const navigate = useNavigate(); const loc = useLocation(); const qc = useQueryClient();
  const [p0, setP] = useListParams({ status: 'open', mine: '', category: '', q: '', page: '' });
  // Old links send status=awaiting_zeus (UI-FLOW 0.1): that is the "Awaiting me" chip.
  const p = p0.status === 'awaiting_zeus' ? { ...p0, status: 'awaiting_me' } : p0;
  const query = { status: p.status, mine: p.mine || undefined, category: p.category || undefined, q: p.q || undefined, page: p.page || undefined };
  const list = useApi(['enquiries', 'list'], '/enquiries', query, { placeholderData: prev => prev });
  const meta = useApi(['enquiries', 'meta'], '/enquiries/meta', undefined, { staleTime: 300_000 });
  const thread = useQuery({ queryKey: ['enquiries', 'thread', ref], queryFn: () => api(`/enquiries/${encodeURIComponent(ref)}`), enabled: !!ref });

  // Opening a thread marks it read: refresh list dots and the nav badge.
  useEffect(() => {
    if (thread.data) { qc.invalidateQueries({ queryKey: ['enquiries', 'list'] }); qc.invalidateQueries({ queryKey: ['me'] }); }
  }, [thread.data?.ref]); // eslint-disable-line react-hooks/exhaustive-deps

  const onChanged = data => {
    if (data?.ref) qc.setQueryData(['enquiries', 'thread', data.ref], data);
    qc.invalidateQueries({ queryKey: ['enquiries', 'list'] });
    qc.invalidateQueries({ queryKey: ['me'] });
  };
  const linkFor = r => `${linkTo.enquiry(r)}${loc.search}`;

  return (
    <>
      <PageHeader section="enquiries" title="Enquiries" trail={ref ? [{ label: thread.isError ? 'Not found' : ref }] : undefined}
        actions={<Button icon={Plus} to="/enquiries/new">New enquiry</Button>} />
      <Grid>
        <Col span={5} className={ref ? "hidden lg:col-span-5 lg:block" : "lg:col-span-5"}>
          <ThreadList params={p} setParams={setP} data={list.data} loading={list.isLoading} error={list.error} onRetry={list.refetch}
            selected={ref} categories={meta.data?.categories} linkFor={linkFor} />
        </Col>
        <Col span={7} className={ref ? "lg:col-span-7" : "hidden lg:col-span-7 lg:block"}>
          {!ref && <AskBox />}
          {ref && thread.isLoading && <ThreadSkeleton />}
          {ref && thread.isError && ([403, 404].includes(thread.error?.status) ? (
            <Card>
              <h2 className="text-section text-ink-900">Enquiry not found</h2>
              <p className="mt-1 text-body text-ink-700"><strong className="font-semibold text-ink-900">{ref}</strong> does not exist, or you cannot see it.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="secondary" to={`/enquiries${loc.search}`}>Clear selection</Button>
                <Button variant="tertiary" className="ml-2" to={`/search?q=${encodeURIComponent(ref)}`}>Search for “{ref}”</Button>
              </div>
            </Card>
          ) : <Card><ErrorState error={thread.error} onRetry={() => thread.refetch()} /></Card>)}
          {ref && thread.data && <Thread key={thread.data.ref} data={thread.data} onChanged={onChanged} />}
        </Col>
      </Grid>
      <p className="mt-4 text-caption text-ink-500">First response target: 1 working day (urgent: 4 working hours). Resolution target: 5 working days (urgent: 2).</p>
    </>
  );
}

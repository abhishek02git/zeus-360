// App shell — design system v2: light grouped sidebar with Zeus brand + Circle K workspace, clean top bar.
import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  House, ChartColumn, Truck, Package, Factory, FlaskConical, ShieldCheck, Leaf, Coins, Lightbulb, MessageSquareWarning,
  FileChartColumn, Folder, Headset, UserCog, Bell, CircleHelp, Search, PanelLeftClose, PanelLeftOpen, Menu as MenuIcon, LogOut, User, X, ChevronsUpDown, MessageSquare,
} from 'lucide-react';
import { cx, Avatar, StatusBadge } from '../ui/core.jsx';
import { ProductArt } from '../ui/ProductArt.jsx';
import { FileTypeIcon } from '../ui/Flow.jsx';
import { ZeusMark } from '../brand/Brand.jsx';
import { useAuth, useCounts } from '../../lib/auth.jsx';
import { api } from '../../lib/api.js';
import { ago } from '../../lib/format.js';
import { ErrorBoundary } from '../ui/ErrorBoundary.jsx';
import { AssistantProvider, useAssistant } from '../assistant/AssistantProvider.jsx';
import { AssistantPanel, TopBarAskButton } from '../assistant/Panel.jsx';
import { SECTION, adminPath } from '../../lib/sections.js';
import { useNavTracker } from '../../lib/nav.js';

// Sidebar (rule 3.1.1–3.1.2): one item per section, canonical names from lib/sections.js; active by path prefix.
const item = (key, icon, extra = {}) => ({ to: SECTION[key].landing, label: SECTION[key].label, icon, section: key, match: SECTION[key].landing, ...extra });
export const NAV_GROUPS = [
  { label: null, items: [item('home', House, { end: true }), item('executive', ChartColumn)] },
  { label: 'Operations', items: [item('supply_chain', Truck), item('catalogue', Package), item('manufacturing', Factory), item('testing', FlaskConical)] },
  { label: 'Compliance', items: [item('compliance', ShieldCheck), item('sustainability', Leaf), item('documents', Folder, { badge: 'approvals' })] },
  { label: 'Commercial', items: [item('commercial', Coins), item('innovation', Lightbulb, { badge: 'gates' }), item('reports', FileChartColumn)] },
  { label: 'Support', items: [item('complaints', MessageSquareWarning, { badge: 'complaints' }), item('enquiries', Headset, { badge: 'enquiries' })] },
];
export const NAV = NAV_GROUPS.flatMap(g => g.items);

export default function AppShell() {
  return <AssistantProvider><Shell /></AssistantProvider>;
}

function Shell() {
  const A = useAssistant();
  const docked = A.enabled && A.open && !A.fullPage;
  useNavTracker();
  // Drawers sit to the left of the docked Ask Zeus panel (rule 3.10).
  useEffect(() => { document.documentElement.style.setProperty('--z-assist', docked ? '400px' : '0px'); }, [docked]);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('z360.nav') === '1');
  const [mobileOpen, setMobileOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setMobileOpen(false), [loc.pathname]);
  useEffect(() => localStorage.setItem('z360.nav', collapsed ? '1' : '0'), [collapsed]);
  return (
    <div className="min-h-screen bg-canvas">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[70] focus:rounded focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      <Sidebar collapsed={collapsed} setCollapsed={setCollapsed} mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} />
      <div className={cx('transition-[padding] duration-200 lg:pl-16', !collapsed && 'xl:pl-64')}>
        <TopBar onMenu={() => setMobileOpen(true)} />
        <main id="main" className={cx('px-4 pb-12 pt-6 md:px-8', docked && 'xl:pr-[432px]')}>
          <div className="mx-auto max-w-[1440px]"><ErrorBoundary key={loc.pathname}><Outlet /></ErrorBoundary></div>
        </main>
      </div>
      <AssistantPanel />
    </div>
  );
}

function TopBar({ onMenu }) {
  const { user, can } = useAuth();
  const counts = useCounts();
  return (
    <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface/85 px-4 backdrop-blur md:px-8">
      <button className="-ml-1 rounded-md p-1.5 text-ink-500 hover:bg-canvas-alt lg:hidden" onClick={onMenu} aria-label="Open navigation"><MenuIcon size={20} /></button>
      <GlobalSearch />
      <TopBarAskButton />
      <div className="ml-auto flex items-center gap-1">
        <NotificationBell count={counts.notifications} />
        <Link to="/help" aria-label="Help" title="Help" className="hidden h-9 w-9 items-center justify-center rounded-md text-ink-500 hover:bg-canvas-alt hover:text-ink-900 sm:flex"><CircleHelp size={18} /></Link>
        <span className="mx-2 hidden h-6 w-px bg-line sm:block" />
        <AvatarMenu user={user} adminTo={adminPath(can)} />
      </div>
    </header>
  );
}

function Sidebar({ collapsed, setCollapsed, mobileOpen, onClose }) {
  const { can, user } = useAuth();
  const counts = useCounts();
  const { pathname } = useLocation();
  const adminTo = adminPath(can);
  const isActive = n => n.end ? pathname === n.match : pathname === n.match || pathname.startsWith(`${n.match}/`);
  const link = (n, narrow) => {
    const active = isActive(n);
    return (
      <Link key={n.to} to={n.to} title={narrow ? n.label : undefined} aria-current={active ? 'page' : undefined}
        className={cx('group relative flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13.5px] font-medium transition-colors',
          narrow && 'justify-center px-0',
          active ? 'bg-canvas-alt text-ink-900' : 'text-ink-500 hover:bg-canvas hover:text-ink-900')}>
        <n.icon size={16} strokeWidth={active ? 2 : 1.75} className={cx('shrink-0', active ? 'text-ink-900' : 'text-ink-400 group-hover:text-ink-700')} aria-hidden />
        {!narrow && <span className="flex-1 truncate">{n.label}</span>}
        {!narrow && n.badge && counts[n.badge] > 0 && <span className="text-[12px] text-ink-400">{counts[n.badge] > 99 ? '99+' : counts[n.badge]}</span>}
        {narrow && n.badge && counts[n.badge] > 0 && <span className="absolute right-1.5 top-1 h-1.5 w-1.5 rounded-pill bg-blue-600" />}
      </Link>
    );
  };
  const scope = user?.allMarkets ? 'All markets' : (user?.markets || []).join(', ');
  const body = narrow => (
    <nav aria-label="Main" className="flex h-full flex-col border-r border-line bg-surface">
      <div className={cx('flex h-14 shrink-0 items-center border-b border-line', narrow ? 'justify-center' : 'px-4')}>
        <Link to="/" className="flex items-center gap-2.5 rounded-md" aria-label="Zeus 360 home">
          <ZeusMark size={28} />
          {!narrow && <span className="text-[14px] font-semibold tracking-tight text-ink-900">Zeus 360°</span>}
        </Link>
      </div>
      {!narrow && (
        <div className="px-3 pt-3">
          <p className="px-2.5 text-small text-ink-500"><span className="font-medium text-ink-900">Circle K</span> · {scope}</p>
        </div>
      )}
      <div className={cx('flex-1 overflow-y-auto py-3 scrollbar-thin', narrow ? 'px-2' : 'px-3')}>
        {NAV_GROUPS.map((g, gi) => {
          const items = g.items.filter(n => can(`section.${n.section}`));
          if (!items.length) return null;
          return (
            <div key={gi} className={gi ? 'mt-5' : ''}>
              {g.label && !narrow && <p className="mb-1 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-400">{g.label}</p>}
              {g.label && narrow && <div className="mx-2 mb-2 border-t border-line" />}
              <div className="space-y-0.5">{items.map(n => link(n, narrow))}</div>
            </div>
          );
        })}
        {adminTo && <div className="mt-5">{!narrow && <p className="mb-1 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-400">Admin</p>}
          {link({ to: adminTo, label: SECTION.admin.label, icon: UserCog, match: '/admin' }, narrow)}</div>}
      </div>
      <div className={cx('border-t border-line py-2', narrow ? 'px-2' : 'px-3')}>
        <button onClick={() => setCollapsed(c => !c)} className={cx('hidden h-8 w-full items-center gap-2 rounded-md px-2.5 text-small text-ink-500 hover:bg-canvas hover:text-ink-900 xl:flex', narrow && 'justify-center px-0')} aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}>
          {collapsed ? <PanelLeftOpen size={16} /> : <><PanelLeftClose size={16} />Collapse</>}
        </button>
      </div>
    </nav>
  );
  return (
    <>
      <aside className={cx('no-print fixed inset-y-0 left-0 z-40 hidden lg:block', collapsed ? 'w-16' : 'w-16 xl:w-64')}>
        <div className="hidden h-full xl:block">{body(collapsed)}</div>
        <div className="h-full xl:hidden">{body(true)}</div>
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-navy-950/40" onClick={onClose} />
          <div className="absolute inset-y-0 left-0 w-[280px] animate-fade-in shadow-overlay">
            <button onClick={onClose} aria-label="Close navigation" className="absolute right-2 top-3 z-10 rounded-md p-1.5 text-ink-500 hover:bg-canvas-alt"><X size={18} /></button>
            {body(false)}
          </div>
        </div>
      )}
    </>
  );
}

function GlobalSearch() {
  const [q, setQ] = useState(''); const [open, setOpen] = useState(false); const [debounced, setDebounced] = useState('');
  const navigate = useNavigate(); const ref = useRef(null); const input = useRef(null); const loc = useLocation();
  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => {
    const key = e => { if ((e.key === '/' && !/input|textarea|select/i.test(e.target.tagName)) || (e.key === 'k' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); input.current?.focus(); } };
    const click = e => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('keydown', key); document.addEventListener('mousedown', click);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('mousedown', click); };
  }, []);
  useEffect(() => setOpen(false), [loc.pathname]);
  const res = useQuery({ queryKey: ['search', debounced], queryFn: () => api('/search', { query: { q: debounced, limit: 5 } }), enabled: debounced.length >= 2 });
  const placeholder = loc.pathname.startsWith('/catalogue') ? 'Search products or SKU…' : loc.pathname.startsWith('/documents') ? 'Search documents, e.g. CK-CUP-12…' : 'Search products, documents, orders…';
  const groups = res.data?.groups || [];
  return (
    <div ref={ref} className="relative">
      <div className="relative hidden w-[340px] md:block xl:w-[420px]">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" aria-hidden />
        <input ref={input} value={q} onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
          onKeyDown={e => { if (e.key === 'Enter' && q.trim()) { setOpen(false); navigate(`/search?q=${encodeURIComponent(q.trim())}`); } if (e.key === 'Escape') { setQ(''); setOpen(false); } }}
          placeholder={placeholder} aria-label="Search" className="h-9 w-full rounded-md border border-line bg-canvas pl-9 pr-3 text-small text-ink-900 placeholder:text-ink-400 transition-colors hover:border-ink-400/60 focus:border-blue-500 focus:bg-surface focus:shadow-focus focus:outline-none" />
      </div>
      <Link to="/search" className="flex h-9 w-9 items-center justify-center rounded-md text-ink-500 hover:bg-canvas-alt md:hidden" aria-label="Search"><Search size={18} /></Link>
      {open && debounced.length >= 2 && (
        <div className="absolute left-0 top-11 z-40 max-h-[70vh] w-[520px] overflow-y-auto rounded-md border border-line bg-surface p-2 text-ink-900 shadow-overlay">
          {res.isLoading && <p className="p-3 text-small text-ink-500">Searching…</p>}
          {!res.isLoading && !groups.length && (
            <p className="p-3 text-small text-ink-700">No results for ‘{debounced}’. Check the spelling or <Link className="link" to={`/enquiries/new?subject=${encodeURIComponent(debounced)}`}>send an enquiry</Link>.</p>
          )}
          {groups.map(g => (
            <div key={g.type} className="mb-1">
              <p className="px-2 pt-2 text-overline uppercase text-ink-500">{g.label}</p>
              {g.items.map(it => (
                <Link key={`${g.type}-${it.id}`} to={it.link} className="flex items-center gap-3 rounded px-2 py-1.5 hover:bg-blue-50">
                  {g.type === 'product' ? <ProductArt product={it} size={28} /> : g.type === 'document' ? <FileTypeIcon mime={it.mime} /> : null}
                  <div className="min-w-0 flex-1"><p className="truncate text-body">{it.title}</p><p className="truncate text-caption text-ink-500">{it.subtitle}</p></div>
                  {it.status && <StatusBadge status={it.status} />}
                </Link>
              ))}
              {g.total > g.items.length && <Link to={`/search?q=${encodeURIComponent(debounced)}&type=${g.type}`} className="block px-2 py-1 text-small font-semibold text-blue-600 hover:underline">View all ({g.total})</Link>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function NotificationBell({ count = 0 }) {
  const [open, setOpen] = useState(false); const ref = useRef(null); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications', 'panel'], queryFn: () => api('/notifications', { query: { pageSize: 8 } }), enabled: open });
  useEffect(() => { const c = e => { if (!ref.current?.contains(e.target)) setOpen(false); }; document.addEventListener('mousedown', c); return () => document.removeEventListener('mousedown', c); }, []);
  const markAll = async () => { await api('/notifications/read-all', { method: 'POST' }); qc.invalidateQueries({ queryKey: ['notifications'] }); qc.invalidateQueries({ queryKey: ['me'] }); };
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(o => !o)} aria-label={`Notifications${count ? `, ${count} unread` : ''}`} aria-expanded={open} className="relative flex h-9 w-9 items-center justify-center rounded-md text-ink-500 hover:bg-canvas-alt hover:text-ink-900">
        <Bell size={18} />
        {count > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-pill bg-blue-600 px-1 text-[10px] font-semibold text-white ring-2 ring-surface">{count > 9 ? '9+' : count}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-40 w-[400px] rounded-md border border-line bg-surface text-ink-900 shadow-overlay">
          <div className="flex items-center justify-between border-b border-line px-4 py-3"><p className="text-section">Notifications</p>{count > 0 && <button onClick={markAll} className="text-small font-semibold text-blue-600 hover:underline">Mark all as read</button>}</div>
          <div className="max-h-[60vh] overflow-y-auto">
            {(q.data?.items || []).map(n => (
              <Link key={n.id} to={n.link || '/notifications'} onClick={() => { setOpen(false); if (!n.readAt) api(`/notifications/${n.id}/read`, { method: 'POST' }).then(() => qc.invalidateQueries({ queryKey: ['me'] })); }}
                className={cx('flex gap-3 border-b border-line-soft px-4 py-3 hover:bg-blue-50', !n.readAt && 'bg-blue-50/60')}>
                <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-pill', n.readAt ? 'bg-transparent' : n.priority === 'critical' ? 'bg-danger-solid' : 'bg-blue-600')} />
                <div className="min-w-0"><p className="text-body font-semibold">{n.title}</p>{n.detail && <p className="text-small text-ink-700">{n.detail}</p>}<p className="text-caption text-ink-500">{ago(n.createdAt)}</p></div>
              </Link>
            ))}
            {q.data && !q.data.items?.length && <p className="px-4 py-6 text-center text-small text-ink-500">You are up to date.</p>}
          </div>
          <Link to="/notifications" onClick={() => setOpen(false)} className="block border-t border-line px-4 py-2.5 text-center text-small font-semibold text-blue-600 hover:underline">View all notifications</Link>
        </div>
      )}
    </div>
  );
}

function AvatarMenu({ user, adminTo }) {
  const [open, setOpen] = useState(false); const ref = useRef(null); const { logout } = useAuth();
  useEffect(() => { const c = e => { if (!ref.current?.contains(e.target)) setOpen(false); }; document.addEventListener('mousedown', c); return () => document.removeEventListener('mousedown', c); }, []);
  if (!user) return null;
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(o => !o)} aria-label="Account menu" aria-expanded={open} className="flex items-center gap-2 rounded-md py-1 pl-1 pr-2 hover:bg-canvas-alt">
        <Avatar first={user.firstName} last={user.lastName} size={28} />
        <span className="hidden text-left leading-tight md:block"><span className="block text-small font-medium text-ink-900">{user.firstName} {user.lastName}</span><span className="block text-[11px] text-ink-500">{user.roleLabel}</span></span>
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-40 w-64 rounded-md border border-line bg-surface py-1 text-ink-900 shadow-overlay">
          <div className="flex items-center gap-3 border-b border-line px-4 py-3"><Avatar first={user.firstName} last={user.lastName} size={36} />
            <div className="min-w-0"><p className="truncate text-body font-semibold">{user.firstName} {user.lastName}</p><p className="truncate text-caption text-ink-500">{user.roleLabel} · {user.org === 'zeus' ? 'Zeus' : 'Circle K'}</p></div></div>
          <Link to="/profile" onClick={() => setOpen(false)} className="flex h-9 items-center gap-2 px-4 text-body hover:bg-blue-50"><User size={16} />Profile</Link>
          <Link to="/notifications" onClick={() => setOpen(false)} className="flex h-9 items-center gap-2 px-4 text-body hover:bg-blue-50"><Bell size={16} />Notifications</Link>
          <Link to="/assistant" onClick={() => setOpen(false)} className="flex h-9 items-center gap-2 px-4 text-body hover:bg-blue-50"><MessageSquare size={16} />Ask Zeus history</Link>
          {adminTo && <Link to={adminTo} onClick={() => setOpen(false)} className="flex h-9 items-center gap-2 px-4 text-body hover:bg-blue-50"><UserCog size={16} />Administration</Link>}
          <button onClick={logout} className="flex h-9 w-full items-center gap-2 border-t border-line px-4 text-body hover:bg-blue-50"><LogOut size={16} />Sign out</button>
        </div>
      )}
    </div>
  );
}

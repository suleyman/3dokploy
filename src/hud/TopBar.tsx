import { useEffect, useMemo, useRef, useState } from 'react';
import { ago, clock } from '../format';
import { useStore } from '../store';
import { Logo, SearchIcon } from './icons';
import { fullscreenSupported, toggleFullscreen } from './fullscreen';
import { MenuContent, useMenuItems } from './Menus';

export function TopBar() {
  const servers = useStore((s) => s.servers);
  const services = useStore((s) => s.services);
  const environments = useStore((s) => s.environments);
  const projects = useStore((s) => s.projects);
  const selectedProjectId = useStore((s) => s.selectedProjectId);
  const selectedId = useStore((s) => s.selectedId);
  const ready = useStore((s) => s.ready);
  const menu = useStore((s) => s.menu);
  const now = useStore((s) => s.now);
  const items = useMenuItems();
  const header = useRef<HTMLElement>(null);
  const dropdown = useRef<HTMLDivElement>(null);

  const project = selectedProjectId ? projects[selectedProjectId] : undefined;
  const node = selectedId ? services[selectedId] : undefined;
  const envName = node ? environments[node.environmentId]?.name : 'production';

  const serverSummary = useMemo(
    () =>
      Object.values(servers).map((srv) => {
        const own = Object.values(services).filter((s) => s.serverId === srv.id);
        const up = own.filter((s) => s.status === 'running' || s.status === 'deploying').length;
        const down = own.filter((s) => s.status === 'error').length;
        return { srv, up, total: own.length, down };
      }),
    [servers, services],
  );

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (dropdown.current?.contains(t) || header.current?.contains(t)) return;
      useStore.getState().toggleMenu(null);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [menu]);

  useShortcuts();

  const { clearSelection, cameraCommand, focusProject, frame } = useStore.getState();
  const activeMeta = items.find((i) => i.id === menu);

  return (
    <>
      <header className="topbar" ref={header}>
        <div className="topbar-left">
          <div className="brand">
            <Logo />
            <span className="brand-name">3Dokploy</span>
          </div>

          {ready && (
            <>
              <span className="nav-sep" aria-hidden />
              <span className="env-pill" title="Active environment">
                {envName ?? 'production'}
              </span>
              <nav className="nav-crumbs" aria-label="Breadcrumb">
                <button
                  type="button"
                  className={`nav-crumb ${!project ? 'is-current' : ''}`}
                  onClick={() => {
                    clearSelection();
                    cameraCommand('reset');
                  }}
                >
                  Projects
                </button>
                {project && (
                  <>
                    <span className="nav-crumb-slash">/</span>
                    <button
                      type="button"
                      className={`nav-crumb truncate ${!node ? 'is-current' : ''}`}
                      onClick={() => focusProject(project.id)}
                    >
                      {project.name}
                    </button>
                  </>
                )}
                {node && (
                  <>
                    <span className="nav-crumb-slash">/</span>
                    <button type="button" className="nav-crumb truncate is-current" onClick={frame}>
                      {node.name}
                    </button>
                  </>
                )}
              </nav>
            </>
          )}
        </div>

        <div className="topbar-center">
          {ready && (
            <button
              type="button"
              className={`cmd-trigger ${menu ? 'is-open' : ''}`}
              aria-expanded={!!menu}
              aria-haspopup="true"
              onClick={() => useStore.getState().toggleMenu(menu ? null : 'services')}
            >
              <SearchIcon width={13} height={13} />
              <span className="truncate">Search or jump to…</span>
              <kbd className="kbd">⌘J</kbd>
            </button>
          )}
        </div>

        <div className="topbar-right">
          {ready && (
            <nav className="nav-telemetry" aria-label="Telemetry">
              {items.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  className={`nav-btn ${menu === it.id ? 'is-open' : ''} ${it.id === 'services' || it.id === 'projects' ? 'is-secondary' : ''}`}
                  aria-expanded={menu === it.id}
                  aria-haspopup="true"
                  onClick={() => useStore.getState().toggleMenu(it.id)}
                >
                  <span>{it.label}</span>
                  <span className={`count ${it.tone ?? ''}`}>{it.count}</span>
                </button>
              ))}
            </nav>
          )}

          <div className="servers">
            {serverSummary.map(({ srv, down }) => (
              <span
                key={srv.id}
                className="server-chip"
                title={[srv.host, srv.vcpu && `${srv.vcpu} vCPU`, srv.ramGb && `${srv.ramGb} GB`].filter(Boolean).join(' · ') || srv.name}
              >
                <i className={`dot ${down ? 'dot-crit' : 'dot-ok'}`} />
                <span className="mono">{srv.name}</span>
              </span>
            ))}
          </div>
          <SourceBadge />
          <time className="clock mono" dateTime={new Date(now).toISOString()}>
            {clock(now)}
          </time>
        </div>
      </header>

      {menu && (
        <div
          ref={dropdown}
          className="dropdown"
          role="dialog"
          aria-label={activeMeta?.label ?? 'Panel'}
        >
          <div className="dropdown-head">
            <span className="dropdown-title">
              {menu === 'deploys' ? 'Recent deployments' : activeMeta?.label}
              {activeMeta && <span className={`count ${activeMeta.tone ?? ''}`}>{activeMeta.count}</span>}
            </span>
            <button type="button" className="link small" onClick={() => useStore.getState().toggleMenu('services')}>
              View all
            </button>
          </div>
          <div className="dropdown-tabs" role="tablist">
            {items.map((it) => (
              <button
                key={it.id}
                type="button"
                role="tab"
                aria-selected={menu === it.id}
                className={`dropdown-tab ${menu === it.id ? 'is-active' : ''}`}
                onClick={() => useStore.getState().toggleMenu(it.id)}
              >
                {it.label}
                <span className={`count ${it.tone ?? ''}`}>{it.count}</span>
              </button>
            ))}
          </div>
          <div className="dropdown-body">
            <MenuContent tab={menu} />
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Keyboard: "/" or Cmd/Ctrl+J command palette · Esc close menu / back out ·
 * F frame · R reset · +/- zoom · arrows pan.
 */
function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useStore.getState();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        return s.toggleMenu(s.menu ? null : 'services');
      }
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable]');
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      const pan: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
      if (e.key in pan) {
        e.preventDefault();
        const [dx, dz] = pan[e.key];
        return s.cameraCommand('pan', { dx, dz });
      }
      switch (e.key) {
        case '/':
          e.preventDefault();
          return s.menu === 'services' ? undefined : s.toggleMenu('services');
        case 'Escape':
          return s.menu ? s.toggleMenu(null) : s.back();
        case 'f':
        case 'F':
          return e.shiftKey ? fullscreenSupported() && toggleFullscreen() : s.frame();
        case 'r':
        case 'R':
        case 'Home':
          s.clearSelection();
          return s.cameraCommand('reset');
        case '+':
        case '=':
          return s.cameraCommand('zoomIn');
        case '-':
        case '_':
          return s.cameraCommand('zoomOut');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** Live status dot; opens a small popover with sync state. */
function SourceBadge() {
  const status = useStore((s) => s.status);
  const loadError = useStore((s) => s.loadError);
  const version = useStore((s) => s.version);
  const now = useStore((s) => s.now);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [open]);

  const state = loadError ? 'error' : status.state;
  const label = state === 'live' ? 'Live' : state === 'connecting' ? 'Syncing' : 'Offline';
  const error = state === 'error' ? (loadError ?? status.message) : undefined;

  return (
    <span className="badge-wrap" ref={box}>
      <button
        type="button"
        className={`badge badge-live is-${state}`}
        aria-expanded={open}
        title={`Status: ${label}`}
        onClick={() => setOpen((v) => !v)}
      >
        <i className="badge-dot" />
        {label}
      </button>
      {open && (
        <span className="badge-pop panel" role="dialog" aria-label="Connection">
          <span className="label">Connected to</span>
          <b className="mono truncate">{version ? `Dokploy ${version}` : 'Dokploy'}</b>
          <span className="muted small">{status.syncedAt ? `Synced ${ago(status.syncedAt, now)}` : 'Not synced yet'}</span>
          {error && <span className="pop-error small">{error}</span>}
          <span className="muted small">Read-only. Configured on this server; the API key never reaches your browser.</span>
        </span>
      )}
    </span>
  );
}

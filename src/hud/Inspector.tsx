import { useEffect, useMemo, useRef, useState } from 'react';
import { STAGES, isActiveDeploy, isDb, type Deployment } from '../data/types';
import { SAMPLE_SECONDS } from '../data/source';
import { ago, duration, mb, pct, rate } from '../format';
import { latestDeploys, useStore } from '../store';
import { TRIGGER_LABEL } from '../theme';
import { DeployPill, KindBadge, Sparkline, StatusPill } from './bits';
import { CheckIcon, CloseIcon, ExternalIcon, XIcon } from './icons';

type InspTab = 'general' | 'deployments' | 'containers' | 'logs' | 'monitoring' | 'environment';

const MORE_ACTIONS = ['Redeploy', 'Reload', 'Start', 'Stop', 'Move to…', 'Duplicate', 'Delete'] as const;

export function Inspector() {
  const id = useStore((s) => s.selectedId);
  const svc = useStore((s) => (id ? s.services[id] : undefined));
  const project = useStore((s) => (svc ? s.projects[svc.projectId] : undefined));
  const env = useStore((s) => (svc ? s.environments[svc.environmentId] : undefined));
  const server = useStore((s) => (svc ? s.servers[svc.serverId] : undefined));
  const deployments = useStore((s) => s.deployments);
  const now = useStore((s) => s.now);
  const [tab, setTab] = useState<InspTab>('general');
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  const recent = useMemo(() => (id ? latestDeploys(deployments, id, 10) : []), [deployments, id]);
  const activeDep = useMemo(() => recent.find(isActiveDeploy) ?? recent[0], [recent]);

  useEffect(() => {
    if (!moreOpen) return;
    const close = (e: PointerEvent) => !moreRef.current?.contains(e.target as Node) && setMoreOpen(false);
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [moreOpen]);

  if (!svc) return null;

  const memRatio = svc.memLimitMb ? svc.memMb / svc.memLimitMb : 0;
  const db = isDb(svc.kind);
  const { select, focusProject } = useStore.getState();

  return (
    <aside className="inspector" aria-label={`${svc.name} service sheet`}>
      <header className="insp-head">
        <div className="insp-title">
          <div className="insp-badges">
            <KindBadge kind={svc.kind} />
            <StatusPill status={svc.status} />
          </div>
          <h2>{svc.name}</h2>
          <p className="muted">
            <button type="button" className="link" onClick={() => focusProject(svc.projectId)}>
              {project?.name}
            </button>
            {env && <> · {env.name}</>}
          </p>
          {svc.domain ? (
            <a className="domain mono" href={`https://${svc.domain}`} target="_blank" rel="noreferrer noopener">
              {svc.domain}
              <ExternalIcon />
            </a>
          ) : (
            <span className="muted small">No public domain</span>
          )}
        </div>
        <button type="button" className="icon-btn ghost" onClick={() => select(null)} aria-label="Close sheet" title="Close (Esc)">
          <CloseIcon width={14} height={14} />
        </button>
      </header>

      <div className="insp-actions" role="toolbar" aria-label="Service actions">
        <button type="button" className="btn-primary" disabled aria-disabled="true" title="Read-only console">
          Deploy
        </button>
        <button type="button" className="btn-secondary" disabled aria-disabled="true" title="Read-only console">
          Terminal
        </button>
        <div className="more-wrap" ref={moreRef}>
          <button
            type="button"
            className="btn-secondary"
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            onClick={() => setMoreOpen((v) => !v)}
          >
            More actions ▾
          </button>
          {moreOpen && (
            <div className="more-menu" role="menu">
              {MORE_ACTIONS.map((label) => (
                <button
                  key={label}
                  type="button"
                  role="menuitem"
                  className={`more-item ${label === 'Delete' ? 'is-danger' : ''}`}
                  disabled
                  title="Read-only console"
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <nav className="insp-tabs" role="tablist" aria-label="Service sections">
        {(
          [
            ['general', 'General'],
            ['deployments', 'Deployments'],
            ['containers', 'Containers'],
            ['logs', 'Logs'],
            ['monitoring', 'Monitoring'],
            ['environment', 'Environment'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`insp-tab ${tab === key ? 'is-active' : ''}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="insp-body">
        {tab === 'general' && (
          <>
            {svc.description && <p className="insp-desc">{svc.description}</p>}

            {!db && activeDep && <InlinePipeline dep={activeDep} now={now} />}

            <section className="insp-section">
              <h3 className="section-title">Service specification</h3>
              <dl className="meta">
                {svc.appName && (
                  <>
                    <dt>App name</dt>
                    <dd className="mono">{svc.appName}</dd>
                  </>
                )}
                {svc.source && (
                  <>
                    <dt>Source</dt>
                    <dd className="mono">{svc.source}</dd>
                  </>
                )}
                <dt>Server</dt>
                <dd className="mono">{server?.name ?? svc.serverId}</dd>
                <dt>Replicas</dt>
                <dd className="num">
                  {svc.containers === undefined
                    ? svc.replicas
                    : svc.kind === 'compose'
                      ? `${svc.containers} container${svc.containers === 1 ? '' : 's'}`
                      : `${svc.containers} / ${svc.replicas} running`}
                </dd>
                {!db && (
                  <>
                    <dt>Last deploy</dt>
                    <dd>{ago(svc.lastDeploy, now)}</dd>
                  </>
                )}
                {svc.createdAt && (
                  <>
                    <dt>Created</dt>
                    <dd>{new Date(svc.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</dd>
                  </>
                )}
              </dl>
            </section>

            {!db && (
              <section className="insp-section">
                <h3 className="section-title">Recent deployments</h3>
                <DeployRows list={recent.slice(0, 5)} now={now} />
              </section>
            )}
          </>
        )}

        {tab === 'deployments' && (
          <>
            {!db && activeDep && <InlinePipeline dep={activeDep} now={now} />}
            <section className="insp-section">
              <h3 className="section-title">Deployment history</h3>
              {!db ? <DeployRows list={recent} now={now} /> : <p className="muted small">Databases do not use git deployments.</p>}
            </section>
          </>
        )}

        {tab === 'containers' && (
          <>
            <div className="mon-grid">
              <div className="mon-tile">
                <span className="label">Running</span>
                <b className="num">{svc.containers ?? svc.replicas}</b>
              </div>
              <div className="mon-tile">
                <span className="label">Desired</span>
                <b className="num">{svc.replicas}</b>
              </div>
            </div>
            <section className="insp-section" style={{ marginTop: 12, borderTop: '1px solid var(--border)' }}>
              <h3 className="section-title">Container runtime</h3>
              <dl className="meta">
                <dt>Type</dt>
                <dd className="mono">{svc.kind}</dd>
                {svc.appName && (
                  <>
                    <dt>Stack / App</dt>
                    <dd className="mono">{svc.appName}</dd>
                  </>
                )}
                <dt>Host server</dt>
                <dd className="mono">{server?.name ?? svc.serverId}</dd>
                <dt>Aggregation</dt>
                <dd>Rolled up to main node</dd>
              </dl>
            </section>
          </>
        )}

        {tab === 'logs' && <LogViewer dep={activeDep} />}

        {tab === 'monitoring' && (
          <>
            <div className="mon-grid">
              <div className="mon-tile">
                <span className="label">CPU Usage</span>
                <b className="num">{pct(svc.cpu)}</b>
              </div>
              <div className="mon-tile">
                <span className="label">Memory</span>
                <b className="num">{mb(svc.memMb)}</b>
              </div>
              <div className="mon-tile">
                <span className="label">Network Rx</span>
                <b className="num">{svc.net ? rate(svc.net.rxBps) : '—'}</b>
              </div>
              <div className="mon-tile">
                <span className="label">Network Tx</span>
                <b className="num">{svc.net ? rate(svc.net.txBps) : '—'}</b>
              </div>
            </div>

            <section className="insp-card">
              <div className="insp-card-head">
                <span className="label">CPU History</span>
                <span className="value num">{pct(svc.cpu)}</span>
              </div>
              <Sparkline values={svc.cpuHist} height={56} />
              <div className="spark-axis muted">
                <span>{svc.cpuHist.length > 1 ? `${duration(svc.cpuHist.length * SAMPLE_SECONDS * 1000)} ago` : 'collecting…'}</span>
                <span>now</span>
              </div>
            </section>

            <section className="insp-card">
              <div className="insp-card-head">
                <span className="label">Memory Allocation</span>
                <span className="value num">
                  {mb(svc.memMb)} <span className="muted">/ {mb(svc.memLimitMb)}</span>
                </span>
              </div>
              <div className={`bar ${memRatio > 0.8 ? 'is-warn' : ''}`}>
                <span style={{ width: `${Math.min(100, memRatio * 100)}%` }} />
              </div>
            </section>

            {svc.net && (
              <section className="insp-card net-card">
                <div>
                  <span className="label">↓ Received</span>
                  <b className="num rx">{rate(svc.net.rxBps)}</b>
                </div>
                <div>
                  <span className="label">↑ Sent</span>
                  <b className="num tx">{rate(svc.net.txBps)}</b>
                </div>
              </section>
            )}
          </>
        )}

        {tab === 'environment' && (
          <>
            <section className="insp-section">
              <h3 className="section-title">Environment context</h3>
              <dl className="meta">
                <dt>Environment</dt>
                <dd className="mono">{env?.name ?? 'production'}</dd>
                <dt>Project</dt>
                <dd>{project?.name ?? '—'}</dd>
                <dt>Server</dt>
                <dd className="mono">{server?.name ?? svc.serverId}</dd>
                {svc.appName && (
                  <>
                    <dt>App name</dt>
                    <dd className="mono">{svc.appName}</dd>
                  </>
                )}
                <dt>Access mode</dt>
                <dd className="mono">Read-only</dd>
                <dt>Secrets</dt>
                <dd className="mono">Redacted on server</dd>
              </dl>
            </section>
            <div className="insp-card">
              <div className="insp-card-head">
                <span className="label">Security redaction active</span>
              </div>
              <p className="muted small" style={{ margin: 0 }}>
                Environment variables, passwords, API keys, and build arguments are stripped by the 3Dokploy proxy before reaching the browser.
              </p>
            </div>
          </>
        )}
      </div>

      <footer className="insp-foot muted small">Read-only · live from Dokploy</footer>
    </aside>
  );
}

function InlinePipeline({ dep, now }: { dep: Deployment; now: number }) {
  const [fetched, setFetched] = useState<{ id: string; lines: string[] } | null>(null);
  const needsLog = dep.log.length === 0 && !isActiveDeploy(dep);
  useEffect(() => {
    if (!needsLog) return;
    let alive = true;
    void useStore
      .getState()
      .fetchLogs(dep.id)
      .then((lines) => alive && setFetched({ id: dep.id, lines: lines.slice(-1) }));
    return () => {
      alive = false;
    };
  }, [dep.id, needsLog]);

  const lastLine = dep.log.length ? dep.log[dep.log.length - 1] : fetched?.id === dep.id ? fetched.lines[0] : undefined;
  const took = dep.finishedAt ? duration(dep.finishedAt - (dep.startedAt ?? dep.createdAt)) : dep.startedAt ? duration(now - dep.startedAt) : undefined;

  return (
    <section className="insp-pipeline" aria-label="Deployment pipeline">
      <div className="pipe-head">
        <span className="label">Pipeline</span>
        <DeployPill status={dep.status} />
        <span className="pipe-meta muted">
          {ago(dep.createdAt, now)}
          {took && <> · {isActiveDeploy(dep) ? `${took}…` : took}</>}
        </span>
      </div>
      <ol className="stepper">
        {STAGES.map((name, i) => {
          const st = dep.stages[i];
          return (
            <li key={name} className={`step step-${st}`} title={`${name}: ${st}`}>
              <span className="step-node">
                {st === 'done' ? <CheckIcon width={8} height={8} /> : st === 'failed' ? <XIcon width={8} height={8} /> : null}
              </span>
              <span className="step-name">{name}</span>
            </li>
          );
        })}
      </ol>
      <div className={`terminal mono ${dep.status === 'failed' ? 'is-failed' : ''}`}>
        <div className="term-line">
          <span className="prompt">$</span>
          <span className="truncate">{lastLine ?? (dep.status === 'queued' ? 'Queued…' : 'Loading log…')}</span>
          {isActiveDeploy(dep) && <span className="caret" />}
        </div>
      </div>
    </section>
  );
}

function DeployRows({ list, now }: { list: Deployment[]; now: number }) {
  if (!list.length) return <p className="muted small">No deployments yet.</p>;
  return (
    <ul className="mini-list">
      {list.map((d) => {
        const took = d.finishedAt ? duration(d.finishedAt - (d.startedAt ?? d.createdAt)) : undefined;
        return (
          <li key={d.id} title={`${TRIGGER_LABEL[d.trigger]}${d.commit?.author ? ` · ${d.commit.author}` : ''}`}>
            <div className="deploy-row-main">
              <span className="truncate">{d.commit?.message ?? (d.trigger === 'manual' ? 'Manual deployment' : 'Git deployment')}</span>
              <span className="muted small mono">
                {d.commit?.sha ? `${d.commit.sha} · ` : ''}
                {ago(d.createdAt, now)}
                {took ? ` · ${took}` : ''}
              </span>
            </div>
            <DeployPill status={d.status} />
            <button type="button" className="icon-btn ghost" disabled title="Read-only console" aria-label="Deployment options">
              ···
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function LogViewer({ dep }: { dep?: Deployment }) {
  const [lines, setLines] = useState<string[]>([]);
  useEffect(() => {
    if (!dep) return;
    if (dep.log.length) {
      setLines(dep.log);
      return;
    }
    let alive = true;
    void useStore
      .getState()
      .fetchLogs(dep.id)
      .then((res) => alive && setLines(res));
    return () => {
      alive = false;
    };
  }, [dep]);

  if (!dep) return <p className="muted small">No deployment logs available.</p>;

  return (
    <section className="insp-section">
      <h3 className="section-title">Build & deploy logs</h3>
      <div className="log-box mono">
        {lines.length ? (
          lines.map((l, i) => (
            <div key={i} className={`log-line ${l.startsWith('✖') ? 'term-err' : ''}`}>
              {l}
            </div>
          ))
        ) : (
          <span className="muted">Loading logs…</span>
        )}
      </div>
    </section>
  );
}

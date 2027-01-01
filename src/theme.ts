import type { DeployTrigger, ServiceKind, ServiceStatus } from './data/types';

/** Scene palette (Dokploy shadcn/ui dark zinc). The HUD mirrors these as CSS variables in styles.css. */
export const ACCENT = '#3b82f6';
export const NEON = '#e4e4e7';
export const BG = '#09090b';

/** Cabinet lids, tank bands and HUD kind badges. */
export const KIND_COLOR: Record<ServiceKind, string> = {
  app: '#818cf8',
  compose: '#38bdf8',
  postgres: '#60a5fa',
  redis: '#f87171',
  mongo: '#34d399',
  mysql: '#fbbf24',
  mariadb: '#fb923c',
  libsql: '#2dd4bf',
};

export const KIND_LABEL: Record<ServiceKind, string> = {
  app: 'App',
  compose: 'Compose',
  postgres: 'Postgres',
  redis: 'Redis',
  mongo: 'MongoDB',
  mysql: 'MySQL',
  mariadb: 'MariaDB',
  libsql: 'libSQL',
};

export const STATUS_LABEL: Record<ServiceStatus, string> = {
  running: 'Running',
  deploying: 'Deploying',
  error: 'Error',
  idle: 'Idle',
};

export const TRIGGER_LABEL: Record<DeployTrigger, string> = {
  push: 'git push',
  manual: 'manual',
};

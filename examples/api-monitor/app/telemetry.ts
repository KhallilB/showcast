export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';
export type SpanStatus = 'ok' | 'slow' | 'error' | 'wait';

export interface RouteSummary {
  id: string;
  method: HttpMethod;
  path: string;
  service: string;
  requestsPerMinute: number;
  p95Ms: number;
  errorPercent: number;
  // Last 24 one-minute p95 samples, oldest first.
  history: number[];
}

export interface TraceSpan {
  id: string;
  name: string;
  service: string;
  depth: number;
  startMs: number;
  durationMs: number;
  status: SpanStatus;
  detail: string;
  baselineP95Ms: number;
}

export interface Trace {
  traceId: string;
  routeId: string;
  totalMs: number;
  statusCode: number;
  spans: TraceSpan[];
}

export interface VitalsSnapshot {
  requestsPerMinute: number;
  p95Ms: number;
  errorPercent: number;
}

export interface TelemetrySnapshot {
  seed: number;
  vitals: VitalsSnapshot;
  routes: RouteSummary[];
}

export interface PulseState {
  filter: string;
  visibleRouteIds: string[];
  selectedRouteId: string | null;
  selectedSpanId: string | null;
  waterfall: 'loading' | 'ready' | 'error';
  traceId: string | null;
  armedAlerts: string[];
  // Where the last click landed, in iframe CSS pixels.
  lastClick: { x: number; y: number } | null;
}

export interface PulseHandle {
  getState: () => PulseState;
}

declare global {
  interface Window {
    __pulse?: PulseHandle;
  }
}

export const PULSE_SEED = 0x9e1d5;
export const SLOW_ROUTE_ID = 'post-checkout';
export const SLOW_SPAN_ID = 'payments-authorize';
export const ALERT_THRESHOLD_MS = 400;

// mulberry32: identical across engines, so every take serves the same numbers.
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

type RouteBlueprint = Omit<RouteSummary, 'history'> & { spike?: boolean };

const ROUTE_BLUEPRINTS: RouteBlueprint[] = [
  {
    id: 'get-catalog',
    method: 'GET',
    path: '/v1/catalog/items',
    service: 'catalog',
    requestsPerMinute: 6120,
    p95Ms: 84,
    errorPercent: 0.02,
  },
  {
    id: 'get-catalog-item',
    method: 'GET',
    path: '/v1/catalog/items/:sku',
    service: 'catalog',
    requestsPerMinute: 4410,
    p95Ms: 61,
    errorPercent: 0.01,
  },
  {
    id: 'get-search',
    method: 'GET',
    path: '/v1/search',
    service: 'search',
    requestsPerMinute: 2870,
    p95Ms: 212,
    errorPercent: 0.08,
  },
  {
    id: 'get-cart',
    method: 'GET',
    path: '/v1/cart',
    service: 'cart',
    requestsPerMinute: 1940,
    p95Ms: 47,
    errorPercent: 0.0,
  },
  {
    id: 'post-cart-items',
    method: 'POST',
    path: '/v1/cart/items',
    service: 'cart',
    requestsPerMinute: 880,
    p95Ms: 96,
    errorPercent: 0.11,
  },
  {
    id: SLOW_ROUTE_ID,
    method: 'POST',
    path: '/v1/checkout',
    service: 'checkout',
    requestsPerMinute: 312,
    p95Ms: 742,
    errorPercent: 1.84,
    spike: true,
  },
  {
    id: 'post-checkout-confirm',
    method: 'POST',
    path: '/v1/checkout/confirm',
    service: 'checkout',
    requestsPerMinute: 296,
    p95Ms: 188,
    errorPercent: 0.21,
  },
  {
    id: 'get-orders',
    method: 'GET',
    path: '/v1/orders',
    service: 'orders',
    requestsPerMinute: 640,
    p95Ms: 129,
    errorPercent: 0.03,
  },
  {
    id: 'get-order',
    method: 'GET',
    path: '/v1/orders/:id',
    service: 'orders',
    requestsPerMinute: 520,
    p95Ms: 73,
    errorPercent: 0.02,
  },
  {
    id: 'post-auth-token',
    method: 'POST',
    path: '/v1/auth/token',
    service: 'auth',
    requestsPerMinute: 1210,
    p95Ms: 38,
    errorPercent: 0.34,
  },
  {
    id: 'post-webhooks',
    method: 'POST',
    path: '/v1/webhooks/payments',
    service: 'payments',
    requestsPerMinute: 158,
    p95Ms: 54,
    errorPercent: 0.0,
  },
];

function routeHistory(blueprint: RouteBlueprint, random: () => number): number[] {
  const history: number[] = [];
  for (let minute = 0; minute < 24; minute++) {
    const jitter = 0.82 + random() * 0.3;
    // Checkout climbs over the last eight minutes: the incident this demo walks into.
    const climb = blueprint.spike && minute >= 16 ? 1 + (minute - 15) * 0.42 : 1;
    const base = blueprint.spike ? blueprint.p95Ms / 4 : blueprint.p95Ms;
    history.push(Math.round(base * jitter * climb));
  }
  return history;
}

export function generateTelemetry(seed = PULSE_SEED): TelemetrySnapshot {
  const random = createSeededRandom(seed);
  const routes = ROUTE_BLUEPRINTS.map(({ spike: _spike, ...route }, index) => ({
    ...route,
    history: routeHistory(ROUTE_BLUEPRINTS[index] as RouteBlueprint, random),
  }));
  const requestsPerMinute = routes.reduce((sum, route) => sum + route.requestsPerMinute, 0);
  const erroredPerMinute = routes.reduce(
    (sum, route) => sum + (route.requestsPerMinute * route.errorPercent) / 100,
    0,
  );
  return {
    seed,
    vitals: {
      requestsPerMinute,
      p95Ms: 238,
      errorPercent: Number(((erroredPerMinute / requestsPerMinute) * 100).toFixed(2)),
    },
    routes,
  };
}

type SpanBlueprint = Omit<TraceSpan, 'startMs' | 'durationMs'> & {
  // Start offset from the parent's start, or after the previous sibling when `after` is set.
  offsetMs: number;
  durationMs: number;
  after?: string;
};

function rootSpan(route: RouteSummary, durationMs: number): SpanBlueprint {
  return {
    id: 'root',
    name: `${route.method} ${route.path}`,
    service: 'gateway',
    depth: 0,
    offsetMs: 0,
    durationMs,
    status: 'ok',
    detail: 'Edge gateway, eu-west-1.',
    baselineP95Ms: route.p95Ms,
  };
}

function checkoutSpans(route: RouteSummary): SpanBlueprint[] {
  return [
    { ...rootSpan(route, 742), status: 'slow', detail: 'Slowest checkout in the last 15 minutes.' },
    {
      id: 'auth-verify',
      name: 'auth.verify_token',
      service: 'auth',
      depth: 1,
      offsetMs: 4,
      durationMs: 18,
      status: 'ok',
      detail: 'JWT signature and expiry.',
      baselineP95Ms: 21,
    },
    {
      id: 'cart-load',
      name: 'cart.load',
      service: 'cart',
      depth: 1,
      offsetMs: 3,
      after: 'auth-verify',
      durationMs: 37,
      status: 'ok',
      detail: 'Cart and line items.',
      baselineP95Ms: 44,
    },
    {
      id: 'redis-cart',
      name: 'redis GET cart',
      service: 'redis',
      depth: 2,
      offsetMs: 2,
      durationMs: 3,
      status: 'ok',
      detail: 'Cache hit.',
      baselineP95Ms: 4,
    },
    {
      id: 'pg-cart',
      name: 'pg SELECT items',
      service: 'postgres',
      depth: 2,
      offsetMs: 2,
      after: 'redis-cart',
      durationMs: 27,
      status: 'ok',
      detail: '6 rows.',
      baselineP95Ms: 31,
    },
    {
      id: 'pricing',
      name: 'pricing.quote',
      service: 'pricing',
      depth: 1,
      offsetMs: 2,
      after: 'cart-load',
      durationMs: 55,
      status: 'ok',
      detail: 'Tax and promotions for 6 items.',
      baselineP95Ms: 62,
    },
    {
      id: 'inventory',
      name: 'inventory.reserve',
      service: 'inventory',
      depth: 1,
      offsetMs: 2,
      after: 'pricing',
      durationMs: 51,
      status: 'ok',
      detail: 'Soft hold, 10 minutes.',
      baselineP95Ms: 58,
    },
    {
      id: SLOW_SPAN_ID,
      name: 'payments.authorize',
      service: 'payments',
      depth: 1,
      offsetMs: 3,
      after: 'inventory',
      durationMs: 528,
      status: 'slow',
      detail:
        'The provider answered 429 Too Many Requests. Pulse retried after a 250 ms backoff, and the second attempt passed.',
      baselineP95Ms: 140,
    },
    {
      id: 'psp-attempt-1',
      name: 'psp authorize #1',
      service: 'psp',
      depth: 2,
      offsetMs: 2,
      durationMs: 125,
      status: 'error',
      detail: '429 Too Many Requests.',
      baselineP95Ms: 118,
    },
    {
      id: 'psp-backoff',
      name: 'backoff 250 ms',
      service: 'payments',
      depth: 2,
      offsetMs: 0,
      after: 'psp-attempt-1',
      durationMs: 250,
      status: 'wait',
      detail: 'Fixed backoff before retrying.',
      baselineP95Ms: 0,
    },
    {
      id: 'psp-attempt-2',
      name: 'psp authorize #2',
      service: 'psp',
      depth: 2,
      offsetMs: 0,
      after: 'psp-backoff',
      durationMs: 147,
      status: 'ok',
      detail: '200 OK.',
      baselineP95Ms: 118,
    },
    {
      id: 'orders-create',
      name: 'orders.create',
      service: 'orders',
      depth: 1,
      offsetMs: 2,
      after: SLOW_SPAN_ID,
      durationMs: 31,
      status: 'ok',
      detail: 'Order row and outbox event.',
      baselineP95Ms: 36,
    },
    {
      id: 'pg-orders',
      name: 'pg INSERT orders',
      service: 'postgres',
      depth: 2,
      offsetMs: 2,
      durationMs: 25,
      status: 'ok',
      detail: '1 row.',
      baselineP95Ms: 29,
    },
  ];
}

function genericSpans(route: RouteSummary, random: () => number): SpanBlueprint[] {
  const scale = route.p95Ms / 100;
  const step = (base: number) => Math.max(2, Math.round(base * scale * (0.85 + random() * 0.3)));
  const handler = `${route.service}.${route.method === 'GET' ? 'read' : 'write'}`;
  return [
    rootSpan(route, step(92)),
    {
      id: 'auth-verify',
      name: 'auth.verify_token',
      service: 'auth',
      depth: 1,
      offsetMs: 3,
      durationMs: step(12),
      status: 'ok',
      detail: 'JWT signature and expiry.',
      baselineP95Ms: 21,
    },
    {
      id: 'handler',
      name: handler,
      service: route.service,
      depth: 1,
      offsetMs: 2,
      after: 'auth-verify',
      durationMs: step(68),
      status: 'ok',
      detail: 'Request handler.',
      baselineP95Ms: Math.round(route.p95Ms * 0.7),
    },
    {
      id: 'redis',
      name: `redis GET ${route.service}`,
      service: 'redis',
      depth: 2,
      offsetMs: 2,
      durationMs: step(4),
      status: 'ok',
      detail: 'Cache miss.',
      baselineP95Ms: 4,
    },
    {
      id: 'pg',
      name: `pg SELECT ${route.service}`,
      service: 'postgres',
      depth: 2,
      offsetMs: 1,
      after: 'redis',
      durationMs: step(40),
      status: 'ok',
      detail: 'Indexed read.',
      baselineP95Ms: Math.round(route.p95Ms * 0.45),
    },
    {
      id: 'serialize',
      name: 'json.encode',
      service: route.service,
      depth: 1,
      offsetMs: 1,
      after: 'handler',
      durationMs: step(6),
      status: 'ok',
      detail: 'Response body.',
      baselineP95Ms: 8,
    },
  ];
}

// Lays spans out in time: children start inside their parent, `after` chains siblings.
function placeSpans(blueprints: SpanBlueprint[]): TraceSpan[] {
  const placed = new Map<string, TraceSpan>();
  const parentStack: TraceSpan[] = [];
  for (const blueprint of blueprints) {
    const { offsetMs, after, ...span } = blueprint;
    while (parentStack.length > blueprint.depth) parentStack.pop();
    const parent = parentStack[parentStack.length - 1];
    const anchor = after ? placed.get(after) : undefined;
    const anchorEndMs = anchor ? anchor.startMs + anchor.durationMs : (parent?.startMs ?? 0);
    const next: TraceSpan = { ...span, startMs: anchorEndMs + offsetMs };
    placed.set(next.id, next);
    parentStack.push(next);
  }
  const spans = [...placed.values()];
  const root = spans[0];
  if (root) {
    const lastEndMs = Math.max(...spans.slice(1).map((span) => span.startMs + span.durationMs));
    root.durationMs = Math.max(root.durationMs, lastEndMs + 2);
  }
  return spans;
}

export function generateTrace(routeId: string, seed = PULSE_SEED): Trace | null {
  const telemetry = generateTelemetry(seed);
  const route = telemetry.routes.find((candidate) => candidate.id === routeId);
  if (!route) return null;
  const random = createSeededRandom(seed ^ routeId.length ^ (route.p95Ms << 8));
  const spans = placeSpans(
    routeId === SLOW_ROUTE_ID ? checkoutSpans(route) : genericSpans(route, random),
  );
  const root = spans[0];
  const traceSuffix = Math.floor(random() * 0xffffff)
    .toString(16)
    .padStart(6, '0');
  return {
    traceId: `7f3a${traceSuffix}`,
    routeId,
    totalMs: root ? root.durationMs : 0,
    statusCode: 200,
    spans,
  };
}

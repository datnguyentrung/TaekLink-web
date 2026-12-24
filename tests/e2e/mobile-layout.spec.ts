import { expect, test, type Page, type Route } from '@playwright/test';
import fs from 'node:fs/promises';

/**
 * Layout audit of every non-game route at the supported widths.
 * The backend is fully mocked: no request leaves the machine.
 * LAYOUT_LABEL names the output folder; LAYOUT_AUDIT_ONLY=1 records without failing.
 */

const VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 375, height: 812 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

const TENANT = 'tkd-van-quan';

const ROUTES: { name: string; path: string; auth?: boolean }[] = [
  { name: 'chat-guest', path: `/${TENANT}` },
  { name: 'chat-user', path: `/${TENANT}`, auth: true },
  { name: 'knowledge', path: `/${TENANT}/knowledge`, auth: true },
  { name: 'knowledge-form-center', path: `/${TENANT}/knowledge/forms/center-profile`, auth: true },
  { name: 'knowledge-form-discount', path: `/${TENANT}/knowledge/forms/discount-rule`, auth: true },
  { name: 'knowledge-workbench', path: `/${TENANT}/knowledge/workbench`, auth: true },
  { name: 'users', path: `/${TENANT}/users`, auth: true },
  { name: 'generative-ui', path: `/${TENANT}/developer/generative-ui`, auth: true },
  { name: 'support', path: '/support' },
  { name: 'sprite-studio', path: '/support/sprite-sheet-studio' },
  { name: 'poomsae', path: '/support/poomsae' },
  { name: 'poomsae-limits', path: '/support/poomsae/thong-so' },
  { name: 'poomsae-levels', path: '/support/poomsae/diem-tru' },
  { name: 'motion-lab', path: '/support/motion-lab' },
  { name: 'login', path: '/login' },
  { name: 'context-select', path: '/context/select' },
  { name: 'context-select-user', path: '/context/select', auth: true },
  { name: 'auth-callback', path: '/auth/callback' },
  { name: 'tkd', path: '/tkd', auth: true },
  { name: 'tkd-room', path: '/tkd/1234', auth: true },
  { name: 'practice', path: '/practice', auth: true },
  { name: 'practice-room', path: '/practice/1234', auth: true },
  { name: 'privacy', path: '/privacy' },
  { name: 'not-found', path: '/a/b/c' },
];

const deletionRequests = ['PENDING', 'PROCESSING', 'NEEDS_ATTENTION'].map((status, i) => ({
  requestId: `req-${i}`,
  requestCode: `DEL-2026-000${i + 1}`,
  status,
  requestedAt: '2026-12-01T08:00:00Z',
  deadlineAt: '2026-12-31T08:00:00Z',
  completedAt: null,
  overdue: i === 2,
  exceptionCode: i === 2 ? 'TENANT_OWNER_HANDOVER_REQUIRED' : null,
  exceptionOwnerScope: 'TENANT',
  affectedTenantCount: 1,
}));

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function mockBackend(page: Page, baseURL: string) {
  const origin = new URL(baseURL).origin;
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    const isApi = url.origin !== origin || url.pathname.startsWith('/api/');
    if (url.protocol === 'data:' || url.protocol === 'blob:' || !isApi) return route.fallback();
    if (url.pathname.includes('/public/tenants/by-path/')) {
      return json(route, { tenantId: 'vq-main-01', path: TENANT, name: 'CLB Taekwondo Văn Quán', status: 'ACTIVE' });
    }
    if (url.pathname.includes('deletion-requests')) {
      return json(route, { items: deletionRequests, page: 0, size: 20, totalElements: 3, totalPages: 1 });
    }
    // These two knowledge endpoints answer with a bare array.
    if (/\/knowledge\/items(\/search)?$/.test(url.pathname)) return json(route, []);
    return json(route, { items: [], content: [], data: [], hasMore: false, nextOffset: null });
  });
}

async function seedSession(page: Page) {
  await page.addInitScript((tenantPath) => {
    const tenant = { tenantId: 'vq-main-01', code: 'TKD-VQ', name: 'CLB Taekwondo Văn Quán', path: tenantPath };
    const user = {
      userId: 'e2e-admin',
      phoneNumber: '0900000001',
      status: 'ACTIVE',
      roles: ['SUPER_ADMIN'],
      permissions: ['KNOWLEDGE_WRITE', 'KNOWLEDGE_READ', 'KNOWLEDGE_REVIEW', 'KNOWLEDGE_PUBLISH', 'USER_READ', 'USER_DELETE'],
    };
    localStorage.setItem('taeklink.web.auth.tokens', JSON.stringify({ accessToken: 'demo-e2e', refreshToken: 'demo-e2e', isDemo: true }));
    localStorage.setItem('taeklink.web.auth.snapshot', JSON.stringify({
      user, activeTenant: tenant, availableTenants: [tenant], requiresTenantSelection: false,
      activeContext: null, availableContexts: [], requiresContextSelection: false,
    }));
  }, TENANT);
}

/** Visible elements that stick out of the viewport, and controls too small to tap. */
function measure() {
  const vw = document.documentElement.clientWidth;
  const clipsX = (el: Element | null): boolean => {
    for (let node = el?.parentElement; node && node !== document.body; node = node.parentElement) {
      const overflow = getComputedStyle(node).overflowX;
      if (overflow === 'auto' || overflow === 'scroll') return true;
    }
    return false;
  };
  const describe = (el: Element) => {
    const text = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40);
    return `${el.tagName.toLowerCase()}.${String(el.getAttribute('class') ?? '').split(' ')[0]} "${text}"`;
  };
  const visible = (el: Element) => {
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0.05 && box.width > 0 && box.height > 0;
  };
  const overflow: string[] = [];
  for (const el of document.querySelectorAll('button, a, input, select, textarea, h1, h2, h3, p, label, table')) {
    if (!visible(el) || clipsX(el)) continue;
    const box = el.getBoundingClientRect();
    if (box.right > vw + 1 || box.left < -1) overflow.push(describe(el));
  }
  const small: string[] = [];
  for (const el of document.querySelectorAll('button, a[href], select, input:not([type=hidden]):not([type=file]), [role=button]')) {
    if (!visible(el)) continue;
    // A checkbox or radio inside a label is tapped through the label.
    const target = el.matches('[type=checkbox], [type=radio]') ? (el.closest('label') ?? el) : el;
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue;
    const box = target.getBoundingClientRect();
    if (box.width < 24 || box.height < 24) small.push(`${describe(el)} ${Math.round(box.width)}x${Math.round(box.height)}`);
  }
  return { overflow, small, scrollX: document.documentElement.scrollWidth - vw };
}

const label = process.env.LAYOUT_LABEL ?? 'current';
const auditOnly = process.env.LAYOUT_AUDIT_ONLY === '1';

for (const viewport of VIEWPORTS) {
  for (const route of ROUTES) {
    test(`${route.name} @ ${viewport.width}`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({
        viewport,
        hasTouch: viewport.width < 1024,
        isMobile: viewport.width < 768,
        locale: 'vi-VN',
      });
      const page = await context.newPage();
      const crashes: string[] = [];
      page.on('pageerror', (error) => crashes.push(error.message));
      await mockBackend(page, baseURL!);
      if (route.auth) await seedSession(page);
      await page.goto(`${baseURL}${route.path}`);
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await page.waitForTimeout(400);

      const result = { ...(await page.evaluate(measure)), crashes };
      const dir = `test-results-layout/${label}`;
      await fs.mkdir(dir, { recursive: true });
      await page.screenshot({ path: `${dir}/${route.name}-${viewport.width}.png` });
      await fs.writeFile(`${dir}/${route.name}-${viewport.width}.json`, JSON.stringify(result, null, 1));
      await context.close();

      if (auditOnly) return;
      expect(result.crashes).toEqual([]);
      expect(result.overflow).toEqual([]);
      expect(result.scrollX).toBeLessThanOrEqual(0);
      if (viewport.width < 768) expect(result.small).toEqual([]);
    });
  }
}

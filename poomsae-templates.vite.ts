import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, resolve } from 'node:path';
import type { Plugin } from 'vite';

const RELATIVE_CSV_PATH = 'data/poomsae_templates.csv';
const EXPECTED_HEADER =
  'poomsae_id,step_index,stance_label,stance_side,arm_label,arm_side,kick_label,kick_side,direction';
const LOCAL_HOSTS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function sendJson(res: ServerResponse, statusCode: number, payload: unknown) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req: IncomingMessage, maxBytes = 2 * 1024 * 1024): Promise<Record<string, unknown>> {
  return new Promise((resolveBody, rejectBody) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        rejectBody(new Error('Payload quá lớn.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const parsed = raw ? (JSON.parse(raw) as unknown) : {};
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          rejectBody(new Error('JSON body không hợp lệ.'));
          return;
        }
        resolveBody(parsed as Record<string, unknown>);
      } catch {
        rejectBody(new Error('Không thể giải mã JSON body.'));
      }
    });

    req.on('error', (err) => rejectBody(err));
  });
}

function ensureCsvFile(absPath: string): { csv: string; updatedAt: string } {
  const dir = dirname(absPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  if (!existsSync(absPath)) {
    writeFileSync(absPath, `${EXPECTED_HEADER}\n`, 'utf8');
  }
  const csv = readFileSync(absPath, 'utf8');
  const mtime = statSync(absPath).mtime.toISOString();
  return { csv, updatedAt: mtime };
}

export function poomsaeTemplatesPlugin(): Plugin {
  return {
    name: 'local-poomsae-templates',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split('?')[0] ?? '';
        if (!url.startsWith('/__poomsae-templates/')) {
          return next();
        }

        const remote = req.socket.remoteAddress ?? '';
        if (!LOCAL_HOSTS.has(remote)) {
          return sendJson(res, 403, { error: 'Chỉ cho phép truy cập từ localhost.' });
        }

        const absCsvPath = resolve(RELATIVE_CSV_PATH);

        try {
          if (url === '/__poomsae-templates/csv' && req.method === 'GET') {
            const { csv, updatedAt } = ensureCsvFile(absCsvPath);
            return sendJson(res, 200, { csv, path: RELATIVE_CSV_PATH, updatedAt });
          }

          if (url === '/__poomsae-templates/csv' && req.method === 'PUT') {
            const body = await readJsonBody(req);
            const rawCsv = typeof body.csv === 'string' ? body.csv : '';
            const normalized = rawCsv.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
            const firstLine = normalized.split('\n')[0]?.trim() ?? '';
            if (firstLine !== EXPECTED_HEADER) {
              return sendJson(res, 400, {
                error: `Header CSV không hợp lệ. Yêu cầu: ${EXPECTED_HEADER}`,
              });
            }

            const finalCsv = normalized.endsWith('\n') ? normalized : `${normalized}\n`;
            const dir = dirname(absCsvPath);
            if (!existsSync(dir)) {
              mkdirSync(dir, { recursive: true });
            }
            writeFileSync(absCsvPath, finalCsv, 'utf8');
            const stats = statSync(absCsvPath);
            return sendJson(res, 200, {
              ok: true,
              byteLength: Buffer.byteLength(finalCsv, 'utf8'),
              updatedAt: stats.mtime.toISOString(),
            });
          }

          return sendJson(res, 404, { error: 'Endpoint không tồn tại.' });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Lỗi xử lý trên server local.';
          return sendJson(res, 500, { error: msg });
        }
      });
    },
  };
}

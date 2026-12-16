import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
const data = JSON.parse(await readFile('../ai-receptionist-web-be-java/target/phase5-local.json', 'utf8'));
const livePort = Number(process.env.PHASE5_FE_PORT || 4180);
process.env.VITE_JAVA_API_URL = `http://127.0.0.1:${livePort}/api/v1`;
const vite = await createServer({ server: { host: '127.0.0.1', port: livePort, strictPort: true, proxy: { '/api': { target: 'http://127.0.0.1:18085', changeOrigin: true, headers: { Origin: 'http://127.0.0.1:5173' } } } } });
let browser;
try {
    await vite.listen();
    browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage();
    page.on('response', r => { if (new URL(r.url()).pathname.startsWith('/api/'))
        console.log(r.status(), new URL(r.url()).pathname); });
    page.on('console', m => { if (m.text().startsWith('CHECK'))
        console.log(m.text()); });
    await page.goto(`http://127.0.0.1:${livePort}/game`);
    await page.evaluate(async ({ data, livePort }) => {
        const { javaHttpClient: http } = await import('/src/services/http/http.client.ts');
        const { v7MissionApi: m } = await import('/src/features/game/v7/api/v7-mission.api.ts');
        const { v7GameApi: g } = await import('/src/features/game/v7/api/v7-game.api.ts');
        if (location.origin !== `http://127.0.0.1:${livePort}`)
            throw Error('Unexpected origin');
        http.defaults.baseURL = location.origin + '/api/v1';
        const deviceId = 'v7live', key = () => crypto.randomUUID();
        const login = async (phoneNumber) => {
            delete http.defaults.headers.common.Authorization;
            const r = await http.post('/api/v1/auth/login', { phoneNumber, password: data.password, idDevice: deviceId });
            if (!r.data.accessToken)
                throw Error('Missing token');
            http.defaults.headers.common.Authorization = 'Bearer ' + r.data.accessToken;
        };
        const check = (b, label) => { console.log('CHECK', label, !!b); if (!b)
            throw Error(label); };
        await login(data.student);
        const before = await g.getProgress();
        const first = await m.getDailyMissions();
        console.log('CHECK slots', first.assignment.slots.map(s => s.templateId).join(','));
        check(first.assignment.slots.length === 8, '5+2+attendance');
        const { dailyAssignmentId } = first.assignment.slots[0];
        const run = await g.getActiveRun() || await g.startRun({ chapterId: 'ch1_dojo' });
        async function quiz(targetSlotId, targetEntitlementIndex) {
            const unlock = targetEntitlementIndex != null;
            const { session } = await m.startQuizSession({ purpose: unlock ? 'UNLOCK' : 'DAILY', mode: 'COUNT', group: targetSlotId === 'KNW_2' ? 'CENTER_KNOWLEDGE' : 'TKD_KNOWLEDGE', dailyAssignmentId, targetSlotId, targetEntitlementIndex, difficulty: 'EASY' });
            const answers = session.questions.map(({ questionId }) => ({ questionId, selectedOptionId: questionId.startsWith('20000000') ? ['', 'A', 'B', 'TRUE'][Number(questionId.slice(-1))] : 'TRUE' }));
            const r = await m.submitQuizSession(session.quizSessionId, { answers, idempotencyKey: key(), clientElapsedMs: 3000 });
            check(r.session.score === 3 && (!unlock || r.unlockedEntitlement?.entitlementIndex === targetEntitlementIndex), 'quiz ' + targetSlotId + ' ' + targetEntitlementIndex);
        }
        async function motion(slotId, entitlementIndex, pass = true) {
            const d = await m.getDailyMissions();
            const { attempt: a, challengeConfig: c } = await m.startMissionAttempt({ dailyAssignmentId, slotId, entitlementIndex, difficulty: 'EASY', deviceId, expectedRevision: d.assignment.revision, idempotencyKey: key() });
            const lease = { deviceId, leaseToken: a.lease.leaseToken };
            await m.heartbeatMissionAttempt(a.attemptId, { ...lease, clientElapsedMs: 500 });
            const n = pass ? c.targetCount : 1;
            const r = await m.finishMissionAttempt(a.attemptId, { ...lease, algorithmVersion: c.algorithmVersion, validCount: n, maxCombo: n, missCount: 0, qualityFactor: 0.9, clientElapsedMs: 4500, idempotencyKey: key(), eventsSummary: { totalEvents: n, hitCount: n, missCount: 0, invalidCount: 0, unscorableCount: 0, avgQualityScore: 0.9 } });
            check(r.result.passed === pass && r.updatedQuota.completedRewardedCount === entitlementIndex + Number(pass), 'motion ' + slotId + ' ' + entitlementIndex + ' pass=' + pass);
        }
        await motion('PHY_1', 0, false);
        for (let i = 0; i < 5; i++) {
            if (i >= 3)
                await quiz('PHY_1', i);
            await motion('PHY_1', i);
        }
        check((await m.getDailyMissions()).quotasBySlot.PHY_1.completedRewardedCount === 5, 'quota');
        for (const id of ['PHY_2', 'PHY_3', 'ADV_1', 'ADV_2'])
            await motion(id, 0);
        await quiz('KNW_1');
        await quiz('KNW_2');
        const after = await g.getProgress();
        check(after.coins > before.coins && after.exp > before.exp, 'coins and EXP');
        check(JSON.stringify((await g.getActiveRun()).combatStats) === JSON.stringify(run.combatStats), 'active snapshot');
        await g.abandonRun(run.runId);
        check(JSON.stringify((await g.startRun({ chapterId: 'ch1_dojo' })).combatStats) !== JSON.stringify(run.combatStats), 'new snapshot');
        await login(data.coach);
        check((await m.confirmAttendance({ studentId: first.assignment.studentId, classSessionId: data.session, idempotencyKey: key() })).confirmed, 'attendance');
    }, { data, livePort });
}
finally {
    await browser?.close();
    await vite.close();
}


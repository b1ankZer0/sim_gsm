import { initGsmModules, getModuleByNumber } from "./gsm4.js";

const POLL_INTERVAL_MS = 5000;
const taskQueue = [];
let isProcessing = false;

// ── Fetch tasks from main server ──────────────────────────────────────────────

const fetchTasks = async () => {
    try {
        const res = await fetch("https://main-server.com/api/tasks/pending");
        if (!res.ok) return;

        const tasks = await res.json(); // [{ phoneNumber, action, payload }, ...]
        if (tasks.length === 0) return;

        console.log(`[POLL] ${tasks.length} new task(s) received.`);
        taskQueue.push(...tasks);
    } catch (err) {
        console.error("[POLL] Failed to fetch tasks:", err.message);
    }
};

// ── Report result back to main server ────────────────────────────────────────

const reportResult = async (task, result, error = null) => {
    try {
        await fetch("https://main-server.com/api/tasks/result", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                taskId: task.id,
                phoneNumber: task.phoneNumber,
                result,
                error: error?.message ?? null,
                completedAt: new Date().toISOString(),
            }),
        });
    } catch (err) {
        console.error("[REPORT] Failed to report result:", err.message);
    }
};

// ── Process one task ──────────────────────────────────────────────────────────

const processTask = async (task) => {
    console.log(`[TASK] Processing: ${task.action} → ${task.phoneNumber}`);

    const { port } = getModuleByNumber(task.phoneNumber);

    try {
        let result;

        switch (task.action) {
            case "sendSms":
                result = await sendSms(port, task.phoneNumber, task.payload.message);
                break;
            case "makeCall":
                result = await makeCall(port, task.phoneNumber, task.payload.durationMs);
                break;
            case "ussd":
                result = await sendUssd(port, task.payload.commands);
                break;
            default:
                throw new Error(`Unknown action: ${task.action}`);
        }

        await reportResult(task, result);
        console.log(`[TASK] ✓ Done: ${task.action} → ${task.phoneNumber}`);

    } catch (err) {
        console.error(`[TASK] ✗ Failed:`, err.message);
        await reportResult(task, null, err);
    }
};

// ── Main loop ─────────────────────────────────────────────────────────────────

const processQueue = async () => {
    if (isProcessing) return; // already busy, let it finish
    if (taskQueue.length === 0) return;

    isProcessing = true;

    while (taskQueue.length > 0) {
        const task = taskQueue.shift(); // take first task
        await processTask(task);
    }

    isProcessing = false;
};

const startPolling = () => {
    setInterval(async () => {
        if (!isProcessing) {
            await fetchTasks(); // only fetch when free
        }
        await processQueue();  // always try to drain queue
    }, POLL_INTERVAL_MS);
};

// ── Entry point ───────────────────────────────────────────────────────────────

(async () => {
    await initGsmModules();
    console.log("[START] GSM service started. Polling every 5s...\n");
    startPolling();
})();
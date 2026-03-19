import { SerialPort } from "serialport";

const buffers = new Map();
const gsmModules = new Map(); // key: phoneNumber, value: { port, operator, phoneNumber, path }

// ── Helpers ──────────────────────────────────────────────────────────────────

const openPort = (port) => new Promise((resolve, reject) => {
    port.open((err) => err ? reject(err) : resolve());
});

const setupPortListeners = (port, path) => {
    buffers.set(port, "");
    port.on("data", (data) => {
        buffers.set(port, buffers.get(port) + data.toString("utf8"));
    });
    port.on("error", (err) => {
        console.error(`[${path}] PORT ERROR:`, err.message);
    });
};

// const sendAtCommand = async (port, command, resCount = 1, maxDelayMs = 10000) => {
//     return new Promise((resolve, reject) => {
//         buffers.set(port, "");
//         let elapsed = 0;
//         const pollInterval = 200;

//         port.write(command + "\r\n", (err) => {
//             if (err) return reject(err);
//         });

//         const interval = setInterval(() => {
//             elapsed += pollInterval;
//             const lines = buffers.get(port)
//                 .split(/\r?\n/)
//                 .filter(line => line.trim() !== "");

//             if (lines.length >= resCount) {
//                 clearInterval(interval);
//                 resolve(buffers.get(port));
//             } else if (elapsed >= maxDelayMs) {
//                 clearInterval(interval);
//                 reject(new Error(`Timeout waiting for response to: ${command}`));
//             }
//         }, pollInterval);
//     });
// };

// ── GSM Detection ─────────────────────────────────────────────────────────────

const sendAtCommand = async (port, command, resCount = 1, maxDelayMs = 10000) => {
    return new Promise((resolve, reject) => {
        buffers.set(port, "");
        let elapsed = 0;
        const pollInterval = 500;

        port.write(command + "\r\n", (err) => {
            if (err) return reject(err);
        });

        console.log(`[AT] Sent: ${command}`);

        const interval = setInterval(() => {
            elapsed += pollInterval;
            const buffer = buffers.get(port);
            const cleaned = buffer.split("\r\n").join("\n");

            if (resCount === 1 && buffer.includes("OK")) {
                clearInterval(interval);
                resolve(cleaned);
            } else if (resCount > 1 && buffer.includes("+CUSD: 0")) {
                clearInterval(interval);
                reject(new Error(`error : "${buffer.split("\r\n").join("")}"`));
            } else if (resCount > 1 && buffer.match(/.*?\+CUSD: 1.*?(,\s*\d+)?$/m)) {
                clearInterval(interval);
                resolve(cleaned);
            } else if (elapsed >= maxDelayMs) {
                clearInterval(interval);
                reject(new Error(`[AT] Timeout after ${maxDelayMs}ms. Buffer: "${buffer.trim()}"`));
            }
        }, pollInterval);
    });
};

const isGsmPort = async (port) => {
    try {
        const res = await sendAtCommand(port, "AT", 1, 3000);
        return res.includes("OK");
    } catch {
        return false;
    }
};

const getOperator = async (port) => {
    try {
        const res = await sendAtCommand(port, "AT+COPS?", 1, 5000);
        const match = res.match(/\+COPS:.*?"(.+?)"/);
        return match ? match[1] : "Unknown";
    } catch {
        return "Unknown";
    }
};

const getPhoneNumber = async (port) => {
    try {
        // Try *2# USSD first
        const res = await sendAtCommand(port, 'AT+CUSD=1,"*2#",15', 2, 10000);
        const ussdMatch = res.match(/\+CUSD:.*?"(.+?)"/);
        if (ussdMatch) {
            const digits = ussdMatch[1].match(/\d{10,15}/);
            if (digits) return digits[0];
        }

        // Fallback: AT+CNUM
        const cnum = await sendAtCommand(port, "AT+CNUM", 2, 5000);
        const cnumMatch = cnum.match(/\+CNUM:.*?".*?","(\+?\d+)"/);
        return cnumMatch ? cnumMatch[1] : null;
    } catch {
        return null;
    }
};

// ── Main Init ─────────────────────────────────────────────────────────────────

export const initGsmModules = async () => {
    console.log("[INIT] Scanning for GSM modules...");
    gsmModules.clear();

    const allPorts = await SerialPort.list();
    console.log(`[INIT] Found ${allPorts.length} serial port(s).`);

    for (const portInfo of allPorts) {
        const { path } = portInfo;
        console.log(`[INIT] Trying ${path}...`);

        const port = new SerialPort({ path, baudRate: 9600, autoOpen: false });
        setupPortListeners(port, path);

        try {
            await openPort(port);

            if (!(await isGsmPort(port))) {
                console.log(`[INIT] ${path} is not a GSM module, skipping.`);
                port.close();
                continue;
            }

            const [operator, phoneNumber] = await Promise.all([
                getOperator(port),
                getPhoneNumber(port),
            ]);

            if (!phoneNumber) {
                console.warn(`[INIT] ${path}: could not retrieve phone number, skipping.`);
                port.close();
                continue;
            }

            gsmModules.set(phoneNumber, { port, path, operator, phoneNumber });
            console.log(`[INIT] ✓ ${path} → ${phoneNumber} (${operator})`);

        } catch (err) {
            console.error(`[INIT] ${path} failed:`, err.message);
            if (port.isOpen) port.close();
        }
    }

    console.log(`\n[INIT] ${gsmModules.size} GSM module(s) ready:`);
    for (const [num, { path, operator }] of gsmModules) {
        console.log(`  ${num} — ${operator} — ${path}`);
    }

    return gsmModules;
};

// ── Task Handler ──────────────────────────────────────────────────────────────

export const getModuleByNumber = (phoneNumber) => {
    const module = gsmModules.get(phoneNumber);
    if (!module) throw new Error(`No GSM module found for number: ${phoneNumber}`);
    return module;
};

// ── Graceful Shutdown ─────────────────────────────────────────────────────────

process.on("SIGINT", () => {
    console.log("\n[SHUTDOWN] Closing all ports...");
    for (const { port, phoneNumber } of gsmModules.values()) {
        if (port.isOpen) {
            port.close();
            console.log(`[SHUTDOWN] Closed port for ${phoneNumber}`);
        }
    }
    process.exit();
});
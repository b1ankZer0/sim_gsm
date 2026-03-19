import { SerialPort } from "serialport";

const ussds = {
    number: {
        GrameenPhone: "*2#"
    },
    balance: {
        GrameenPhone: "*121#"
    },

}

let port = new SerialPort({
    path: "COM7",
    baudRate: 9600,
    autoOpen: false,
});

let serialBuffer = "";

port.on("data", (data) => {
    serialBuffer += data.toString("utf8");
    // console.log(serialBuffer);
});

port.on("error", (err) => {
    console.error("[PORT ERROR]:", err.message);
});

port.open((err) => {
    if (err) {
        console.error("[PORT OPEN ERROR]:", err.message);
    } else {
        console.log("[PORT] Opened successfully.");
    }
});

// const openPort = async (portNo) => {
//     try {
//         if (port.isOpen) {
//             port.close()
//         }

//         let interval = setInterval(() => {
//             if (!port.isOpen) {
//                 clearInterval(interval);
//                 port = new SerialPort({
//                     path: "COM" + portNo,
//                     baudRate: 9600,
//                     autoOpen: false,
//                 });
//             }
//         }, 200);

//         interval = setInterval(() => {
//             if (port.isOpen) {
//                 clearInterval(interval);
//             } else {
//                 console.log("[PORT] Waiting for port to open...");
//             }
//         }, 200);

//         let info = {
//             port: "COM" + portNo,
//         };
//         let response = await sendAtCommand("AT");
//         // console.log("AT:", response.trim());
//         if (response.includes("OK")) {
//             info.isGSM = true;
//         }

//         response = await sendAtCommand("AT+CPIN?");
//         // console.log("SIM Status:", response.trim());
//         if (response.includes("OK")) {
//             info.SIMStatus = response.trim();
//         }

//         response = await sendAtCommand("AT+CREG?");
//         // console.log("Network Registration:", response.trim());
//         if (response.includes("OK")) {
//             info.NetworkRegistration = response.trim();
//         }

//         response = await sendAtCommand("AT+CSQ");
//         // console.log("Signal Strength:", response.trim());
//         if (response.includes("OK")) {
//             info.SignalStrength = response.trim();
//         }

//         response = await sendAtCommand("AT+COPS?");
//         // console.log("Operator:", response.trim());
//         if (response.includes("OK")) {
//             info.Operator = response.trim();
//         }

//         response = await getPhoneNo(info.Operator);
//         // console.log("Operator:", response.trim());
//         if (response.includes("OK")) {
//             info.phoneNumber = response.trim();
//         }

//         if (port.isOpen) {
//             port.close()
//         }

//         interval = setInterval(() => {
//             if (!port.isOpen) {
//                 clearInterval(interval);
//             }
//         }, 200);

//         return info;
//     } catch (err) {
//         console.error("[PORT ERROR]:", err.message);
//         if (port.isOpen) {
//             port.close()
//         }

//         let interval = setInterval(() => {
//             if (!port.isOpen) {
//                 clearInterval(interval);
//             }
//         }, 200);
//     }
// };

const openPort = () => {
    return new Promise((resolve, reject) => {
        port.open((err) => {
            if (err) return reject(err);
            console.log("[PORT] Opened successfully.");
            resolve();
        });
    });
};

const getPhoneNo = async (Operator) => {
    const ussdResponses = await sendUssd(["*2#"]);
    console.log("\n[USSD] All responses:", ussdResponses);

    return ussdResponses[0];
}

const sendAtCommandDellay = async (command, MaxDelayMs = 2000) => {
    return new Promise((resolve, reject) => {
        serialBuffer = "";

        port.write(command + "\r\n", (err) => {
            if (err) return reject(err);
        });

        console.log(`[AT] Sent: ${command}`);

        setTimeout(() => {
            resolve(serialBuffer);
        }, MaxDelayMs)
    });
}

const sendAtCommand = async (command, resCount = 1, maxDelayMs = 10000) => {
    return new Promise((resolve, reject) => {
        serialBuffer = "";
        let elapsed = 0;
        const pollInterval = 500;

        port.write(command + "\r\n", (err) => {
            if (err) return reject(err);
        });

        console.log(`[AT] Sent: ${command}`);
        const interval = setInterval(() => {
            elapsed += pollInterval;

            if (resCount === 1 && serialBuffer.includes("OK")) {
                clearInterval(interval);
                resolve(serialBuffer.split("\r\n").join("\n"));
            }
            else if (resCount > 1 && serialBuffer.includes("+CUSD: 0")) {
                clearInterval(interval);
                reject(new Error(`error : "${serialBuffer.split("\r\n").join("")}"`));
            }
            else if (resCount > 1 && serialBuffer.match(/.*?\+CUSD: 1.*?(,\s*\d+)?$/m)) {
                clearInterval(interval);
                resolve(serialBuffer.split("\r\n").join("\n"));
            } else if (elapsed >= maxDelayMs) {
                clearInterval(interval);
                reject(new Error(`[AT] Timeout after ${maxDelayMs}ms. Buffer: "${serialBuffer.trim()}"`));
            }
        }, pollInterval);
    });
}

const makeCall = async (phoneNumber, durationMs = 5000) => {
    console.log(`\n[CALL] Dialing ${phoneNumber}...`);

    let response = await sendAtCommandDellay(`ATD${phoneNumber};`, durationMs);
    console.log("[CALL] Response:", response.trim());

    const hangupResponse = await sendAtCommandDellay("ATH");
    console.log("[CALL] Hung up:", hangupResponse.trim());

    return response;
}

const sendUssd = async (commands, delayMs = 5000) => {
    console.log(`\n[USSD] Running ${commands.length} command(s)...`);

    const responses = [];

    for (let i = 0; i < commands.length; i++) {
        const cmd = commands[i];
        console.log(`[USSD] Step ${i + 1}/${commands.length}: ${cmd}`);

        const response = await sendAtCommand(`AT+CUSD=1,"${cmd}",15`, 3, delayMs);
        console.log(`[USSD] Response ${i + 1}:`, response.trim());

        responses.push(response);
    }

    return responses;
}

const sendSms = async (phoneNumber, message) => {
    console.log(`\n[SMS] Sending to ${phoneNumber}...`);

    let response = await sendAtCommand("AT+CMGF=1");
    console.log("[SMS] Mode set:", response.trim());

    await sendAtCommand(`AT+CMGS="${phoneNumber}"`, 1);

    response = await sendAtCommand(message + "\x1A", 1, 5000);
    console.log("[SMS] Result:", response.trim());

    return response;
}

export async function runTests2() {
    try {
        await openPort(); // ← THIS was missing
        console.log("SIM800C Module Ready.\n");

        let response = await sendAtCommand("AT");
        console.log("AT:", response.trim());

        response = await sendAtCommand("AT+CPIN?");
        console.log("SIM Status:", response.trim());

        response = await sendAtCommand("AT+CREG?");
        console.log("Network Registration:", response.trim());

        response = await sendAtCommand("AT+CSQ");
        console.log("Signal Strength:", response.trim());

        response = await sendAtCommand("AT+COPS?");
        console.log("Operator:", response.trim());

        response = await sendAtCommand(`AT+CMGL="ALL"`);
        console.log("SmsAll:", response.trim());

        // await makeCall("01710008585", 5000);

        // await sendSms("01710008585", "Hello from SIM800C via Node.js!");
        // const ussdResponses = await sendUssd(["*121#", "1"]);
        // console.log("\n[USSD] All responses:", ussdResponses);

    } catch (error) {
        console.error("Error:", error.message);
    } finally {
        if (port.isOpen) {
            port.close();
            console.log("\nSerial port closed.");
        }
    }
}
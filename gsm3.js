import { SerialPort } from "serialport";


const gsm = {
  run: 0,
  gsmPort: [],
  serialBuffer: "",
  start: async () => {
    for (let i = 0; i < 20; i++) {
      isGSM = await this.isGSM(i);
      if (isGSM.operator) {
        console.log(`GSM module found on COM${i}:`, isGSM);
        this.gsmPort.push(i);
      }
    }
  },
  makeCall: async (phoneNumber, durationMs = 5000) => {
    console.log(`\n[CALL] Dialing ${phoneNumber}...`);

    // Initiate the call
    let response = await sendAtCommand(`ATD${phoneNumber};`, durationMs);
    console.log("[CALL] Response:", response.trim());

    // Hang up after the specified duration
    const hangupResponse = await sendAtCommand("ATH");
    console.log("[CALL] Hung up:", hangupResponse.trim());

    return response;
  },
  sendUssd: async (commands, delayMs = 5000) => {
    console.log(`\n[USSD] Running ${commands.length} command(s)...`);

    const responses = [];

    for (let i = 0; i < commands.length; i++) {
      const cmd = commands[i];
      console.log(`[USSD] Step ${i + 1}/${commands.length}: ${cmd}`);

      const response = await sendAtCommand(`AT+CUSD=1,"${cmd}",15`, delayMs);
      console.log(`[USSD] Response ${i + 1}:`, response.trim());

      responses.push(response);
    }

    return responses;
  },
  sendSms: async (phoneNumber, message) => {
    console.log(`\n[SMS] Sending to ${phoneNumber}...`);

    // Set SMS text mode
    let response = await sendAtCommand("AT+CMGF=1");
    console.log("[SMS] Mode set:", response.trim());

    // Send recipient number and wait for the ">" prompt
    await sendAtCommand(`AT+CMGS="${phoneNumber}"`, 1000);

    // Send message body followed by Ctrl+Z to submit
    response = await sendAtCommand(message + "\x1A", 5000);
    console.log("[SMS] Result:", response.trim());

    return response;
  },
  isGSM: async (i) => {
    let info = {};

    const port = new SerialPort({
      path: `COM9`,
      baudRate: 9600,
      autoOpen: false,
    });
    // ✅ Wait for port to fully open before sending commands
    await new Promise((resolve, reject) => {
      port.on("data", (data) => {
        gsm.serialBuffer += data.toString("utf8");
      });

      port.on("error", (err) => {
        console.error("[PORT ERROR]:", err.message);
        port.close();
        reject(err);
      });

      port.open((err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    console.log("Port opened!");

    // port.on("data", (data) => {
    //   serialBuffer += data.toString("utf8");
    // });

    // port.on("error", (err) => {
    //   console.error("[PORT ERROR]:", err.message);
    //   port.close();
    //   return {}
    // });

    let response = await gsm.sendAtCommand(port, "AT");
    console.log("AT:", response.trim());

    if (!response.includes("OK")) {
      port.close();
      return {};
    }

    // response = await gsm.sendAtCommand(port, "AT+CPIN?");
    // console.log("SIM Status:", response.trim());

    // response = await gsm.sendAtCommand(port, "AT+CREG?");
    // console.log("Network Registration:", response.trim());

    // response = await gsm.sendAtCommand(port, "AT+CSQ");
    // console.log("Signal Strength:", response.trim());
    console.log("Port opened!");
    response = await gsm.sendAtCommand(port, "AT+COPS?");
    console.log("Operator:", response.trim());
    info.operator = gsm.extractOperatorName(response.trim())
    if (!info.operator) {
      port.close();
      return {};
    }

    console.log("Port opened!");

    response = await gsm.sendAtCommand(port, `AT+CUSD=1,"*2#",15`, 3000);
    console.log(`[USSD] Response ${i + 1}:`, response.trim());
    info.number = gsm.extractPhoneNumber(response.trim());

    if (!info.number) {
      response = await gsm.sendAtCommand(port, `AT+CUSD=1,"*511#",15`, 3000);
      console.log(`[USSD] Response ${i + 1}:`, response.trim());
      info.number += gsm.extractPhoneNumber(response.trim());
    }

    if (!info.number) {
      port.close();
      return {};
    }

    port.close();
    return info;
  },
  sendAtCommand: async (port, command, delayMs = 2000) => {
    return new Promise((resolve, reject) => {
      gsm.serialBuffer = "";

      port.write(command + "\r\n", (err) => {
        if (err) return reject(err);
      });

      console.log(`[AT] Sent: ${command}`);

      setTimeout(() => {
        resolve(gsm.serialBuffer);
      }, delayMs);
    });
  },
  extractPhoneNumber: (response) => {
    // Handle both "+CUSD:" and "USSD:" formats
    const cusdMatch = response.match(/(?:\+CUSD|USSD):\s*\d*,?\s*"([^"]+)"/i);
    if (!cusdMatch) return null;

    const text = cusdMatch[1];
    const phoneMatch = text.match(/\d{10,15}/);
    return phoneMatch ? phoneMatch[0] : null;
  },
  extractOperatorName: (response) => {
    const match = response.match(/\+COPS:\s*\d+,\d+,"([^"]+)"/);
    return match ? match[1] : null;
  },
}


export async function runTests3() {
  try {
    // Open the port
    console.log("SIM800C Module Ready.\n");

    console.log('gsm:  ', gsm.isGSM(9));
    // Basic checks
    // let response = await gsm.sendAtCommand("AT");
    // console.log("AT:", response.trim());

    // response = await sendAtCommand("AT+CPIN?");
    // console.log("SIM Status:", response.trim());

    // response = await sendAtCommand("AT+CREG?");
    // console.log("Network Registration:", response.trim());

    // response = await sendAtCommand("AT+CSQ");
    // console.log("Signal Strength:", response.trim());

    // response = await gsm.sendAtCommand("AT+COPS?");
    // console.log("Operator:", response.trim());

    // response = await makeCall("01710008585", 20000); // calls for 20 seconds then hangs up
    // console.log("Call Response:", response.trim());

    // ── SMS ──────────────────────────────────
    // await sendSms("01710008585", "Hello from SIM800C via Node.js!");

    // ── Call ─────────────────────────────────
    // await makeCall("01710008585", 20000); // calls for 20 seconds then hangs up

    // ── USSD (sequential menu navigation) ────
    // const ussdResponses = await gsm.sendUssd(["*511#"]);
    // console.log("\n[USSD] All responses:", ussdResponses);



  } catch (error) {
    console.error("Error:", error.message);
  }
}
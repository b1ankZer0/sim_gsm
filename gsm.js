import { SerialPort } from "serialport";

// Create a Serial Object to communicate with the USB to GSM 800C
const port = new SerialPort({
    path: "COM9",
    baudRate: 9600,
    autoOpen: false, // We will open it manually in the try/catch block
});

// Global variable to accumulate incoming data
let serialBuffer = "";

// Listen for incoming data and append it to our buffer
// Listen for incoming data and log the raw hex to detect hidden noise
port.on("data", (data) => {
    // console.log(`[RAW BUFFER CATCH]: ${data.toString("hex")}`);
    serialBuffer += data.toString("utf8");
});

port.on("error", (err) => {
    console.error("[PORT ERROR]:", err.message);
});

/**
 * Replicates Python's send_at_command with time.sleep()
 * @param {string} command - The AT command to send
 * @param {number} delayMs - Delay in milliseconds
 */
function sendAtCommand(command, delayMs = 2000) {
    return new Promise((resolve, reject) => {
        serialBuffer = ""; // Clear the buffer before sending a new command

        port.write(command + "\r\n", (err) => {
            if (err) return reject(err);
        });

        console.log("Waiting for AT Response...");

        // Wait for the specified delay, then resolve with the accumulated buffer
        setTimeout(() => {
            resolve(serialBuffer);
        }, delayMs);
    });
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Main execution block using async/await to mimic Python's sequential flow
export async function runTests1() {
    try {

        await delay(1000);
        // Open the port asynchronously
        await new Promise((resolve, reject) => {
            port.open((err) => {
                if (err) reject(err);
                else resolve();
            });
        });

        console.log("Testing SIM800C Module...");

        // Check AT Command Response
        let response = await sendAtCommand("AT");
        console.log("Response to AT: \n", response);

        // Check SIM card status
        // response = await sendAtCommand("AT+CPIN?");
        // console.log("SIM Card Status: \n", response);

        // // Check Network Registration
        // response = await sendAtCommand("AT+CREG?");
        // console.log("Network Registration: \n", response);

        // // Check Signal Strength
        // response = await sendAtCommand("AT+CSQ");
        // console.log("Signal Strength: \n", response);
        function extractOperatorName(response) {
            const match = response.match(/\+COPS:\s*\d+,\d+,"([^"]+)"/);
            return match ? match[1] : null;
        }

        // Check Operator Name
        response = await sendAtCommand("AT+COPS?");
        console.log("Operator Name: \n", extractOperatorName(response));

        // response = await sendAtCommand("ATD01710007666;", 10000);
        // console.log("Call Response: \n", response);

        function extractPhoneNumber(response) {
            // Handle both "+CUSD:" and "USSD:" formats
            const cusdMatch = response.match(/(?:\+CUSD|USSD):\s*\d*,?\s*"([^"]+)"/i);
            if (!cusdMatch) return null;

            const text = cusdMatch[1];
            const phoneMatch = text.match(/\d{10,15}/);
            return phoneMatch ? phoneMatch[0] : null;
        }

        // USSD commands require a longer delay (5000ms = 5s)
        response = await sendAtCommand('AT+CUSD=1,"*2#",15', 4000);
        console.log("USSD: \n", extractPhoneNumber(response));

        response = await sendAtCommand('AT+CMGL="ALL"', 4000);
        console.log("smsAll: \n", response);
        // response = await sendAtCommand('AT+CUSD=1,"2",15', 4000);
        // console.log("USSD2: \n", response);

        /* // Test SMS Sending (Optional)
        response = await sendAtCommand('AT+CMGF=1');
        console.log("SMS Mode Set: \n", response);
    
        const phoneNumber = "+8801710008585";
        const message = "Testing from DonskyTech from SIM800C USB to GSM Module";
    
        // Send the number command, wait 1 second for the ">" prompt
        await sendAtCommand(`AT+CMGS="${phoneNumber}"`, 1000);
    
        // Send the message body followed by Ctrl+Z (\x1A) to execute
        response = await sendAtCommand(message + '\x1A', 3000);
        console.log("Message Sent! \n", response);
        */
    } catch (error) {
        console.error("Error: ", error.message);
    } finally {
        if (port.isOpen) {
            port.close();
            console.log("Serial port closed.");
        }
    }
}


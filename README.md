# Govee BLE Smart Plug Controller (Node.js)

![Govee Logo](assets/govee-logo.png)

This Node.js application allows you to control your Govee Smart Plugs directly via Bluetooth Low Energy (BLE).

## Features

- **Direct BLE Control**: No need for extra hardware or cloud services.
- **Interactive CLI**: A user-friendly command-line interface for scanning, pairing, and controlling your devices.

### Supported Devices

- H5080 Smart Plug
- H5082 Dual Smart Plug
- H5086 Smart Plug

## Prerequisites

- Node.js (v12 or higher recommended)
- A computer with Bluetooth LE capabilities

## Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/your-username/govee-ble-plugs-nodejs.git
   cd govee-ble-plugs-nodejs
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

## Usage

Run the application using the following command:

```bash
npm start
```

### Step-by-Step Guide

1. **Scanning**: The application will automatically start scanning for Govee plugs. Any discovered devices will be listed in the console.

2. **Select a Device**: Once you're ready to connect, press `Ctrl+C`. You'll be presented with a list of all the devices that were found. Select the one you wish to control.

3. **Pairing**: If you haven't paired with the device before, the application will prompt you to do so. This is a one-time process to establish a secure connection.

4. **Control Your Plug**: After pairing, you'll see a menu with options to turn the plug on or off. You can also go back to the device list or exit the application.

## Troubleshooting

- **Bluetooth Issues**: Make sure your computer's Bluetooth is turned on and that the application has the necessary permissions to access it.
- **Device Not Found**: Ensure your Govee plug is powered on and within Bluetooth range.

---

## License

This project is licensed under the Apache 2.0 License.

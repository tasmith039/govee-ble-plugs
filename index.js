const noble = require('@abandonware/noble');
const inquirer = require('inquirer');
const fs = require('fs');

const CONFIG_FILE = 'config.json';

// ... [Keep all the constants and helper functions from before] ...
const GOVEE_PLUG_MODELS = {
  'ihoment_H5080_': 'H5080',
  'ihoment_H5082_': 'H5082',
  'GVH5086': 'H5086'
};

function isGoveePlug(peripheral) {
  const localName = peripheral.advertisement.localName;
  if (!localName) return null;
  for (const prefix in GOVEE_PLUG_MODELS) {
    if (localName.startsWith(prefix)) return GOVEE_PLUG_MODELS[prefix];
  }
  return null;
}

const SEND_CHARACTERISTIC_UUID = '000102030405060708090a0b0c0d2b11';
const RECV_CHARACTERISTIC_UUID = '000102030405060708090a0b0c0d2b10';
const MSG_GET_AUTH_KEY = Buffer.from('aab100000000000000000000000000000000001b', 'hex');
const CONTROL_MESSAGES = { H5080: { ON: Buffer.from('3301ff00000000000000000000000000000000cd', 'hex'), OFF: Buffer.from('3301f000000000000000000000000000000000c2', 'hex') }, H5082: { PORTS: { 0: { ON: Buffer.from('3301220000000000000000000000000000000010', 'hex'), OFF: Buffer.from('3301200000000000000000000000000000000012', 'hex') }, 1: { ON: Buffer.from('3301110000000000000000000000000000000023', 'hex'), OFF: Buffer.from('3301100000000000000000000000000000000022', 'hex') } } }, H5086: { ON: Buffer.from('3301010000000000000000000000000000000033', 'hex'), OFF: Buffer.from('3301000000000000000000000000000000000032', 'hex') } };

function signPayload(data) {
  return data.reduce((s, b) => s ^ b, 0) & 0xFF;
}

// ... [Keep pair and controlPlug functions as they are] ...
async function pair(peripheral) {
  return new Promise(async (resolve, reject) => {
    console.log(`\nPairing with ${peripheral.advertisement.localName}...`);
    try {
      if (peripheral.state !== 'connected') await peripheral.connectAsync();
      const { characteristics } = await peripheral.discoverSomeServicesAndCharacteristicsAsync([], [SEND_CHARACTERISTIC_UUID, RECV_CHARACTERISTIC_UUID]);
      const sendChar = characteristics.find(c => c.uuid === SEND_CHARACTERISTIC_UUID);
      const recvChar = characteristics.find(c => c.uuid === RECV_CHARACTERISTIC_UUID);
      if (!sendChar || !recvChar) return reject(new Error('Missing characteristics.'));

      recvChar.on('data', data => {
        if (data.length === 20 && data[0] === 0xaa && data[1] === 0xb1 && data[2] === 0x01) {
          const token = data.slice(3, -1).toString('hex');
          console.log(`Auth token received: ${token}`);
          resolve(token);
        }
      });
      await recvChar.subscribeAsync();
      await sendChar.write(MSG_GET_AUTH_KEY, false);
    } catch (error) { reject(error); }
  });
}

async function controlPlug(peripheral, token, model, state, port = 0) {
  return new Promise(async (resolve, reject) => {
    console.log(`\nTurning ${state} ${peripheral.advertisement.localName}...`);
    try {
      const message = state === 'ON' ? (model === 'H5082' ? CONTROL_MESSAGES[model].PORTS[port].ON : CONTROL_MESSAGES[model].ON) : (model === 'H5082' ? CONTROL_MESSAGES[model].PORTS[port].OFF : CONTROL_MESSAGES[model].OFF);
      if (!message) return reject(new Error(`Unsupported command: ${state} for ${model}`));

      if (peripheral.state !== 'connected') await peripheral.connectAsync();
      const { characteristics } = await peripheral.discoverSomeServicesAndCharacteristicsAsync([], [SEND_CHARACTERISTIC_UUID, RECV_CHARACTERISTIC_UUID]);
      const sendChar = characteristics.find(c => c.uuid === SEND_CHARACTERISTIC_UUID);
      const recvChar = characteristics.find(c => c.uuid === RECV_CHARACTERISTIC_UUID);
      if (!sendChar || !recvChar) return reject(new Error('Missing characteristics.'));

      const onAuthReady = new Promise(res => recvChar.once('data', data => data[0] === 0x33 && data[1] === 0xb2 && res()));
      const onSetStateReady = new Promise(res => recvChar.on('data', data => data[0] === 0x33 && data[1] === 0x01 && res()));

      await recvChar.subscribeAsync();
      const tokenBuf = Buffer.from(token, 'hex');
      const authPayload = Buffer.concat([Buffer.from([0x33, 0xb2]), tokenBuf, Buffer.alloc(17 - tokenBuf.length)]);
      authPayload.writeUInt8(signPayload(authPayload), authPayload.length - 1);

      await sendChar.write(authPayload, false);
      await onAuthReady;
      await sendChar.write(message, false);
      await onSetStateReady;

      console.log(`Successfully turned ${state}.`);
      resolve();
    } catch (error) { reject(error); }
  });
}


const discoveredDevices = new Map();
let tokenStore = {};

function loadTokenStore() {
    try {
        if (fs.existsSync(CONFIG_FILE)) {
            const data = fs.readFileSync(CONFIG_FILE, 'utf8');
            tokenStore = JSON.parse(data);
            console.log('Loaded token store from config.json');
        }
    } catch (error) {
        console.error('Could not load token store:', error);
    }
}

function saveTokenStore() {
    try {
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(tokenStore, null, 2));
        console.log('Saved token store to config.json');
    } catch (error) {
        console.error('Could not save token store:', error);
    }
}

async function main() {
  loadTokenStore();
  noble.on('discover', peripheral => {
    const model = isGoveePlug(peripheral);
    if (model && !discoveredDevices.has(peripheral.id)) {
      console.log(`Found: ${peripheral.advertisement.localName} (${peripheral.address})`);
      discoveredDevices.set(peripheral.id, { peripheral, model });
    }
  });

  noble.on('stateChange', async state => {
    if (state === 'poweredOn') {
      console.log('Scanning for Govee plugs... (Press Ctrl+C to stop)');
      await noble.startScanningAsync([], true);
    }
  });

  process.on('SIGINT', async () => {
    await noble.stopScanningAsync();
    if (discoveredDevices.size > 0) {
      await selectDevice();
    } else {
      console.log('\nNo devices found.');
      process.exit(0);
    }
  });
}

async function selectDevice() {
  const choices = Array.from(discoveredDevices.values()).map(({ peripheral, model }) => ({
    name: `${peripheral.advertisement.localName} [${model}]`,
    value: peripheral.id
  }));

  const { deviceId } = await inquirer.prompt([{
    type: 'list',
    name: 'deviceId',
    message: 'Select a device:',
    choices
  }]);

  const { peripheral, model } = discoveredDevices.get(deviceId);
  await deviceActions(peripheral, model);
}

async function deviceActions(peripheral, model) {
  let token = tokenStore[peripheral.id];
  if (!token) {
    const { shouldPair } = await inquirer.prompt([{
        type: 'confirm',
        name: 'shouldPair',
        message: 'No auth token found for this device. Pair now?',
        default: true
    }]);
    if (shouldPair) {
        token = await pair(peripheral);
        tokenStore[peripheral.id] = token;
        saveTokenStore();
    } else {
        console.log('Cannot control device without pairing.');
        await peripheral.disconnectAsync();
        return selectDevice();
    }
  }

  const { action } = await inquirer.prompt([{
    type: 'list',
    name: 'action',
    message: 'What do you want to do?',
    choices: ['Turn On', 'Turn Off', 'Back to device list', 'Exit']
  }]);

  try {
    let port = 0;
    if (model === 'H5082' && (action === 'Turn On' || action === 'Turn Off')) {
        const { selectedPort } = await inquirer.prompt([{
            type: 'list',
            name: 'selectedPort',
            message: 'Which outlet?',
            choices: ['Left', 'Right']
        }]);
        port = selectedPort === 'Left' ? 0 : 1;
    }

    switch (action) {
      case 'Turn On':
        await controlPlug(peripheral, token, model, 'ON', port);
        break;
      case 'Turn Off':
        await controlPlug(peripheral, token, model, 'OFF', port);
        break;
      case 'Back to device list':
        await peripheral.disconnectAsync();
        return selectDevice();
      case 'Exit':
        await peripheral.disconnectAsync();
        process.exit(0);
    }
  } catch (error) {
    console.error('Action failed:', error);
  } finally {
    await deviceActions(peripheral, model);
  }
}

main();

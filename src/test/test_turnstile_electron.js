const { app, BrowserWindow } = require('electron');

app.whenReady().then(async () => {
  console.log('[Test] Testing webContents.debugger...');

  const win = new BrowserWindow({
    width: 900,
    height: 700,
    show: false
  });

  try {
    win.webContents.debugger.attach('1.3');
    console.log('[Test] Debugger attached successfully!');
    await win.webContents.debugger.sendCommand('Network.enable');

    win.webContents.debugger.on('message', async (_event, method, params) => {
      if (method === 'Network.responseReceived') {
        const url = params.response.url;
        if (url.includes('/api/') || url.includes('claim') || url.includes('redeem')) {
          console.log('[Captured URL via Debugger]', params.response.status, url);
          try {
            const body = await win.webContents.debugger.sendCommand('Network.getResponseBody', {
              requestId: params.requestId
            });
            console.log('[Captured Body]', body.body ? body.body.slice(0, 150) : '(empty)');
          } catch (err) {
            console.log('[GetResponseBody note]', err.message);
          }
        }
      }
    });

    win.loadURL('https://z3.idlixku.com/api/admin/settings/public');

    setTimeout(() => {
      console.log('[Test] Success, closing...');
      win.destroy();
      app.quit();
      process.exit(0);
    }, 5000);
  } catch (err) {
    console.error('[Test] Debugger error:', err);
    win.destroy();
    app.quit();
    process.exit(1);
  }
});

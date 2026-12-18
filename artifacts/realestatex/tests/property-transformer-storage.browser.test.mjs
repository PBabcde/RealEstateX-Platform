import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { access, constants, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close((error) => error ? reject(error) : resolve(address.port));
    });
  });
}

function stopProcess(child) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const forceKill = setTimeout(() => child.kill('SIGKILL'), 5_000);
    child.once('close', () => {
      clearTimeout(forceKill);
      resolve();
    });
    child.kill('SIGTERM');
  });
}

function waitForServer(server, url, timeoutMs = 30_000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      clearInterval(check);
      reject(new Error(`Vite did not become ready at ${url} within ${timeoutMs}ms.`));
    }, timeoutMs);
    const check = setInterval(async () => {
      if (server.exitCode !== null) {
        clearInterval(check);
        clearTimeout(timeout);
        reject(new Error(`Vite exited before starting (code ${server.exitCode}).`));
        return;
      }
      try {
        const response = await fetch(url);
        if (response.ok) {
          clearInterval(check);
          clearTimeout(timeout);
          resolve();
        }
      } catch {
        // Keep polling until Vite is ready or the startup timeout expires.
      }
    }, 200);
  });
}

async function getPageTarget(debugPort, browser, targetId, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (browser.exitCode !== null) throw new Error(`Chromium exited before opening a page (code ${browser.exitCode}).`);
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      if (response.ok) {
        const targets = await response.json();
        const page = targets.find((target) => target.type === 'page' && (!targetId || target.id === targetId));
        if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
      }
    } catch {
      // Chromium has not opened its debugging endpoint yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Chromium did not expose its browser debugging endpoint within ${timeoutMs}ms.`);
}

function connectDevTools(webSocketUrl) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(webSocketUrl);
    const pending = new Map();
    const exceptions = [];
    let nextId = 0;
    socket.addEventListener('open', () => resolve({
      exceptions,
      send(method, params = {}) {
        const id = ++nextId;
        return new Promise((resolveResponse, rejectResponse) => {
          pending.set(id, { resolve: resolveResponse, reject: rejectResponse });
          socket.send(JSON.stringify({ id, method, params }));
        });
      },
      close() {
        socket.close();
      },
    }));
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (message.method === 'Runtime.exceptionThrown') {
        exceptions.push(message.params.exceptionDetails?.text ?? 'Uncaught browser exception.');
      }
      if (message.id && pending.has(message.id)) {
        const request = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) request.reject(new Error(message.error.message));
        else request.resolve(message.result);
      }
    });
    socket.addEventListener('error', () => reject(new Error('Could not connect to Chromium DevTools.')));
  });
}

async function openBrowserPage(debugPort, browser, browserDevTools, url) {
  const { targetId } = await browserDevTools.send('Target.createTarget', { url });
  const socketUrl = await getPageTarget(debugPort, browser, targetId);
  const devTools = await connectDevTools(socketUrl);
  await devTools.send('Runtime.enable');
  await devTools.send('Page.enable');
  return { targetId, devTools };
}

async function runBrowserTest(debugPort, url, browser) {
  const socketUrl = await getPageTarget(debugPort, browser);
  const devTools = await connectDevTools(socketUrl);
  await devTools.send('Runtime.enable');
  await devTools.send('Page.enable');
  await devTools.send('Page.navigate', { url });

  const deadline = Date.now() + 45_000;
  let lastKeyboardRequestId = 0;
  let lastState;
  while (Date.now() < deadline) {
    if (browser.exitCode !== null) throw new Error(`Chromium exited during the browser test (code ${browser.exitCode}).`);
    const keyboardRequestEvaluation = await devTools.send('Runtime.evaluate', {
      expression: 'window.__browserTestKeyboardRequest ?? null',
      returnByValue: true,
    });
    const keyboardRequest = keyboardRequestEvaluation.result?.value;
    if (keyboardRequest && keyboardRequest.id > lastKeyboardRequestId) {
      const keyData = keyboardRequest.key === 'Tab'
        ? { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 }
        : keyboardRequest.key === 'Escape'
          ? { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 }
          : null;
      if (!keyData) throw new Error(`The browser test requested an unsupported keyboard key: ${keyboardRequest.key}`);
      const modifiers = keyboardRequest.shift ? 8 : 0;
      await devTools.send('Input.dispatchKeyEvent', { type: 'keyDown', ...keyData, modifiers });
      await devTools.send('Input.dispatchKeyEvent', { type: 'keyUp', ...keyData, modifiers });
      lastKeyboardRequestId = keyboardRequest.id;
      await devTools.send('Runtime.evaluate', {
        expression: `window.__browserTestKeyboardRequest = null; window.__browserTestKeyboardResponse = ${keyboardRequest.id};`,
        returnByValue: true,
      });
    }
    const evaluation = await devTools.send('Runtime.evaluate', {
      expression: `(() => {
        const element = document.querySelector('#test-result');
        return element ? { status: element.dataset.status, text: element.textContent } : null;
      })()`,
      returnByValue: true,
    });
    const state = evaluation.result?.value;
    lastState = state;
    if (state?.status === 'passed') {
      devTools.close();
      return state.text;
    }
    if (state?.status === 'failed') {
      devTools.close();
      throw new Error(`Browser test failed:\n${state.text}`);
    }
    if (devTools.exceptions.length) {
      devTools.close();
      throw new Error(`Browser exception: ${devTools.exceptions.join('\n')}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  devTools.close();
  throw new Error(`Browser test timed out waiting for its checks to finish. Last browser state: ${JSON.stringify(lastState)}`);
}

async function runAuthenticatedRecoveryTest(debugPort, url, uploadPath, jpegUploadPath, unreadableImagePath, unsupportedImagePath, browser) {
  const socketUrl = await getPageTarget(debugPort, browser);
  const devTools = await connectDevTools(socketUrl);
  await devTools.send('Runtime.enable');
  await devTools.send('Page.enable');
  await devTools.send('DOM.enable');
  await devTools.send('Page.navigate', { url });

  const evaluate = async (expression, awaitPromise = false) => {
    const response = await devTools.send('Runtime.evaluate', {
      expression,
      awaitPromise,
      returnByValue: true,
    });
    if (response.exceptionDetails) {
      throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
    }
    return response.result?.value;
  };
  const waitFor = async (expression, predicate, description, timeoutMs = 30_000) => {
    const deadline = Date.now() + timeoutMs;
    let lastValue;
    while (Date.now() < deadline) {
      if (browser.exitCode !== null) throw new Error(`Chromium exited during ${description} (code ${browser.exitCode}).`);
      const value = await evaluate(expression, true);
      lastValue = value;
      if (value?.status === 'failed') throw new Error(`Photo recovery fixture failed:\n${value.text}`);
      if (predicate(value)) return value;
      if (devTools.exceptions.length) {
        throw new Error(`Browser exception during ${description}:\n${devTools.exceptions.join('\n')}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error(`Timed out waiting for ${description}. Last browser state: ${JSON.stringify(lastValue)}`);
  };

  try {
    const initial = await waitFor(
      `(() => {
        const result = document.querySelector('#test-result');
        const notice = document.querySelector('[data-testid="status-missing-project-images"]');
        return {
          status: result?.dataset.status,
          text: result?.textContent ?? '',
          signedIn: Boolean(document.querySelector('[data-testid="button-logout"]')) && !document.querySelector('[data-testid="button-login"]'),
          studioReady: Boolean(document.querySelector('[data-testid="button-open-projects"]')),
          notice: notice?.textContent ?? '',
          repairButton: Boolean(document.querySelector('[data-testid="button-repair-concept-stage"]')),
          restoreFirst: Boolean(document.querySelector('[data-testid="status-restore-source-before-concept"]')),
        };
      })()`,
      (value) => value?.signedIn && value?.studioReady && value?.notice,
      'the signed-in studio and missing-photo notices',
    );
    if (!initial.notice.includes('De bronfoto ontbreekt.')) {
      throw new Error(`The studio did not show the missing source-photo notice: ${initial.notice}`);
    }
    if (!initial.notice.includes('Conceptfoto ontbreekt: Virtual stage')
      || !initial.notice.includes('Style makeover')) {
      throw new Error(`The studio did not show the missing concept-photo notice: ${initial.notice}`);
    }
    if (!initial.notice.includes('Het gekozen scenario blijft Virtual stage')) {
      throw new Error(`The studio did not explain that the selected scenario remains unchanged: ${initial.notice}`);
    }
    if (initial.repairButton || !initial.restoreFirst) {
      throw new Error('The studio did not direct the user to restore the missing source photo before concept generation.');
    }

    const initialProject = await evaluate(
      `window.__propertyRecoveryTest.readProject()`,
      true,
    );
    if (!initialProject || initialProject.id !== 'browser-photo-recovery-project') {
      throw new Error('The expected saved project was not opened in the studio.');
    }
    const originalProjectSettings = JSON.stringify(initialProject);
    const originalImageKeys = await evaluate('window.__propertyRecoveryTest.readImageKeys()', true);

    const uploadReplacement = async (filePath) => {
      const documentRoot = await devTools.send('DOM.getDocument');
      const input = await devTools.send('DOM.querySelector', {
        nodeId: documentRoot.root.nodeId,
        selector: '[data-testid="input-property-image"]',
      });
      if (!input.nodeId) throw new Error('The source-photo upload input was not rendered.');
      await devTools.send('DOM.setFileInputFiles', {
        files: [filePath],
        nodeId: input.nodeId,
      });
    };
    const assertRejectedReplacement = async (filePath, expectedError, description) => {
      await uploadReplacement(filePath);
      const rejected = await waitFor(
        `(() => {
          const error = document.querySelector('[data-testid="status-upload-error"]');
          const retryButton = document.querySelector('[data-testid="button-restore-source-photo"]');
          const notice = document.querySelector('[data-testid="status-missing-project-images"]');
          return {
            error: error?.textContent ?? '',
            retryEnabled: Boolean(retryButton && !retryButton.disabled),
            sourceStillMissing: notice?.textContent.includes('De bronfoto ontbreekt.') ?? false,
          };
        })()`,
        (value) => value?.error && value.retryEnabled && value.sourceStillMissing,
        `${description} to fail while leaving source-photo recovery available`,
      );
      if (!rejected.error.includes(expectedError)) {
        throw new Error(`The ${description} produced an unclear upload error: ${rejected.error}`);
      }
      const afterFailure = await evaluate(
        `(async () => ({
          project: await window.__propertyRecoveryTest.readProject(),
          imageKeys: await window.__propertyRecoveryTest.readImageKeys(),
        }))()`,
        true,
      );
      if (JSON.stringify(afterFailure.project) !== originalProjectSettings) {
        throw new Error(`The ${description} changed the saved project, selected scenario, or image references.`);
      }
      if (JSON.stringify(afterFailure.imageKeys) !== JSON.stringify(originalImageKeys)) {
        throw new Error(`The ${description} left a partial image record in browser storage.`);
      }
    };

    await assertRejectedReplacement(unreadableImagePath, 'kan niet worden gelezen', 'an unreadable replacement image');
    await assertRejectedReplacement(unsupportedImagePath, 'Alleen JPEG- en PNG-afbeeldingen', 'an unsupported replacement image');
    await uploadReplacement(jpegUploadPath);

    await waitFor(
      `(() => {
        const result = document.querySelector('#test-result');
        const notice = document.querySelector('[data-testid="status-missing-project-images"]');
        const stageAction = document.querySelector('[data-testid="button-transform-stage"]');
        const error = document.querySelector('[data-testid="status-upload-error"]');
        return {
          status: result?.dataset.status,
          text: result?.textContent ?? '',
          notice: notice?.textContent ?? '',
          sourceReady: !document.querySelector('[data-testid="button-empty-upload"]') && stageAction && !stageAction.disabled,
          error: error?.textContent ?? '',
        };
      })()`,
      (value) => value?.sourceReady && value.notice && !value.notice.includes('De bronfoto ontbreekt.') && !value.error,
      'the replacement source photo to be saved and displayed',
    );

    const persisted = await evaluate(
      `(async () => ({
        project: await window.__propertyRecoveryTest.readProject(),
        source: await window.__propertyRecoveryTest.readSourceImage(
          (await window.__propertyRecoveryTest.readProject())?.originalKey
        ),
      }))()`,
      true,
    );
    if (!persisted.project || !persisted.source) {
      throw new Error('The replacement source image was not stored in the browser.');
    }
    if (persisted.source.size <= 0 || persisted.source.isConcept || persisted.source.type !== 'image/jpeg') {
      throw new Error(`The recovered JPEG is not stored as a non-empty JPEG source photo: ${persisted.source.type}`);
    }
    const settingsAfterRecovery = { ...persisted.project };
    delete settingsAfterRecovery.originalKey;
    delete settingsAfterRecovery.updatedAt;
    const originalSettings = { ...JSON.parse(originalProjectSettings) };
    delete originalSettings.originalKey;
    delete originalSettings.updatedAt;
    if (JSON.stringify(settingsAfterRecovery) !== JSON.stringify(originalSettings)) {
      throw new Error('Replacing the missing source photo changed saved project assumptions or settings.');
    }
    if (persisted.project.selectedResult !== 'stage') {
      throw new Error(`Source-photo recovery changed the selected scenario to ${persisted.project.selectedResult}.`);
    }
    const recoveredPreview = await waitFor(
      `(() => {
        const preview = document.querySelector('img[alt="Originele woningfoto"]');
        return {
          loaded: Boolean(preview?.complete && preview.naturalWidth > 0 && preview.naturalHeight > 0),
          width: preview?.naturalWidth ?? 0,
          height: preview?.naturalHeight ?? 0,
        };
      })()`,
      (value) => value?.loaded,
      'the recovered source photo preview to finish loading',
    );
    if (recoveredPreview.width !== 2 || recoveredPreview.height !== 3) {
      throw new Error(`The recovered phone-camera photo preview is not upright portrait: ${recoveredPreview.width}x${recoveredPreview.height}.`);
    }
    const narrowViewportWidth = 360;
    const readPreviewFit = `(() => {
      const img = document.querySelector('img[alt="Originele woningfoto"]');
      if (!img) return { found: false };
      const frame = img.parentElement.getBoundingClientRect();
      const box = img.getBoundingClientRect();
      const scale = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight);
      return {
        found: true,
        objectFit: getComputedStyle(img).objectFit,
        viewportWidth: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        frameLeft: frame.left, frameRight: frame.right,
        boxLeft: box.left, boxRight: box.right, boxTop: box.top, boxBottom: box.bottom,
        frameTop: frame.top, frameBottom: frame.bottom,
        shownWidth: img.naturalWidth * scale, shownHeight: img.naturalHeight * scale,
        naturalRatio: img.naturalWidth / img.naturalHeight,
        shownRatio: (img.naturalWidth * scale) / (img.naturalHeight * scale),
        boxWidth: box.width, boxHeight: box.height,
      };
    })()`;
    const assertPortraitFullyVisible = (fit, when) => {
      if (!fit?.found) throw new Error(`The recovered source preview was not rendered on a narrow screen ${when}.`);
      if (fit.viewportWidth > narrowViewportWidth + 1) throw new Error(`The narrow viewport was not applied ${when}: ${fit.viewportWidth}px.`);
      if (fit.scrollWidth > fit.viewportWidth) throw new Error(`The narrow studio overflows horizontally ${when}: ${fit.scrollWidth}px > ${fit.viewportWidth}px.`);
      if (fit.frameLeft < -0.5 || fit.frameRight > fit.viewportWidth + 0.5) throw new Error(`The source-photo frame extends beyond the narrow screen ${when}.`);
      if (fit.boxLeft < fit.frameLeft - 0.5 || fit.boxRight > fit.frameRight + 0.5 || fit.boxTop < fit.frameTop - 0.5 || fit.boxBottom > fit.frameBottom + 0.5) {
        throw new Error(`The source photo is clipped by its frame ${when}.`);
      }
      if (fit.objectFit !== 'contain') throw new Error(`The portrait source photo is cropped (object-fit ${fit.objectFit}) ${when}.`);
      if (Math.abs(fit.shownRatio - fit.naturalRatio) > 0.01 || fit.shownWidth > fit.boxWidth + 0.5 || fit.shownHeight > fit.boxHeight + 0.5) {
        throw new Error(`The portrait source photo is not fully shown ${when}.`);
      }
    };
    await devTools.send('Emulation.setDeviceMetricsOverride', { width: narrowViewportWidth, height: 740, deviceScaleFactor: 2, mobile: true });
    const narrowBefore = await waitFor(
      readPreviewFit,
      (value) => value?.found && value.viewportWidth <= narrowViewportWidth + 1,
      'the recovered source photo to render in the narrow layout',
    );
    assertPortraitFullyVisible(narrowBefore, 'before refresh');
    const finalNotice = await evaluate(
      `document.querySelector('[data-testid="status-missing-project-images"]')?.textContent ?? ''`,
    );
    if (!finalNotice.includes('Conceptfoto ontbreekt: Virtual stage')) {
      throw new Error(`Recovering the source photo hid the still-missing concept notice: ${finalNotice}`);
    }
    if (!finalNotice.includes('Het gekozen scenario blijft Virtual stage')) {
      throw new Error(`Recovering the source photo changed or hid the selected-scenario notice: ${finalNotice}`);
    }
    const repairAvailable = await evaluate(`Boolean(document.querySelector('[data-testid="button-repair-concept-stage"]'))`);
    if (!repairAvailable) {
      throw new Error('The missing Virtual stage concept did not offer a targeted repair action after source recovery.');
    }

    await devTools.send('Page.navigate', { url });
    const recoveredAfterRefresh = await waitFor(
      `(async () => {
        const fixture = window.__propertyRecoveryTest;
        if (typeof fixture?.readProject !== 'function') return { fixtureReady: false };
        const project = await fixture.readProject();
        const preview = document.querySelector('img[alt="Originele woningfoto"]');
        return {
          fixtureReady: true,
          project,
          previewLoaded: Boolean(preview?.complete && preview.naturalWidth > 0 && preview.naturalHeight > 0),
          previewWidth: preview?.naturalWidth ?? 0,
          previewHeight: preview?.naturalHeight ?? 0,
          notice: document.querySelector('[data-testid="status-missing-project-images"]')?.textContent ?? '',
        };
      })()`,
      (value) => value?.fixtureReady && value.project?.id === 'browser-photo-recovery-project' && value.previewLoaded,
      'the recovered portrait source preview to return after refresh',
    );
    if (recoveredAfterRefresh.previewWidth !== 2 || recoveredAfterRefresh.previewHeight !== 3) {
      throw new Error(`The recovered phone-camera photo preview is sideways after refresh: ${recoveredAfterRefresh.previewWidth}x${recoveredAfterRefresh.previewHeight}.`);
    }
    const narrowAfter = await waitFor(
      readPreviewFit,
      (value) => value?.found && value.viewportWidth <= narrowViewportWidth + 1,
      'the recovered source photo to render in the narrow layout after refresh',
    );
    assertPortraitFullyVisible(narrowAfter, 'after refresh');
    await devTools.send('Emulation.clearDeviceMetricsOverride');
    const refreshedSettings = { ...recoveredAfterRefresh.project };
    delete refreshedSettings.originalKey;
    delete refreshedSettings.updatedAt;
    if (JSON.stringify(refreshedSettings) !== JSON.stringify(originalSettings)) {
      throw new Error('Refreshing after source-photo recovery changed saved project assumptions or settings.');
    }
    if (recoveredAfterRefresh.project.selectedResult !== 'stage') {
      throw new Error(`Refreshing after source-photo recovery changed the selected scenario to ${recoveredAfterRefresh.project.selectedResult}.`);
    }
    if (!recoveredAfterRefresh.notice.includes('Het gekozen scenario blijft Virtual stage')) {
      throw new Error(`Refreshing after source-photo recovery hid the selected-scenario notice: ${recoveredAfterRefresh.notice}`);
    }

    const projectBeforeFailedRepair = await evaluate(`window.__propertyRecoveryTest.readProject()`, true);
    await evaluate(`(() => {
      window.__propertyRecoveryTest.failNextConceptRequest = true;
      document.querySelector('[data-testid="button-repair-concept-stage"]')?.click();
    })()`);
    const failedRepair = await waitFor(
      `(() => ({
        error: document.querySelector('[data-testid="status-upload-error"]')?.textContent ?? '',
        request: window.__propertyRecoveryTest.lastConceptRequestUrl,
        actionFinished: !document.querySelector('[data-testid="button-open-projects"]')?.disabled,
      }))()`,
      (value) => value?.error && value?.request && value.actionFinished,
      'the targeted Virtual stage repair request to fail cleanly',
    );
    if (!failedRepair.request.includes('/api/property-transformations/virtual-staging')) {
      throw new Error(`The repair notice started the wrong concept action: ${failedRepair.request}`);
    }
    const projectAfterFailedRepair = await evaluate(`window.__propertyRecoveryTest.readProject()`, true);
    if (JSON.stringify(projectAfterFailedRepair) !== JSON.stringify(projectBeforeFailedRepair)) {
      throw new Error('A failed concept repair changed the saved scenario or project settings.');
    }

    const makeoverRepairVisible = await evaluate(`Boolean(document.querySelector('[data-testid="button-repair-concept-makeover"]'))`, true);
    if (!makeoverRepairVisible) throw new Error('The missing Style makeover repair action was not offered before the failure check.');
    {
      const projectBeforeMakeoverRepair = await evaluate(`window.__propertyRecoveryTest.readProject()`, true);
      await evaluate(`(() => {
        window.__propertyRecoveryTest.lastConceptRequestUrl = '';
        window.__propertyRecoveryTest.failConceptRequestPath = '/api/property-transformations/makeover';
        window.__propertyRecoveryTest.failNextConceptRequest = true;
        document.querySelector('[data-testid="button-repair-concept-makeover"]')?.click();
      })()`);
      const failedMakeoverRepair = await waitFor(
        `(() => ({
          error: document.querySelector('[data-testid="status-upload-error"]')?.textContent ?? '',
          request: window.__propertyRecoveryTest.lastConceptRequestUrl,
          actionFinished: !document.querySelector('[data-testid="button-open-projects"]')?.disabled,
        }))()`,
        (value) => value?.error && value?.request && value.actionFinished,
        'the targeted Style makeover repair request to fail cleanly',
      );
      if (!failedMakeoverRepair.request.includes('/api/property-transformations/makeover')) {
        throw new Error(`The makeover repair started the wrong concept action: ${failedMakeoverRepair.request}`);
      }
      const projectAfterMakeoverRepair = await evaluate(`window.__propertyRecoveryTest.readProject()`, true);
      if (JSON.stringify(projectAfterMakeoverRepair) !== JSON.stringify(projectBeforeMakeoverRepair)) {
        throw new Error('A failed Style makeover repair changed the selected scenario or saved concept references.');
      }
      const makeoverRepairStillAvailable = await evaluate(`(() => {
        const button = document.querySelector('[data-testid="button-repair-concept-makeover"]');
        return Boolean(button && !button.disabled);
      })()`, true);
      if (!makeoverRepairStillAvailable) {
        throw new Error('The Style makeover repair action disappeared after its request failed.');
      }
    }

    await evaluate(`document.querySelector('[data-testid="button-open-projects"]')?.click()`);
    const portfolioControls = await waitFor(
      `(() => {
        const dialog = document.querySelector('[data-testid="dialog-project-manager"]');
        const exportButton = document.querySelector('[data-testid="button-export-portfolio"]');
        const importButton = document.querySelector('[data-testid="button-import-portfolio"]');
        return {
          dialogOpen: Boolean(dialog),
          exportEnabled: Boolean(exportButton && !exportButton.disabled),
          importEnabled: Boolean(importButton && !importButton.disabled),
          localOnlyExplanation: dialog?.textContent.includes('blijft in deze browser') ?? false,
        };
      })()`,
      (value) => value?.dialogOpen && value.exportEnabled && value.importEnabled,
      'the signed-in portfolio backup and restore controls',
    );
    if (!portfolioControls.localOnlyExplanation) {
      throw new Error('The signed-in project manager did not explain that the portfolio backup stays in this browser.');
    }

    const retryPortfolioBackup = await evaluate(
      `window.__propertyRecoveryTest.createPortfolioBackup('browser-photo-recovery-sort-alpha')`,
      true,
    );
    const retryPortfolioBackupPath = path.join(tmpdir(), `realestatex-portfolio-retry-${process.pid}.json`);
    await writeFile(retryPortfolioBackupPath, JSON.stringify(retryPortfolioBackup));
    const uploadPortfolioBackup = async () => {
      const documentRoot = await devTools.send('DOM.getDocument');
      const input = await devTools.send('DOM.querySelector', {
        nodeId: documentRoot.root.nodeId,
        selector: '[data-testid="input-import-portfolio"]',
      });
      if (!input.nodeId) throw new Error('The portfolio restore file input was not rendered.');
      await devTools.send('DOM.setFileInputFiles', {
        files: [retryPortfolioBackupPath],
        nodeId: input.nodeId,
      });
    };
    const failPortfolioRestore = async () => {
      await evaluate(`window.__propertyRecoveryTest.failNextImageWriteWith('QuotaExceededError', 'Not enough storage space.')`);
      await uploadPortfolioBackup();
      await waitFor(
        `document.querySelector('[data-testid="dialog-portfolio-preview"]')?.textContent ?? ''`,
        (text) => text.includes('Alpha order fixture'),
        'the backup to be verified before the simulated storage failure',
      );
      await evaluate(`document.querySelector('[data-testid="button-confirm-portfolio-restore"]').click()`);
      return waitFor(
        `(() => ({
          error: document.querySelector('[data-testid="status-project-transfer-error"] p')?.textContent ?? '',
          notice: document.querySelector('[data-testid="status-project-transfer-notice"]')?.textContent ?? '',
          retryButton: Boolean(document.querySelector('[data-testid="button-retry-portfolio-restore"]')),
          busy: document.querySelector('[data-testid="button-import-portfolio"]')?.disabled ?? true,
          selectedFiles: document.querySelector('[data-testid="input-import-portfolio"]')?.files?.length ?? -1,
          fileName: document.querySelector('[data-testid="input-import-portfolio"]')?.files?.[0]?.name ?? '',
        }))()`,
        (value) => (value?.error || value?.notice) && !value.busy,
        'a failed portfolio restore with its retry action',
      );
    };
    const assertPortfolioRestoreFailed = (result) => {
      if (!result.error || !result.retryButton) {
        throw new Error(`Portfolio restore did not fail with a retry action. State: ${JSON.stringify(result)}`);
      }
    };
    const projectsBeforeRetry = await evaluate('window.__propertyRecoveryTest.readProjects()', true);
    const failedPortfolioRestore = await failPortfolioRestore();
    assertPortfolioRestoreFailed(failedPortfolioRestore);
    if (!failedPortfolioRestore.error.toLocaleLowerCase().includes('er is niets toegevoegd')) {
      throw new Error(`The failed portfolio restore did not explain that nothing was added: ${failedPortfolioRestore.error}`);
    }
    const projectsAfterFailure = await evaluate('window.__propertyRecoveryTest.readProjects()', true);
    if (JSON.stringify(projectsAfterFailure.map((item) => item.id).sort())
      !== JSON.stringify(projectsBeforeRetry.map((item) => item.id).sort())) {
      throw new Error('A failed portfolio restore changed the saved project list.');
    }
    await evaluate(`document.querySelector('[data-testid="button-retry-portfolio-restore"]')?.click()`);
    const successfulPortfolioRetry = await waitFor(
      `(() => ({
        notice: document.querySelector('[data-testid="status-project-transfer-notice"]')?.textContent ?? '',
        retryButton: Boolean(document.querySelector('[data-testid="button-retry-portfolio-restore"]')),
      }))()`,
      (value) => value?.notice.includes('1 project') && !value.retryButton,
      'the user-initiated retry to restore the retained backup',
    );
    if (!successfulPortfolioRetry.notice.includes('Bestaande projecten zijn ongewijzigd')) {
      throw new Error(`The successful portfolio retry did not report its result: ${successfulPortfolioRetry.notice}`);
    }
    const projectsAfterRetry = await evaluate('window.__propertyRecoveryTest.readProjects()', true);
    const retryRestoredProjects = projectsAfterRetry.filter(
      (item) => !projectsBeforeRetry.some((before) => before.id === item.id),
    );
    if (retryRestoredProjects.length !== 1
      || retryRestoredProjects[0].projectName !== 'Alpha order fixture') {
      throw new Error('Retry did not restore exactly the project from the originally selected backup.');
    }

    const secondFailedPortfolioRestore = await failPortfolioRestore();
    assertPortfolioRestoreFailed(secondFailedPortfolioRestore);
    await evaluate(`document.querySelector('[data-testid="button-close-projects"]')?.click()`);
    await evaluate(`document.querySelector('[data-testid="button-open-projects"]')?.click()`);
    const retryAfterClosing = await waitFor(
      `(() => ({
        dialog: Boolean(document.querySelector('[data-testid="dialog-project-manager"]')),
        retryButton: Boolean(document.querySelector('[data-testid="button-retry-portfolio-restore"]')),
        error: Boolean(document.querySelector('[data-testid="status-project-transfer-error"]')),
      }))()`,
      (value) => value?.dialog,
      'the project manager to reopen after closing a failed restore',
    );
    if (retryAfterClosing.retryButton || retryAfterClosing.error) {
      throw new Error('Closing the project manager did not discard the in-memory portfolio backup and failure notice.');
    }
    await evaluate(
      `window.__propertyRecoveryTest.deleteProject(${JSON.stringify(retryRestoredProjects[0])})`,
      true,
    );
    await evaluate(`document.querySelector('[data-testid="button-close-projects"]')?.click()`);
    await evaluate(`document.querySelector('[data-testid="button-open-projects"]')?.click()`);
    const removedRetryCopy = await waitFor(
      `(() => ({
        dialog: Boolean(document.querySelector('[data-testid="dialog-project-manager"]')),
        row: Boolean(document.querySelector('[data-testid="project-row-${retryRestoredProjects[0].id}"]')),
      }))()`,
      (value) => value?.dialog && !value.row,
      'the test-only restored copy to be removed from the project list',
    );
    if (removedRetryCopy.row) throw new Error('The test-only portfolio copy remained in the project list.');

    const projectBeforeSorting = JSON.stringify(await evaluate('window.__propertyRecoveryTest.readProject()', true));
    const expectedNameOrder = [
      'browser-photo-recovery-sort-alpha',
      'browser-photo-recovery-project',
      'browser-photo-recovery-sort-zulu',
    ];
    const projectListState = `(() => {
      const dialog = document.querySelector('[data-testid="dialog-project-manager"]');
      const select = dialog?.querySelector('[data-testid="select-project-sort-order"]');
      const projectIds = Array.from(dialog?.querySelectorAll('li[data-testid^="project-row-"]') ?? [])
        .map((row) => row.getAttribute('data-testid')?.replace('project-row-', ''));
      return { open: Boolean(dialog), order: select?.value, projectIds };
    })()`;
    await evaluate(`(() => {
      const select = document.querySelector('[data-testid="select-project-sort-order"]');
      select.value = 'name';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    const sortedPortfolio = await waitFor(
      projectListState,
      (value) => value?.order === 'name' && value.projectIds?.join(',') === expectedNameOrder.join(','),
      'the project-name sort order to be applied',
    );
    if (!sortedPortfolio.open) throw new Error('The project list closed while applying its sort order.');

    await evaluate(`document.querySelector('[data-testid="button-close-projects"]')?.click()`);
    await evaluate(`document.querySelector('[data-testid="button-open-projects"]')?.click()`);
    const reopenedPortfolio = await waitFor(
      projectListState,
      (value) => value?.open && value.order === 'name' && value.projectIds?.join(',') === expectedNameOrder.join(','),
      'the selected sort order after closing and reopening the project list',
    );
    if (!reopenedPortfolio.open) throw new Error('The project list did not reopen.');
    if (JSON.stringify(await evaluate('window.__propertyRecoveryTest.readProject()', true)) !== projectBeforeSorting) {
      throw new Error('Changing the project-list order modified the saved project record or timestamp.');
    }

    await devTools.send('Page.navigate', { url });
    const reloadedStudio = await waitFor(
      `(() => ({
        status: document.querySelector('#test-result')?.dataset.status,
        fixtureReady: typeof window.__propertyRecoveryTest?.readProject === 'function',
        studioReady: Boolean(document.querySelector('[data-testid="button-open-projects"]')),
      }))()`,
      (value) => value?.status === 'app-started' && value.fixtureReady && value.studioReady,
      'the authenticated studio after reloading the page',
    );
    if (!reloadedStudio.studioReady) throw new Error('The authenticated studio did not return after reloading.');
    await evaluate(`document.querySelector('[data-testid="button-open-projects"]')?.click()`);
    const reloadedPortfolio = await waitFor(
      projectListState,
      (value) => value?.open && value.order === 'name' && value.projectIds?.join(',') === expectedNameOrder.join(','),
      'the selected sort order after reloading the page',
    );
    if (!reloadedPortfolio.open) throw new Error('The portfolio did not open after the page reload.');

    await evaluate(`document.querySelector('[data-testid="button-close-projects"]')?.click()`);
    const beforeSuccessfulRepair = await evaluate('window.__propertyRecoveryTest.readProject()', true);
    if (!beforeSuccessfulRepair?.resultKeys?.stage) throw new Error('The missing Virtual stage result reference was not available before repair.');
    const beforeFailedRepairSave = await evaluate(
      `(async () => ({
        project: await window.__propertyRecoveryTest.readProject(),
        imageRecords: await window.__propertyRecoveryTest.readImageRecords(),
      }))()`,
      true,
    );
    await evaluate(`(() => {
      window.__propertyRecoveryTest.failNextImageWrite();
      document.querySelector('[data-testid="button-repair-concept-stage"]')?.click();
    })()`);
    const failedRepairSave = await waitFor(
      `(() => {
        const retry = document.querySelector('[data-testid="button-repair-concept-stage"]');
        return {
          error: document.querySelector('[data-testid="status-upload-error"]')?.textContent ?? '',
          retryEnabled: Boolean(retry && !retry.disabled),
          missingConceptVisible: document.querySelector('[data-testid="status-missing-project-images"]')?.textContent.includes('Conceptfoto ontbreekt: Virtual stage') ?? false,
          actionFinished: !document.querySelector('[data-testid="button-open-projects"]')?.disabled,
        };
      })()`,
      (value) => value?.error && value.retryEnabled && value.missingConceptVisible && value.actionFinished,
      'the generated concept save to fail while keeping the repair action available',
    );
    if (!failedRepairSave.error.includes('opgeslagen project en foto’s zijn ongewijzigd gebleven')
      || !failedRepairSave.error.includes('het nieuwe concept is niet bewaard')
      || !failedRepairSave.error.includes('probeer opnieuw')) {
      throw new Error(`The failed concept save did not explain that the project is unchanged and can be retried: ${failedRepairSave.error}`);
    }
    const afterFailedRepairSave = await evaluate(
      `(async () => ({
        project: await window.__propertyRecoveryTest.readProject(),
        imageRecords: await window.__propertyRecoveryTest.readImageRecords(),
      }))()`,
      true,
    );
    if (JSON.stringify(afterFailedRepairSave.project) !== JSON.stringify(beforeFailedRepairSave.project)) {
      throw new Error('A failed concept image save changed the saved project settings or image references.');
    }
    if (JSON.stringify(afterFailedRepairSave.imageRecords) !== JSON.stringify(beforeFailedRepairSave.imageRecords)) {
      throw new Error('A failed concept image save left a partial generated image in browser storage.');
    }
    await evaluate(`document.querySelector('[data-testid="button-repair-concept-stage"]')?.click()`);
    const successfulRepair = await waitFor(
      `(async () => {
        const project = await window.__propertyRecoveryTest.readProject();
        const image = project?.resultKeys?.stage
          ? await window.__propertyRecoveryTest.readConceptImage(project.resultKeys.stage)
          : null;
        const notice = document.querySelector('[data-testid="status-missing-project-images"]')?.textContent ?? '';
        return {
          project,
          image,
          request: window.__propertyRecoveryTest.lastConceptRequestUrl,
          missingConcept: notice.includes('Conceptfoto ontbreekt: Virtual stage'),
        };
      })()`,
      (value) => value?.project?.resultKeys?.stage
        && value.project.resultKeys.stage !== beforeSuccessfulRepair.resultKeys.stage
        && value.image?.isConcept
        && value.image?.size > 0
        && !value.missingConcept,
      'the repaired Virtual stage concept to be saved',
    );
    if (!successfulRepair.project || successfulRepair.project.selectedResult !== 'stage') {
      throw new Error('The successful concept repair did not keep Virtual stage selected.');
    }
    if (!successfulRepair.request.includes('/api/property-transformations/virtual-staging')) {
      throw new Error(`The successful repair started the wrong concept action: ${successfulRepair.request}`);
    }
    const omitRepairFields = ({ resultKeys, selectedResult, updatedAt, ...settings }) => settings;
    if (JSON.stringify(omitRepairFields(successfulRepair.project)) !== JSON.stringify(omitRepairFields(beforeSuccessfulRepair))) {
      throw new Error('The successful concept repair changed the saved project settings.');
    }
    const otherResultKeys = (resultKeys) => Object.fromEntries(
      Object.entries(resultKeys ?? {}).filter(([action]) => action !== 'stage'),
    );
    if (JSON.stringify(otherResultKeys(successfulRepair.project.resultKeys)) !== JSON.stringify(otherResultKeys(beforeSuccessfulRepair.resultKeys))) {
      throw new Error('The successful concept repair changed unrelated concept references.');
    }
    await devTools.send('Page.navigate', { url });
    const repairedStudio = await waitFor(
      `(() => ({
        status: document.querySelector('#test-result')?.dataset.status,
        fixtureReady: typeof window.__propertyRecoveryTest?.readProject === 'function',
        studioReady: Boolean(document.querySelector('[data-testid="button-open-projects"]')),
      }))()`,
      (value) => value?.status === 'app-started' && value.fixtureReady && value.studioReady,
      'the studio after refreshing the successfully repaired project',
    );
    if (!repairedStudio.studioReady) throw new Error('The studio did not return after refreshing the repaired project.');
    const persistedRepair = await waitFor(
      `(async () => {
        const project = await window.__propertyRecoveryTest.readProject();
        const image = project?.resultKeys?.stage
          ? await window.__propertyRecoveryTest.readConceptImage(project.resultKeys.stage)
          : null;
        const source = project?.originalKey
          ? await window.__propertyRecoveryTest.readSourceImage(project.originalKey)
          : null;
        const notice = document.querySelector('[data-testid="status-missing-project-images"]')?.textContent ?? '';
        const preview = document.querySelector('img[alt="Virtual stage concept"]');
        const sourcePreview = document.querySelector('img[alt="Originele woningfoto"]');
        const scenarioHeading = Array.from(document.querySelectorAll('h2'))
          .find((heading) => heading.textContent?.includes('Virtual stage naast het origineel'));
        return {
          project,
          image,
          source,
          notice,
          previewLoaded: Boolean(preview?.complete && preview.naturalWidth > 0),
          sourcePreviewLoaded: Boolean(sourcePreview?.complete && sourcePreview.naturalWidth > 0),
          scenarioVisible: Boolean(scenarioHeading),
        };
      })()`,
      (value) => value?.project?.selectedResult === 'stage'
        && value.project.resultKeys?.stage === successfulRepair.project.resultKeys.stage
        && value.image?.isConcept
        && value.image?.size > 0
        && value.source?.type === 'image/jpeg'
        && value.previewLoaded
        && value.sourcePreviewLoaded
        && value.scenarioVisible
        && !value.notice.includes('Conceptfoto ontbreekt: Virtual stage'),
      'the repaired concept and selected scenario to persist after refresh',
    );
    if (!persistedRepair.project) throw new Error('The repaired concept was not available after refresh.');
    if (JSON.stringify(omitRepairFields(persistedRepair.project)) !== JSON.stringify(omitRepairFields(successfulRepair.project))) {
      throw new Error('The project settings changed after reloading the successfully repaired concept.');
    }
    if (JSON.stringify(persistedRepair.project.resultKeys) !== JSON.stringify(successfulRepair.project.resultKeys)) {
      throw new Error('The repaired concept references changed after reloading the studio.');
    }

    if (persistedRepair.project.resultKeys?.makeover !== beforeSuccessfulRepair.resultKeys?.makeover) {
      throw new Error('Repairing Virtual stage changed the missing Style makeover reference.');
    }
    const missingMakeoverImage = await evaluate(
      `window.__propertyRecoveryTest.readConceptImage(${JSON.stringify(persistedRepair.project.resultKeys.makeover)})`,
      true,
    );
    if (missingMakeoverImage) {
      throw new Error('The missing Style makeover reference unexpectedly had a saved image before its repair.');
    }
    const beforeMakeoverRepair = persistedRepair.project;
    const makeoverRepairButton = await evaluate(
      `Boolean(document.querySelector('[data-testid="button-repair-concept-makeover"]'))`,
    );
    if (!makeoverRepairButton) throw new Error('The missing Style makeover concept did not offer its targeted repair action.');
    await evaluate(`(() => {
      window.__propertyRecoveryTest.lastConceptRequestUrl = '';
      window.__propertyRecoveryTest.lastConceptRequestBody = '';
      document.querySelector('[data-testid="button-repair-concept-makeover"]')?.click();
    })()`);
    const successfulMakeoverRepair = await waitFor(
      `(async () => {
        const project = await window.__propertyRecoveryTest.readProject();
        const image = project?.resultKeys?.makeover
          ? await window.__propertyRecoveryTest.readConceptImage(project.resultKeys.makeover)
          : null;
        const notice = document.querySelector('[data-testid="status-missing-project-images"]')?.textContent ?? '';
        return {
          project,
          image,
          request: window.__propertyRecoveryTest.lastConceptRequestUrl,
          requestBody: window.__propertyRecoveryTest.lastConceptRequestBody,
          missingConcept: notice.includes('Style makeover'),
        };
      })()`,
      (value) => value?.project?.resultKeys?.makeover
        && value.project.resultKeys.makeover !== beforeMakeoverRepair.resultKeys.makeover
        && value.image?.isConcept
        && value.image?.label === 'Style makeover'
        && value.image?.size > 0
        && value.request
        && !value.missingConcept,
      'the missing Style makeover concept to be repaired',
    );
    let makeoverRequestStyle;
    try {
      makeoverRequestStyle = JSON.parse(successfulMakeoverRepair.requestBody).style;
    } catch {
      throw new Error(`The Style makeover request body was not captured as JSON: ${successfulMakeoverRepair.requestBody}`);
    }
    if (makeoverRequestStyle !== beforeMakeoverRepair.selectedStyle
      || successfulMakeoverRepair.project.selectedStyle !== beforeMakeoverRepair.selectedStyle) {
      throw new Error(`The Style makeover repair sent style ${makeoverRequestStyle} instead of the saved ${beforeMakeoverRepair.selectedStyle}.`);
    }
    if (successfulMakeoverRepair.project.selectedResult !== 'makeover') {
      throw new Error(`The successful Style makeover repair selected ${successfulMakeoverRepair.project.selectedResult} instead.`);
    }
    if (!successfulMakeoverRepair.request.includes('/api/property-transformations/makeover')) {
      throw new Error(`The Style makeover repair used the wrong endpoint: ${successfulMakeoverRepair.request}`);
    }
    if (successfulMakeoverRepair.project.resultKeys.stage !== beforeMakeoverRepair.resultKeys.stage) {
      throw new Error('Repairing Style makeover changed the saved Virtual stage image reference.');
    }
    const otherMakeoverKeys = (resultKeys) => Object.fromEntries(
      Object.entries(resultKeys ?? {}).filter(([action]) => action !== 'makeover'),
    );
    if (JSON.stringify(otherMakeoverKeys(successfulMakeoverRepair.project.resultKeys))
      !== JSON.stringify(otherMakeoverKeys(beforeMakeoverRepair.resultKeys))) {
      throw new Error('Repairing Style makeover changed another concept image reference.');
    }
    if (JSON.stringify(omitRepairFields(successfulMakeoverRepair.project))
      !== JSON.stringify(omitRepairFields(beforeMakeoverRepair))) {
      throw new Error('Repairing Style makeover changed unrelated saved project settings.');
    }

    await devTools.send('Page.navigate', { url });
    await waitFor(
      `(() => ({
        status: document.querySelector('#test-result')?.dataset.status,
        fixtureReady: typeof window.__propertyRecoveryTest?.readProject === 'function',
        studioReady: Boolean(document.querySelector('[data-testid="button-open-projects"]')),
      }))()`,
      (value) => value?.status === 'app-started' && value.fixtureReady && value.studioReady,
      'the studio after refreshing the repaired Style makeover concept',
    );
    const persistedMakeoverRepair = await waitFor(
      `(async () => {
        const project = await window.__propertyRecoveryTest.readProject();
        const image = project?.resultKeys?.makeover
          ? await window.__propertyRecoveryTest.readConceptImage(project.resultKeys.makeover)
          : null;
        const stageImage = project?.resultKeys?.stage
          ? await window.__propertyRecoveryTest.readConceptImage(project.resultKeys.stage)
          : null;
        const preview = document.querySelector('img[alt="Style makeover concept"]');
        const scenarioHeading = Array.from(document.querySelectorAll('h2'))
          .find((heading) => heading.textContent?.includes('Style makeover naast het origineel'));
        const notice = document.querySelector('[data-testid="status-missing-project-images"]')?.textContent ?? '';
        return {
          project,
          image,
          stageImage,
          previewLoaded: Boolean(preview?.complete && preview.naturalWidth > 0),
          scenarioVisible: Boolean(scenarioHeading),
          notice,
        };
      })()`,
      (value) => value?.project?.selectedResult === 'makeover'
        && value.project.resultKeys?.makeover === successfulMakeoverRepair.project.resultKeys.makeover
        && value.image?.isConcept
        && value.image?.label === 'Style makeover'
        && value.image?.size > 0
        && value.stageImage?.isConcept
        && value.previewLoaded
        && value.scenarioVisible
        && !value.notice.includes('Conceptfoto ontbreekt'),
      'the repaired Style makeover image and selected scenario to persist after refresh',
    );
    if (JSON.stringify(persistedMakeoverRepair.project.resultKeys)
      !== JSON.stringify(successfulMakeoverRepair.project.resultKeys)) {
      throw new Error('The Style makeover image references changed after reloading the studio.');
    }
    if (persistedMakeoverRepair.project.selectedStyle !== beforeMakeoverRepair.selectedStyle) {
      throw new Error('The saved interior style changed after reloading the repaired Style makeover.');
    }

    await evaluate(`document.querySelector('[data-testid="button-transform-stage"]')?.click()`);
    const restoredStageSelection = await waitFor(
      `(async () => {
        const project = await window.__propertyRecoveryTest.readProject();
        const image = project?.resultKeys?.stage
          ? await window.__propertyRecoveryTest.readConceptImage(project.resultKeys.stage)
          : null;
        const scenarioHeading = Array.from(document.querySelectorAll('h2'))
          .find((heading) => heading.textContent?.includes('Virtual stage naast het origineel'));
        return { project, image, scenarioVisible: Boolean(scenarioHeading) };
      })()`,
      (value) => value?.project?.selectedResult === 'stage'
        && value.image?.isConcept
        && value.scenarioVisible
        && value.project.resultKeys?.makeover === successfulMakeoverRepair.project.resultKeys.makeover,
      'the existing Virtual stage checks to resume with their expected selected scenario',
    );
    if (!restoredStageSelection.scenarioVisible) {
      throw new Error('The Virtual stage scenario was not restored for the remaining recovery checks.');
    }

    await evaluate(`document.querySelector('[data-testid="button-open-projects"]')?.click()`);
    const projectListBeforeFailedDelete = await waitFor(
      projectListState,
      (value) => value?.open && value.projectIds?.join(',') === expectedNameOrder.join(','),
      'the saved-project list before the failed deletion check',
    );
    if (!projectListBeforeFailedDelete.open) throw new Error('The project list did not open for the deletion failure check.');

    const projectBeforeFailedDeletion = await evaluate(
      `(async () => {
        const project = await window.__propertyRecoveryTest.readProject();
        return {
          project,
          imageKeys: await window.__propertyRecoveryTest.readImageKeys(),
          source: project?.originalKey
            ? await window.__propertyRecoveryTest.readSourceImage(project.originalKey)
            : null,
          concept: project?.resultKeys?.stage
            ? await window.__propertyRecoveryTest.readConceptImage(project.resultKeys.stage)
            : null,
        };
      })()`,
      true,
    );
    if (!projectBeforeFailedDeletion.project || !projectBeforeFailedDeletion.source || !projectBeforeFailedDeletion.concept) {
      throw new Error('The deletion-failure test did not start with a saved project and both referenced photos.');
    }
    await evaluate(`(async () => {
      window.confirm = () => true;
      const project = await window.__propertyRecoveryTest.readProject();
      const prototype = IDBObjectStore.prototype;
      const originalDelete = prototype.delete;
      window.__propertyRecoveryTest.deletionFailureInjected = false;
      window.__propertyRecoveryTest.restoreDeleteMethod = () => {
        prototype.delete = originalDelete;
        window.__propertyRecoveryTest.restoreDeleteMethod = null;
      };
      prototype.delete = function (key) {
        const request = originalDelete.call(this, key);
        if (this.name === 'images' && key === project.resultKeys.makeover) {
          window.__propertyRecoveryTest.deletionFailureInjected = true;
          this.transaction.abort();
        }
        return request;
      };
      const deleteButton = document.querySelector(
        '[data-testid="button-delete-project-browser-photo-recovery-project"]'
      );
      if (!deleteButton) throw new Error('The saved project deletion action was not rendered.');
      deleteButton.click();
    })()`, true);
    try {
      const failedDeletion = await waitFor(
        `(() => {
          const alert = document.querySelector('[data-testid="status-project-transfer-error"]');
          const row = document.querySelector('[data-testid="project-row-browser-photo-recovery-project"]');
          const deleteButton = document.querySelector('[data-testid="button-delete-project-browser-photo-recovery-project"]');
          return {
            alert: alert?.textContent ?? '',
            alertRole: alert?.getAttribute('role') ?? '',
            projectVisible: Boolean(row),
            actionReady: Boolean(deleteButton && !deleteButton.disabled),
            injected: window.__propertyRecoveryTest.deletionFailureInjected,
          };
        })()`,
        (value) => value?.alert && value.projectVisible && value.actionReady && value.injected,
        'the failed project deletion to leave the project visible and show an error',
      );
      if (failedDeletion.alertRole !== 'alert') {
        throw new Error('The project deletion error was not announced as an alert.');
      }
      if (!failedDeletion.alert.includes('Er is niets verwijderd') || !failedDeletion.alert.includes('project blijft in de lijst')) {
        throw new Error(`The project deletion error did not explain that the project was kept: ${failedDeletion.alert}`);
      }
      const dataAfterFailedDeletion = await evaluate(
        `(async () => {
          const project = await window.__propertyRecoveryTest.readProject();
          return {
            project,
            imageKeys: await window.__propertyRecoveryTest.readImageKeys(),
            source: project?.originalKey
              ? await window.__propertyRecoveryTest.readSourceImage(project.originalKey)
              : null,
            concept: project?.resultKeys?.stage
              ? await window.__propertyRecoveryTest.readConceptImage(project.resultKeys.stage)
              : null,
          };
        })()`,
        true,
      );
      if (JSON.stringify(dataAfterFailedDeletion.project) !== JSON.stringify(projectBeforeFailedDeletion.project)) {
        throw new Error('The failed deletion removed or changed the saved project.');
      }
      if (JSON.stringify(dataAfterFailedDeletion.imageKeys) !== JSON.stringify(projectBeforeFailedDeletion.imageKeys)) {
        throw new Error('The failed deletion partially removed or added photo records.');
      }
      if (!dataAfterFailedDeletion.source || !dataAfterFailedDeletion.concept) {
        throw new Error('The failed deletion removed a photo referenced by the saved project.');
      }
    } finally {
      await evaluate('window.__propertyRecoveryTest.restoreDeleteMethod?.()');
    }

    const assertReplacementSaveFailure = async ({
      testName,
      injection,
      expectedMessage,
      rawMessage,
    }) => {
      const before = await evaluate(
        `(async () => ({
          project: await window.__propertyRecoveryTest.readProject(),
          imageRecords: await window.__propertyRecoveryTest.readImageRecords(),
        }))()`,
        true,
      );
      if (!before.project?.originalKey || !before.project?.resultKeys?.stage || !before.imageRecords.length) {
        throw new Error(`The ${testName} test did not start with saved source and concept photos.`);
      }
      await evaluate(`window.__propertyRecoveryTest.${injection}(${JSON.stringify(
        testName === 'blocked browser storage access' ? 'SecurityError'
          : testName === 'full browser storage' ? 'QuotaExceededError'
            : 'Error',
      )}, ${JSON.stringify(rawMessage)})`);
      await uploadReplacement(uploadPath);

      const failure = await waitFor(
        `(() => ({
          error: document.querySelector('[data-testid="status-upload-error"]')?.textContent ?? '',
          retryEnabled: Boolean(document.querySelector('[data-testid="button-upload-property"]') && !document.querySelector('[data-testid="button-upload-property"]').disabled),
          actionFinished: !document.querySelector('[data-testid="button-open-projects"]')?.disabled,
          selectedScenarioVisible: Array.from(document.querySelectorAll('h2'))
            .some((heading) => heading.textContent?.includes('Virtual stage naast het origineel')),
        }))()`,
        (value) => value?.error && value.retryEnabled && value.actionFinished && value.selectedScenarioVisible,
        `the ${testName} failure to keep the replacement-photo retry available`,
      );
      if (!failure.error.includes(expectedMessage)) {
        throw new Error(`The ${testName} failure showed the wrong guidance: ${failure.error}`);
      }
      if (failure.error.includes(rawMessage)) {
        throw new Error(`The ${testName} failure exposed the raw browser error: ${failure.error}`);
      }
      const after = await evaluate(
        `(async () => ({
          project: await window.__propertyRecoveryTest.readProject(),
          imageRecords: await window.__propertyRecoveryTest.readImageRecords(),
        }))()`,
        true,
      );
      if (JSON.stringify(after.project) !== JSON.stringify(before.project)) {
        throw new Error(`The ${testName} failure changed the saved project or selected scenario.`);
      }
      if (JSON.stringify(after.imageRecords) !== JSON.stringify(before.imageRecords)) {
        throw new Error(`The ${testName} failure changed or partially wrote an existing photo.`);
      }
    };

    await assertReplacementSaveFailure({
      testName: 'full browser storage',
      injection: 'failNextImageWriteWith',
      expectedMessage: 'Maak ruimte vrij',
      rawMessage: 'SENSITIVE_QUOTA_DETAILS',
    });
    await assertReplacementSaveFailure({
      testName: 'blocked browser storage access',
      injection: 'failNextReadwriteTransactionWith',
      expectedMessage: 'Sta lokale opslag toe',
      rawMessage: 'SENSITIVE_ACCESS_DETAILS',
    });
    await assertReplacementSaveFailure({
      testName: 'unknown browser storage failure',
      injection: 'failNextImageWriteWith',
      expectedMessage: 'Controleer de browseropslag en probeer opnieuw',
      rawMessage: 'SENSITIVE_UNKNOWN_DETAILS',
    });

    const beforeFailedPhotoSave = await evaluate(
      `(async () => ({
        project: await window.__propertyRecoveryTest.readProject(),
        imageRecords: await window.__propertyRecoveryTest.readImageRecords(),
      }))()`,
      true,
    );
    const pendingRetryOffered = await evaluate(`Boolean(document.querySelector('[data-testid="button-retry-pending-photo"]'))`);
    if (!pendingRetryOffered) throw new Error('A failed storage save did not offer a retry that reuses the chosen photo.');
    await evaluate(`document.querySelector('[data-testid="button-retry-pending-photo"]').click()`);
    await waitFor(
      `(() => ({
        error: document.querySelector('[data-testid="status-upload-error"]')?.textContent ?? '',
        retryStillOffered: Boolean(document.querySelector('[data-testid="button-retry-pending-photo"]')),
        uploadEnabled: Boolean(document.querySelector('[data-testid="button-upload-property"]') && !document.querySelector('[data-testid="button-upload-property"]').disabled),
        projectReady: document.querySelector('[data-testid="button-transform-stage"]') && !document.querySelector('[data-testid="button-transform-stage"]').disabled,
      }))()`,
      (value) => !value?.error && !value?.retryStillOffered && value?.uploadEnabled && value?.projectReady,
      'the retry replacement photo to save successfully',
    );
    const afterRetriedPhotoSave = await evaluate(
      `(async () => ({
        project: await window.__propertyRecoveryTest.readProject(),
        imageRecords: await window.__propertyRecoveryTest.readImageRecords(),
      }))()`,
      true,
    );
    if (!afterRetriedPhotoSave.project?.originalKey
      || afterRetriedPhotoSave.project.originalKey === beforeFailedPhotoSave.project.originalKey
      || !afterRetriedPhotoSave.imageRecords.some((image) => image.key === afterRetriedPhotoSave.project.originalKey)) {
      throw new Error('The retry did not save and reference the replacement source photo.');
    }

    await evaluate(`(() => {
      if (document.querySelector('[data-testid="dialog-project-manager"]')) {
        document.querySelector('[data-testid="button-close-projects"]')?.click();
      }
    })()`);
    await waitFor(
      `!document.querySelector('[data-testid="dialog-project-manager"]')`,
      (value) => value === true,
      'the project manager to close before regenerating the active project preview',
    );
    await evaluate(`document.querySelector('[data-testid="button-transform-stage"]')?.click()`);
    const regeneratedActivePreview = await waitFor(
      `(() => {
        const source = document.querySelector('img[alt="Originele woningfoto"]');
        const concept = document.querySelector('img[alt="Virtual stage concept"]');
        const upload = document.querySelector('[data-testid="button-upload-property"]');
        return {
          sourceLoaded: Boolean(source?.complete && source.naturalWidth > 0),
          conceptLoaded: Boolean(concept?.complete && concept.naturalWidth > 0),
          uploadReady: Boolean(upload && !upload.disabled),
        };
      })()`,
      (value) => value?.sourceLoaded && value.conceptLoaded && value.uploadReady,
      'the active project to show its regenerated source and concept previews with uploads enabled',
    );
    if (!regeneratedActivePreview.sourceLoaded || !regeneratedActivePreview.conceptLoaded) {
      throw new Error('The active project did not show both photo previews before successful deletion.');
    }

    const beforeFailedPhotoCleanup = await evaluate(
      `(async () => ({
        project: await window.__propertyRecoveryTest.readProject(),
        imageRecords: await window.__propertyRecoveryTest.readImageRecords(),
      }))()`,
      true,
    );
    const oldSourceKey = beforeFailedPhotoCleanup.project?.originalKey;
    const oldConceptKey = beforeFailedPhotoCleanup.project?.resultKeys?.stage;
    if (!oldSourceKey || !oldConceptKey || beforeFailedPhotoCleanup.project.selectedResult !== 'stage') {
      throw new Error('The cleanup-failure test did not start with a selected scenario and both saved photos.');
    }
    const sharedPhotoProject = {
      ...beforeFailedPhotoCleanup.project,
      id: 'browser-photo-cleanup-shared-reference',
      projectName: 'Photo cleanup shared reference',
      originalKey: oldSourceKey,
      resultKeys: {},
      selectedResult: null,
    };
    await evaluate(
      `window.__propertyRecoveryTest.saveProject(${JSON.stringify(sharedPhotoProject)})`,
      true,
    );
    const sharedReferenceReady = await waitFor(
      `(() => {
        const source = document.querySelector('img[alt="Originele woningfoto"]');
        const upload = document.querySelector('[data-testid="button-upload-property"]');
        return {
          sourceLoaded: Boolean(source?.complete && source.naturalWidth > 0),
          uploadReady: Boolean(upload && !upload.disabled),
        };
      })()`,
      (value) => value?.sourceLoaded && value.uploadReady,
      'the active source preview to remain ready after saving a second project reference',
    );
    if (!sharedReferenceReady.sourceLoaded || !sharedReferenceReady.uploadReady) {
      throw new Error('Saving a second project reference made the active source photo unavailable.');
    }
    await evaluate(
      `window.__propertyRecoveryTest.failNextPhotoCleanup([${JSON.stringify(oldConceptKey)}])`,
    );
    await uploadReplacement(uploadPath);

    const cleanupFailureUi = await waitFor(
      `(async () => {
        const alert = document.querySelector('[data-testid="status-photo-cleanup-error"]');
        const retryButton = document.querySelector('[data-testid="button-retry-photo-cleanup"]');
        const upload = document.querySelector('[data-testid="button-upload-property"]');
        const project = await window.__propertyRecoveryTest.readProject();
        const source = project?.originalKey
          ? await window.__propertyRecoveryTest.readSourceImage(project.originalKey)
          : null;
        return {
          projectUpdated: Boolean(project?.originalKey && project.originalKey !== ${JSON.stringify(oldSourceKey)}),
          sourceSaved: Boolean(source?.size > 0 && source.type.startsWith('image/') && !source.isConcept),
          uploadError: document.querySelector('[data-testid="status-upload-error"]')?.textContent ?? '',
          alert: alert?.textContent ?? '',
          alertRole: alert?.getAttribute('role') ?? '',
          retryEnabled: Boolean(retryButton && !retryButton.disabled),
          injected: window.__propertyRecoveryTest.didInjectPhotoCleanupFailure(),
        };
      })()`,
      (value) => (value?.alert && value.retryEnabled && value.projectUpdated && value.sourceSaved && value.injected) || value?.uploadError,
      'a failed old-photo cleanup to keep the replacement project valid and offer retry',
    );
    if (!cleanupFailureUi.alert) {
      throw new Error(`The photo replacement failed before cleanup could be tested: ${cleanupFailureUi.uploadError}`);
    }
    if (cleanupFailureUi.alertRole !== 'alert'
      || !cleanupFailureUi.alert.includes('oude foto')
      || !cleanupFailureUi.alert.includes('opgeslagen')) {
      throw new Error(`The cleanup warning did not explain that the old photo could not be removed after saving: ${cleanupFailureUi.alert}`);
    }
    const afterFailedPhotoCleanup = await evaluate(
      `(async () => ({
        project: await window.__propertyRecoveryTest.readProject(),
        sharedProject: await window.__propertyRecoveryTest.readProject('browser-photo-cleanup-shared-reference'),
        source: await window.__propertyRecoveryTest.readSourceImage(
          (await window.__propertyRecoveryTest.readProject())?.originalKey
        ),
        imageRecords: await window.__propertyRecoveryTest.readImageRecords(),
        pendingCleanup: await window.__propertyRecoveryTest.readPendingPhotoCleanup(),
      }))()`,
      true,
    );
    if (!afterFailedPhotoCleanup.project
      || !afterFailedPhotoCleanup.source
      || afterFailedPhotoCleanup.project.originalKey === oldSourceKey
      || afterFailedPhotoCleanup.project.selectedResult !== null
      || Object.keys(afterFailedPhotoCleanup.project.resultKeys).length !== 0) {
      throw new Error('A cleanup failure invalidated the new source photo or changed the existing selected-scenario behavior.');
    }
    if (!afterFailedPhotoCleanup.imageRecords.some((image) => image.key === afterFailedPhotoCleanup.project.originalKey)
      || !afterFailedPhotoCleanup.imageRecords.some((image) => image.key === oldSourceKey)
      || !afterFailedPhotoCleanup.imageRecords.some((image) => image.key === oldConceptKey)
      || afterFailedPhotoCleanup.sharedProject?.originalKey !== oldSourceKey
      || !afterFailedPhotoCleanup.pendingCleanup.includes(oldSourceKey)
      || !afterFailedPhotoCleanup.pendingCleanup.includes(oldConceptKey)) {
      throw new Error('The failed cleanup did not preserve the new image, referenced old image, unused concept, and retry record.');
    }

    // Reload the studio: the persisted cleanup queue must restore the warning and retry action.
    await devTools.send('Page.navigate', { url });
    const cleanupAfterReloadUi = await waitFor(
      `(() => {
        const retryButton = document.querySelector('[data-testid="button-retry-photo-cleanup"]');
        return {
          status: document.querySelector('#test-result')?.dataset.status,
          fixtureReady: typeof window.__propertyRecoveryTest?.readProject === 'function',
          alert: document.querySelector('[data-testid="status-photo-cleanup-error"]')?.textContent ?? '',
          retryEnabled: Boolean(retryButton && !retryButton.disabled),
        };
      })()`,
      (value) => value?.status === 'app-started' && value.fixtureReady && value.alert && value.retryEnabled,
      'the photo-cleanup warning and retry action to return after reloading the studio',
    );
    if (!cleanupAfterReloadUi.alert.includes('oude foto')) {
      throw new Error(`The cleanup warning after reload was not the expected message: ${cleanupAfterReloadUi.alert}`);
    }
    const afterCleanupReload = await evaluate(
      `(async () => ({
        pendingCleanup: await window.__propertyRecoveryTest.readPendingPhotoCleanup(),
        imageRecords: await window.__propertyRecoveryTest.readImageRecords(),
      }))()`,
      true,
    );
    if (!afterCleanupReload.pendingCleanup.includes(oldSourceKey)
      || !afterCleanupReload.pendingCleanup.includes(oldConceptKey)
      || !afterCleanupReload.imageRecords.some((image) => image.key === oldConceptKey)) {
      throw new Error('Reloading the studio lost the saved photo-cleanup retry record or its images.');
    }

    await evaluate(`document.querySelector('[data-testid="button-retry-photo-cleanup"]')?.click()`);
    const cleanupRetryUi = await waitFor(
      `(() => ({
        alertGone: !document.querySelector('[data-testid="status-photo-cleanup-error"]'),
        notice: document.querySelector('[data-testid="status-transform-success"]')?.textContent ?? '',
      }))()`,
      (value) => value?.alertGone && value.notice.includes('opgeslagen project'),
      'the safe cleanup retry to complete and explain that referenced photos were kept',
    );
    if (!cleanupRetryUi.alertGone || !cleanupRetryUi.notice.includes('behouden')) {
      throw new Error(`The cleanup retry did not explain that photos still used by saved projects are preserved: ${cleanupRetryUi.notice}`);
    }
    const afterPhotoCleanupRetry = await evaluate(
      `(async () => ({
        project: await window.__propertyRecoveryTest.readProject(),
        sharedProject: await window.__propertyRecoveryTest.readProject('browser-photo-cleanup-shared-reference'),
        source: await window.__propertyRecoveryTest.readSourceImage(
          (await window.__propertyRecoveryTest.readProject())?.originalKey
        ),
        imageRecords: await window.__propertyRecoveryTest.readImageRecords(),
        pendingCleanup: await window.__propertyRecoveryTest.readPendingPhotoCleanup(),
      }))()`,
      true,
    );
    if (!afterPhotoCleanupRetry.source
      || afterPhotoCleanupRetry.project?.selectedResult !== null
      || !afterPhotoCleanupRetry.imageRecords.some((image) => image.key === afterPhotoCleanupRetry.project.originalKey)
      || !afterPhotoCleanupRetry.imageRecords.some((image) => image.key === oldSourceKey)
      || afterPhotoCleanupRetry.imageRecords.some((image) => image.key === oldConceptKey)
      || afterPhotoCleanupRetry.sharedProject?.originalKey !== oldSourceKey
      || afterPhotoCleanupRetry.pendingCleanup.length !== 0) {
      throw new Error('The cleanup retry removed a still-referenced photo, retained the unreferenced concept, or changed the saved project.');
    }
    // Concept replacement: the new concept must be saved even when the old concept cannot be removed.
    await evaluate(`document.querySelector('[data-testid="button-transform-stage"]')?.click()`);
    const firstConcept = await waitFor(
      `(async () => (await window.__propertyRecoveryTest.readProject())?.resultKeys?.stage ?? '')()`,
      (value) => Boolean(value),
      'a first generated concept to be saved before testing concept replacement cleanup',
    );
    await evaluate(
      `window.__propertyRecoveryTest.failNextPhotoCleanup([${JSON.stringify(firstConcept)}])`,
    );
    await evaluate(`document.querySelector('[data-testid="button-transform-stage"]')?.click()`);
    const conceptCleanupFailureUi = await waitFor(
      `(async () => {
        const project = await window.__propertyRecoveryTest.readProject();
        return {
          replaced: Boolean(project?.resultKeys?.stage && project.resultKeys.stage !== ${JSON.stringify(firstConcept)}),
          alert: document.querySelector('[data-testid="status-photo-cleanup-error"]')?.textContent ?? '',
          retryEnabled: Boolean(document.querySelector('[data-testid="button-retry-photo-cleanup"]') && !document.querySelector('[data-testid="button-retry-photo-cleanup"]').disabled),
          injected: window.__propertyRecoveryTest.didInjectPhotoCleanupFailure(),
          uploadError: document.querySelector('[data-testid="status-upload-error"]')?.textContent ?? '',
        };
      })()`,
      (value) => (value?.replaced && value.alert && value.retryEnabled && value.injected) || value?.uploadError,
      'a failed old-concept cleanup to keep the replacement concept and offer retry',
    );
    if (conceptCleanupFailureUi.uploadError || !conceptCleanupFailureUi.replaced) {
      throw new Error(`The replacement concept was not kept after cleanup failure: ${conceptCleanupFailureUi.uploadError}`);
    }
    const conceptProjectAfterFailure = await evaluate(
      `window.__propertyRecoveryTest.readProject()`,
      true,
    );
    const sharedConceptProject = {
      ...conceptProjectAfterFailure,
      id: 'browser-concept-cleanup-shared-reference',
      projectName: 'Concept cleanup shared reference',
      resultKeys: { stage: firstConcept },
      selectedResult: 'stage',
    };
    await evaluate(
      `window.__propertyRecoveryTest.saveProject(${JSON.stringify(sharedConceptProject)})`,
      true,
    );
    const afterFailedConceptCleanup = await evaluate(
      `(async () => ({
        imageRecords: await window.__propertyRecoveryTest.readImageRecords(),
        pendingCleanup: await window.__propertyRecoveryTest.readPendingPhotoCleanup(),
      }))()`,
      true,
    );
    if (!afterFailedConceptCleanup.imageRecords.some((image) => image.key === conceptProjectAfterFailure.resultKeys.stage)
      || !afterFailedConceptCleanup.imageRecords.some((image) => image.key === firstConcept)
      || !afterFailedConceptCleanup.pendingCleanup.includes(firstConcept)) {
      throw new Error('The failed concept cleanup did not keep the new concept, old concept, and retry record.');
    }
    await evaluate(`document.querySelector('[data-testid="button-retry-photo-cleanup"]')?.click()`);
    await waitFor(
      `(() => ({
        alertGone: !document.querySelector('[data-testid="status-photo-cleanup-error"]'),
        notice: document.querySelector('[data-testid="status-transform-success"]')?.textContent ?? '',
      }))()`,
      (value) => value?.alertGone && value.notice.includes('behouden'),
      'the concept cleanup retry to complete and keep the concept still used by another project',
    );
    const afterConceptCleanupRetry = await evaluate(
      `(async () => ({
        shared: await window.__propertyRecoveryTest.readProject('browser-concept-cleanup-shared-reference'),
        imageRecords: await window.__propertyRecoveryTest.readImageRecords(),
        pendingCleanup: await window.__propertyRecoveryTest.readPendingPhotoCleanup(),
      }))()`,
      true,
    );
    if (afterConceptCleanupRetry.shared?.resultKeys?.stage !== firstConcept
      || !afterConceptCleanupRetry.imageRecords.some((image) => image.key === firstConcept)
      || !afterConceptCleanupRetry.imageRecords.some((image) => image.key === conceptProjectAfterFailure.resultKeys.stage)
      || afterConceptCleanupRetry.pendingCleanup.length !== 0) {
      throw new Error('The concept cleanup retry removed a concept still referenced by another project.');
    }
    await evaluate(
      `window.__propertyRecoveryTest.deleteProject(${JSON.stringify(sharedConceptProject)})`,
      true,
    );

    await evaluate(
      `window.__propertyRecoveryTest.deleteProject(${JSON.stringify(sharedPhotoProject)})`,
      true,
    );
    const oldSharedPhoto = await evaluate(
      `window.__propertyRecoveryTest.readSourceImage(${JSON.stringify(oldSourceKey)})`,
      true,
    );
    if (oldSharedPhoto) {
      throw new Error('Removing the final project reference did not allow its old photo to be deleted.');
    }

    await evaluate(`document.querySelector('[data-testid="button-transform-stage"]')?.click()`);
    const finalActivePreview = await waitFor(
      `(async () => {
        const source = document.querySelector('img[alt="Originele woningfoto"]');
        const concept = document.querySelector('img[alt="Virtual stage concept"]');
        const project = await window.__propertyRecoveryTest.readProject();
        const pending = await window.__propertyRecoveryTest.readPendingPhotoCleanup();
        return {
          sourceLoaded: Boolean(source?.complete && source.naturalWidth > 0),
          conceptLoaded: Boolean(concept?.complete && concept.naturalWidth > 0
            && project?.resultKeys?.stage && project.resultKeys.stage !== ${JSON.stringify(conceptProjectAfterFailure.resultKeys.stage)}
            && pending.length === 0),
        };
      })()`,
      (value) => value?.sourceLoaded && value.conceptLoaded,
      'the active project to restore its source and concept previews after cleanup retry',
    );
    if (!finalActivePreview.sourceLoaded || !finalActivePreview.conceptLoaded) {
      throw new Error('The active project did not show its source and concept previews after the cleanup retry.');
    }

    // Regenerating a concept whose image is still saved: a failed local write must keep the older concept.
    {
      const readConceptState = () => evaluate(
        `(async () => {
          const project = await window.__propertyRecoveryTest.readProject();
          return {
            project,
            imageRecords: await window.__propertyRecoveryTest.readImageRecords(),
            pendingCleanup: await window.__propertyRecoveryTest.readPendingPhotoCleanup(),
          };
        })()`,
        true,
      );
      const beforeConceptWriteFailure = await readConceptState();
      const savedConceptKey = beforeConceptWriteFailure.project?.resultKeys?.stage;
      const savedSourceKey = beforeConceptWriteFailure.project?.originalKey;
      if (!savedConceptKey || !savedSourceKey
        || !beforeConceptWriteFailure.imageRecords.some((image) => image.key === savedSourceKey && !image.isConcept)
        || !beforeConceptWriteFailure.imageRecords.some((image) => image.key === savedConceptKey && image.isConcept)) {
        throw new Error('The concept write-failure test did not start with a saved source photo and a saved concept image.');
      }
      await evaluate(`(() => {
        window.__propertyRecoveryTest.lastConceptRequestUrl = '';
        window.__propertyRecoveryTest.failNextImageWriteWith('QuotaExceededError', 'SENSITIVE_CONCEPT_QUOTA_DETAILS');
        document.querySelector('[data-testid="button-transform-stage"]')?.click();
      })()`);
      const failedConceptSave = await waitFor(
        `(() => ({
          error: document.querySelector('[data-testid="status-upload-error"]')?.textContent ?? '',
          request: window.__propertyRecoveryTest.lastConceptRequestUrl,
          retryEnabled: Boolean(document.querySelector('[data-testid="button-transform-stage"]') && !document.querySelector('[data-testid="button-transform-stage"]').disabled),
          conceptLoaded: Boolean(document.querySelector('img[alt="Virtual stage concept"]')?.complete
            && document.querySelector('img[alt="Virtual stage concept"]').naturalWidth > 0),
        }))()`,
        (value) => value?.error && value.request && value.retryEnabled && value.conceptLoaded,
        'the failed concept save to keep the previous concept available for retry',
      );
      if (!failedConceptSave.request.includes('/api/property-transformations/virtual-staging')
        || !failedConceptSave.error.includes('nieuwe concept is niet bewaard')
        || failedConceptSave.error.includes('SENSITIVE_CONCEPT_QUOTA_DETAILS')) {
        throw new Error(`The failed concept save showed the wrong state: ${JSON.stringify(failedConceptSave)}`);
      }
      const afterConceptWriteFailure = await readConceptState();
      if (JSON.stringify(afterConceptWriteFailure.project) !== JSON.stringify(beforeConceptWriteFailure.project)) {
        throw new Error('A failed concept write changed the saved project settings or concept reference.');
      }
      if (JSON.stringify(afterConceptWriteFailure.imageRecords) !== JSON.stringify(beforeConceptWriteFailure.imageRecords)) {
        throw new Error('A failed concept write changed the old concept bytes or stored a partial image.');
      }
      if (JSON.stringify(afterConceptWriteFailure.pendingCleanup) !== JSON.stringify(beforeConceptWriteFailure.pendingCleanup)) {
        throw new Error('A failed concept write queued photo cleanup for the old concept.');
      }

      await evaluate(`(() => {
        window.__propertyRecoveryTest.lastConceptRequestUrl = '';
        document.querySelector('[data-testid="button-transform-stage"]')?.click();
      })()`);
      await waitFor(
        `(async () => {
          const project = await window.__propertyRecoveryTest.readProject();
          return {
            replaced: Boolean(project?.resultKeys?.stage && project.resultKeys.stage !== ${JSON.stringify(savedConceptKey)}),
            error: document.querySelector('[data-testid="status-upload-error"]')?.textContent ?? '',
          };
        })()`,
        (value) => value?.replaced && !value.error,
        'the retried concept to replace the previous one after storage recovered',
      );
      const afterConceptRetry = await readConceptState();
      const retriedConceptKey = afterConceptRetry.project.resultKeys.stage;
      if (afterConceptRetry.project.originalKey !== savedSourceKey
        || afterConceptRetry.project.selectedResult !== 'stage'
        || !afterConceptRetry.imageRecords.some((image) => image.key === retriedConceptKey && image.isConcept)
        || afterConceptRetry.imageRecords.some((image) => image.key === savedConceptKey)
        || afterConceptRetry.imageRecords.length !== beforeConceptWriteFailure.imageRecords.length) {
        throw new Error('The concept retry did not replace the old concept with exactly one saved image.');
      }
    }

    await evaluate(`document.querySelector('[data-testid="button-open-projects"]')?.click()`);
    const openProjectBeforeDeletion = await waitFor(
      `(() => {
        const row = document.querySelector('[data-testid="project-row-browser-photo-recovery-project"]');
        const source = document.querySelector('img[alt="Originele woningfoto"]');
        const concept = document.querySelector('img[alt="Virtual stage concept"]');
        return {
          managerOpen: Boolean(document.querySelector('[data-testid="dialog-project-manager"]')),
          targetActive: row?.textContent?.includes('Actief') ?? false,
          sourceLoaded: Boolean(source?.complete && source.naturalWidth > 0),
          conceptLoaded: Boolean(concept?.complete && concept.naturalWidth > 0),
        };
      })()`,
      (value) => value?.managerOpen && value.targetActive && value.sourceLoaded && value.conceptLoaded,
      'the open project and both photo previews before successful deletion',
    );
    if (!openProjectBeforeDeletion.targetActive
      || !openProjectBeforeDeletion.sourceLoaded
      || !openProjectBeforeDeletion.conceptLoaded) {
      throw new Error('The successful deletion check did not start with the open project and both loaded photo previews.');
    }

    const beforeSuccessfulDeletion = await evaluate(
      `(async () => ({
        project: await window.__propertyRecoveryTest.readProject(),
        projects: await window.__propertyRecoveryTest.readProjects(),
        imageRecords: await window.__propertyRecoveryTest.readImageRecords(),
      }))()`,
      true,
    );
    if (!beforeSuccessfulDeletion.project
      || !beforeSuccessfulDeletion.imageRecords.some((image) => image.key === beforeSuccessfulDeletion.project.originalKey)
      || !beforeSuccessfulDeletion.imageRecords.some((image) => image.key === beforeSuccessfulDeletion.project.resultKeys.stage)
      || !beforeSuccessfulDeletion.imageRecords.some((image) => image.key === 'browser-photo-recovery-survivor-source')
      || !beforeSuccessfulDeletion.imageRecords.some((image) => image.key === 'browser-photo-recovery-survivor-concept')) {
      throw new Error('The successful deletion check did not start with the active project photos and a separate project with photos.');
    }

    await evaluate(`(() => {
      const test = window.__propertyRecoveryTest;
      test.deleteConfirmations = [];
      window.confirm = (message) => {
        test.deleteConfirmations.push(message);
        return true;
      };
      const deleteButton = document.querySelector(
        '[data-testid="button-delete-project-browser-photo-recovery-project"]'
      );
      if (!deleteButton) throw new Error('The open saved project deletion action was not rendered.');
      deleteButton.click();
    })()`);
    const successfulDeletionUi = await waitFor(
      `(async () => ({
        projectExists: Boolean(await window.__propertyRecoveryTest.readProject()),
        emptyHeading: Array.from(document.querySelectorAll('h1'))
          .some((heading) => heading.textContent?.includes('Geen actief project')),
        createEnabled: Boolean(document.querySelector('[data-testid="button-create-project"]')
          && !document.querySelector('[data-testid="button-create-project"]').disabled),
        savedProjectsButton: Boolean(document.querySelector('[data-testid="button-open-projects"]')),
        targetRowExists: Boolean(document.querySelector('[data-testid="project-row-browser-photo-recovery-project"]')),
        stalePhotoPreviewCount: document.querySelectorAll(
          'img[alt="Originele woningfoto"], img[alt$="concept"]'
        ).length,
        deleteConfirmation: window.__propertyRecoveryTest.deleteConfirmations[0] ?? '',
      }))()`,
      (value) => value?.emptyHeading
        && value.createEnabled
        && value.savedProjectsButton
        && !value.projectExists
        && !value.targetRowExists
        && value.stalePhotoPreviewCount === 0
        && value.deleteConfirmation,
      'the studio to return to a usable empty state after deleting its open project',
    );
    if (!successfulDeletionUi.deleteConfirmation.includes('Photo recovery browser fixture')
      || !successfulDeletionUi.deleteConfirmation.includes('foto')) {
      throw new Error(`The project deletion confirmation did not name the project and its photos: ${successfulDeletionUi.deleteConfirmation}`);
    }
    if (!successfulDeletionUi.emptyHeading || !successfulDeletionUi.createEnabled
      || !successfulDeletionUi.savedProjectsButton || successfulDeletionUi.stalePhotoPreviewCount !== 0) {
      throw new Error('Deleting the open project did not leave a usable empty studio without stale photo previews.');
    }

    const afterSuccessfulDeletion = await evaluate(
      `(async () => ({
        projects: await window.__propertyRecoveryTest.readProjects(),
        deletedProject: await window.__propertyRecoveryTest.readProject('browser-photo-recovery-project'),
        imageRecords: await window.__propertyRecoveryTest.readImageRecords(),
      }))()`,
      true,
    );
    const expectedRemainingProjects = beforeSuccessfulDeletion.projects
      .filter((item) => item.id !== beforeSuccessfulDeletion.project.id);
    const expectedRemainingImages = beforeSuccessfulDeletion.imageRecords
      .filter((image) => image.key !== beforeSuccessfulDeletion.project.originalKey
        && !Object.values(beforeSuccessfulDeletion.project.resultKeys).includes(image.key));
    if (afterSuccessfulDeletion.deletedProject) {
      throw new Error('The successfully deleted open project remained in browser storage.');
    }
    if (JSON.stringify(afterSuccessfulDeletion.projects) !== JSON.stringify(expectedRemainingProjects)) {
      throw new Error('Deleting the open project changed or removed another saved project.');
    }
    if (JSON.stringify(afterSuccessfulDeletion.imageRecords) !== JSON.stringify(expectedRemainingImages)) {
      throw new Error('Deleting the open project changed or removed another project’s photos.');
    }

    await evaluate(`document.querySelector('[data-testid="button-close-projects"]')?.click()`);
    await waitFor(
      `(() => ({
        managerClosed: !document.querySelector('[data-testid="dialog-project-manager"]'),
        emptyHeading: Array.from(document.querySelectorAll('h1'))
          .some((heading) => heading.textContent?.includes('Geen actief project')),
        createEnabled: Array.from(document.querySelectorAll('button')).some((button) =>
          button.textContent?.includes('Nieuw project') && !button.disabled),
        photoPreviewCount: document.querySelectorAll(
          'img[alt="Originele woningfoto"], img[alt$="concept"]'
        ).length,
      }))()`,
      (value) => value?.managerClosed && value.emptyHeading && value.createEnabled && value.photoPreviewCount === 0,
      'the saved-project manager to close onto the ready empty studio',
    );

    await devTools.send('Page.navigate', { url });
    const reloadedDeletionState = await waitFor(
      `(async () => {
        const fixture = window.__propertyRecoveryTest;
        if (typeof fixture?.readProject !== 'function' || typeof fixture?.readProjects !== 'function') {
          return { fixtureReady: false };
        }
        const projects = await fixture.readProjects();
        const survivor = await fixture.readProject('browser-photo-recovery-sort-alpha');
        const deletedProject = await fixture.readProject('browser-photo-recovery-project');
        const source = await fixture.readSourceImage('browser-photo-recovery-survivor-source');
        const concept = await fixture.readConceptImage('browser-photo-recovery-survivor-concept');
        const sourcePreview = document.querySelector('img[alt="Originele woningfoto"]');
        const conceptPreview = document.querySelector('img[alt="Surviving concept photo concept"]');
        return {
          fixtureReady: true,
          projects: projects.map((item) => item.id),
          survivor,
          deletedProjectExists: Boolean(deletedProject),
          source,
          concept,
          sourcePreviewLoaded: Boolean(sourcePreview?.complete && sourcePreview.naturalWidth > 0),
          conceptPreviewLoaded: Boolean(conceptPreview?.complete && conceptPreview.naturalWidth > 0),
        };
      })()`,
      (value) => value?.fixtureReady
        && value.projects
        && !value.projects.includes('browser-photo-recovery-project')
        && value.survivor?.id === 'browser-photo-recovery-sort-alpha'
        && value.source?.type === 'image/png'
        && value.concept?.type === 'image/png'
        && value.sourcePreviewLoaded
        && value.conceptPreviewLoaded,
      'the remaining project and its photos to be available in the studio after reload',
    );
    if (reloadedDeletionState.deletedProjectExists
      || !reloadedDeletionState.projects.includes('browser-photo-recovery-sort-zulu')
      || !reloadedDeletionState.source
      || !reloadedDeletionState.concept
      || !reloadedDeletionState.sourcePreviewLoaded
      || !reloadedDeletionState.conceptPreviewLoaded) {
      throw new Error('Reloading after deletion did not preserve the other saved projects and their usable photo previews.');
    }

    await evaluate(
      `(async () => window.__propertyRecoveryTest.deleteProject(
        await window.__propertyRecoveryTest.readProject('browser-photo-recovery-sort-zulu')
      ))()`,
      true,
    );
    await devTools.send('Page.navigate', { url });
    const singleSavedProjectState = await waitFor(
      `(async () => {
        const fixture = window.__propertyRecoveryTest;
        if (typeof fixture?.readProjects !== 'function') return { fixtureReady: false };
        const projects = await fixture.readProjects();
        const project = await fixture.readProject('browser-photo-recovery-sort-alpha');
        const source = project?.originalKey
          ? await fixture.readSourceImage(project.originalKey)
          : null;
        const conceptKey = project?.resultKeys?.stage;
        const concept = conceptKey ? await fixture.readConceptImage(conceptKey) : null;
        const sourcePreview = document.querySelector('img[alt="Originele woningfoto"]');
        const conceptPreview = document.querySelector('img[alt="Surviving concept photo concept"]');
        return {
          fixtureReady: true,
          projectIds: projects.map((item) => item.id),
          project,
          source,
          concept,
          sourcePreviewLoaded: Boolean(sourcePreview?.complete && sourcePreview.naturalWidth > 0),
          conceptPreviewLoaded: Boolean(conceptPreview?.complete && conceptPreview.naturalWidth > 0),
        };
      })()`,
      (value) => value?.fixtureReady
        && value.projectIds?.length === 1
        && value.project?.id === 'browser-photo-recovery-sort-alpha'
        && value.source
        && value.concept
        && value.sourcePreviewLoaded
        && value.conceptPreviewLoaded,
      'the last saved project and both photos to load before deletion',
    );
    if (singleSavedProjectState.projectIds.length !== 1
      || !singleSavedProjectState.sourcePreviewLoaded
      || !singleSavedProjectState.conceptPreviewLoaded) {
      throw new Error('The final-project deletion check did not start with one saved project and its loaded photos.');
    }

    await evaluate(`document.querySelector('[data-testid="button-open-projects"]')?.click()`);
    const finalProjectManager = await waitFor(
      `(() => ({
        open: Boolean(document.querySelector('[data-testid="dialog-project-manager"]')),
        rowCount: document.querySelectorAll('[data-testid^="project-row-"]').length,
        targetRow: Boolean(document.querySelector('[data-testid="project-row-browser-photo-recovery-sort-alpha"]')),
      }))()`,
      (value) => value?.open && value.rowCount === 1 && value.targetRow,
      'the project manager to show only the final saved project',
    );
    if (finalProjectManager.rowCount !== 1 || !finalProjectManager.targetRow) {
      throw new Error('The project manager did not show exactly the final saved project.');
    }

    await evaluate(`(() => {
      const test = window.__propertyRecoveryTest;
      test.deleteConfirmations = [];
      window.confirm = (message) => {
        test.deleteConfirmations.push(message);
        return true;
      };
      const deleteButton = document.querySelector(
        '[data-testid="button-delete-project-browser-photo-recovery-sort-alpha"]'
      );
      if (!deleteButton) throw new Error('The final saved project deletion action was not rendered.');
      deleteButton.click();
    })()`);
    const deletedFinalProjectUi = await waitFor(
      `(async () => {
        const fixture = window.__propertyRecoveryTest;
        const emptyList = document.querySelector('[data-testid="empty-project-list"]');
        const create = document.querySelector('[data-testid="button-create-project"]');
        const importProject = document.querySelector('[data-testid="button-import-project"]');
        const projects = await fixture.readProjects();
        const imageKeys = await fixture.readImageKeys();
        return {
          managerOpen: Boolean(document.querySelector('[data-testid="dialog-project-manager"]')),
          emptyListText: emptyList?.textContent ?? '',
          emptyListRole: emptyList?.getAttribute('role') ?? '',
          rowCount: document.querySelectorAll('[data-testid^="project-row-"]').length,
          projectExists: Boolean(await fixture.readProject('browser-photo-recovery-sort-alpha')),
          projects,
          imageKeys,
          createEnabled: Boolean(create && !create.disabled),
          importEnabled: Boolean(importProject && !importProject.disabled),
          confirmation: fixture.deleteConfirmations[0] ?? '',
        };
      })()`,
      (value) => value?.managerOpen
        && value.emptyListText
        && value.rowCount === 0
        && !value.projectExists
        && value.projects?.length === 0
        && value.imageKeys?.length === 0
        && value.createEnabled
        && value.importEnabled,
      'the empty manager to offer create and import after deleting the last project',
    );
    if (deletedFinalProjectUi.emptyListRole !== 'status'
      || !deletedFinalProjectUi.emptyListText.includes('Nog geen opgeslagen projecten')
      || !deletedFinalProjectUi.emptyListText.includes('importeer')
      || !deletedFinalProjectUi.createEnabled
      || !deletedFinalProjectUi.importEnabled
      || deletedFinalProjectUi.rowCount !== 0
      || deletedFinalProjectUi.projects.length !== 0
      || deletedFinalProjectUi.imageKeys.length !== 0
      || !deletedFinalProjectUi.confirmation.includes('Alpha order fixture')
      || !deletedFinalProjectUi.confirmation.includes('foto')) {
      throw new Error('Deleting the final project did not leave a clear, accessible empty list with working restart actions and no saved photos.');
    }

    await evaluate(`document.querySelector('[data-testid="button-create-project"]')?.click()`);
    const freshProjectUi = await waitFor(
      `(async () => {
        const fixture = window.__propertyRecoveryTest;
        const project = (await fixture.readProjects())[0];
        return {
          project,
          projectCount: (await fixture.readProjects()).length,
          sourcePreviewCount: document.querySelectorAll('img[alt="Originele woningfoto"]').length,
          conceptPreviewCount: document.querySelectorAll('img[alt$="concept"]').length,
          emptyUploadVisible: Boolean(document.querySelector('[data-testid="button-empty-upload"]')),
          projectManagerClosed: !document.querySelector('[data-testid="dialog-project-manager"]'),
        };
      })()`,
      (value) => value?.project?.id
        && value.projectCount === 1
        && value.emptyUploadVisible
        && value.projectManagerClosed
        && value.sourcePreviewCount === 0
        && value.conceptPreviewCount === 0,
      'the new project editor to open without stale photo previews',
    );
    if (freshProjectUi.projectCount !== 1
      || freshProjectUi.project.originalKey
      || Object.keys(freshProjectUi.project.resultKeys ?? {}).length > 0
      || freshProjectUi.project.selectedResult !== null
      || !freshProjectUi.emptyUploadVisible
      || freshProjectUi.sourcePreviewCount !== 0
      || freshProjectUi.conceptPreviewCount !== 0) {
      throw new Error('Creating a project after final deletion did not open a clean editor without stale photo references or previews.');
    }

    return 'Passed: EXIF-rotated phone-camera JPEG recovery kept the source preview upright before and after refresh without changing project assumptions or the selected scenario; quota, blocked-access, and unknown replacement-photo failures showed safe, specific guidance while preserving the saved project and photo contents, and retry succeeded; a failed generated-concept write kept the saved project and image records unchanged, showed a retry action, and succeeded on retry; both Virtual stage and Style makeover repairs used their matching endpoints and image references, remained selected, and persisted after refresh; the selected project-list order survived close, reopen, and reload; an aborted project deletion preserved the project and photos while showing a clear error; deleting a project while other projects remained returned the studio to an empty state, removed only its unshared photos, and preserved the other projects after reload; deleting the final saved project cleared all project/photo records, showed an accessible empty list with create/import actions, and creating again opened a clean editor without stale previews.';
  } finally {
    devTools.close();
  }
}

function pngChunk(type, data = Buffer.alloc(0)) {
  const typeBytes = Buffer.from(type, 'ascii');
  const payload = Buffer.concat([typeBytes, data]);
  let checksum = 0xffffffff;
  for (const byte of payload) {
    checksum ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      checksum = (checksum >>> 1) ^ ((checksum & 1) ? 0xedb88320 : 0);
    }
  }
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE((checksum ^ 0xffffffff) >>> 0);
  return Buffer.concat([length, payload, crc]);
}

function makeTestPng() {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 6;
  const pixel = Buffer.from([0, 180, 130, 75, 255]);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(pixel)),
    pngChunk('IEND'),
  ]);
}

function makeTestJpeg() {
  return Buffer.from(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAACAAIDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAVAQEBAAAAAAAAAAAAAAAAAAAHCf/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/ADoDFU3/2Q==',
    'base64',
  );
}

function makeOrientationTaggedTestJpeg(orientation = 6) {
  const jpeg = makeTestJpeg();
  const frameOffset = jpeg.indexOf(Buffer.from([0xff, 0xc0]));
  if (frameOffset < 0) throw new Error('The JPEG test fixture has no baseline frame header.');
  // The fixture is smaller than a JPEG block, so widening its frame keeps the encoded scan valid.
  jpeg.writeUInt16BE(3, frameOffset + 7);
  return insertExifOrientation(jpeg, orientation);
}

// 32x16 JPEG with red (top-left), green (top-right), blue (bottom-left), and yellow (bottom-right) quadrants.
function makeQuadrantTestJpeg(orientation) {
  return insertExifOrientation(Buffer.from(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAIBAQEBAQIBAQECAgICAgQDAgICAgUEBAMEBgUGBgYFBgYGBwkIBgcJBwYGCAsICQoKCgoKBggLDAsKDAkKCgr/2wBDAQICAgICAgUDAwUKBwYHCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgr/wAARCAAQACADAREAAhEBAxEB/8QAFwABAQEBAAAAAAAAAAAAAAAAAAkICv/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAXAQEBAQEAAAAAAAAAAAAAAAAACAoJ/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AxelN38AUoS2wrgINtpjqwA7FGANVAD//2Q==',
    'base64',
  ), orientation);
}

function insertExifOrientation(jpeg, orientation) {
  const tiff = Buffer.alloc(26);
  tiff.write('MM', 0, 'ascii');
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(1, 8);
  tiff.writeUInt16BE(0x0112, 10);
  tiff.writeUInt16BE(3, 12);
  tiff.writeUInt32BE(1, 14);
  tiff.writeUInt16BE(orientation, 18);
  tiff.writeUInt32BE(0, 22);
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'ascii'), tiff]);
  const app1 = Buffer.alloc(4 + payload.length);
  app1.writeUInt16BE(0xffe1, 0);
  app1.writeUInt16BE(payload.length + 2, 2);
  payload.copy(app1, 4);
  return Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)]);
}

// Expected quadrant colours (row by row) after applying each EXIF orientation to the red/green/blue/yellow fixture.
const exifOrientationExpectations = [
  { orientation: 2, description: 'mirrored horizontally', width: 32, height: 16, quadrants: ['green', 'red', 'yellow', 'blue'] },
  { orientation: 3, description: 'rotated 180 degrees', width: 32, height: 16, quadrants: ['yellow', 'blue', 'green', 'red'] },
  { orientation: 4, description: 'mirrored vertically', width: 32, height: 16, quadrants: ['blue', 'yellow', 'red', 'green'] },
  { orientation: 5, description: 'mirrored and rotated 90 degrees counter-clockwise', width: 16, height: 32, quadrants: ['red', 'blue', 'green', 'yellow'] },
  { orientation: 6, description: 'rotated 90 degrees clockwise', width: 16, height: 32, quadrants: ['blue', 'red', 'yellow', 'green'] },
  { orientation: 7, description: 'mirrored and rotated 90 degrees clockwise', width: 16, height: 32, quadrants: ['yellow', 'green', 'blue', 'red'] },
  { orientation: 8, description: 'rotated 90 degrees counter-clockwise', width: 16, height: 32, quadrants: ['green', 'yellow', 'red', 'blue'] },
];

async function runExifOrientationRecoveryTest(debugPort, url, userDataDir, browser) {
  const socketUrl = await getPageTarget(debugPort, browser);
  const devTools = await connectDevTools(socketUrl);
  await devTools.send('Runtime.enable');
  await devTools.send('Page.enable');
  await devTools.send('DOM.enable');
  const evaluate = async (expression) => {
    const response = await devTools.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) {
      throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
    }
    return response.result?.value;
  };
  const waitFor = async (expression, predicate, description, timeoutMs = 30_000) => {
    const deadline = Date.now() + timeoutMs;
    let lastValue;
    while (Date.now() < deadline) {
      if (browser.exitCode !== null) throw new Error(`Chromium exited during ${description} (code ${browser.exitCode}).`);
      lastValue = await evaluate(expression);
      if (lastValue?.status === 'failed') throw new Error(`Photo recovery fixture failed:\n${lastValue.text}`);
      if (predicate(lastValue)) return lastValue;
      if (devTools.exceptions.length) throw new Error(`Browser exception during ${description}:\n${devTools.exceptions.join('\n')}`);
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error(`Timed out waiting for ${description}. Last browser state: ${JSON.stringify(lastValue)}`);
  };
  const readPreview = `(async () => {
    const fixture = window.__propertyRecoveryTest;
    if (typeof fixture?.readProject !== 'function') return { fixtureReady: false };
    const project = await fixture.readProject();
    const preview = document.querySelector('img[alt="Originele woningfoto"]');
    return {
      fixtureReady: true,
      project,
      loaded: Boolean(preview?.complete && preview.naturalWidth > 0 && preview.naturalHeight > 0),
      width: preview?.naturalWidth ?? 0,
      height: preview?.naturalHeight ?? 0,
      quadrants: preview?.complete && preview.naturalWidth > 0 ? (() => {
        const canvas = document.createElement('canvas');
        canvas.width = preview.naturalWidth;
        canvas.height = preview.naturalHeight;
        const context = canvas.getContext('2d');
        context.drawImage(preview, 0, 0);
        const palette = { red: [255, 0, 0], green: [0, 255, 0], blue: [0, 0, 255], yellow: [255, 255, 0] };
        return [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].map(([fx, fy]) => {
          const [r, g, b] = context.getImageData(Math.floor(canvas.width * fx), Math.floor(canvas.height * fy), 1, 1).data;
          return Object.entries(palette).map(([name, rgb]) => [name, Math.hypot(r - rgb[0], g - rgb[1], b - rgb[2])]).sort((a, b) => a[1] - b[1])[0][0];
        });
      })() : [],
    };
  })()`;
  const stripVolatile = (project) => {
    const copy = { ...project };
    delete copy.originalKey;
    delete copy.updatedAt;
    return JSON.stringify(copy);
  };

  try {
    for (const expectation of exifOrientationExpectations) {
      const filePath = path.join(userDataDir, `exif-orientation-${expectation.orientation}.jpeg`);
      await writeFile(filePath, makeQuadrantTestJpeg(expectation.orientation));
      const label = `EXIF orientation ${expectation.orientation} (${expectation.description})`;

      await devTools.send('Page.navigate', { url: 'about:blank' });
      await devTools.send('Page.navigate', { url });
      await waitFor(
        `(async () => {
          if (typeof window.__propertyRecoveryTest?.readProject !== 'function') return { ready: false };
          sessionStorage.removeItem('realestatex-photo-recovery-fixture-ready');
          return { ready: true };
        })()`,
        (value) => value?.ready,
        'the recovery fixture to load',
      );
      // Reload so the fixture reseeds its project with a missing source photo for this orientation.
      await devTools.send('Page.navigate', { url });
      await waitFor(
        `(() => ({
          signedIn: Boolean(document.querySelector('[data-testid="button-logout"]')),
          notice: document.querySelector('[data-testid="status-missing-project-images"]')?.textContent ?? '',
        }))()`,
        (value) => value?.signedIn && value.notice.includes('De bronfoto ontbreekt.'),
        `the missing source-photo notice before ${label}`,
      );
      const before = await evaluate('window.__propertyRecoveryTest.readProject()');
      const documentRoot = await devTools.send('DOM.getDocument');
      const input = await devTools.send('DOM.querySelector', { nodeId: documentRoot.root.nodeId, selector: '[data-testid="input-property-image"]' });
      if (!input.nodeId) throw new Error('The source-photo upload input was not rendered.');
      await devTools.send('DOM.setFileInputFiles', { files: [filePath], nodeId: input.nodeId });

      const recovered = await waitFor(readPreview, (value) => value?.fixtureReady && value.loaded && value.project?.originalKey, `the ${label} preview to load`);
      if (recovered.width !== expectation.width || recovered.height !== expectation.height
        || recovered.quadrants.join() !== expectation.quadrants.join()) {
        throw new Error(`The ${label} preview is not upright: expected ${expectation.width}x${expectation.height} [${expectation.quadrants}], got ${recovered.width}x${recovered.height} [${recovered.quadrants}].`);
      }
      if (stripVolatile(recovered.project) !== stripVolatile(before) || recovered.project.selectedResult !== 'stage') {
        throw new Error(`Recovering the ${label} photo changed saved project assumptions or the selected scenario.`);
      }

      await devTools.send('Page.navigate', { url });
      const refreshed = await waitFor(readPreview, (value) => value?.fixtureReady && value.loaded && value.project?.id === before.id, `the ${label} preview to return after refresh`);
      if (refreshed.width !== expectation.width || refreshed.height !== expectation.height
        || refreshed.quadrants.join() !== expectation.quadrants.join()) {
        throw new Error(`The ${label} preview changed after refresh: expected ${expectation.width}x${expectation.height} [${expectation.quadrants}], got ${refreshed.width}x${refreshed.height} [${refreshed.quadrants}].`);
      }
      if (stripVolatile(refreshed.project) !== stripVolatile(before) || refreshed.project.selectedResult !== 'stage') {
        throw new Error(`Refreshing after ${label} recovery changed saved project assumptions or the selected scenario.`);
      }
    }
    return `Passed: rotated and mirrored EXIF orientations ${exifOrientationExpectations.map((entry) => entry.orientation).join(', ')} kept the expected pixel arrangement upright before and after refresh without changing project assumptions or the selected scenario.`;
  } finally {
    devTools.close();
  }
}

async function runSortOrderCrossTabTest(debugPort, url, browser) {
  await getPageTarget(debugPort, browser);
  const versionResponse = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
  if (!versionResponse.ok) throw new Error('Could not connect to the Chromium browser debugging endpoint.');
  const { webSocketDebuggerUrl } = await versionResponse.json();
  const browserDevTools = await connectDevTools(webSocketDebuggerUrl);
  const targets = [];

  const openPage = async (account, initialOrder) => {
    const pageUrl = new URL(url);
    if (account) pageUrl.searchParams.set('account', account);
    if (initialOrder) pageUrl.searchParams.set('order', initialOrder);
    const page = await openBrowserPage(debugPort, browser, browserDevTools, pageUrl.toString());
    targets.push(page);
    return page.devTools;
  };
  const evaluate = async (devTools, expression, awaitPromise = false) => {
    const response = await devTools.send('Runtime.evaluate', {
      expression,
      awaitPromise,
      returnByValue: true,
    });
    if (response.exceptionDetails) {
      throw new Error(response.result?.exceptionDetails?.exception?.description ?? response.exceptionDetails.text);
    }
    return response.result?.value;
  };
  const stateExpression = `(() => {
    const result = document.querySelector('#test-result');
    const dialog = document.querySelector('[data-testid="dialog-project-manager"]');
    const select = dialog?.querySelector('[data-testid="select-project-sort-order"]');
    const projectIds = Array.from(dialog?.querySelectorAll('li[data-testid^="project-row-"]') ?? [])
      .map((row) => row.getAttribute('data-testid')?.replace('project-row-', ''));
    return {
      status: result?.dataset.status,
      message: result?.textContent ?? '',
      order: select?.value,
      projectIds,
    };
  })()`;
  const waitForState = async (devTools, expectedOrder, expectedIds, description) => {
    const deadline = Date.now() + 15_000;
    let lastValue;
    while (Date.now() < deadline) {
      if (browser.exitCode !== null) throw new Error(`Chromium exited while waiting for ${description}.`);
      lastValue = await evaluate(devTools, stateExpression);
      if (lastValue?.status === 'failed') throw new Error(`Sort synchronization fixture failed: ${lastValue.message}`);
      if (lastValue?.status === 'ready'
          && lastValue.order === expectedOrder
          && lastValue.projectIds?.join(',') === expectedIds.join(',')) {
        return lastValue;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`Timed out waiting for ${description}. Last state: ${JSON.stringify(lastValue)}`);
  };
  const selectOrder = async (devTools, order) => evaluate(devTools, `(() => {
    const select = document.querySelector('[data-testid="select-project-sort-order"]');
    select.value = ${JSON.stringify(order)};
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);

  try {
    const firstTab = await openPage();
    const recentOrder = [
      'sort-sync-main',
      'sort-sync-alpha',
      'sort-sync-zulu',
      'sort-sync-shared-utrecht',
      'sort-sync-shared-amsterdam-new',
      'sort-sync-shared-amsterdam-old',
    ];
    const nameOrder = [
      'sort-sync-main',
      'sort-sync-shared-amsterdam-new',
      'sort-sync-shared-amsterdam-old',
      'sort-sync-shared-utrecht',
      'sort-sync-zulu',
      'sort-sync-alpha',
    ];
    const municipalityOrder = [
      'sort-sync-zulu',
      'sort-sync-main',
      'sort-sync-shared-amsterdam-new',
      'sort-sync-shared-amsterdam-old',
      'sort-sync-shared-utrecht',
      'sort-sync-alpha',
    ];
    await waitForState(firstTab, 'recent', recentOrder, 'the first project list');
    const savedProjectsBefore = await evaluate(
      firstTab,
      'window.__propertySortSyncTest.readProjects()',
      true,
    );

    const secondTab = await openPage();
    await waitForState(secondTab, 'recent', recentOrder, 'the second project list');

    await selectOrder(firstTab, 'name');
    await waitForState(firstTab, 'name', nameOrder, 'the first tab to apply project-name order');
    await waitForState(secondTab, 'name', nameOrder, 'the second tab to receive project-name order');
    const unnamedProjectLabels = await evaluate(firstTab, `[
      document.querySelector('[data-testid="project-row-sort-sync-alpha"] p')?.textContent,
      document.querySelector('[data-testid="project-row-sort-sync-zulu"] p')?.textContent,
    ]`);
    if (unnamedProjectLabels.some((label) => label !== 'Transformatiescan')) {
      throw new Error(`Projects without names did not show their fallback label: ${JSON.stringify(unnamedProjectLabels)}.`);
    }

    await evaluate(firstTab, `document.querySelector('[data-testid="button-close-projects"]')?.click()`);
    const closedProjectList = await evaluate(firstTab, `Boolean(document.querySelector('[data-testid="dialog-project-manager"]'))`);
    if (closedProjectList) throw new Error('The project list did not close before its persistence check.');
    await evaluate(firstTab, `window.__propertySortSyncTest.reopen()`);
    await waitForState(firstTab, 'name', nameOrder, 'the unnamed projects after closing and reopening the project list');

    const sortSyncReloadUrl = await evaluate(firstTab, 'window.location.href');
    await firstTab.send('Page.navigate', { url: sortSyncReloadUrl });
    await waitForState(firstTab, 'name', nameOrder, 'the duplicate project names after reloading the browser page');
    const savedProjectsAfterReload = await evaluate(
      firstTab,
      'window.__propertySortSyncTest.readProjects()',
      true,
    );
    if (JSON.stringify(savedProjectsAfterReload) !== JSON.stringify(savedProjectsBefore)) {
      throw new Error('Reloading the sorted project list changed a saved project or its timestamp.');
    }

    await selectOrder(secondTab, 'municipality');
    await waitForState(secondTab, 'municipality', municipalityOrder, 'the second tab to apply municipality order');
    await waitForState(firstTab, 'municipality', municipalityOrder, 'the first tab to receive municipality order');

    const savedProjectsAfter = await evaluate(
      firstTab,
      'window.__propertySortSyncTest.readProjects()',
      true,
    );
    if (JSON.stringify(savedProjectsAfter) !== JSON.stringify(savedProjectsBefore)) {
      throw new Error('Synchronizing the project-list order changed a saved project or its timestamp.');
    }

    const blockedStorageResult = await evaluate(firstTab, `(() => {
      const originalGetItem = Storage.prototype.getItem;
      const originalSetItem = Storage.prototype.setItem;
      const preferenceKey = window.__propertySortSyncTest.preferenceKey;
      const originalPreference = originalGetItem.call(localStorage, preferenceKey);
      let blockRead = true;
      let blockWrite = false;
      Storage.prototype.getItem = function(key) {
        if (blockRead && key === preferenceKey) throw new DOMException('Storage access denied', 'SecurityError');
        return originalGetItem.call(this, key);
      };
      Storage.prototype.setItem = function(key, value) {
        if (blockWrite && key === preferenceKey) throw new DOMException('Storage access denied', 'SecurityError');
        return originalSetItem.call(this, key, value);
      };
      originalSetItem.call(localStorage, preferenceKey, 'recent');
      window.__propertySortSyncTest.setFailureMode = (mode) => {
        blockRead = mode === 'read';
        blockWrite = mode === 'write';
      };
      window.__propertySortSyncTest.restoreStorage = () => {
        Storage.prototype.getItem = originalGetItem;
        Storage.prototype.setItem = originalSetItem;
      };
      window.__propertySortSyncTest.cleanupStorage = () => {
        if (originalPreference === null) localStorage.removeItem(preferenceKey);
        else originalSetItem.call(localStorage, preferenceKey, originalPreference);
      };
      window.__propertySortSyncTest.remount();
      return true;
    })()`);
    if (!blockedStorageResult) throw new Error('Could not configure blocked project-sort storage in the browser test.');
    const blockedRead = await waitForState(firstTab, 'recent', recentOrder, 'the project list with blocked preference reads');
    const getNotice = async () => evaluate(firstTab, `(() => ({
      text: document.querySelector('[data-testid="status-project-sort-not-saved"]')?.textContent ?? '',
      order: document.querySelector('[data-testid="select-project-sort-order"]')?.value,
      projectIds: Array.from(document.querySelectorAll('li[data-testid^="project-row-"]'))
        .map((row) => row.getAttribute('data-testid')?.replace('project-row-', '')),
    }))()`);
    const readWarning = await getNotice();
    if (!readWarning.text.includes('wordt niet bewaard na vernieuwen')) {
      throw new Error('The project list did not explain that its sort preference could not be read.');
    }
    await evaluate(firstTab, `window.__propertySortSyncTest.setFailureMode('write')`);
    await selectOrder(firstTab, 'name');
    const writeWarning = await getNotice();
    if (writeWarning.order !== 'name' || writeWarning.projectIds?.join(',') !== nameOrder.join(',')) {
      throw new Error('Project sorting stopped working for the current session when saving the preference was blocked.');
    }
    if (!writeWarning.text.includes('wordt niet bewaard na vernieuwen')) {
      throw new Error('The project list did not explain that its sort preference could not be saved.');
    }
    await evaluate(firstTab, `window.__propertySortSyncTest.restoreStorage()`);
    await evaluate(firstTab, `window.__propertySortSyncTest.remount()`);
    const afterReload = await waitForState(firstTab, 'recent', recentOrder, 'the default order after a blocked preference write');
    const clearedWarning = await getNotice();
    if (clearedWarning.text) throw new Error('The storage warning remained after preference storage became available again.');
    await evaluate(firstTab, `window.__propertySortSyncTest.cleanupStorage()`);

    const secondAccountId = 'property-sort-order-second-account-browser-test';
    await evaluate(firstTab, `(() => {
      window.__propertySortSyncTest.savePreference('name', window.__propertySortSyncTest.accountId);
      window.__propertySortSyncTest.savePreference('municipality', ${JSON.stringify(secondAccountId)});
      window.__propertySortSyncTest.switchAccount(${JSON.stringify(secondAccountId)});
    })()`);
    await waitForState(firstTab, 'municipality', municipalityOrder, 'the second account to load its own project order');

    await evaluate(firstTab, `window.__propertySortSyncTest.switchAccount(window.__propertySortSyncTest.accountId)`);
    await waitForState(firstTab, 'name', nameOrder, 'the first account to keep its saved project order');

    await evaluate(firstTab, `window.__propertySortSyncTest.switchAccount(${JSON.stringify(secondAccountId)})`);
    await waitForState(firstTab, 'municipality', municipalityOrder, 'the second account to keep its saved project order');
    await selectOrder(firstTab, 'recent');
    await waitForState(firstTab, 'recent', recentOrder, 'the second account to save a different project order');

    const accountPreferences = await evaluate(firstTab, `({
      first: window.__propertySortSyncTest.readPreference(window.__propertySortSyncTest.accountId),
      second: window.__propertySortSyncTest.readPreference(${JSON.stringify(secondAccountId)}),
    })`);
    if (accountPreferences.first !== 'name' || accountPreferences.second !== 'recent') {
      throw new Error(`Changing one account's order overwrote another account's preference: ${JSON.stringify(accountPreferences)}.`);
    }

    await evaluate(firstTab, `window.__propertySortSyncTest.switchAccount(window.__propertySortSyncTest.accountId)`);
    await waitForState(firstTab, 'name', nameOrder, 'the first account after changing the second account preference');
    await evaluate(firstTab, `window.__propertySortSyncTest.switchAccount(${JSON.stringify(secondAccountId)})`);
    await waitForState(firstTab, 'recent', recentOrder, 'the second account after switching back');

    const isolatedAccountA = 'property-sort-order-isolated-account-a';
    const isolatedAccountB = 'property-sort-order-isolated-account-b';
    const isolatedTabA = await openPage(isolatedAccountA, 'municipality');
    const isolatedTabB = await openPage(isolatedAccountB, 'name');
    await waitForState(isolatedTabA, 'municipality', municipalityOrder, 'Account A’s separately scoped project list');
    await waitForState(isolatedTabB, 'name', nameOrder, 'Account B’s separately scoped project list');

    await selectOrder(isolatedTabA, 'recent');
    await waitForState(isolatedTabA, 'recent', recentOrder, 'Account A to change its saved order');
    await waitForState(isolatedTabB, 'name', nameOrder, 'Account B to retain its own order after Account A changes');

    await selectOrder(isolatedTabB, 'municipality');
    await waitForState(isolatedTabB, 'municipality', municipalityOrder, 'Account B to change its saved order');
    await waitForState(isolatedTabA, 'recent', recentOrder, 'Account A to retain its own order after Account B changes');

    const isolatedPreferences = await evaluate(isolatedTabA, `({
      accountA: window.__propertySortSyncTest.readPreference(${JSON.stringify(isolatedAccountA)}),
      accountB: window.__propertySortSyncTest.readPreference(${JSON.stringify(isolatedAccountB)}),
    })`);
    if (isolatedPreferences.accountA !== 'recent' || isolatedPreferences.accountB !== 'municipality') {
      throw new Error(`Changing one account’s order altered the other account’s saved preference: ${JSON.stringify(isolatedPreferences)}.`);
    }

    await evaluate(firstTab, `window.__propertySortSyncTest.switchAccount(null)`);
    await waitForState(firstTab, 'municipality', municipalityOrder, 'the legacy signed-out preference after switching scopes');
    const initialScopePreferences = await evaluate(firstTab, `({
      account: window.__propertySortSyncTest.readPreference(window.__propertySortSyncTest.accountId),
      legacy: window.__propertySortSyncTest.readPreference(null),
    })`);
    if (initialScopePreferences.account !== 'name' || initialScopePreferences.legacy !== 'municipality') {
      throw new Error(`Switching to the legacy scope did not preserve its separate order: ${JSON.stringify(initialScopePreferences)}.`);
    }

    await evaluate(firstTab, `window.__propertySortSyncTest.switchAccount(window.__propertySortSyncTest.accountId)`);
    await waitForState(firstTab, 'name', nameOrder, 'the first account after viewing the legacy preference');
    await selectOrder(firstTab, 'recent');
    await waitForState(firstTab, 'recent', recentOrder, 'the account to save a new order without changing the legacy preference');
    const changedScopePreferences = await evaluate(firstTab, `({
      account: window.__propertySortSyncTest.readPreference(window.__propertySortSyncTest.accountId),
      legacy: window.__propertySortSyncTest.readPreference(null),
    })`);
    if (changedScopePreferences.account !== 'recent' || changedScopePreferences.legacy !== 'municipality') {
      throw new Error(`Changing the account order changed or confused the legacy preference: ${JSON.stringify(changedScopePreferences)}.`);
    }

    await evaluate(firstTab, `window.__propertySortSyncTest.switchAccount(null)`);
    await waitForState(firstTab, 'municipality', municipalityOrder, 'the unchanged legacy preference after changing the account order');
    await evaluate(firstTab, `window.__propertySortSyncTest.switchAccount(window.__propertySortSyncTest.accountId)`);
    await waitForState(firstTab, 'recent', recentOrder, 'the updated account preference after switching back');

    return `Cross-tab project sorting passed; same-account tabs synchronized order changes, separate-account tabs retained independent selections and project order in both change directions, blocked preference reads and writes showed a warning while sorting remained usable (read state: ${blockedRead.order}, reload state: ${afterReload.order}), and switching accounts and the signed-out legacy scope loaded and saved separate project orders.`;
  } finally {
    for (const { devTools } of targets) devTools.close();
    await Promise.all(targets.map(({ targetId }) =>
      browserDevTools.send('Target.closeTarget', { targetId }).catch(() => undefined)));
    browserDevTools.close();
  }
}

async function runAccountIsolationCrossTabTest(debugPort, url, browser) {
  const versionResponse = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
  if (!versionResponse.ok) throw new Error('Could not connect to the Chromium browser debugging endpoint.');
  const { webSocketDebuggerUrl } = await versionResponse.json();
  const browserDevTools = await connectDevTools(webSocketDebuggerUrl);
  const targets = [];

  const openPage = async (account, seed = false) => {
    const pageUrl = new URL(url);
    pageUrl.searchParams.set('crossTab', '1');
    pageUrl.searchParams.set('account', account);
    pageUrl.searchParams.set('seed', seed ? '1' : '0');
    const page = await openBrowserPage(debugPort, browser, browserDevTools, pageUrl.toString());
    targets.push(page);
    return page.devTools;
  };
  const evaluate = async (devTools, expression, awaitPromise = false) => {
    const response = await devTools.send('Runtime.evaluate', {
      expression,
      awaitPromise,
      returnByValue: true,
    });
    if (response.exceptionDetails) {
      throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
    }
    return response.result?.value;
  };
  const waitFor = async (devTools, expression, predicate, description, timeoutMs = 30_000) => {
    const deadline = Date.now() + timeoutMs;
    let lastValue;
    while (Date.now() < deadline) {
      if (browser.exitCode !== null) throw new Error(`Chromium exited while waiting for ${description}.`);
      lastValue = await evaluate(devTools, expression, true);
      if (lastValue?.status === 'failed') {
        throw new Error(`Account privacy cross-tab fixture failed: ${lastValue.message}`);
      }
      if (predicate(lastValue)) return lastValue;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`Timed out waiting for ${description}. Last state: ${JSON.stringify(lastValue)}`);
  };
  const studioExpression = `(() => {
    const result = document.querySelector('#test-result');
    return {
      status: result?.dataset.status,
      message: result?.textContent ?? '',
      fixtureReady: Boolean(window.__accountIsolationCrossTabTest),
      studioReady: Boolean(document.querySelector('[data-testid="button-open-projects"]')),
    };
  })()`;
  const projectDialogExpression = `(() => {
    const result = document.querySelector('#test-result');
    const dialog = document.querySelector('[data-testid="dialog-project-manager"]');
    const projectIds = Array.from(dialog?.querySelectorAll('li[data-testid^="project-row-"]') ?? [])
      .map((row) => row.getAttribute('data-testid')?.replace('project-row-', ''));
    return {
      status: result?.dataset.status,
      message: result?.textContent ?? '',
      open: Boolean(dialog),
      projectIds,
      text: dialog?.textContent ?? '',
    };
  })()`;
  const imageStateExpression = `(async () => {
    const test = window.__accountIsolationCrossTabTest;
    const source = document.querySelector('img[alt="Originele woningfoto"]');
    const concept = document.querySelector('img[alt="' + test.conceptMarker + ' concept"]');
    const readImage = async (image) => {
      if (!image) return '';
      const bytes = new Uint8Array(await (await fetch(image.src)).arrayBuffer());
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return btoa(binary);
    };
    return {
      sourceLoaded: Boolean(source?.complete && source.naturalWidth > 0),
      conceptLoaded: Boolean(concept?.complete && concept.naturalWidth > 0),
      sourceBytesBase64: await readImage(source),
      conceptBytesBase64: await readImage(concept),
    };
  })()`;

  try {
    const accountATab = await openPage('a', true);
    await waitFor(
      accountATab,
      studioExpression,
      (state) => state?.fixtureReady && state.status === 'app-started' && state.studioReady,
      'Account A’s signed-in studio',
    );

    const accountBTab = await openPage('b');
    await waitFor(
      accountBTab,
      studioExpression,
      (state) => state?.fixtureReady && state.status === 'app-started' && state.studioReady,
      'Account B’s signed-in studio',
    );

    const accountBWriterTab = await openPage('b');
    await waitFor(
      accountBWriterTab,
      studioExpression,
      (state) => state?.fixtureReady && state.status === 'app-started' && state.studioReady,
      'the second Account B tab',
    );

    const accountTest = (devTools) => evaluate(devTools, 'window.__accountIsolationCrossTabTest');
    const [accountATest, accountBTest] = await Promise.all([
      accountTest(accountATab),
      accountTest(accountBTab),
    ]);
    if (accountATest.accountId === accountBTest.accountId) {
      throw new Error('The separate browser tabs did not use distinct account scopes.');
    }
    if (accountATest.project.id !== accountBTest.project.id
      || accountATest.project.originalKey !== accountBTest.project.originalKey
      || accountATest.project.resultKeys.stage !== accountBTest.project.resultKeys.stage) {
      throw new Error('The account-isolation fixtures did not use matching project and photo identifiers.');
    }

    const assertImages = async (devTools, expectedStorage, accountLabel) => {
      const state = await waitFor(
        devTools,
        imageStateExpression,
        (value) => value?.sourceLoaded && value?.conceptLoaded,
        `${accountLabel}’s source photo and concept to load in the studio`,
      );
      if (state.sourceBytesBase64 !== expectedStorage.sourceBytesBase64
        || state.conceptBytesBase64 !== expectedStorage.conceptBytesBase64) {
        throw new Error(`${accountLabel} displayed photo data belonging to the other account.`);
      }
    };

    const assertOwnStorage = async (devTools, test, accountLabel, expectedProjectName = test.project.projectName) => {
      const stored = await evaluate(
        devTools,
        'window.__accountIsolationCrossTabTest.readOwnStorage()',
        true,
      );
      if (stored.projectId !== test.project.id
        || stored.projectName !== expectedProjectName
        || stored.address !== test.project.address
        || stored.municipality !== test.project.municipality
        || stored.originalKey !== test.project.originalKey
        || stored.conceptKey !== test.project.resultKeys.stage
        || !stored.sourceLabel.includes(test.sourceMarker)
        || !stored.conceptLabel.includes(test.conceptMarker)
        || stored.sourceMimeType !== 'image/png'
        || stored.conceptMimeType !== 'image/png'
        || stored.sourceIsConcept
        || !stored.conceptIsConcept
        || !stored.sourceBytesBase64
        || !stored.conceptBytesBase64) {
        throw new Error(`${accountLabel} did not read only its own project details and photos: ${JSON.stringify(stored)}.`);
      }
      return stored;
    };
    const accountAInitialStorage = await assertOwnStorage(accountATab, accountATest, 'Account A');
    const accountBInitialStorage = await assertOwnStorage(accountBTab, accountBTest, 'Account B');
    await assertImages(accountATab, accountAInitialStorage, 'Account A');
    await assertImages(accountBTab, accountBInitialStorage, 'Account B');
    if (accountAInitialStorage.address === accountBInitialStorage.address
      || accountAInitialStorage.projectName === accountBInitialStorage.projectName
      || accountAInitialStorage.sourceBytesBase64 === accountBInitialStorage.sourceBytesBase64
      || accountAInitialStorage.conceptBytesBase64 === accountBInitialStorage.conceptBytesBase64) {
      throw new Error('The matching project and photo identifiers did not contain distinct account-specific data.');
    }

    const assertExportMatchesAccount = (archive, expectedProject, ownStorage, foreignProject, foreignStorage, accountLabel) => {
      if (archive.format !== 'realestatex-property-project'
        || archive.version !== 1
        || JSON.stringify(archive.project) !== JSON.stringify(expectedProject)) {
        throw new Error(`${accountLabel}’s project export did not contain exactly its own saved project fields.`);
      }
      const imageByKey = new Map(archive.images.map((image) => [image.key, image]));
      const source = imageByKey.get(expectedProject.originalKey);
      const concept = imageByKey.get(expectedProject.resultKeys.stage);
      if (archive.images.length !== 2
        || !source
        || !concept
        || source.blobBase64 !== ownStorage.sourceBytesBase64
        || concept.blobBase64 !== ownStorage.conceptBytesBase64
        || source.blobBase64 === foreignStorage.sourceBytesBase64
        || concept.blobBase64 === foreignStorage.conceptBytesBase64
        || source.label !== ownStorage.sourceLabel
        || concept.label !== ownStorage.conceptLabel
        || source.mimeType !== 'image/png'
        || concept.mimeType !== 'image/png') {
        throw new Error(`${accountLabel}’s project export did not contain only its own photo bytes and metadata.`);
      }
      const serialized = JSON.stringify(archive);
      if (serialized.includes(foreignProject.projectName)
        || serialized.includes(foreignProject.address)
        || serialized.includes(foreignProject.notes)
        || serialized.includes(foreignStorage.sourceLabel)
        || serialized.includes(foreignStorage.conceptLabel)) {
        throw new Error(`${accountLabel}’s project export contained another account’s project details or photo labels.`);
      }
    };
    const assertPortfolioMatchesAccount = (archive, expectedProject, ownStorage, foreignProject, foreignStorage, accountLabel) => {
      if (archive.format !== 'realestatex-property-portfolio'
        || archive.version !== 1
        || archive.projects.length !== 1) {
        throw new Error(`${accountLabel}’s portfolio export did not contain exactly its own project.`);
      }
      assertExportMatchesAccount(archive.projects[0], expectedProject, ownStorage, foreignProject, foreignStorage, accountLabel);
    };

    const accountAArchives = await evaluate(
      accountATab,
      'window.__accountIsolationCrossTabTest.exportOwnArchives()',
      true,
    );
    assertExportMatchesAccount(
      accountAArchives.project,
      accountATest.project,
      accountAInitialStorage,
      accountATest.foreignProject,
      accountBInitialStorage,
      'Account A',
    );
    assertPortfolioMatchesAccount(
      accountAArchives.portfolio,
      accountATest.project,
      accountAInitialStorage,
      accountATest.foreignProject,
      accountBInitialStorage,
      'Account A',
    );

    const accountBArchives = await evaluate(
      accountBTab,
      'window.__accountIsolationCrossTabTest.exportOwnArchives()',
      true,
    );
    assertExportMatchesAccount(
      accountBArchives.project,
      accountBTest.project,
      accountBInitialStorage,
      accountBTest.foreignProject,
      accountAInitialStorage,
      'Account B',
    );
    assertPortfolioMatchesAccount(
      accountBArchives.portfolio,
      accountBTest.project,
      accountBInitialStorage,
      accountBTest.foreignProject,
      accountAInitialStorage,
      'Account B',
    );

    const [accountAAfterExports, accountBAfterExports] = await Promise.all([
      assertOwnStorage(accountATab, accountATest, 'Account A'),
      assertOwnStorage(accountBTab, accountBTest, 'Account B'),
    ]);
    if (JSON.stringify(accountAAfterExports) !== JSON.stringify(accountAInitialStorage)
      || JSON.stringify(accountBAfterExports) !== JSON.stringify(accountBInitialStorage)) {
      throw new Error('Exporting one account’s project or portfolio changed saved data in either account.');
    }

    await evaluate(accountATab, `document.querySelector('[data-testid="button-open-projects"]')?.click()`);
    await evaluate(accountBTab, `document.querySelector('[data-testid="button-open-projects"]')?.click()`);
    const [accountAList, accountBList] = await Promise.all([
      waitFor(
        accountATab,
        projectDialogExpression,
        (state) => state?.open && state.projectIds?.length === 1,
        'Account A’s saved-project list',
      ),
      waitFor(
        accountBTab,
        projectDialogExpression,
        (state) => state?.open && state.projectIds?.length === 1,
        'Account B’s saved-project list',
      ),
    ]);
    if (accountAList.projectIds[0] !== accountATest.project.id
      || !accountAList.text.includes(accountATest.project.projectName)
      || accountAList.text.includes(accountATest.foreignProject.projectName)
      || accountAList.text.includes(accountATest.foreignProject.address)) {
      throw new Error('Account A’s project list displayed a project from Account B.');
    }
    if (accountBList.projectIds[0] !== accountBTest.project.id
      || !accountBList.text.includes(accountBTest.project.projectName)
      || accountBList.text.includes(accountBTest.foreignProject.projectName)
      || accountBList.text.includes(accountBTest.foreignProject.address)) {
      throw new Error('Account B’s project list displayed a project from Account A.');
    }

    await Promise.all([
      evaluate(accountATab, 'window.__accountIsolationCrossTabTest.resetNotifications()'),
      evaluate(accountBTab, 'window.__accountIsolationCrossTabTest.resetNotifications()'),
    ]);
    const updatedAccountBProjectName = 'Account B project updated from a separate tab';
    await evaluate(
      accountBWriterTab,
      `window.__accountIsolationCrossTabTest.renameOwnProject(${JSON.stringify(updatedAccountBProjectName)})`,
      true,
    );
    const refreshedAccountBList = await waitFor(
      accountBTab,
      projectDialogExpression,
      (state) => state?.open && state.text.includes(updatedAccountBProjectName),
      'the matching Account B tab to refresh its saved-project list',
    );
    if (!refreshedAccountBList.projectIds.includes(accountBTest.project.id)) {
      throw new Error('The Account B storage notification removed or replaced its own project.');
    }

    await new Promise((resolve) => setTimeout(resolve, 350));
    const accountANotifications = await evaluate(
      accountATab,
      'window.__accountIsolationCrossTabTest.getNotificationCount()',
    );
    const accountBNotifications = await evaluate(
      accountBTab,
      'window.__accountIsolationCrossTabTest.getNotificationCount()',
    );
    const accountAAfterUpdate = await evaluate(accountATab, projectDialogExpression);
    if (accountANotifications !== 0) {
      throw new Error(`Account A received ${accountANotifications} storage-change notification(s) from Account B.`);
    }
    if (accountBNotifications < 1) {
      throw new Error('The matching Account B tab did not receive its storage-change notification.');
    }
    const accountAAfterUpdateStorage = await assertOwnStorage(accountATab, accountATest, 'Account A');
    if (accountAAfterUpdate.text.includes(updatedAccountBProjectName)
      || accountAAfterUpdate.text.includes(accountATest.foreignProject.projectName)
      || accountAAfterUpdate.text.includes(accountATest.foreignProject.address)
      || accountAAfterUpdate.projectIds?.join(',') !== accountATest.project.id
      || accountAAfterUpdateStorage.projectName !== accountAInitialStorage.projectName
      || accountAAfterUpdateStorage.sourceBytesBase64 !== accountAInitialStorage.sourceBytesBase64
      || accountAAfterUpdateStorage.conceptBytesBase64 !== accountAInitialStorage.conceptBytesBase64) {
      throw new Error('Account B’s storage change refreshed or exposed project data in Account A’s tab.');
    }

    await Promise.all([
      evaluate(accountATab, 'window.__accountIsolationCrossTabTest.resetNotifications()'),
      evaluate(accountBTab, 'window.__accountIsolationCrossTabTest.resetNotifications()'),
    ]);
    await evaluate(
      accountBWriterTab,
      'window.__accountIsolationCrossTabTest.deleteOwnProject()',
      true,
    );
    const emptiedAccountBStorage = await waitFor(
      accountBTab,
      'window.__accountIsolationCrossTabTest.readOwnStorage()',
      (state) => state?.projectId === undefined
        && state?.sourceBytesBase64 === undefined
        && state?.conceptBytesBase64 === undefined,
      'Account B’s matching project and photos to disappear',
    );
    const [accountAAfterDeleteStorage, accountBAfterDeleteStorage, notificationsAfterDelete] = await Promise.all([
      assertOwnStorage(accountATab, accountATest, 'Account A'),
      evaluate(accountBTab, 'window.__accountIsolationCrossTabTest.readOwnStorage()', true),
      evaluate(accountATab, 'window.__accountIsolationCrossTabTest.getNotificationCount()'),
    ]);
    const accountAListAfterDelete = await evaluate(accountATab, projectDialogExpression);
    const accountBAfterDeleteNotifications = await evaluate(
      accountBTab,
      'window.__accountIsolationCrossTabTest.getNotificationCount()',
    );
    const accountBUiAfterDelete = await evaluate(accountBTab, `(() => ({
      text: document.body.textContent,
      projectRowCount: document.querySelectorAll('li[data-testid^="project-row-"]').length,
    }))()`);
    if (emptiedAccountBStorage.projectId !== undefined
      || accountBAfterDeleteStorage.projectId !== undefined
      || accountBAfterDeleteStorage.sourceBytesBase64 !== undefined
      || accountBAfterDeleteStorage.conceptBytesBase64 !== undefined
      || accountBUiAfterDelete.projectRowCount !== 0
      || !accountBUiAfterDelete.text.includes('in een ander tabblad verwijderd')
      || accountBUiAfterDelete.text.includes(accountBTest.project.address)) {
      throw new Error(`Deleting Account B’s project did not remove its own matching project and photo records: ${JSON.stringify({
        emptiedAccountBStorage,
        accountBAfterDeleteStorage,
        accountBUiAfterDelete: {
          projectRowCount: accountBUiAfterDelete.projectRowCount,
          text: accountBUiAfterDelete.text.slice(-500),
        },
      })}.`);
    }
    if (notificationsAfterDelete !== 0 || accountBAfterDeleteNotifications < 1) {
      throw new Error('Deleting Account B’s project notified the wrong account tabs.');
    }
    if (accountAAfterDeleteStorage.projectId !== accountATest.project.id
      || accountAAfterDeleteStorage.projectName !== accountAInitialStorage.projectName
      || accountAAfterDeleteStorage.originalKey !== accountATest.project.originalKey
      || accountAAfterDeleteStorage.conceptKey !== accountATest.project.resultKeys.stage
      || accountAAfterDeleteStorage.sourceBytesBase64 !== accountAInitialStorage.sourceBytesBase64
      || accountAAfterDeleteStorage.conceptBytesBase64 !== accountAInitialStorage.conceptBytesBase64
      || !accountAListAfterDelete.open
      || accountAListAfterDelete.projectIds?.join(',') !== accountATest.project.id
      || !accountAListAfterDelete.text.includes(accountATest.project.projectName)
      || accountAListAfterDelete.text.includes(accountATest.foreignProject.address)) {
      throw new Error('Deleting Account B’s matching identifiers changed Account A’s project or photo records.');
    }

    return 'Passed: separate Account A and B tabs used identical project and photo identifiers but displayed only their own project details and photo bytes; each account’s project and portfolio exports contained only its own fields and exact photo bytes without changing either account’s saved data; updating then deleting Account B’s project left Account A’s matching project and images unchanged.';
  } finally {
    for (const { devTools } of targets) devTools.close();
    await Promise.all(targets.map(({ targetId }) =>
      browserDevTools.send('Target.closeTarget', { targetId }).catch(() => undefined)));
    browserDevTools.close();
  }
}

async function isExecutable(filePath) {
  if (!filePath) return false;
  try {
    await access(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function findExecutableOnPath(command) {
  const pathEnv = process.env.PATH ?? '';
  for (const directory of pathEnv.split(path.delimiter)) {
    if (!directory) continue;
    const candidate = path.join(directory, command);
    if (await isExecutable(candidate)) return candidate;
  }
  return null;
}

async function tryLoadPlaywright() {
  for (const moduleName of ['playwright', 'playwright-core']) {
    try {
      const mod = await import(moduleName);
      return mod.default ?? mod;
    } catch {
      // Optional dependency; continue checking other drivers.
    }
  }
  return null;
}

function normalizeEngineName(value) {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'webkit' || normalized === 'safari') return 'safari';
  if (normalized === 'firefox' || normalized === 'gecko') return 'firefox';
  if (normalized === 'chromium' || normalized === 'chrome') return 'chromium';
  throw new Error(`Unsupported browser engine in PROPERTY_RESTORE_ENGINES: ${value}`);
}

function parseRestoreEngineList(value, fallback) {
  const raw = value?.trim();
  if (!raw) return fallback;
  return [...new Set(raw.split(',').map((item) => item.trim()).filter(Boolean).map(normalizeEngineName))];
}

async function detectFirefoxEngine() {
  const playwright = await tryLoadPlaywright();
  const explicitFirefox = process.env.FIREFOX_PATH || process.env.FIREFOX_BIN || '';
  if (playwright?.firefox) {
    const candidate = explicitFirefox || playwright.firefox.executablePath();
    if (await isExecutable(candidate)) {
      return { kind: 'playwright', browserType: playwright.firefox, executablePath: candidate };
    }
  }

  const geckodriverPath = process.env.GECKODRIVER_PATH || await findExecutableOnPath('geckodriver');
  if (geckodriverPath && await isExecutable(geckodriverPath)) {
    const firefoxCandidates = [
      explicitFirefox,
      await findExecutableOnPath('firefox'),
      process.platform === 'darwin' ? '/Applications/Firefox.app/Contents/MacOS/firefox' : '',
    ].filter(Boolean);
    for (const firefoxBinary of firefoxCandidates) {
      if (await isExecutable(firefoxBinary)) {
        return { kind: 'geckodriver', driverPath: geckodriverPath, browserBinary: firefoxBinary };
      }
    }
  }
  return null;
}

async function detectSafariEngine() {
  if (process.platform === 'darwin') {
    const safaridriverCandidates = [
      process.env.SAFARIDRIVER_PATH || '',
      '/usr/bin/safaridriver',
      await findExecutableOnPath('safaridriver') || '',
    ].filter(Boolean);
    for (const driverPath of safaridriverCandidates) {
      if (await isExecutable(driverPath)) {
        return { kind: 'safaridriver', driverPath };
      }
    }
  }

  const playwright = await tryLoadPlaywright();
  const explicitWebKit = process.env.WEBKIT_PATH || '';
  if (playwright?.webkit) {
    const candidate = explicitWebKit || playwright.webkit.executablePath();
    if (await isExecutable(candidate)) {
      return { kind: 'playwright', browserType: playwright.webkit, executablePath: candidate };
    }
  }

  // Allow explicitly configured Linux WebKitGTK WebDriver environments when a working display/EGL is present.
  const explicitWebKitDriver = process.env.WEBKIT_WEBDRIVER_PATH || '';
  if (explicitWebKitDriver && await isExecutable(explicitWebKitDriver)) {
    const miniBrowserPath = process.env.WEBKIT_MINIBROWSER_PATH || '';
    return {
      kind: 'webkitgtk',
      driverPath: explicitWebKitDriver,
      browserBinary: (miniBrowserPath && await isExecutable(miniBrowserPath)) ? miniBrowserPath : null,
    };
  }
  return null;
}

async function runPlaywrightBrowserTest({ browserType, executablePath, url, engineLabel, timeoutMs = 60_000 }) {
  const launchedBrowser = await browserType.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });
  const exceptions = [];
  try {
    const context = await launchedBrowser.newContext();
    const page = await context.newPage();
    page.on('pageerror', (error) => {
      exceptions.push(error instanceof Error ? error.stack ?? error.message : String(error));
    });
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
    const deadline = Date.now() + timeoutMs;
    let lastState = null;
    while (Date.now() < deadline) {
      const state = await page.evaluate(() => {
        const element = document.querySelector('#test-result');
        return element ? { status: element.dataset.status, text: element.textContent } : null;
      });
      lastState = state;
      if (state?.status === 'passed') return state.text;
      if (state?.status === 'failed') {
        throw new Error(`${engineLabel} portfolio restore test failed:\n${state.text}`);
      }
      if (exceptions.length) {
        throw new Error(`${engineLabel} uncaught browser exception:\n${exceptions.join('\n')}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(`${engineLabel} portfolio restore test timed out. Last browser state: ${JSON.stringify(lastState)}`);
  } finally {
    await launchedBrowser.close();
  }
}

async function webDriverRequest(baseUrl, method, endpoint, body) {
  const response = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.value?.error) {
    const detail = payload?.value?.message || payload?.value?.error || `HTTP ${response.status}`;
    throw new Error(`WebDriver ${method} ${endpoint} failed: ${detail}`);
  }
  return payload.value;
}

async function waitForWebDriverStatus(baseUrl, driverProcess, engineLabel, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (driverProcess.exitCode !== null) {
      throw new Error(`${engineLabel} WebDriver exited before accepting connections (code ${driverProcess.exitCode}).`);
    }
    try {
      const response = await fetch(`${baseUrl}/status`);
      if (response.ok) return;
    } catch {
      // Wait for WebDriver to finish binding its port.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`${engineLabel} WebDriver did not become ready within ${timeoutMs}ms.`);
}

async function runWebDriverBrowserTest({ driverPath, driverArgs, capabilities, url, engineLabel, timeoutMs = 60_000 }) {
  const driverPort = await getFreePort();
  const baseUrl = `http://127.0.0.1:${driverPort}`;
  const args = driverArgs(driverPort);
  const driver = spawn(driverPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let driverOutput = '';
  driver.stdout?.setEncoding('utf8').on('data', (chunk) => { driverOutput += chunk; });
  driver.stderr?.setEncoding('utf8').on('data', (chunk) => { driverOutput += chunk; });
  let sessionId = null;

  try {
    await waitForWebDriverStatus(baseUrl, driver, engineLabel);
    const session = await webDriverRequest(baseUrl, 'POST', '/session', { capabilities });
    sessionId = session?.sessionId;
    if (!sessionId) {
      throw new Error(`${engineLabel} WebDriver did not return a session ID.`);
    }

    await webDriverRequest(baseUrl, 'POST', `/session/${sessionId}/url`, { url });
    const deadline = Date.now() + timeoutMs;
    let lastState = null;
    while (Date.now() < deadline) {
      if (driver.exitCode !== null) {
        throw new Error(`${engineLabel} WebDriver exited during the test (code ${driver.exitCode}).`);
      }
      const state = await webDriverRequest(baseUrl, 'POST', `/session/${sessionId}/execute/sync`, {
        script: `
          const element = document.querySelector('#test-result');
          return element ? { status: element.dataset.status, text: element.textContent } : null;
        `,
        args: [],
      });
      lastState = state;
      if (state?.status === 'passed') return state.text;
      if (state?.status === 'failed') {
        throw new Error(`${engineLabel} portfolio restore test failed:\n${state.text}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(`${engineLabel} portfolio restore test timed out. Last browser state: ${JSON.stringify(lastState)}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (driverOutput.trim()) {
      throw new Error(`${message}\n${engineLabel} WebDriver output:\n${driverOutput.trim()}`);
    }
    throw error;
  } finally {
    if (sessionId) {
      await fetch(`${baseUrl}/session/${sessionId}`, { method: 'DELETE' }).catch(() => undefined);
    }
    await stopProcess(driver);
  }
}

async function runPortfolioRestoreAcrossEngines({ storageUrl, debugPort, chromiumBrowser }) {
  const requestedEngines = parseRestoreEngineList(process.env.PROPERTY_RESTORE_ENGINES, ['chromium', 'firefox', 'safari']);
  const requireRaw = process.env.PROPERTY_RESTORE_REQUIRE_ENGINES?.trim().toLowerCase();
  const requiredEngines = new Set(
    requireRaw === 'all'
      ? requestedEngines
      : parseRestoreEngineList(process.env.PROPERTY_RESTORE_REQUIRE_ENGINES, ['chromium']),
  );

  const outputs = [];
  for (const engine of requestedEngines) {
    if (engine === 'chromium') {
      if (!chromiumBrowser) {
        throw new Error('Chromium was requested for portfolio restore checks but was not started.');
      }
      const url = `${storageUrl}?mode=portfolio-restore&expectedEngine=chromium`;
      const result = await runBrowserTest(debugPort, url, chromiumBrowser);
      outputs.push(result);
      continue;
    }

    if (engine === 'firefox') {
      const detected = await detectFirefoxEngine();
      if (!detected) {
        const reason = 'Skipped Firefox portfolio restore check: neither Playwright Firefox nor geckodriver+firefox is available in this environment.';
        if (requiredEngines.has('firefox')) throw new Error(reason.replace(/^Skipped/, 'Required'));
        outputs.push(reason);
        continue;
      }
      const url = `${storageUrl}?mode=portfolio-restore&expectedEngine=firefox`;
      const result = detected.kind === 'playwright'
        ? await runPlaywrightBrowserTest({
          browserType: detected.browserType,
          executablePath: detected.executablePath,
          url,
          engineLabel: 'Firefox',
        })
        : await runWebDriverBrowserTest({
          driverPath: detected.driverPath,
          driverArgs: (driverPort) => ['--port', String(driverPort)],
          capabilities: {
            alwaysMatch: {
              browserName: 'firefox',
              'moz:firefoxOptions': {
                binary: detected.browserBinary,
                args: ['-headless'],
              },
            },
          },
          url,
          engineLabel: 'Firefox',
        });
      outputs.push(result);
      continue;
    }

    if (engine === 'safari') {
      const detected = await detectSafariEngine();
      if (!detected) {
        const reason = 'Skipped Safari/WebKit portfolio restore check: neither macOS safaridriver nor Playwright WebKit is available in this environment.';
        if (requiredEngines.has('safari')) throw new Error(reason.replace(/^Skipped/, 'Required'));
        outputs.push(reason);
        continue;
      }
      const url = `${storageUrl}?mode=portfolio-restore&expectedEngine=webkit`;
      const result = detected.kind === 'playwright'
        ? await runPlaywrightBrowserTest({
          browserType: detected.browserType,
          executablePath: detected.executablePath,
          url,
          engineLabel: 'Safari/WebKit',
        })
        : detected.kind === 'safaridriver'
          ? await runWebDriverBrowserTest({
            driverPath: detected.driverPath,
            driverArgs: (driverPort) => ['-p', String(driverPort)],
            capabilities: { alwaysMatch: { browserName: 'safari' } },
            url,
            engineLabel: 'Safari',
          })
          : await runWebDriverBrowserTest({
            driverPath: detected.driverPath,
            driverArgs: (driverPort) => ['-p', String(driverPort)],
            capabilities: {
              alwaysMatch: {
                browserName: 'MiniBrowser',
                'webkitgtk:browserOptions': {
                  ...(detected.browserBinary ? { binary: detected.browserBinary } : {}),
                  args: ['--automation'],
                },
              },
            },
            url,
            engineLabel: 'WebKitGTK',
          });
      outputs.push(result);
    }
  }
  return outputs.join('\n');
}

async function runCrossTabProjectUpdateProtocol({
  evaluateTab1,
  evaluateTab2,
  engineLabel,
  disableBroadcastChannel,
  checkProcessAlive = () => {},
}) {
  const transportLabel = disableBroadcastChannel ? 'storage-event fallback' : 'native cross-tab notifications';
  const waitUntil = async (fn, description, timeoutMs = 20_000) => {
    const deadline = Date.now() + timeoutMs;
    let lastValue;
    while (Date.now() < deadline) {
      checkProcessAlive();
      lastValue = await fn();
      if (lastValue) return lastValue;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`${engineLabel} (${transportLabel}) timed out waiting for ${description}. Last state: ${JSON.stringify(lastValue)}`);
  };

  const tab1Initial = await waitUntil(async () => {
    const state = await evaluateTab1(`(() => {
      const el = document.querySelector('#test-result');
      const api = window.__crossTabProjectUpdateTest;
      return {
        status: el?.dataset.status ?? null,
        text: el?.textContent ?? '',
        projectId: api?.projectId ?? null,
        loadNonce: api?.loadNonce ?? null,
        broadcastChannelDisabled: api?.broadcastChannelDisabled ?? null,
      };
    })()`);
    if (state?.status === 'failed') {
      throw new Error(`${engineLabel} (${transportLabel}) Tab 1 failed during setup:\n${state.text}`);
    }
    return state?.status === 'ready' && state.projectId ? state : null;
  }, 'Tab 1 saved-project list to initialize');

  if (disableBroadcastChannel && !tab1Initial.broadcastChannelDisabled) {
    throw new Error(`${engineLabel} (${transportLabel}) did not disable BroadcastChannel in Tab 1.`);
  }

  await waitUntil(async () => {
    const ready = await evaluateTab2(`(() => ({
      ready: typeof window.__crossTabWriter?.openProjectList === 'function',
      broadcastChannelDisabled: window.__crossTabWriter?.broadcastChannelDisabled ?? null,
    }))()`);
    return ready?.ready ? ready : null;
  }, 'Tab 2 writer harness to load');

  await evaluateTab2('window.__crossTabWriter.openProjectList()', true);
  await waitUntil(async () => {
    const row = await evaluateTab2(`window.__crossTabWriter.readProjectRow(${JSON.stringify(tab1Initial.projectId)})`);
    return row
      && row.text.includes('Grachtenpand Oorspronkelijk')
      && row.text.includes('Herengracht 10')
      && row.photoHealth === 'Geen ontbrekende foto’s'
      ? row
      : null;
  }, 'Tab 2 saved-project list to display the initial project and healthy photo status');

  const updatedName = disableBroadcastChannel
    ? 'Grachtenpand Fallback Bijgewerkt'
    : 'Grachtenpand Cross-Tab Bijgewerkt';
  const updatedAddress = disableBroadcastChannel
    ? 'Prinsengracht 88'
    : 'Keizersgracht 42';

  await evaluateTab2(
    `window.__crossTabWriter.editProjectDetails(${JSON.stringify({
      id: tab1Initial.projectId,
      projectName: updatedName,
      address: updatedAddress,
    })})`,
    true,
  );

  await waitUntil(async () => {
    const row = await evaluateTab1('window.__crossTabProjectUpdateTest.readProjectRow()');
    return row
      && row.text.includes(updatedName)
      && row.text.includes(updatedAddress)
      ? row
      : null;
  }, 'Tab 1 open saved-project list to update name and address without reload');

  const nonceAfter = await evaluateTab1('window.__crossTabProjectUpdateTest.loadNonce');
  if (nonceAfter !== tab1Initial.loadNonce) {
    throw new Error(`${engineLabel} (${transportLabel}) reloaded Tab 1 during the cross-tab update.`);
  }

  const writerRowAfter = await evaluateTab2(`window.__crossTabWriter.readProjectRow(${JSON.stringify(tab1Initial.projectId)})`);
  const summary = await evaluateTab1(
    `window.__crossTabProjectUpdateTest.verifyUpdatedProject(${JSON.stringify({
      expectedName: updatedName,
      expectedAddress: updatedAddress,
      expectedWriterPhotoHealth: writerRowAfter?.photoHealth ?? '',
    })})`,
    true,
  );
  return summary;
}

async function runChromiumCrossTabProjectUpdate({ debugPort, browser, tab1Url, tab2Url, disableBroadcastChannel }) {
  await getPageTarget(debugPort, browser);
  const versionResponse = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
  if (!versionResponse.ok) throw new Error('Could not connect to the Chromium browser debugging endpoint.');
  const { webSocketDebuggerUrl } = await versionResponse.json();
  const browserDevTools = await connectDevTools(webSocketDebuggerUrl);
  const pages = [];

  const evaluateOn = async (devTools, expression, awaitPromise = false) => {
    const response = await devTools.send('Runtime.evaluate', {
      expression,
      awaitPromise,
      returnByValue: true,
    });
    if (response.exceptionDetails) {
      throw new Error(response.result?.exceptionDetails?.exception?.description ?? response.exceptionDetails.text);
    }
    return response.result?.value;
  };

  try {
    const tab1 = await openBrowserPage(debugPort, browser, browserDevTools, tab1Url);
    pages.push(tab1);
    const tab2 = await openBrowserPage(debugPort, browser, browserDevTools, tab2Url);
    pages.push(tab2);

    return await runCrossTabProjectUpdateProtocol({
      evaluateTab1: (expr, awaitPromise = false) => evaluateOn(tab1.devTools, expr, awaitPromise),
      evaluateTab2: (expr, awaitPromise = false) => evaluateOn(tab2.devTools, expr, awaitPromise),
      engineLabel: 'Chromium',
      disableBroadcastChannel,
      checkProcessAlive: () => {
        if (browser.exitCode !== null) {
          throw new Error(`Chromium exited unexpectedly during cross-tab project update test (code ${browser.exitCode}).`);
        }
      },
    });
  } finally {
    for (const page of pages) {
      page.devTools.close();
      await browserDevTools.send('Target.closeTarget', { targetId: page.targetId }).catch(() => undefined);
    }
    browserDevTools.close();
  }
}

async function runPlaywrightCrossTabProjectUpdate({
  browserType,
  executablePath,
  tab1Url,
  tab2Url,
  engineLabel,
  disableBroadcastChannel,
  timeoutMs = 60_000,
}) {
  const launchedBrowser = await browserType.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });
  const exceptions = [];
  try {
    const context = await launchedBrowser.newContext();
    const page1 = await context.newPage();
    page1.on('pageerror', (error) => {
      exceptions.push(`Tab 1: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    });
    await page1.goto(tab1Url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });

    const page2 = await context.newPage();
    page2.on('pageerror', (error) => {
      exceptions.push(`Tab 2: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    });
    await page2.goto(tab2Url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });

    const evalPage = async (page, expression, awaitPromise = false) => {
      if (exceptions.length) {
        throw new Error(`${engineLabel} uncaught browser exception:\n${exceptions.join('\n')}`);
      }
      return page.evaluate(
        ({ expr, isAsync }) => (isAsync ? Promise.resolve(eval(expr)) : eval(expr)),
        { expr: expression, isAsync: awaitPromise },
      );
    };

    return await runCrossTabProjectUpdateProtocol({
      evaluateTab1: (expr, awaitPromise = false) => evalPage(page1, expr, awaitPromise),
      evaluateTab2: (expr, awaitPromise = false) => evalPage(page2, expr, awaitPromise),
      engineLabel,
      disableBroadcastChannel,
      checkProcessAlive: () => {
        if (exceptions.length) {
          throw new Error(`${engineLabel} uncaught browser exception:\n${exceptions.join('\n')}`);
        }
      },
    });
  } finally {
    await launchedBrowser.close();
  }
}

async function runWebDriverCrossTabProjectUpdate({
  driverPath,
  driverArgs,
  capabilities,
  tab1Url,
  tab2Url,
  engineLabel,
  disableBroadcastChannel,
}) {
  const driverPort = await getFreePort();
  const baseUrl = `http://127.0.0.1:${driverPort}`;
  const driver = spawn(driverPath, driverArgs(driverPort), { stdio: ['ignore', 'pipe', 'pipe'] });
  let driverOutput = '';
  driver.stdout?.setEncoding('utf8').on('data', (chunk) => { driverOutput += chunk; });
  driver.stderr?.setEncoding('utf8').on('data', (chunk) => { driverOutput += chunk; });
  let sessionId = null;

  try {
    await waitForWebDriverStatus(baseUrl, driver, engineLabel);
    const session = await webDriverRequest(baseUrl, 'POST', '/session', { capabilities });
    sessionId = session?.sessionId;
    if (!sessionId) throw new Error(`${engineLabel} WebDriver did not return a session ID.`);

    await webDriverRequest(baseUrl, 'POST', `/session/${sessionId}/url`, { url: tab1Url });
    const tab1Handle = await webDriverRequest(baseUrl, 'GET', `/session/${sessionId}/window`);
    const createdTab = await webDriverRequest(baseUrl, 'POST', `/session/${sessionId}/window/new`, { type: 'tab' });
    const tab2Handle = createdTab?.handle;
    if (!tab2Handle) throw new Error(`${engineLabel} WebDriver did not return a handle for the second tab.`);
    await webDriverRequest(baseUrl, 'POST', `/session/${sessionId}/window`, { handle: tab2Handle });
    await webDriverRequest(baseUrl, 'POST', `/session/${sessionId}/url`, { url: tab2Url });

    let activeHandle = tab2Handle;
    const evaluateInHandle = async (handle, expression, awaitPromise = false) => {
      if (activeHandle !== handle) {
        await webDriverRequest(baseUrl, 'POST', `/session/${sessionId}/window`, { handle });
        activeHandle = handle;
      }
      if (!awaitPromise) {
        return webDriverRequest(baseUrl, 'POST', `/session/${sessionId}/execute/sync`, {
          script: `return (${expression});`,
          args: [],
        });
      }
      const outcome = await webDriverRequest(baseUrl, 'POST', `/session/${sessionId}/execute/async`, {
        script: `
          const done = arguments[arguments.length - 1];
          Promise.resolve().then(() => (${expression}))
            .then((value) => done({ ok: true, value }))
            .catch((error) => done({ ok: false, error: error instanceof Error ? (error.stack || error.message) : String(error) }));
        `,
        args: [],
      });
      if (!outcome?.ok) {
        throw new Error(outcome?.error || `${engineLabel} async WebDriver evaluation failed.`);
      }
      return outcome.value;
    };

    return await runCrossTabProjectUpdateProtocol({
      evaluateTab1: (expr, awaitPromise = false) => evaluateInHandle(tab1Handle, expr, awaitPromise),
      evaluateTab2: (expr, awaitPromise = false) => evaluateInHandle(tab2Handle, expr, awaitPromise),
      engineLabel,
      disableBroadcastChannel,
      checkProcessAlive: () => {
        if (driver.exitCode !== null) {
          throw new Error(`${engineLabel} WebDriver exited during cross-tab project update test (code ${driver.exitCode}).`);
        }
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (driverOutput.trim()) {
      throw new Error(`${message}\n${engineLabel} WebDriver output:\n${driverOutput.trim()}`);
    }
    throw error;
  } finally {
    if (sessionId) {
      await fetch(`${baseUrl}/session/${sessionId}`, { method: 'DELETE' }).catch(() => undefined);
    }
    await stopProcess(driver);
  }
}

async function runCrossTabProjectUpdateAcrossEngines({ storageUrl, writerUrl, debugPort, chromiumBrowser }) {
  const requestedEngines = parseRestoreEngineList(
    process.env.PROPERTY_CROSS_TAB_ENGINES ?? process.env.PROPERTY_RESTORE_ENGINES,
    ['chromium', 'firefox', 'safari'],
  );
  const requireRaw = (process.env.PROPERTY_CROSS_TAB_REQUIRE_ENGINES ?? process.env.PROPERTY_RESTORE_REQUIRE_ENGINES)?.trim().toLowerCase();
  const requiredEngines = new Set(
    requireRaw === 'all'
      ? requestedEngines
      : parseRestoreEngineList(
        process.env.PROPERTY_CROSS_TAB_REQUIRE_ENGINES ?? process.env.PROPERTY_RESTORE_REQUIRE_ENGINES,
        ['chromium'],
      ),
  );

  const outputs = [];
  for (const engine of requestedEngines) {
    if (engine === 'chromium') {
      if (!chromiumBrowser) {
        throw new Error('Chromium was requested for cross-tab project update checks but was not started.');
      }
      for (const disableBroadcastChannel of [false, true]) {
        const suffix = disableBroadcastChannel ? '&disableBroadcastChannel=1' : '';
        const writerSuffix = disableBroadcastChannel ? '?disableBroadcastChannel=1' : '';
        outputs.push(await runChromiumCrossTabProjectUpdate({
          debugPort,
          browser: chromiumBrowser,
          tab1Url: `${storageUrl}?mode=cross-tab-project-update&expectedEngine=chromium${suffix}`,
          tab2Url: `${writerUrl}${writerSuffix}`,
          disableBroadcastChannel,
        }));
      }
      continue;
    }

    if (engine === 'firefox') {
      const detected = await detectFirefoxEngine();
      if (!detected) {
        const reason = 'Skipped Firefox cross-tab project update check: neither Playwright Firefox nor geckodriver+firefox is available in this environment.';
        if (requiredEngines.has('firefox')) throw new Error(reason.replace(/^Skipped/, 'Required'));
        outputs.push(reason);
        continue;
      }
      for (const disableBroadcastChannel of [false, true]) {
        const suffix = disableBroadcastChannel ? '&disableBroadcastChannel=1' : '';
        const writerSuffix = disableBroadcastChannel ? '?disableBroadcastChannel=1' : '';
        const tab1Url = `${storageUrl}?mode=cross-tab-project-update&expectedEngine=firefox${suffix}`;
        const tab2Url = `${writerUrl}${writerSuffix}`;
        outputs.push(detected.kind === 'playwright'
          ? await runPlaywrightCrossTabProjectUpdate({
            browserType: detected.browserType,
            executablePath: detected.executablePath,
            tab1Url,
            tab2Url,
            engineLabel: 'Firefox',
            disableBroadcastChannel,
          })
          : await runWebDriverCrossTabProjectUpdate({
            driverPath: detected.driverPath,
            driverArgs: (driverPort) => ['--port', String(driverPort)],
            capabilities: {
              alwaysMatch: {
                browserName: 'firefox',
                'moz:firefoxOptions': {
                  binary: detected.browserBinary,
                  args: ['-headless'],
                },
              },
            },
            tab1Url,
            tab2Url,
            engineLabel: 'Firefox',
            disableBroadcastChannel,
          }));
      }
      continue;
    }

    if (engine === 'safari') {
      const detected = await detectSafariEngine();
      if (!detected) {
        const reason = 'Skipped Safari/WebKit cross-tab project update check: neither macOS safaridriver nor Playwright WebKit is available in this environment.';
        if (requiredEngines.has('safari')) throw new Error(reason.replace(/^Skipped/, 'Required'));
        outputs.push(reason);
        continue;
      }
      for (const disableBroadcastChannel of [false, true]) {
        const suffix = disableBroadcastChannel ? '&disableBroadcastChannel=1' : '';
        const writerSuffix = disableBroadcastChannel ? '?disableBroadcastChannel=1' : '';
        const tab1Url = `${storageUrl}?mode=cross-tab-project-update&expectedEngine=webkit${suffix}`;
        const tab2Url = `${writerUrl}${writerSuffix}`;
        outputs.push(detected.kind === 'playwright'
          ? await runPlaywrightCrossTabProjectUpdate({
            browserType: detected.browserType,
            executablePath: detected.executablePath,
            tab1Url,
            tab2Url,
            engineLabel: 'Safari/WebKit',
            disableBroadcastChannel,
          })
          : detected.kind === 'safaridriver'
            ? await runWebDriverCrossTabProjectUpdate({
              driverPath: detected.driverPath,
              driverArgs: (driverPort) => ['-p', String(driverPort)],
              capabilities: { alwaysMatch: { browserName: 'safari' } },
              tab1Url,
              tab2Url,
              engineLabel: 'Safari',
              disableBroadcastChannel,
            })
            : await runWebDriverCrossTabProjectUpdate({
              driverPath: detected.driverPath,
              driverArgs: (driverPort) => ['-p', String(driverPort)],
              capabilities: {
                alwaysMatch: {
                  browserName: 'MiniBrowser',
                  'webkitgtk:browserOptions': {
                    ...(detected.browserBinary ? { binary: detected.browserBinary } : {}),
                    args: ['--automation'],
                  },
                },
              },
              tab1Url,
              tab2Url,
              engineLabel: 'WebKitGTK',
              disableBroadcastChannel,
            }));
      }
    }
  }
  return outputs.join('\n');
}

const chromiumPath = process.env.CHROMIUM_PATH || process.env.CHROME_BIN || '/repl/tools/bin/chromium';
const port = await getFreePort();
const debugPort = await getFreePort();
const storageUrl = `http://127.0.0.1:${port}/tests/property-transformer-storage.html`;
const crossTabWriterUrl = `http://127.0.0.1:${port}/tests/property-transformer-cross-tab-writer.html`;
const accountIsolationUrl = `http://127.0.0.1:${port}/tests/property-transformer-account-isolation.html`;
const accountIsolationCrossTabUrl = `http://127.0.0.1:${port}/tests/property-transformer-account-isolation.html`;
const recoveryUrl = `http://127.0.0.1:${port}/tests/property-transformer-recovery.html`;
const duplicateImportUrl = `http://127.0.0.1:${port}/tests/property-transformer-duplicate-import.html`;
const searchUrl = `http://127.0.0.1:${port}/tests/property-transformer-search.html`;
const sortSyncUrl = `http://127.0.0.1:${port}/tests/property-transformer-sort-sync.html`;
const userDataDir = await mkdtemp(path.join(tmpdir(), 'realestatex-property-storage-'));
const recoveryImagePath = path.join(userDataDir, 'replacement-source.png');
const recoveryJpegImagePath = path.join(userDataDir, 'replacement-source.jpeg');
const unreadableImagePath = path.join(userDataDir, 'unreadable-source.png');
const unsupportedImagePath = path.join(userDataDir, 'unsupported-source.gif');
await writeFile(
  recoveryImagePath,
  makeTestPng(),
);
await writeFile(recoveryJpegImagePath, makeOrientationTaggedTestJpeg());
await writeFile(unreadableImagePath, Buffer.from('This is not a readable PNG image.'));
await writeFile(unsupportedImagePath, Buffer.from('R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=', 'base64'));
const server = spawn('pnpm', ['exec', 'vite', '--config', 'tests/vite.authenticated.config.ts', '--host', '127.0.0.1'], {
  cwd: packageDir,
  env: { ...process.env, PORT: String(port), BASE_PATH: '/' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOutput = '';
server.stdout.setEncoding('utf8').on('data', (chunk) => { serverOutput += chunk; });
server.stderr.setEncoding('utf8').on('data', (chunk) => { serverOutput += chunk; });
let browser;

try {
  await waitForServer(server, storageUrl);
  const requestedRestoreEngines = parseRestoreEngineList(process.env.PROPERTY_RESTORE_ENGINES, ['chromium', 'firefox', 'safari']);
  const requestedCrossTabEngines = parseRestoreEngineList(
    process.env.PROPERTY_CROSS_TAB_ENGINES ?? process.env.PROPERTY_RESTORE_ENGINES,
    ['chromium', 'firefox', 'safari'],
  );
  const needsChromium = (process.env.PROPERTY_PORTFOLIO_RESTORE_ONLY !== '1' && process.env.PROPERTY_CROSS_TAB_UPDATE_ONLY !== '1')
    || (process.env.PROPERTY_PORTFOLIO_RESTORE_ONLY === '1' && requestedRestoreEngines.includes('chromium'))
    || (process.env.PROPERTY_CROSS_TAB_UPDATE_ONLY === '1' && requestedCrossTabEngines.includes('chromium'));
  if (needsChromium) {
    browser = spawn(chromiumPath, [
      '--headless',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-extensions',
      '--disable-popup-blocking',
      '--remote-allow-origins=*',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ], { stdio: 'ignore' });
  }
  const timeout = browser ? setTimeout(() => browser.kill('SIGKILL'), 180_000) : null;
  try {
    if (process.env.PROPERTY_PORTFOLIO_RESTORE_ONLY === '1') {
      const restoreResult = await runPortfolioRestoreAcrossEngines({
        storageUrl,
        debugPort,
        chromiumBrowser: browser,
      });
      console.log(restoreResult);
    } else if (process.env.PROPERTY_CROSS_TAB_UPDATE_ONLY === '1') {
      const crossTabUpdateResult = await runCrossTabProjectUpdateAcrossEngines({
        storageUrl,
        writerUrl: crossTabWriterUrl,
        debugPort,
        chromiumBrowser: browser,
      });
      console.log(crossTabUpdateResult);
    } else if (process.env.PROPERTY_DUPLICATE_IMPORT_ONLY === '1') {
      const duplicateImportResult = await runBrowserTest(debugPort, duplicateImportUrl, browser);
      console.log(duplicateImportResult);
    } else if (process.env.PROPERTY_RECOVERY_ONLY === '1') {
      const recoveryResult = await runAuthenticatedRecoveryTest(debugPort, recoveryUrl, recoveryImagePath, recoveryJpegImagePath, unreadableImagePath, unsupportedImagePath, browser);
      const exifResult = await runExifOrientationRecoveryTest(debugPort, recoveryUrl, userDataDir, browser);
      console.log(`${recoveryResult}\n${exifResult}`);
    } else if (process.env.PROPERTY_ACCOUNT_ISOLATION_ONLY === '1') {
      const accountIsolationResult = await runBrowserTest(debugPort, accountIsolationUrl, browser);
      const crossTabResult = await runAccountIsolationCrossTabTest(debugPort, accountIsolationCrossTabUrl, browser);
      console.log(`${accountIsolationResult}\n${crossTabResult}`);
    } else if (process.env.PROPERTY_SORT_SYNC_ONLY === '1') {
      const sortSyncResult = await runSortOrderCrossTabTest(debugPort, sortSyncUrl, browser);
      console.log(sortSyncResult);
    } else {
      const storageResult = await runBrowserTest(debugPort, storageUrl, browser);
      const restoreEnginesResult = await runPortfolioRestoreAcrossEngines({
        storageUrl,
        debugPort,
        chromiumBrowser: browser,
      });
      const crossTabUpdateEnginesResult = await runCrossTabProjectUpdateAcrossEngines({
        storageUrl,
        writerUrl: crossTabWriterUrl,
        debugPort,
        chromiumBrowser: browser,
      });
      if (process.env.PROPERTY_STORAGE_ONLY === '1') {
        console.log(`${storageResult}\n${restoreEnginesResult}\n${crossTabUpdateEnginesResult}`);
      } else {
        const accountIsolationResult = await runBrowserTest(debugPort, accountIsolationUrl, browser);
        const crossTabAccountIsolationResult = await runAccountIsolationCrossTabTest(debugPort, accountIsolationCrossTabUrl, browser);
        const recoveryResult = await runAuthenticatedRecoveryTest(debugPort, recoveryUrl, recoveryImagePath, recoveryJpegImagePath, unreadableImagePath, unsupportedImagePath, browser);
        const exifOrientationResult = await runExifOrientationRecoveryTest(debugPort, recoveryUrl, userDataDir, browser);
        const duplicateImportResult = await runBrowserTest(debugPort, duplicateImportUrl, browser);
        const searchResult = await runBrowserTest(debugPort, searchUrl, browser);
        const sortSyncResult = await runSortOrderCrossTabTest(debugPort, sortSyncUrl, browser);
        console.log(`${storageResult}\n${restoreEnginesResult}\n${crossTabUpdateEnginesResult}\n${accountIsolationResult}\n${crossTabAccountIsolationResult}\n${recoveryResult}\n${exifOrientationResult}\n${duplicateImportResult}\n${searchResult}\n${sortSyncResult}`);
      }
    }
  } finally {
    if (timeout) clearTimeout(timeout);
    if (browser) await stopProcess(browser);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  if (serverOutput) console.error(`Vite output:\n${serverOutput}`);
  process.exitCode = 1;
} finally {
  await stopProcess(server);
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
}
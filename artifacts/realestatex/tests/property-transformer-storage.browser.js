import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Router } from 'wouter';
import { createPropertyProjectStorage, PropertyProjectConflictError } from '../src/lib/property-transformer-db.ts';
import { PROPERTY_STORAGE_TEST_ACCOUNT_ID } from './property-storage-test-account.ts';
import { ProjectManager, PropertyTransformer } from '../src/pages/property-transformer.tsx';

const {
  deletePropertyProject,
  deletePropertyImage,
  exportPropertyPortfolio,
  exportPropertyProject,
  findMatchingSavedPropertyProject,
  importPropertyPortfolio,
  previewPropertyPortfolio,
  importPropertyProject,
  loadPropertyImage,
  loadPropertyProject,
  loadPropertyProjectImages,
  loadPropertyProjects,
  loadPropertyProjectsWithPhotoHealth,
  replacePropertySourceImage,
  savePropertyImage,
  savePropertyConceptAlternative,
  savePropertyConceptImage,
  savePropertyProject,
  savePropertyProjectWithImage,
  updatePropertyProject,
  subscribePropertyStorageChanges,
} = createPropertyProjectStorage(PROPERTY_STORAGE_TEST_ACCOUNT_ID);
const result = document.querySelector('#test-result');
const phaseKey = 'property-storage-browser-test-phase';
result.textContent = 'Test module loaded; preparing IndexedDB…';
const imagePayloads = {
  'alpha-original': { text: 'alpha source photo', type: 'image/png', label: 'Originele foto' },
  'alpha-stage': { text: 'alpha generated concept', type: 'image/jpeg', label: 'Virtual stage' },
  'beta-original': { text: 'beta source photo', type: 'image/png', label: 'Originele foto' },
  'beta-dusk': { text: 'beta generated concept', type: 'image/jpeg', label: 'Day to dusk' },
  'recovery-original': { text: 'replacement source photo', type: 'image/png', label: 'Originele foto' },
  'recovery-stage': { text: 'saved concept whose image is missing', type: 'image/jpeg', label: 'Virtual stage' },
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function setTextareaValue(element, value) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  setter.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

function makeProject({
  id,
  name,
  originalKey,
  resultAction,
  resultKey,
  style,
  splitRatio,
  flipHorizontal,
  purchasePrice,
  renovationCost,
  acquisitionCost,
  estimatedValue,
  monthlyRent,
  unitFlip,
  checklist,
}) {
  return {
    id,
    address: `${id} street 12`,
    municipality: 'Amsterdam',
    projectName: name,
    notes: `Notes for ${name}`,
    selectedStyle: style,
    originalKey,
    resultKeys: { [resultAction]: resultKey },
    selectedResult: resultAction,
    purchasePrice,
    renovationCost,
    acquisitionCost,
    estimatedValue,
    monthlyRent,
    splitRatio,
    flipHorizontal,
    roiFields: { purchasePrice, renovationCost, acquisitionCost, estimatedValue, monthlyRent },
    units: [
      { id: `${id}-unit-a`, label: 'Unit A', area: 47.5, value: 238000, flipped: unitFlip },
      { id: `${id}-unit-b`, label: 'Unit B', area: 36, value: 191500, flipped: !unitFlip },
    ],
    checklist: checklist.map(([itemId, label, done]) => ({ id: itemId, label, done })),
    updatedAt: id === 'project-alpha' ? '2026-01-02T03:04:05.000Z' : '2026-02-03T04:05:06.000Z',
  };
}

const expectedProjects = {
  alpha: makeProject({
    id: 'project-alpha',
    name: 'Canal House',
    originalKey: 'alpha-original',
    resultAction: 'stage',
    resultKey: 'alpha-stage',
    style: 'modern',
    splitRatio: 37,
    flipHorizontal: true,
    purchasePrice: 412500,
    renovationCost: 37600,
    acquisitionCost: 12350,
    estimatedValue: 529000,
    monthlyRent: 2475,
    unitFlip: true,
    checklist: [
      ['alpha-survey', 'Check the survey', true],
      ['alpha-contract', 'Review contractor quote', false],
      ['alpha-photo', 'Book photography', true],
    ],
  }),
  beta: makeProject({
    id: 'project-beta',
    name: 'Garden Apartment',
    originalKey: 'beta-original',
    resultAction: 'dusk',
    resultKey: 'beta-dusk',
    style: 'industrial',
    splitRatio: 68,
    flipHorizontal: false,
    purchasePrice: 298000,
    renovationCost: 51400,
    acquisitionCost: 8900,
    estimatedValue: 422000,
    monthlyRent: 2090,
    unitFlip: false,
    checklist: [
      ['beta-permit', 'Confirm permit status', false],
      ['beta-budget', 'Approve renovation budget', true],
    ],
  }),
};

async function saveImage(key) {
  const image = imagePayloads[key];
  await savePropertyImage({
    key,
    blob: new Blob([image.text], { type: image.type }),
    label: image.label,
    mimeType: image.type,
    isConcept: key.endsWith('-stage') || key.endsWith('-dusk'),
    disclaimer: key.endsWith('-original') ? 'Source photo stored locally.' : 'AI concept, not a factual representation.',
    createdAt: '2026-03-04T05:06:07.000Z',
  });
}

async function removeImageForTest(key) {
  const databaseName = `realestatex-property-transformer:account:${encodeURIComponent(PROPERTY_STORAGE_TEST_ACCOUNT_ID)}`;
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 2);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction('images', 'readwrite');
      transaction.objectStore('images').delete(key);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
  const channel = new BroadcastChannel(`realestatex-property-storage-changes:account:${encodeURIComponent(PROPERTY_STORAGE_TEST_ACCOUNT_ID)}`);
  channel.postMessage({ type: 'changed' });
  channel.close();
}

async function assertProjectAndPhotos(name) {
  const expected = expectedProjects[name];
  const actual = await loadPropertyProject(expected.id);
  assert(actual, `${expected.projectName} was not found after reload.`);
  assert(JSON.stringify(actual) === JSON.stringify(expected), `${expected.projectName} settings changed after reload.`);

  for (const key of [expected.originalKey, ...Object.values(expected.resultKeys)]) {
    const stored = await loadPropertyImage(key);
    const payload = imagePayloads[key];
    assert(stored, `Image ${key} was not found after reload.`);
    assert(stored.blob instanceof Blob, `Image ${key} was not restored as a Blob.`);
    assert(stored.blob.type === payload.type, `Image ${key} MIME type changed.`);
    assert((await stored.blob.text()) === payload.text, `Image ${key} content changed.`);
    assert(stored.label === payload.label, `Image ${key} label changed.`);
    assert(stored.isConcept === !key.endsWith('-original'), `Image ${key} concept selection changed.`);
    assert(Boolean(stored.disclaimer), `Image ${key} disclaimer was lost.`);
  }
}

async function assertProjectList(expectedIds) {
  const projects = await loadPropertyProjects();
  const actualIds = projects.map((project) => project.id).sort();
  assert(JSON.stringify(actualIds) === JSON.stringify([...expectedIds].sort()), `Expected project list ${expectedIds.join(', ')}, received ${actualIds.join(', ')}.`);
}

async function assertFailedProjectDeletePreservesData(project) {
  const referencedImageKeys = [project.originalKey, ...Object.values(project.resultKeys)].filter(Boolean);
  const failingImageKey = referencedImageKeys.at(-1);
  const imageStorePrototype = IDBObjectStore.prototype;
  const originalDelete = imageStorePrototype.delete;
  let failureInjected = false;
  let deletionError = '';

  imageStorePrototype.delete = function (key) {
    const request = originalDelete.call(this, key);
    if (this.name === 'images' && key === failingImageKey) {
      failureInjected = true;
      this.transaction.abort();
    }
    return request;
  };
  try {
    await deletePropertyProject(project);
  } catch (error) {
    deletionError = error instanceof Error ? error.message : String(error);
  } finally {
    imageStorePrototype.delete = originalDelete;
  }

  assert(failureInjected, 'The project deletion did not reach the forced IndexedDB transaction abort.');
  assert(deletionError, 'The aborted project deletion did not report an error.');
  const projectName = Object.values(expectedProjects).find((expected) => expected.id === project.id)?.projectName;
  const expectedKey = Object.keys(expectedProjects).find((name) => expectedProjects[name].projectName === projectName);
  assert(expectedKey, `No expected project fixture was found for ${project.id}.`);
  await assertProjectAndPhotos(expectedKey);
  await assertProjectList(Object.values(expectedProjects).map((expected) => expected.id));
}

async function portfolioStorageSnapshot() {
  const name = `realestatex-property-transformer:account:${encodeURIComponent(PROPERTY_STORAGE_TEST_ACCOUNT_ID)}`;
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 2);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  let snapshot;
  try {
    snapshot = await new Promise((resolve, reject) => {
      const transaction = db.transaction(['projects', 'images'], 'readonly');
      const projects = transaction.objectStore('projects').getAll();
      const images = transaction.objectStore('images').getAll();
      transaction.oncomplete = () => resolve({ projects: projects.result, images: images.result });
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
  return JSON.stringify({
    projects: snapshot.projects, // Includes every unit/splitting and ROI field.
    images: await Promise.all(snapshot.images.map(async image => ({
      ...image,
      blob: { type: image.blob.type, bytes: Array.from(new Uint8Array(await image.blob.arrayBuffer())) },
    }))),
  });
}

const restoreBrowserProfiles = {
  chromium: { userAgent: 'Mozilla/5.0 AppleWebKit/537.36 Chrome/132.0.0.0 Safari/537.36', guidance: 'Chrome/Chromium/Edge' },
  webkit: { userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1', guidance: 'Safari/WebKit' },
  firefox: { userAgent: 'Mozilla/5.0 Gecko/20100101 Firefox/134.0', guidance: 'Firefox:' },
};

function detectNativeBrowserEngine() {
  const userAgent = navigator.userAgent;
  if (/AppleWebKit/i.test(userAgent) && !/(Chrome|Chromium|Edg|OPR)\//i.test(userAgent)) {
    return 'webkit';
  }
  if (/Firefox\//i.test(userAgent)) {
    return 'firefox';
  }
  return 'chromium';
}

function normalizeExpectedEngine(value) {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'safari' || normalized === 'webkit') return 'webkit';
  if (normalized === 'firefox' || normalized === 'gecko') return 'firefox';
  if (normalized === 'chromium' || normalized === 'chrome') return 'chromium';
  throw new Error(`Unsupported expectedEngine query parameter: ${value}`);
}

async function clearTestAccountStorage() {
  const databaseName = `realestatex-property-transformer:account:${encodeURIComponent(PROPERTY_STORAGE_TEST_ACCOUNT_ID)}`;
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(databaseName);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Could not reset the test IndexedDB database because another tab kept it open.'));
  });
}

async function simulatePortfolioWriteFailure(portfolioArchive, errorName, browser = 'chromium', mode = 'sync') {
  const projectsBeforeFailure = await loadPropertyProjects();
  const snapshotBeforeFailure = await portfolioStorageSnapshot();
  const attemptedProjectIds = [];
  const attemptedImageKeys = [];
  const writeSequence = [];
  const imageStorePrototype = IDBObjectStore.prototype;
  const originalAdd = imageStorePrototype.add;
  let failureInjected = false;
  let restoreError = '';
  let successfulWrites = 0;
  let rollbackCompleted = false;
  const isNative = browser === 'native';
  const engineKey = isNative ? detectNativeBrowserEngine() : browser;
  const profile = restoreBrowserProfiles[engineKey];
  assert(profile, `Unknown restore browser profile: ${browser}`);
  const originalUserAgent = isNative ? null : Object.getOwnPropertyDescriptor(navigator, 'userAgent');
  if (!isNative) {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: profile.userAgent });
  }
  let storageNotifications = 0;
  const unsubscribe = subscribePropertyStorageChanges(() => { storageNotifications++; });

  imageStorePrototype.add = function (value) {
    if (this.name === 'projects') {
      // Observe the exact handler that settles the restore promise, without
      // depending on ordering of separate IDB abort-event listeners.
      if (!attemptedProjectIds.length) {
        const onabort = this.transaction.onabort;
        this.transaction.onabort = function (event) {
          rollbackCompleted = true;
          return onabort?.call(this, event);
        };
      }
      attemptedProjectIds.push(value.id);
      writeSequence.push('projects');
    } else if (this.name === 'images') {
      attemptedImageKeys.push(value.key);
      writeSequence.push('images');
    }

    if (writeSequence.length === 6 && this.name === 'images') {
      failureInjected = true;
      if (errorName === 'ConstraintError' || mode === 'request') {
        // Use a REAL failing IDB request. Expose the browser-specific DOMException
        // on it before the error bubbles, while the transaction has a generic error.
        const request = originalAdd.call(this, { ...value, key: expectedProjects.beta.originalKey });
        if (errorName !== 'ConstraintError') request.addEventListener('error', () => {
          Object.defineProperty(request, 'error', { configurable: true,
            value: new DOMException(`Simulated ${engineKey} request ${errorName}`, errorName) });
        });
        return request;
      }
      throw new DOMException(`Simulated IndexedDB ${errorName}`, errorName);
    }
    const request = originalAdd.call(this, value);
    request.addEventListener('success', () => { successfulWrites++; });
    return request;
  };
  try {
    await importPropertyPortfolio(portfolioArchive);
  } catch (error) {
    restoreError = error instanceof Error ? error.message : String(error);
  } finally {
    imageStorePrototype.add = originalAdd;
    if (!isNative) {
      if (originalUserAgent) Object.defineProperty(navigator, 'userAgent', originalUserAgent);
      else delete navigator.userAgent;
    }
    unsubscribe();
  }

  assert(failureInjected, `The simulated ${errorName} failure was not reached.`);
  assert(rollbackCompleted, `${engineKey}/${mode}/${errorName} rejected before transaction rollback completed: ${restoreError}`);
  if (mode === 'request') assert(successfulWrites >= 5, `${engineKey}/${errorName} failed before staged writes actually succeeded.`);
  assert(storageNotifications === 0, `${engineKey}/${errorName} announced a successful storage change after rollback.`);
  assert(await portfolioStorageSnapshot() === snapshotBeforeFailure, `${engineKey}/${mode}/${errorName} changed projects, unit splits, image bytes, or existing records.`);
  if (errorName !== 'ConstraintError') {
    assert(restoreError.includes(profile.guidance), `${engineKey}/${errorName} omitted browser-specific guidance: ${restoreError}`);
  }
  assert(
    JSON.stringify(writeSequence) === JSON.stringify(['projects', 'images', 'images', 'projects', 'images', 'images']),
    `The ${errorName} failure did not occur after multiple projects and images were queued: ${writeSequence.join(', ')}.`,
  );
  assert(attemptedProjectIds.length === 2, `The ${errorName} failure happened before both imported projects were queued.`);
  assert(attemptedImageKeys.length === 4, `The ${errorName} failure happened before all imported images were attempted.`);
  assert(/er is niets toegevoegd/i.test(restoreError), `The ${errorName} failure did not explain that nothing was added: ${restoreError}`);
  await assertProjectList(projectsBeforeFailure.map((project) => project.id));
  for (const id of attemptedProjectIds) {
    assert(!(await loadPropertyProject(id)), `${errorName} failure left imported project ${id} behind.`);
  }
  for (const key of attemptedImageKeys) {
    assert(!(await loadPropertyImage(key)), `${errorName} failure left imported image ${key} behind.`);
  }
  return restoreError;
}

async function simulatePortfolioOpenFailure(portfolioArchive, errorName, browser = 'native', mode = 'sync') {
  const projectsBeforeFailure = await loadPropertyProjects();
  const snapshotBeforeFailure = await portfolioStorageSnapshot();
  const targetDatabaseName = `realestatex-property-transformer:account:${encodeURIComponent(PROPERTY_STORAGE_TEST_ACCOUNT_ID)}`;
  const idbFactoryPrototype = IDBFactory.prototype;
  const originalOpen = idbFactoryPrototype.open;
  let failureInjected = false;
  let restoreError = '';
  const isNative = browser === 'native';
  const engineKey = isNative ? detectNativeBrowserEngine() : browser;
  const profile = restoreBrowserProfiles[engineKey];
  assert(profile, `Unknown restore browser profile: ${browser}`);
  const originalUserAgent = isNative ? null : Object.getOwnPropertyDescriptor(navigator, 'userAgent');
  if (!isNative) {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: profile.userAgent });
  }
  let storageNotifications = 0;
  const unsubscribe = subscribePropertyStorageChanges(() => { storageNotifications++; });

  idbFactoryPrototype.open = function (name, version) {
    if (name === targetDatabaseName && !failureInjected) {
      failureInjected = true;
      if (mode === 'sync') {
        throw new DOMException(`Simulated ${engineKey} open ${errorName}`, errorName);
      }
      const fakeRequest = {
        error: mode === 'blocked' ? null : new DOMException(`Simulated ${engineKey} open request ${errorName}`, errorName),
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };
      queueMicrotask(() => {
        if (mode === 'blocked') fakeRequest.onblocked?.(new Event('blocked'));
        else fakeRequest.onerror?.(new Event('error'));
      });
      return fakeRequest;
    }
    return originalOpen.call(this, name, version);
  };

  try {
    await importPropertyPortfolio(portfolioArchive);
  } catch (error) {
    restoreError = error instanceof Error ? error.message : String(error);
  } finally {
    idbFactoryPrototype.open = originalOpen;
    if (!isNative) {
      if (originalUserAgent) Object.defineProperty(navigator, 'userAgent', originalUserAgent);
      else delete navigator.userAgent;
    }
    unsubscribe();
  }

  assert(failureInjected, `The simulated indexedDB.open ${mode}/${errorName} failure was not reached.`);
  assert(storageNotifications === 0, `${engineKey}/open/${mode}/${errorName} announced a storage change after failure.`);
  assert(await portfolioStorageSnapshot() === snapshotBeforeFailure, `${engineKey}/open/${mode}/${errorName} modified existing projects or images.`);
  assert(/er is niets toegevoegd/i.test(restoreError), `${engineKey}/open/${mode}/${errorName} did not explain that nothing was added: ${restoreError}`);
  if (mode === 'blocked') {
    assert(restoreError.includes('Lokale projectopslag wordt nog gebruikt'), `${engineKey}/open/blocked omitted blocked-tab guidance: ${restoreError}`);
  } else {
    assert(restoreError.includes(profile.guidance), `${engineKey}/open/${mode}/${errorName} omitted browser-specific guidance: ${restoreError}`);
  }
  await assertProjectList(projectsBeforeFailure.map((project) => project.id));
  return restoreError;
}

function assertVisibleProjectOrder(expectedIds, message) {
  const actualIds = [...document.querySelectorAll('#project-search-test-root [data-testid^="project-row-"]')]
    .map((row) => row.getAttribute('data-testid').replace('project-row-', ''));
  assert(JSON.stringify(actualIds) === JSON.stringify(expectedIds), `${message} Expected ${expectedIds.join(', ')}, received ${actualIds.join(', ')}.`);
}

function setSearchQuery(value) {
  const input = document.querySelector('#project-search-test-root [data-testid="input-search-projects"]');
  assert(input instanceof HTMLInputElement, 'The saved-project search field was not rendered.');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
  flushSync(() => input.dispatchEvent(new Event('input', { bubbles: true })));
}

function setProjectSortOrder(value) {
  const select = document.querySelector('#project-search-test-root [data-testid="select-project-sort-order"]');
  assert(select instanceof HTMLSelectElement, 'The saved-project sort selector was not rendered.');
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, value);
  flushSync(() => select.dispatchEvent(new Event('change', { bubbles: true })));
}

function runSavedProjectSearchUiChecks(transferError = '') {
  const projects = [
    { id: 'search-newest', projectName: 'Café Loft', address: '12 Rue Road', municipality: 'Haarlem', updatedAt: '2026-09-28T00:00:00.000Z' },
    { id: 'search-middle', projectName: 'Canal House', address: '42 Canal Road', municipality: 'Amsterdam', updatedAt: '2026-08-28T00:00:00.000Z' },
    { id: 'search-oldest', projectName: 'Garden Apartment', address: '8 Oak Road', municipality: 'Amsterdam', updatedAt: '2026-07-28T00:00:00.000Z' },
    { id: 'search-alphabetical', projectName: 'Aardvark House', address: '5 Aardvark Road', municipality: 'Utrecht', updatedAt: '2026-06-28T00:00:00.000Z' },
    { id: 'search-no-road', projectName: 'Lakeside Manor', address: '1 Lakeside Avenue', municipality: 'Rotterdam', updatedAt: '2026-05-28T00:00:00.000Z' },
  ];
  const sourceOrder = projects.map((project) => project.id);
  const originalProjects = JSON.stringify(projects);
  const clickedPortfolioActions = [];
  let displayedProjects = [...projects];
  const root = createRoot(document.querySelector('#project-search-test-root'));
  const photoHealthByProject = {
    'search-newest': { sourcePhoto: 'missing', missingConcepts: ['stage'] },
    'search-middle': { sourcePhoto: 'available', missingConcepts: [] },
    'search-oldest': { sourcePhoto: 'not-added', missingConcepts: [] },
    'search-alphabetical': { sourcePhoto: 'available', missingConcepts: ['dusk'] },
    'search-no-road': { sourcePhoto: 'available', missingConcepts: [] },
  };
  const renderProjectManager = () => root.render(React.createElement(ProjectManager, {
    accountId: PROPERTY_STORAGE_TEST_ACCOUNT_ID,
    legacyClaimStatus: { status: 'none', projectCount: 0 },
    legacyClaimBusy: false,
    onClaimLegacy() {},
    projects: displayedProjects,
    photoHealthByProject,
    photoHealthError: '',
    onRetryPhotoHealth() {},
    loading: false,
    busy: false,
    activeProjectId: null,
    transferError,
    transferNotice: '',
    canRetryPortfolioRestore: Boolean(transferError),
    onRetryPortfolioRestore() { clickedPortfolioActions.push('retry'); },
    onClose() {},
    onCreate() {},
    onOpen() {},
    onDelete(project) {
      displayedProjects = displayedProjects.filter((item) => item.id !== project.id);
      renderProjectManager();
    },
    onExport() {},
    onExportPortfolio() { clickedPortfolioActions.push('export'); },
    onImport() {},
    onImportPortfolio() { clickedPortfolioActions.push('import'); },
  }));
  flushSync(renderProjectManager);
  const exportPortfolioButton = document.querySelector('#project-search-test-root [data-testid="button-export-portfolio"]');
  const importPortfolioButton = document.querySelector('#project-search-test-root [data-testid="button-import-portfolio"]');
  assert(exportPortfolioButton instanceof HTMLButtonElement && !exportPortfolioButton.disabled, 'The portfolio export action was not available for saved projects.');
  assert(importPortfolioButton instanceof HTMLButtonElement && !importPortfolioButton.disabled, 'The portfolio restore action was not available.');
  flushSync(() => {
    exportPortfolioButton.click();
    importPortfolioButton.click();
  });
  assert(JSON.stringify(clickedPortfolioActions) === JSON.stringify(['export', 'import']), 'Portfolio backup actions did not invoke their handlers.');
  if (transferError) {
    const errorNotice = document.querySelector('#project-search-test-root [data-testid="status-project-transfer-error"]');
    assert(errorNotice?.getAttribute('role') === 'alert', 'A failed portfolio restore was not shown as an alert.');
    assert(errorNotice.querySelector('p')?.textContent === transferError, 'The portfolio restore storage error was not shown clearly to the user.');
    const retryButton = errorNotice.querySelector('[data-testid="button-retry-portfolio-restore"]');
    assert(retryButton instanceof HTMLButtonElement && !retryButton.disabled, 'A failed portfolio restore did not offer an available retry action.');
    flushSync(() => retryButton.click());
    assert(clickedPortfolioActions.at(-1) === 'retry', 'The portfolio restore retry action did not call its user-initiated handler.');
  }
  assert(
    document.querySelector('#project-search-test-root [data-testid="status-project-photo-health-search-newest"]')?.textContent.includes('Bronfoto ontbreekt · Conceptfoto ontbreken: Virtual stage'),
    'A saved project with a missing source photo and concept was not flagged in the list.',
  );
  assert(
    document.querySelector('#project-search-test-root [data-testid="status-project-photo-health-search-middle"]')?.textContent === 'Geen ontbrekende foto’s',
    'A project with available photos did not show a healthy photo status.',
  );
  assert(
    document.querySelector('#project-search-test-root [data-testid="status-project-photo-health-search-oldest"]')?.textContent === 'Bronfoto niet toegevoegd',
    'A project without an uploaded source photo was not identified.',
  );
  assert(
    document.querySelector('#project-search-test-root [data-testid="status-project-photo-health-search-alphabetical"]')?.textContent.includes('Conceptfoto ontbreken: Day to dusk'),
    'A project with a missing concept photo was not flagged in the list.',
  );

  const matchingCases = [
    ['canal house', ['search-middle'], 'project name'],
    ['42 canal', ['search-middle'], 'address'],
    ['amsterdam', ['search-middle', 'search-oldest'], 'municipality'],
    ['cafe', ['search-newest'], 'accent-insensitive matching'],
    ['CAFÉ', ['search-newest'], 'case-insensitive matching'],
    ['canal amsterdam', ['search-middle'], 'terms spread across searchable fields'],
    ['road', ['search-newest', 'search-middle', 'search-oldest', 'search-alphabetical'], 'filtered newest-first order'],
  ];

  for (const [query, expectedIds, description] of matchingCases) {
    setSearchQuery(query);
    assertVisibleProjectOrder(expectedIds, `Search for "${query}" should match ${description}.`);
    assert(JSON.stringify(projects.map((project) => project.id)) === JSON.stringify(sourceOrder), 'Searching changed the source projects list order.');
  }

  setSearchQuery('');
  setProjectSortOrder('name');
  assertVisibleProjectOrder(['search-alphabetical', 'search-newest', 'search-middle', 'search-oldest', 'search-no-road'], 'Project-name sorting should be alphabetical.');
  setSearchQuery('road');
  assertVisibleProjectOrder(['search-alphabetical', 'search-newest', 'search-middle', 'search-oldest'], 'Search results should retain project-name order.');

  setSearchQuery('');
  setProjectSortOrder('municipality');
  assertVisibleProjectOrder(['search-middle', 'search-oldest', 'search-newest', 'search-no-road', 'search-alphabetical'], 'Municipality sorting should be alphabetical with name order for ties.');
  setSearchQuery('road');
  assertVisibleProjectOrder(['search-middle', 'search-oldest', 'search-newest', 'search-alphabetical'], 'Search results should retain municipality order.');
  assert(JSON.stringify(projects) === originalProjects, 'Changing sort order or searching changed project data or timestamps.');

  setSearchQuery('Atlantis');
  const emptyState = document.querySelector('#project-search-test-root [data-testid="empty-project-search"]');
  assert(emptyState?.textContent.includes('Geen opgeslagen projecten gevonden'), 'A query without matches did not show a clear empty state.');
  assert(emptyState.textContent.includes('wis deze om alle projecten te zien'), 'The no-results explanation did not explain how to restore all projects.');
  assertVisibleProjectOrder([], 'A query without matches should not show project rows.');

  const clearButton = document.querySelector('#project-search-test-root [data-testid="button-clear-project-search"]');
  assert(clearButton instanceof HTMLButtonElement, 'The clear-search button was not rendered for a non-empty query.');
  flushSync(() => clearButton.click());
  const input = document.querySelector('#project-search-test-root [data-testid="input-search-projects"]');
  assert(input.value === '', 'Clearing the search did not clear the query.');
  setProjectSortOrder('recent');
  assertVisibleProjectOrder(sourceOrder, 'Clearing the query and selecting recent order should restore every project in newest-first order.');
  assert(JSON.stringify(projects) === originalProjects, 'Restoring recent order changed project data or timestamps.');

  setSearchQuery('road');
  assertVisibleProjectOrder(['search-newest', 'search-middle', 'search-oldest', 'search-alphabetical'], 'The deletion search should start with all matching projects in source order.');
  const deleteMiddleMatch = document.querySelector('#project-search-test-root [data-testid="button-delete-project-search-middle"]');
  assert(deleteMiddleMatch instanceof HTMLButtonElement, 'The delete action for a matching project was not rendered.');
  flushSync(() => deleteMiddleMatch.click());
  assertVisibleProjectOrder(['search-newest', 'search-oldest', 'search-alphabetical'], 'Deleting one of several matches should leave the remaining matches in source order.');

  setSearchQuery('Café Loft');
  assertVisibleProjectOrder(['search-newest'], 'The last-match deletion query should show its matching project.');
  const deleteLastMatch = document.querySelector('#project-search-test-root [data-testid="button-delete-project-search-newest"]');
  assert(deleteLastMatch instanceof HTMLButtonElement, 'The delete action for the last matching project was not rendered.');
  flushSync(() => deleteLastMatch.click());
  const deletedLastMatchState = document.querySelector('#project-search-test-root [data-testid="empty-project-search"]');
  assert(deletedLastMatchState?.textContent.includes('Geen opgeslagen projecten gevonden'), 'Deleting the last match did not show the no-results explanation.');
  assert(deletedLastMatchState.textContent.includes('Café Loft'), 'The no-results explanation did not retain the active search.');

  const clearAfterDelete = document.querySelector('#project-search-test-root [data-testid="button-clear-project-search"]');
  assert(clearAfterDelete instanceof HTMLButtonElement, 'The clear-search action was not rendered after deleting the last match.');
  flushSync(() => clearAfterDelete.click());
  assertVisibleProjectOrder(['search-oldest', 'search-alphabetical', 'search-no-road'], 'Clearing search after deletion should show only the projects that still exist.');

  for (const [id, query] of [['search-oldest', 'Garden Apartment'], ['search-alphabetical', 'Aardvark House'], ['search-no-road', 'Lakeside Manor']]) {
    setSearchQuery(query);
    const deleteProject = document.querySelector(`#project-search-test-root [data-testid="button-delete-project-${id}"]`);
    assert(deleteProject instanceof HTMLButtonElement, `The delete action for ${id} was not rendered.`);
    flushSync(() => deleteProject.click());
  }
  const noProjectsWithActiveSearch = document.querySelector('#project-search-test-root [data-testid="empty-project-search"]');
  assert(noProjectsWithActiveSearch?.textContent.includes('Geen opgeslagen projecten gevonden'), 'An active search did not retain its no-results explanation after the final project was removed.');
  assert(!document.querySelector('#project-search-test-root [data-testid="empty-project-search"]')?.textContent.includes('Nog geen opgeslagen projecten'), 'The no-results explanation was replaced by the generic empty-project state.');
  const clearLastSearch = document.querySelector('#project-search-test-root [data-testid="button-clear-project-search"]');
  assert(clearLastSearch instanceof HTMLButtonElement, 'The active search could not be cleared after the final saved project was removed.');
  flushSync(() => clearLastSearch.click());
  assert(!document.querySelector('#project-search-test-root [data-testid="empty-project-search"]'), 'Clearing search did not leave the no-results state after all projects were removed.');
  assert(document.querySelector('#project-search-test-root')?.textContent.includes('Nog geen opgeslagen projecten'), 'Clearing the query did not show the empty-project explanation.');
  root.unmount();
}

async function runStartupStorageFailureChecks() {
  const databaseName = `realestatex-property-transformer:account:${encodeURIComponent(PROPERTY_STORAGE_TEST_ACCOUNT_ID)}`;
  const project = {
    ...expectedProjects.alpha,
    id: 'browser-startup-retry-project',
    projectName: 'Startup retry saved project',
    originalKey: 'browser-startup-retry-original',
    resultKeys: {},
    selectedResult: null,
    updatedAt: '2100-01-01T12:00:00.000Z',
  };
  await savePropertyProjectWithImage(project, {
    key: project.originalKey,
    blob: new Blob(['startup retry source'], { type: 'image/png' }),
    label: 'Originele foto',
    mimeType: 'image/png',
    isConcept: false,
    disclaimer: 'Source photo stored locally.',
    createdAt: project.updatedAt,
  });
  const idsBefore = (await loadPropertyProjects()).map((item) => item.id).sort();

  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const originalOpen = indexedDB.open;
  indexedDB.open = function failingOpen(name, ...args) {
    if (name !== databaseName) return originalOpen.call(this, name, ...args);
    const request = {};
    setTimeout(() => {
      Object.defineProperty(request, 'error', { value: new DOMException('Storage unavailable', 'UnknownError') });
      request.onerror?.();
    }, 0);
    return request;
  };
  const waitFor = async (predicate, description) => {
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      if (predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`Timed out waiting for ${description}.`);
  };
  try {
    flushSync(() => root.render(
      React.createElement(QueryClientProvider, { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
        React.createElement(Router, null,
          React.createElement(PropertyTransformer, { accountId: PROPERTY_STORAGE_TEST_ACCOUNT_ID, userEmail: '' }),
        ),
      ),
    ));
    await waitFor(() => container.querySelector('[data-testid="button-retry-startup-load"]'), 'the startup storage retry action');
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert(container.querySelector('[data-testid="button-retry-startup-load"]'), 'The retry action disappeared before storage recovered.');
    indexedDB.open = originalOpen;
    const idsAfterFailure = (await loadPropertyProjects()).map((item) => item.id).sort();
    assert(JSON.stringify(idsAfterFailure) === JSON.stringify(idsBefore), 'A failed startup read created or removed a saved project.');
    assert(JSON.stringify(await loadPropertyProject(project.id)) === JSON.stringify(project), 'A failed startup read changed the saved project.');

    container.querySelector('[data-testid="button-retry-startup-load"]').click();
    await waitFor(
      () => [...container.querySelectorAll('input')].some((input) => input.value === project.projectName),
      'the retry to reload the saved project',
    );
    assert(!container.querySelector('[data-testid="button-retry-startup-load"]'), 'The retry action stayed visible after a successful reload.');
    assert(!container.querySelector('[data-testid="status-upload-error"]'), 'The startup storage error stayed visible after a successful reload.');
    await waitFor(() => container.querySelector('img'), 'the saved source photo to reload');
    assert(JSON.stringify((await loadPropertyProjects()).map((item) => item.id).sort()) === JSON.stringify(idsBefore), 'Retrying created an extra saved project.');
  } finally {
    indexedDB.open = originalOpen;
    root.unmount();
    container.remove();
    await deletePropertyProject(project);
  }
}

async function runCrossTabPhotoHealthChecks() {
  const originalVisibilityDescriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');
  let simulatedVisibilityState = document.visibilityState;
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => simulatedVisibilityState,
  });

  const project = {
    ...expectedProjects.alpha,
    id: 'browser-cross-tab-photo-health',
    projectName: 'Cross-tab photo health fixture',
    originalKey: 'browser-cross-tab-original',
    resultKeys: { stage: 'browser-cross-tab-concept' },
    selectedResult: 'stage',
    updatedAt: '2099-10-06T12:00:00.000Z',
  };
  const originalRecord = {
    key: project.originalKey,
    blob: new Blob(['cross-tab original'], { type: 'image/png' }),
    label: 'Originele foto',
    mimeType: 'image/png',
    isConcept: false,
    disclaimer: 'Source photo stored locally.',
    createdAt: project.updatedAt,
  };
  await savePropertyProjectWithImage(project, originalRecord);

  const rootElement = document.querySelector('#cross-tab-photo-test-root');
  const root = createRoot(rootElement);
  const editorRootElement = document.querySelector('#editor-cross-tab-photo-test-root');
  const editorRoot = createRoot(editorRootElement);
  const editorQueryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  flushSync(() => editorRoot.render(
    React.createElement(QueryClientProvider, { client: editorQueryClient },
      React.createElement(Router, null,
        React.createElement(PropertyTransformer, {
          accountId: PROPERTY_STORAGE_TEST_ACCOUNT_ID,
          userEmail: '',
        }),
      ),
    ),
  ));
  let displayedProjects = [];
  let photoHealthByProject = {};
  let refreshError;
  const render = () => flushSync(() => root.render(React.createElement(ProjectManager, {
    accountId: PROPERTY_STORAGE_TEST_ACCOUNT_ID,
    legacyClaimStatus: { status: 'none', projectCount: 0 },
    legacyClaimBusy: false,
    onClaimLegacy() {},
    projects: displayedProjects,
    photoHealthByProject,
    photoHealthError: '',
    onRetryPhotoHealth() {},
    loading: false,
    busy: false,
    activeProjectId: null,
    transferError: '',
    transferNotice: '',
    onClose() {},
    onCreate() {},
    onOpen() {},
    onDelete() {},
    onExport() {},
    onExportPortfolio() {},
    onImport() {},
    onImportPortfolio() {},
  })));
  const refresh = async () => {
    const stored = await loadPropertyProjectsWithPhotoHealth();
    displayedProjects = stored.projects;
    photoHealthByProject = stored.photoHealthById;
    render();
  };
  await refresh();
  const unsubscribe = subscribePropertyStorageChanges(() => {
    void refresh().catch((error) => { refreshError = error; });
  });
  let writer;

  const statusSelector = `[data-testid="status-project-photo-health-${project.id}"]`;
  const readStatus = () => rootElement.querySelector(statusSelector)?.textContent ?? '';
  const readOpenProjectListStatus = () => editorRootElement.querySelector(statusSelector)?.textContent ?? '';
  const setProjectListSearchQuery = (query) => {
    const input = rootElement.querySelector('[data-testid="input-search-projects"]');
    assert(input instanceof HTMLInputElement, 'The first tab project list did not render its search field.');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, query);
    flushSync(() => input.dispatchEvent(new Event('input', { bubbles: true })));
  };
  const waitForStatus = async (predicate, description) => {
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      if (refreshError) throw refreshError;
      const status = readStatus();
      if (predicate(status)) return status;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`Timed out waiting for ${description}. Current photo status: ${readStatus()}`);
  };
  const waitForEditor = async (predicate, description) => {
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      if (refreshError) throw refreshError;
      if (await predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const warning = editorRootElement.querySelector('[data-testid="status-missing-project-images"]')?.textContent ?? '(no photo warning)';
    const previews = [...editorRootElement.querySelectorAll('img')].map((image) => image.alt);
    throw new Error(`Timed out waiting for ${description}. Editor warning: ${warning}. Preview images: ${previews.join(', ') || '(none)'}.`);
  };
  const getEditorProjectName = () => [...editorRootElement.querySelectorAll('input')]
    .find((input) => input.value === project.projectName);
  const getEditorNotes = () => editorRootElement.querySelector('[data-testid="input-project-notes"]');
  const readEditorPreviewContents = async () => {
    const read = async (selector) => {
      const image = editorRootElement.querySelector(selector);
      if (!image) return null;
      return fetch(image.src).then((response) => response.text());
    };
    return {
      source: await read('img[alt="Originele woningfoto"]'),
      concept: await read('img[alt="Virtual stage concept"]'),
    };
  };

  try {
    await waitForEditor(
      () => getEditorProjectName()?.value === project.projectName
        && editorRootElement.querySelector('[data-testid="status-missing-project-images"]')?.textContent.includes('Virtual stage'),
      'the editor to open the cross-tab photo fixture with its missing-concept warning',
    );
    const databasePrototype = IDBDatabase.prototype;
    const originalTransaction = databasePrototype.transaction;
    let photoHealthReadFailureInjected = false;
    databasePrototype.transaction = function (storeNames, mode, options) {
      const requestedStores = typeof storeNames === 'string' ? [storeNames] : Array.from(storeNames);
      if (mode === 'readonly' && requestedStores.includes('projects') && requestedStores.includes('images')) {
        photoHealthReadFailureInjected = true;
        throw new DOMException('Simulated IndexedDB photo-health read failure', 'SecurityError');
      }
      return originalTransaction.call(this, storeNames, mode, options);
    };
    const openProjectListButton = editorRootElement.querySelector('[data-testid="button-open-projects"]');
    assert(openProjectListButton instanceof HTMLButtonElement, 'The project list could not be opened in the editor tab.');
    flushSync(() => openProjectListButton.click());
    try {
      await waitForEditor(
        () => editorRootElement.querySelector('[data-testid="status-project-photo-health-error"]')
          && editorRootElement.querySelector('[data-testid="button-retry-project-photo-health"]'),
        'the saved-project list to show a retry action after its IndexedDB photo-health read fails',
      );
      assert(photoHealthReadFailureInjected, 'The project list did not reach the forced IndexedDB photo-health read failure.');
      assert(
        editorRootElement.querySelector('[data-testid="status-project-photo-health-error"]')?.textContent.includes('Controleer of browseropslag beschikbaar is'),
        'The photo-health read failure did not explain how to retry after browser storage is available.',
      );
    } finally {
      databasePrototype.transaction = originalTransaction;
    }
    const retryPhotoHealthButton = editorRootElement.querySelector('[data-testid="button-retry-project-photo-health"]');
    assert(retryPhotoHealthButton instanceof HTMLButtonElement, 'The photo-health retry action disappeared before it could be used.');
    flushSync(() => retryPhotoHealthButton.click());
    await waitForEditor(
      () => !editorRootElement.querySelector('[data-testid="status-project-photo-health-error"]')
        && readOpenProjectListStatus().includes('Conceptfoto ontbreken: Virtual stage'),
      'the project list to reload photo health and clear its error after retry',
    );
    assert(
      readStatus().includes('Conceptfoto ontbreken: Virtual stage'),
      `The open project list did not start with the expected missing-concept warning: ${readStatus()}`,
    );
    window.__photoWriterReady = false;
    window.addEventListener('message', (event) => {
      if (event.origin === location.origin && event.data?.source === 'photo-writer' && event.data.type === 'ready') {
        window.__photoWriterReady = true;
      }
    });
    writer = window.open(
      '/tests/property-transformer-cross-tab-writer.html',
      'property-photo-cross-tab-writer',
      'popup,width=360,height=240',
    );
    assert(writer, 'The second browser tab for photo changes could not be opened.');
    const readyDeadline = Date.now() + 15_000;
    while (!window.__photoWriterReady && Date.now() < readyDeadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert(window.__photoWriterReady, 'The second tab photo writer did not connect.');

    let requestNumber = 0;
    const runWriterCommand = (operation, payload = {}) => new Promise((resolve, reject) => {
      const requestId = `photo-health-${++requestNumber}`;
      const timeout = setTimeout(() => {
        window.removeEventListener('message', onMessage);
        reject(new Error(`The second tab did not finish ${operation}.`));
      }, 15_000);
      const onMessage = (event) => {
        if (event.origin !== location.origin || event.data?.source !== 'photo-writer' || event.data.requestId !== requestId) return;
        clearTimeout(timeout);
        window.removeEventListener('message', onMessage);
        if (event.data.error) reject(new Error(event.data.error));
        else resolve();
      };
      window.addEventListener('message', onMessage);
      writer.postMessage({ operation, requestId, ...payload }, location.origin);
    });
    const waitForWriter = async (predicate, description) => {
      const deadline = Date.now() + 15_000;
      while (Date.now() < deadline) {
        if (!writer || writer.closed) throw new Error('The second project-list tab closed unexpectedly.');
        try {
          if (predicate(writer.document)) return;
        } catch {
          // A navigation can briefly make the other tab's document unavailable.
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error(`Timed out waiting for ${description}.`);
    };

    await runWriterCommand('open-project-list');
    await waitForWriter(
      (documentInWriter) => documentInWriter.querySelector(`[data-testid="project-row-${project.id}"]`)
        && documentInWriter.querySelector(`[data-testid="status-project-photo-health-${project.id}"]`)?.textContent.includes('Conceptfoto ontbreken: Virtual stage'),
      'the same saved project and photo status to appear in the second tab',
    );

    await runWriterCommand('add-concept', { key: project.resultKeys.stage });
    await waitForStatus(
      (status) => status === 'Geen ontbrekende foto’s',
      'the warning to clear after the second tab adds the referenced concept photo',
    );
    await waitForEditor(async () => {
      const previews = await readEditorPreviewContents();
      return previews.source === 'cross-tab original' && previews.concept === 'cross-tab concept';
    }, 'the open editor to show the added source and concept previews');
    await waitForEditor(
      () => readOpenProjectListStatus() === 'Geen ontbrekende foto’s',
      'the open project list to show the recovered concept photo',
    );
    assert(
      editorRootElement.textContent.includes('Virtual stage naast het origineel'),
      'The open editor did not retain the selected scenario after the concept was added in another tab.',
    );

    const editorNotes = getEditorNotes();
    assert(editorNotes, 'The open editor did not render its project notes field.');
    setTextareaValue(editorNotes, 'Unsaved notes from the open editor');
    await waitForEditor(
      () => editorNotes?.value === 'Unsaved notes from the open editor',
      'the editor notes to reflect the in-progress local edit',
    );
    const styledButton = editorRootElement.querySelector('[data-testid="button-style-modern"]');
    assert(styledButton?.className.includes('ring-2'), 'The fixture did not begin with its saved style selected.');

    await runWriterCommand('remove-image', { key: project.resultKeys.stage });
    await waitForStatus(
      (status) => status.includes('Conceptfoto ontbreken: Virtual stage'),
      'the warning to return after the second tab removes the concept photo',
    );
    await waitForEditor(
      () => editorRootElement.querySelector('[data-testid="status-missing-project-images"]')?.textContent.includes('Conceptfoto ontbreekt: Virtual stage')
        && editorRootElement.textContent.includes('Het gekozen scenario blijft Virtual stage')
        && !editorRootElement.querySelector('img[alt="Virtual stage concept"]'),
      'the open editor to show the missing-concept notice after removal in another tab',
    );
    assert(editorNotes.value === 'Unsaved notes from the open editor', 'Refreshing the missing-concept notice overwrote the editor’s in-progress notes.');
    assert(styledButton.className.includes('ring-2'), 'Refreshing the missing-concept notice changed the selected project style.');

    await runWriterCommand('add-concept', { key: project.resultKeys.stage });
    await waitForEditor(async () => {
      const previews = await readEditorPreviewContents();
      return previews.concept === 'cross-tab concept';
    }, 'the open editor to show the recovered concept preview');

    await runWriterCommand('remove-image', { key: project.originalKey });
    await waitForStatus(
      (status) => status.includes('Bronfoto ontbreekt') && status === 'Bronfoto ontbreekt',
      'the source-photo warning after the second tab removes the source photo',
    );
    await waitForEditor(
      () => editorRootElement.querySelector('[data-testid="status-missing-project-images"]')?.textContent.includes('De bronfoto ontbreekt')
        && !editorRootElement.querySelector('img[alt="Originele woningfoto"]'),
      'the open editor to show the missing-source notice after removal in another tab',
    );

    const recoveredProject = {
      ...project,
      originalKey: 'browser-cross-tab-restored-original',
      projectName: 'Second-tab replacement name',
      notes: 'Second-tab replacement notes',
      selectedStyle: 'industrial',
      selectedResult: null,
      updatedAt: new Date().toISOString(),
    };
    await runWriterCommand('recover-source', { project: recoveredProject });
    const recoveredStatus = await waitForStatus(
      (status) => status === 'Geen ontbrekende foto’s',
      'the photo warnings to clear after the second tab recovers the source photo',
    );
    assert(
      !recoveredStatus.includes('Bronfoto ontbreekt'),
      'The open project list kept showing a missing-source warning after recovery.',
    );
    await waitForEditor(
      () => readOpenProjectListStatus() === 'Geen ontbrekende foto’s',
      'the open project list to show healthy photo status before the tab sleeps',
    );

    window.__simulateSleepingPhotoListTab = true;
    simulatedVisibilityState = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    const sleepingSourceKey = 'browser-cross-tab-sleep-source';
    await runWriterCommand('replace-source-without-notification', {
      id: project.id,
      key: sleepingSourceKey,
    });
    await runWriterCommand('remove-image-without-notification', { key: project.resultKeys.stage });
    const sleepingTabPhotoHealth = await loadPropertyProjectsWithPhotoHealth();
    assert(
      sleepingTabPhotoHealth.photoHealthById[project.id]?.missingConcepts.includes('stage'),
      'The other tab did not remove the concept photo from IndexedDB while the project list was sleeping.',
    );
    assert(
      readOpenProjectListStatus() === 'Geen ontbrekende foto’s',
      `The sleeping project list did not retain its stale status after the cross-tab notification was missed: ${readOpenProjectListStatus()}`,
    );
    const sleepingEditorPreviews = await readEditorPreviewContents();
    assert(
      sleepingEditorPreviews.source === 'cross-tab replacement source'
        && sleepingEditorPreviews.concept === 'cross-tab concept',
      'The hidden editor changed its photo previews before returning to the tab.',
    );
    window.__simulateSleepingPhotoListTab = false;
    simulatedVisibilityState = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await waitForEditor(
      () => readOpenProjectListStatus().includes('Conceptfoto ontbreken: Virtual stage'),
      'the project list to refresh its photo warning when the sleeping tab becomes active',
    );
    await waitForEditor(async () => {
      const previews = await readEditorPreviewContents();
      return previews.concept === null
        && editorRootElement.querySelector('[data-testid="status-missing-project-images"]')?.textContent.includes('Virtual stage');
    }, 'the active editor to reload its changed source photo, missing concept preview, and warning after returning');
    assert(
      (await loadPropertyProject(project.id))?.originalKey === sleepingSourceKey,
      'The active editor did not reload its current source-photo reference from IndexedDB.',
    );
    await runWriterCommand('add-concept', { key: project.resultKeys.stage });
    await waitForEditor(
      () => readOpenProjectListStatus() === 'Geen ontbrekende foto’s',
      'the active project list to clear the warning after the concept photo is restored',
    );

    await waitForEditor(async () => {
      const previews = await readEditorPreviewContents();
      return previews.source === 'cross-tab source while studio slept'
        && previews.concept === 'cross-tab concept'
        && editorRootElement.textContent.includes('Virtual stage naast het origineel');
    }, 'the open editor to show the recovered source and retained concept previews');
    assert(getEditorProjectName()?.value === project.projectName, 'Refreshing recovered photos replaced the open editor’s project name.');
    assert(editorNotes.value === 'Unsaved notes from the open editor', 'Refreshing recovered photos replaced the open editor’s in-progress notes.');
    assert(styledButton.className.includes('ring-2'), 'Refreshing recovered photos changed the selected project style.');

    const recoveredProjectSnapshot = await loadPropertyProject(project.id);
    assert(
      recoveredProjectSnapshot.originalKey === sleepingSourceKey,
      'The source-photo reference changed while the studio slept was not retained.',
    );
    assert(recoveredProjectSnapshot.selectedResult === null, 'The cross-tab recovery fixture did not change the stored scenario to test editor isolation.');

    const projectBeforeConcurrentWrites = recoveredProjectSnapshot;
    const concurrentSourceKey = 'browser-cross-tab-race-source';
    const concurrentConceptKey = 'browser-cross-tab-race-concept';
    const concurrentConceptRecord = {
      key: concurrentConceptKey,
      blob: new Blob(['concurrent generated concept'], { type: 'image/jpeg' }),
      label: 'Virtual stage',
      mimeType: 'image/jpeg',
      isConcept: true,
      disclaimer: 'AI concept, not a factual representation.',
      createdAt: new Date().toISOString(),
    };
    const conceptWrite = savePropertyConceptImage(project.id, 'stage', concurrentConceptRecord, 50);
    const sourceWrite = runWriterCommand('replace-source', {
      id: project.id,
      key: concurrentSourceKey,
      existingConceptKeys: projectBeforeConcurrentWrites.resultKeys,
    });
    await Promise.all([conceptWrite, sourceWrite]);

    const concurrentProject = await loadPropertyProject(project.id);
    assert(concurrentProject?.originalKey === concurrentSourceKey, 'The source replacement was lost during a concurrent concept save.');
    assert(concurrentProject.resultKeys.stage === concurrentConceptKey, 'The regenerated concept reference was lost during a concurrent source replacement.');
    const concurrentPhotos = await loadPropertyProjectImages(concurrentProject);
    assert(
      (await concurrentPhotos.original?.blob.text()) === 'concurrent source replacement',
      'The replacement source image was deleted or changed after the concurrent writes.',
    );
    assert(
      (await concurrentPhotos.results.stage?.blob.text()) === 'concurrent generated concept',
      'The regenerated concept image was deleted or changed after the concurrent writes.',
    );
    await waitForEditor(async () => {
      const previews = await readEditorPreviewContents();
      return previews.source === 'concurrent source replacement'
        && previews.concept === 'concurrent generated concept';
    }, 'the open editor to show both concurrent photo updates');

    {
      const staleConceptKey = 'browser-stale-source-concept';
      const staleOriginalKey = 'browser-stale-source-start';
      const staleReplacementKey = 'browser-stale-source-replacement';
      const staleProject = {
        ...projectBeforeConcurrentWrites,
        id: crypto.randomUUID(),
        projectName: 'Stale concept source project',
        originalKey: staleOriginalKey,
        resultKeys: {},
        selectedResult: null,
        updatedAt: new Date().toISOString(),
      };
      await savePropertyProjectWithImage(staleProject, {
        key: staleOriginalKey,
        blob: new Blob(['stale start source'], { type: 'image/jpeg' }),
        label: 'Originele foto',
        mimeType: 'image/jpeg',
        isConcept: false,
        disclaimer: 'Source photo stored locally.',
        createdAt: new Date().toISOString(),
      });
      const staleConcept = { ...concurrentConceptRecord, key: staleConceptKey };
      await runWriterCommand('replace-source', { id: staleProject.id, key: staleReplacementKey, existingConceptKeys: {} });
      let staleError;
      try {
        await savePropertyConceptImage(staleProject.id, 'stage', staleConcept, 50, staleOriginalKey);
      } catch (error) {
        staleError = error;
      }
      assert(staleError?.name === 'PropertyConceptSourceChangedError', 'A concept generated from a replaced source photo was saved.');
      const afterStale = await loadPropertyProject(staleProject.id);
      assert(afterStale.originalKey === staleReplacementKey, 'The replacement source was lost after a rejected stale concept.');
      assert(!afterStale.resultKeys.stage, 'A stale concept was attached to the replacement source.');
      assert(!(await loadPropertyImage(staleConceptKey)), 'A rejected stale concept image was stored.');
      const staleAlternative = { ...staleConcept, key: 'browser-stale-source-alternative', label: 'Alternative · Virtual stage (vorige bronfoto)' };
      await savePropertyConceptAlternative(staleProject.id, 'stage', staleAlternative);
      const afterAlternative = await loadPropertyProject(staleProject.id);
      assert(!afterAlternative.resultKeys.stage && afterAlternative.selectedResult === null, 'Saving a stale concept as an alternative changed the selected result.');
      assert(afterAlternative.alternativeResultKeys.stage.includes(staleAlternative.key), 'The stale concept was not referenced as a project alternative.');
      assert((await loadPropertyProjectImages(afterAlternative)).alternatives[0]?.image.key === staleAlternative.key, 'The saved alternative was not included in project photo loading.');
      await savePropertyConceptImage(staleProject.id, 'stage', staleConcept, 50, staleReplacementKey);
      assert((await loadPropertyProject(staleProject.id)).resultKeys.stage === staleConceptKey, 'A concept from the current source could not be saved.');
      const staleAlternativeArchive = await exportPropertyProject(await loadPropertyProject(staleProject.id));
      assert(staleAlternativeArchive.images.some((image) => image.key === staleAlternative.key), 'A saved alternative was omitted from the project backup.');
      const staleAlternativeCopy = await importPropertyProject(staleAlternativeArchive);
      assert((await loadPropertyProjectImages(staleAlternativeCopy)).alternatives.length === 1, 'A saved alternative did not survive project backup restoration.');
      await deletePropertyProject(staleAlternativeCopy);
      await deletePropertyProject(await loadPropertyProject(staleProject.id));
    }

    await Promise.all([
      deletePropertyImage(concurrentSourceKey),
      runWriterCommand('safe-delete-image', { key: concurrentConceptKey }),
    ]);
    assert(await loadPropertyImage(concurrentSourceKey), 'An older cleanup removed the newly referenced source photo.');
    assert(await loadPropertyImage(concurrentConceptKey), 'An older cleanup removed the newly referenced concept image.');

    await savePropertyProject({ ...concurrentProject, updatedAt: '2099-10-07T12:00:00.000Z' });
    writer.__photoWriterReadPreviews = null;
    writer.location.reload();
    await waitForWriter(
      (documentInWriter) => typeof documentInWriter.defaultView.__photoWriterReadPreviews === 'function'
        && documentInWriter.querySelector('img[alt="Originele woningfoto"]')
        && documentInWriter.querySelector('img[alt="Virtual stage concept"]'),
      'the reloaded second tab to render the concurrently updated source and concept previews',
    );
    const reloadedPreviews = await writer.__photoWriterReadPreviews(project.id);
    assert(reloadedPreviews.project?.originalKey === concurrentSourceKey, 'The concurrent source reference did not survive reloading the second tab.');
    assert(reloadedPreviews.project?.resultKeys.stage === concurrentConceptKey, 'The concurrent concept reference did not survive reloading the second tab.');
    assert(reloadedPreviews.source?.content === 'concurrent source replacement', 'The replacement source preview could not be read after reloading the second tab.');
    assert(reloadedPreviews.concept?.content === 'concurrent generated concept', 'The regenerated concept preview could not be read after reloading the second tab.');
    await runWriterCommand('open-project-list');

    const projectBeforeDetailsEdit = await loadPropertyProject(project.id);
    assert(projectBeforeDetailsEdit, 'The details-edit fixture disappeared before the cross-tab update.');
    const photosBeforeDetailsEdit = await loadPropertyProjectImages(projectBeforeDetailsEdit);
    const sourceContentBeforeDetailsEdit = await photosBeforeDetailsEdit.original?.blob.text();
    const conceptContentBeforeDetailsEdit = await photosBeforeDetailsEdit.results.stage?.blob.text();
    const healthBeforeDetailsEdit = await loadPropertyProjectsWithPhotoHealth();
    const healthLabelBeforeDetailsEdit = healthBeforeDetailsEdit.photoHealthById[project.id];
    const updatedProjectName = 'Cross-tab project details updated';
    const updatedProjectAddress = 'Nieuwe straat 42';
    assert(projectBeforeDetailsEdit?.originalKey === concurrentSourceKey, 'The details-edit fixture did not retain its current source reference.');
    assert(projectBeforeDetailsEdit.resultKeys.stage === concurrentConceptKey, 'The details-edit fixture did not retain its current concept reference.');
    assert(sourceContentBeforeDetailsEdit === 'concurrent source replacement', 'The details-edit fixture did not begin with the expected source photo.');
    assert(conceptContentBeforeDetailsEdit === 'concurrent generated concept', 'The details-edit fixture did not begin with the expected concept photo.');
    const otherTabProjectRow = () => editorRootElement.querySelector(`[data-testid="project-row-${project.id}"]`);
    const originalSavedProjectName = projectBeforeDetailsEdit.projectName;
    assert(
      otherTabProjectRow()?.textContent.includes(originalSavedProjectName),
      `The other tab did not start with the current saved project name. Expected "${originalSavedProjectName}", row text: "${otherTabProjectRow()?.textContent ?? '(missing row)'}".`,
    );
    await runWriterCommand('edit-project-details', {
      id: project.id,
      projectName: updatedProjectName,
      address: updatedProjectAddress,
    });
    await waitForEditor(
      () => otherTabProjectRow()?.textContent.includes(updatedProjectName)
        && otherTabProjectRow()?.textContent.includes(updatedProjectAddress),
      'the already-open project list in the other tab to show the updated name and address',
    );
    const projectAfterDetailsEdit = await loadPropertyProject(project.id);
    const photosAfterDetailsEdit = await loadPropertyProjectImages(projectAfterDetailsEdit);
    const healthAfterDetailsEdit = await loadPropertyProjectsWithPhotoHealth();
    assert(
      projectAfterDetailsEdit?.originalKey === projectBeforeDetailsEdit.originalKey
        && JSON.stringify(projectAfterDetailsEdit.resultKeys) === JSON.stringify(projectBeforeDetailsEdit.resultKeys),
      'Changing the project name and address changed its referenced photos.',
    );
    assert(
      await photosAfterDetailsEdit.original?.blob.text() === sourceContentBeforeDetailsEdit,
      'Changing the project name and address changed its referenced source photo.',
    );
    assert(
      await photosAfterDetailsEdit.results.stage?.blob.text() === conceptContentBeforeDetailsEdit,
      'Changing the project name and address changed its referenced concept photo.',
    );
    assert(
      JSON.stringify(healthAfterDetailsEdit.photoHealthById[project.id]) === JSON.stringify(healthLabelBeforeDetailsEdit),
      'Changing the project name and address changed the project photo-health status.',
    );
    assert(
      editorRootElement.querySelector(`[data-testid="status-project-photo-health-${project.id}"]`)?.textContent
        === writer.document.querySelector(`[data-testid="status-project-photo-health-${project.id}"]`)?.textContent,
      'The two open project lists showed different photo-health labels after the details edit.',
    );
    {
      // The open editor still holds the older form state. Its own edit must merge with the other tab's newer details.
      const setInputValue = (element, value) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, value);
        element.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const findEditorNameInput = (value) => [...editorRootElement.querySelectorAll('input')].find((input) => input.value === value);
      const staleEditorNotes = getEditorNotes();
      assert(staleEditorNotes, 'The open editor lost its notes field before the stale-save check.');
      const localNotes = 'Local edit made after the other tab changed the details';
      setTextareaValue(staleEditorNotes, localNotes);
      editorRootElement.querySelector('[data-testid="button-save-project"]').click();
      await waitForEditor(async () => (await loadPropertyProject(project.id))?.notes === localNotes, 'the editor’s local notes edit to be saved');
      const mergedProject = await loadPropertyProject(project.id);
      assert(
        mergedProject.projectName === updatedProjectName && mergedProject.address === updatedProjectAddress,
        'Saving from the open editor reverted the other tab’s project name or address.',
      );
      assert(mergedProject.notes === localNotes, 'Saving from the open editor lost its own local notes edit.');
      assert(
        mergedProject.originalKey === projectBeforeDetailsEdit.originalKey
          && JSON.stringify(mergedProject.resultKeys) === JSON.stringify(projectBeforeDetailsEdit.resultKeys),
        'Merging the other tab’s details changed the photo references.',
      );
      await waitForEditor(() => findEditorNameInput(updatedProjectName), 'the editor to show the other tab’s project name after saving');

      // Both tabs change the same field: nothing is overwritten, and the local value stays in the form with a notice.
      const conflictingOtherTabName = 'Other tab conflicting name';
      const conflictingLocalName = 'Local conflicting name';
      await runWriterCommand('edit-project-details', { id: project.id, projectName: conflictingOtherTabName, address: updatedProjectAddress });
      // Several keystrokes queue several saves before the first one finishes; none may overwrite the other tab's value.
      const typingInput = findEditorNameInput(updatedProjectName);
      for (const typed of ['Local c', 'Local conf', 'Local conflicting', conflictingLocalName]) setInputValue(typingInput, typed);
      await waitForEditor(
        () => editorRootElement.querySelector('[data-testid="status-upload-error"]')?.textContent.includes('ondertussen in een ander tabblad gewijzigd'),
        'the editor to report the same-field conflict',
      );
      const afterConflict = await loadPropertyProject(project.id);
      assert(afterConflict.projectName === conflictingOtherTabName, 'A conflicting save from the open editor overwrote the other tab’s project name.');
      assert(afterConflict.notes === localNotes, 'The conflicting save changed unrelated saved details.');
      assert(findEditorNameInput(conflictingLocalName), 'The editor discarded the local edit after the conflict.');


      await new Promise((resolve) => setTimeout(resolve, 1_000));
      assert(
        (await loadPropertyProject(project.id)).projectName === conflictingOtherTabName,
        'Queued autosaves overwrote the other tab’s conflicting project name without an explicit retry.',
      );
      assert(findEditorNameInput(conflictingLocalName), 'The editor discarded the local edit while queued autosaves drained.');
      // An explicit save overwrites the other tab's value with the retained local value.
      editorRootElement.querySelector('[data-testid="button-save-project"]').click();
      await waitForEditor(async () => (await loadPropertyProject(project.id))?.projectName === conflictingLocalName, 'the explicit save to write the retained local name');
      // Resolve the conflict: both tabs return to the same name.
      await runWriterCommand('edit-project-details', { id: project.id, projectName: updatedProjectName, address: updatedProjectAddress });
      await waitForEditor(
        () => otherTabProjectRow()?.textContent.includes(updatedProjectName),
        'the project list to return to the original updated name after the conflict check',
      );
      setInputValue(findEditorNameInput(conflictingLocalName), updatedProjectName);
      await waitForEditor(async () => (await loadPropertyProject(project.id))?.projectName === updatedProjectName, 'the resolved name to remain saved');
    }
    {
      const setOpenListSearchQuery = (query) => {
        const input = editorRootElement.querySelector('[data-testid="input-search-projects"]');
        assert(input instanceof HTMLInputElement, 'The open project list did not render its search field.');
        input.focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, query);
        flushSync(() => input.dispatchEvent(new Event('input', { bubbles: true })));
        return input;
      };
      const visibleOpenListRowIds = () => [...editorRootElement.querySelectorAll('[data-testid^="project-row-"]')]
        .map((row) => row.getAttribute('data-testid'));

      const renamedProjectName = 'Hernoemd grachtenpand';
      const searchByNameInput = setOpenListSearchQuery(updatedProjectName);
      assert(
        JSON.stringify(visibleOpenListRowIds()) === JSON.stringify([`project-row-${project.id}`]),
        'Searching by project name in the open list did not isolate the matching project.',
      );
      await runWriterCommand('edit-project-details', {
        id: project.id,
        projectName: renamedProjectName,
        address: updatedProjectAddress,
      });
      await waitForEditor(
        () => !otherTabProjectRow()
          && visibleOpenListRowIds().length === 0
          && editorRootElement.querySelector('[data-testid="empty-project-search"]'),
        'the open project list to remove the renamed project and show the no-results message',
      );
      const noResultsAfterRename = editorRootElement.querySelector('[data-testid="empty-project-search"]');
      const searchAfterRename = editorRootElement.querySelector('[data-testid="input-search-projects"]');
      assert(searchAfterRename === searchByNameInput, 'A cross-tab project rename unmounted the search field.');
      assert(document.activeElement === searchAfterRename, 'A cross-tab project rename moved focus out of the search field.');
      assert(searchAfterRename.value === updatedProjectName, 'The open list did not retain its search query after the cross-tab rename.');
      assert(noResultsAfterRename?.getAttribute('role') === 'status', 'The no-results explanation after rename was not announced as a status.');
      assert(noResultsAfterRename.textContent.includes('Geen opgeslagen projecten gevonden'), 'The cross-tab rename did not show the no-results explanation.');
      assert(noResultsAfterRename.textContent.includes(updatedProjectName), 'The no-results explanation did not include the retained project-name query.');
      assert(noResultsAfterRename.textContent.includes('wis deze om alle projecten te zien'), 'The no-results explanation after rename did not explain how to clear the search.');
      assert(!editorRootElement.querySelector('[data-testid="empty-project-list"]'), 'The cross-tab rename replaced the search explanation with the empty-portfolio state.');
      const clearAfterRename = editorRootElement.querySelector('[data-testid="button-clear-project-search"]');
      assert(clearAfterRename instanceof HTMLButtonElement, 'The open list did not offer a clear-search button after the cross-tab rename.');
      flushSync(() => clearAfterRename.click());
      await waitForEditor(
        () => !editorRootElement.querySelector('[data-testid="empty-project-search"]')
          && otherTabProjectRow()?.textContent.includes(renamedProjectName)
          && otherTabProjectRow()?.textContent.includes(updatedProjectAddress),
        'clearing the search after a cross-tab rename to show the updated project',
      );

      const relocatedProjectAddress = 'Keizersgracht 108';
      const searchByAddressInput = setOpenListSearchQuery(updatedProjectAddress);
      assert(
        JSON.stringify(visibleOpenListRowIds()) === JSON.stringify([`project-row-${project.id}`]),
        'Searching by address in the open list did not isolate the matching project.',
      );
      await runWriterCommand('edit-project-details', {
        id: project.id,
        projectName: renamedProjectName,
        address: relocatedProjectAddress,
      });
      await waitForEditor(
        () => !otherTabProjectRow()
          && visibleOpenListRowIds().length === 0
          && editorRootElement.querySelector('[data-testid="empty-project-search"]'),
        'the open project list to remove the project after an address change and show the no-results message',
      );
      const noResultsAfterAddressChange = editorRootElement.querySelector('[data-testid="empty-project-search"]');
      const searchAfterAddressChange = editorRootElement.querySelector('[data-testid="input-search-projects"]');
      assert(searchAfterAddressChange === searchByAddressInput, 'A cross-tab address change unmounted the search field.');
      assert(document.activeElement === searchAfterAddressChange, 'A cross-tab address change moved focus out of the search field.');
      assert(searchAfterAddressChange.value === updatedProjectAddress, 'The open list did not retain its address query after the cross-tab address change.');
      assert(noResultsAfterAddressChange?.getAttribute('role') === 'status', 'The no-results explanation after an address change was not announced as a status.');
      assert(noResultsAfterAddressChange.textContent.includes('Geen opgeslagen projecten gevonden'), 'The cross-tab address change did not show the no-results explanation.');
      assert(noResultsAfterAddressChange.textContent.includes(updatedProjectAddress), 'The no-results explanation did not include the retained address query.');
      assert(noResultsAfterAddressChange.textContent.includes('wis deze om alle projecten te zien'), 'The no-results explanation after an address change did not explain how to clear the search.');
      assert(!editorRootElement.querySelector('[data-testid="empty-project-list"]'), 'The cross-tab address change replaced the search explanation with the empty-portfolio state.');
      const clearAfterAddressChange = editorRootElement.querySelector('[data-testid="button-clear-project-search"]');
      assert(clearAfterAddressChange instanceof HTMLButtonElement, 'The open list did not offer a clear-search button after the cross-tab address change.');
      flushSync(() => clearAfterAddressChange.click());
      await waitForEditor(
        () => !editorRootElement.querySelector('[data-testid="empty-project-search"]')
          && otherTabProjectRow()?.textContent.includes(renamedProjectName)
          && otherTabProjectRow()?.textContent.includes(relocatedProjectAddress),
        'clearing the search after a cross-tab address change to show the updated project',
      );

      await runWriterCommand('edit-project-details', {
        id: project.id,
        projectName: updatedProjectName,
        address: updatedProjectAddress,
      });
      await waitForEditor(
        () => otherTabProjectRow()?.textContent.includes(updatedProjectName)
          && otherTabProjectRow()?.textContent.includes(updatedProjectAddress),
        'the open project list to restore the fixture details before the deletion check',
      );
    }
    const survivorProject = expectedProjects.beta;
    await waitForEditor(
      () => editorRootElement.querySelector(`[data-testid="project-row-${survivorProject.id}"]`)
        && editorRootElement.querySelector(`[data-testid="status-project-photo-health-${survivorProject.id}"]`)?.textContent === 'Geen ontbrekende foto’s',
      'the surviving project to appear with healthy shared-photo status in the first tab',
    );
    await waitForWriter(
      (documentInWriter) => documentInWriter.querySelector(`[data-testid="project-row-${survivorProject.id}"]`)
        && documentInWriter.querySelector(`[data-testid="status-project-photo-health-${survivorProject.id}"]`)?.textContent === 'Geen ontbrekende foto’s',
      'the surviving project to appear with healthy shared-photo status in the second tab',
    );

    const unrelatedProjectsBeforeDelete = await loadPropertyProjectsWithPhotoHealth();
    const serializeUnrelatedProjects = (snapshot) => JSON.stringify({
      projects: snapshot.projects
        .filter((item) => item.id !== project.id)
        .sort((left, right) => left.id.localeCompare(right.id)),
      photoHealthById: Object.fromEntries(
        Object.entries(snapshot.photoHealthById)
          .filter(([id]) => id !== project.id)
          .sort(([left], [right]) => left.localeCompare(right)),
      ),
    });
    const unrelatedSnapshotBeforeDelete = serializeUnrelatedProjects(unrelatedProjectsBeforeDelete);
    await waitForEditor(
      () => rootElement.querySelector(`[data-testid="project-row-${project.id}"]`)?.textContent.includes(updatedProjectName),
      'the first-tab saved-project list to reflect the renamed project',
    );
    setProjectListSearchQuery(updatedProjectName);
    assert(
      JSON.stringify([...rootElement.querySelectorAll('[data-testid^="project-row-"]')].map((row) => row.getAttribute('data-testid')))
        === JSON.stringify([`project-row-${project.id}`]),
      'Searching in the first tab did not isolate the project that will be deleted.',
    );

    const originalBeforeDelete = await loadPropertyImage(survivorProject.originalKey);
    const survivorResultAction = Object.keys(survivorProject.resultKeys)[0];
    const conceptBeforeDelete = await loadPropertyImage(survivorProject.resultKeys[survivorResultAction]);
    assert(originalBeforeDelete && conceptBeforeDelete, 'The shared-photo deletion fixture did not begin with both referenced images.');
    const sharedPhotoContentsBeforeDelete = {
      original: await originalBeforeDelete.blob.text(),
      concept: await conceptBeforeDelete.blob.text(),
    };

    // The fixture project has intentionally missing photos, so build its backup from the healthy survivor's photos.
    const survivorBackup = await exportPropertyProject(expectedProjects.beta);
    const deletedProjectBackup = {
      ...survivorBackup,
      project: { ...survivorBackup.project, id: project.id, projectName: project.projectName },
    };
    await runWriterCommand('delete-project', { id: project.id });
    await waitForEditor(
      () => !rootElement.querySelector(`[data-testid="project-row-${project.id}"]`)
        && rootElement.querySelector('[data-testid="empty-project-search"]'),
      'the first tab to remove the deleted search match and show the no-results state',
    );
    const noResultsAfterCrossTabDelete = rootElement.querySelector('[data-testid="empty-project-search"]');
    const searchAfterCrossTabDelete = rootElement.querySelector('[data-testid="input-search-projects"]');
    assert(searchAfterCrossTabDelete instanceof HTMLInputElement, 'The first tab search field disappeared after the cross-tab deletion.');
    assert(searchAfterCrossTabDelete.value === updatedProjectName, 'The first tab did not retain its search after the matching project was deleted.');
    assert(noResultsAfterCrossTabDelete.textContent.includes('Geen opgeslagen projecten gevonden'), 'The cross-tab deletion did not show the no-results explanation.');
    assert(noResultsAfterCrossTabDelete.textContent.includes(updatedProjectName), 'The no-results explanation did not retain the deleted project search.');
    assert(!rootElement.querySelector('[data-testid="empty-project-list"]'), 'The cross-tab deletion replaced the search explanation with the generic empty-portfolio state.');
    const clearSearchAfterCrossTabDelete = rootElement.querySelector('[data-testid="button-clear-project-search"]');
    assert(clearSearchAfterCrossTabDelete instanceof HTMLButtonElement, 'The first tab did not offer a way to clear its retained search.');
    flushSync(() => clearSearchAfterCrossTabDelete.click());
    await waitForEditor(
      () => rootElement.querySelector(`[data-testid="project-row-${survivorProject.id}"]`)
        && rootElement.querySelector(`[data-testid="status-project-photo-health-${survivorProject.id}"]`)?.textContent === 'Geen ontbrekende foto’s',
      'clearing the search to restore the unrelated survivor and its photo-health status',
    );
    const restoredRowIds = [...rootElement.querySelectorAll('[data-testid^="project-row-"]')]
      .map((row) => row.getAttribute('data-testid').replace('project-row-', ''))
      .sort();
    const expectedUnrelatedIds = unrelatedProjectsBeforeDelete.projects
      .filter((item) => item.id !== project.id)
      .map((item) => item.id)
      .sort();
    assert(JSON.stringify(restoredRowIds) === JSON.stringify(expectedUnrelatedIds), 'Clearing the search did not restore every unrelated project.');
    const unrelatedProjectsAfterDelete = await loadPropertyProjectsWithPhotoHealth();
    assert(
      serializeUnrelatedProjects(unrelatedProjectsAfterDelete) === unrelatedSnapshotBeforeDelete,
      'Deleting the searched project changed an unrelated project or its photo-health status.',
    );
    await waitForEditor(
      () => editorRootElement.querySelector('[data-testid="status-project-deleted-elsewhere"]')?.textContent.includes(updatedProjectName)
        && editorRootElement.querySelector('[data-testid="button-create-project"]'),
      'the editor to explain that the active project was deleted in the other tab and offer a new project',
    );
    const deletionNotice = editorRootElement.querySelector('[data-testid="status-project-deleted-elsewhere"]');
    assert(deletionNotice?.getAttribute('role') === 'alert', 'The active-project deletion was not announced as an alert.');
    assert(deletionNotice.textContent.includes('niet automatisch hersteld'), 'The deletion message did not make clear that the project would not be restored automatically.');
    const chooseRecoveryFile = async (contents, name) => {
      const recoverButton = editorRootElement.querySelector('[data-testid="button-recover-deleted-project"]');
      assert(recoverButton instanceof HTMLButtonElement && !recoverButton.disabled, 'The deleted-project screen did not offer a backup recovery button.');
      const input = editorRootElement.querySelector('[data-testid="input-import-project"]');
      assert(input instanceof HTMLInputElement, 'The deleted-project screen did not render the backup file input.');
      const transfer = new DataTransfer();
      transfer.items.add(new File([contents], name, { type: 'application/json' }));
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const projectCountBeforeRecovery = (await loadPropertyProjects()).length;
    await chooseRecoveryFile(JSON.stringify(survivorBackup), 'matching-project.realestatex.json');
    await waitForEditor(
      () => editorRootElement.querySelector('[data-testid="dialog-duplicate-import"]'),
      'the deleted-project recovery flow to identify a backup that matches another saved project',
    );
    const duplicateRecoveryDialog = editorRootElement.querySelector('[data-testid="dialog-duplicate-import"]');
    assert(duplicateRecoveryDialog.querySelector('[role="dialog"]'), 'A matching backup did not open an accessible duplicate-project dialog.');
    assert(duplicateRecoveryDialog.textContent.includes(survivorProject.projectName), 'The duplicate-project dialog did not identify the saved project that matches the backup.');
    const openExistingDuplicateButton = duplicateRecoveryDialog.querySelector('[data-testid="button-open-existing-duplicate"]');
    const importAnotherCopyButton = duplicateRecoveryDialog.querySelector('[data-testid="button-import-another-copy"]');
    assert(openExistingDuplicateButton instanceof HTMLButtonElement && !openExistingDuplicateButton.disabled, 'The duplicate-project dialog did not offer the option to open the existing saved project.');
    assert(importAnotherCopyButton instanceof HTMLButtonElement && !importAnotherCopyButton.disabled, 'The duplicate-project dialog did not offer an explicit option to import another copy.');
    assert(editorRootElement.querySelector('[data-testid="status-project-deleted-elsewhere"]'), 'Showing the duplicate-project dialog removed the deleted-project recovery context.');
    assert((await loadPropertyProjects()).length === projectCountBeforeRecovery, 'Checking a matching recovery backup added another saved project.');
    assert(!(await loadPropertyProject(project.id)), 'Checking a matching recovery backup recreated the deleted project.');
    flushSync(() => duplicateRecoveryDialog.querySelector('[data-testid="button-cancel-duplicate-import"]').click());
    await waitForEditor(
      () => !editorRootElement.querySelector('[data-testid="dialog-duplicate-import"]')
        && editorRootElement.querySelector('[data-testid="status-project-deleted-elsewhere"]')
        && editorRootElement.querySelector('[data-testid="button-recover-deleted-project"]'),
      'cancelling the duplicate choice to return to the deleted-project recovery screen',
    );
    await chooseRecoveryFile('this is not a project backup', 'broken.realestatex.json');
    await waitForEditor(
      () => editorRootElement.querySelector('[data-testid="status-recover-project-error"]')?.textContent.includes('Import afgewezen'),
      'the deleted-project screen to explain that the selected backup cannot be imported',
    );
    assert(editorRootElement.querySelector('[data-testid="status-project-deleted-elsewhere"]'), 'A rejected recovery file removed the deletion notice.');
    assert((await loadPropertyProjects()).length === projectCountBeforeRecovery, 'A rejected recovery file added a project.');
    assert(!(await loadPropertyProject(project.id)), 'A rejected recovery file recreated the deleted project.');

    await chooseRecoveryFile(JSON.stringify(deletedProjectBackup), 'deleted-project.realestatex.json');
    await waitForEditor(
      () => !editorRootElement.querySelector('[data-testid="status-project-deleted-elsewhere"]')
        && editorRootElement.querySelector('[data-testid="status-transform-success"]')?.textContent.includes('hersteld'),
      'the backup to be recovered and opened from the deleted-project screen',
    );
    assert(!(await loadPropertyProject(project.id)), 'Recovering a backup recreated the deleted record ID.');
    const recoveredProjects = (await loadPropertyProjects()).filter((item) => item.projectName === project.projectName && item.id !== project.id);
    assert(recoveredProjects.length === 1, 'Recovering a backup did not save exactly one distinct project.');
    assert((await loadPropertyProjects()).length === projectCountBeforeRecovery + 1, 'Recovering a backup changed an unrelated project.');
    await runWriterCommand('delete-project', { id: recoveredProjects[0].id });
    await waitForEditor(
      () => editorRootElement.querySelector('[data-testid="status-project-deleted-elsewhere"]')?.textContent.includes(project.projectName)
        && editorRootElement.querySelector('[data-testid="button-create-project"]'),
      'the editor to return to the deleted-project screen after removing the recovered project',
    );
    const reopenProjectsButton = editorRootElement.querySelector('[data-testid="button-open-projects"]');
    assert(reopenProjectsButton instanceof HTMLButtonElement, 'The deleted-project screen did not offer access to saved projects.');
    flushSync(() => reopenProjectsButton.click());
    await waitForEditor(
      () => !editorRootElement.querySelector(`[data-testid="project-row-${project.id}"]`)
        && editorRootElement.querySelector(`[data-testid="project-row-${survivorProject.id}"]`)
        && editorRootElement.querySelector(`[data-testid="status-project-photo-health-${survivorProject.id}"]`)?.textContent === 'Geen ontbrekende foto’s',
      'the first open project list to remove the deleted project and retain the healthy survivor',
    );
    await waitForWriter(
      (documentInWriter) => !documentInWriter.querySelector(`[data-testid="project-row-${project.id}"]`)
        && documentInWriter.querySelector(`[data-testid="project-row-${survivorProject.id}"]`)
        && documentInWriter.querySelector(`[data-testid="status-project-photo-health-${survivorProject.id}"]`)?.textContent === 'Geen ontbrekende foto’s',
      'the second open project list to remove the deleted project and retain the healthy survivor',
    );
    assert(!(await loadPropertyProject(project.id)), 'The project deleted from the second tab remained in browser storage.');
    let staleProjectUpdateError = '';
    try {
      await updatePropertyProject(project);
    } catch (error) {
      staleProjectUpdateError = error instanceof Error ? error.message : String(error);
    }
    assert(staleProjectUpdateError.includes('bestaat niet meer'), 'Saving stale editor changes after a cross-tab deletion recreated the deleted project.');
    assert(!(await loadPropertyProject(project.id)), 'The deleted project returned after an update from the stale editor.');
    assert(
      JSON.stringify(await loadPropertyProject(survivorProject.id)) === JSON.stringify(survivorProject),
      'Deleting a project in another tab changed the surviving project.',
    );
    const survivingImagesAfterDelete = await loadPropertyProjectImages(survivorProject);
    assert(
      survivingImagesAfterDelete.original
        && (await survivingImagesAfterDelete.original.blob.text()) === sharedPhotoContentsBeforeDelete.original,
      'Deleting a project in another tab removed or changed a source photo still referenced by the survivor.',
    );
    assert(
      survivingImagesAfterDelete.results[survivorResultAction]
        && (await survivingImagesAfterDelete.results[survivorResultAction].blob.text()) === sharedPhotoContentsBeforeDelete.concept,
      'Deleting a project in another tab removed or changed a concept photo still referenced by the survivor.',
    );
    const survivorHealthAfterDelete = await loadPropertyProjectsWithPhotoHealth();
    assert(
      survivorHealthAfterDelete.photoHealthById[survivorProject.id]?.sourcePhoto === 'available'
        && survivorHealthAfterDelete.photoHealthById[survivorProject.id]?.missingConcepts.length === 0,
      'The surviving project showed stale or missing photo-health information after the cross-tab deletion.',
    );

    const sharedPhotoCopy = {
      ...survivorProject,
      id: 'browser-shared-photo-delete-copy',
      projectName: 'Shared photo deletion copy',
    };
    await savePropertyProject(sharedPhotoCopy);
    await deletePropertyProject(sharedPhotoCopy);
    assert(
      JSON.stringify(await loadPropertyProject(survivorProject.id)) === JSON.stringify(survivorProject),
      'Deleting a project that shared photo references changed the remaining project.',
    );
    await assertProjectAndPhotos('beta');
    const projectIdsBeforeCreate = new Set((await loadPropertyProjects()).map((storedProject) => storedProject.id));
    const closeProjectsButton = editorRootElement.querySelector('[data-testid="button-close-projects"]');
    assert(closeProjectsButton instanceof HTMLButtonElement, 'The editor could not return from the saved-project list after the deletion.');
    flushSync(() => closeProjectsButton.click());
    const createProjectButton = editorRootElement.querySelector('[data-testid="button-create-project"]');
    assert(createProjectButton instanceof HTMLButtonElement, 'The deleted-project screen did not offer to create a new project.');
    flushSync(() => createProjectButton.click());
    await waitForEditor(async () => {
      const storedProjects = await loadPropertyProjects();
      return storedProjects.some((storedProject) => !projectIdsBeforeCreate.has(storedProject.id))
        && !await loadPropertyProject(project.id);
    }, 'a new project to be created without restoring the project deleted in the other tab');

    // Photo work that is still running when another tab deletes its project must not restore the project,
    // leave a photo record behind, or replace the deletion explanation with a save message.
    const readImageKeys = () => new Promise((resolve, reject) => {
      const openRequest = indexedDB.open(`realestatex-property-transformer:account:${encodeURIComponent(PROPERTY_STORAGE_TEST_ACCOUNT_ID)}`);
      openRequest.onerror = () => reject(openRequest.error);
      openRequest.onsuccess = () => {
        const database = openRequest.result;
        const keysRequest = database.transaction('images', 'readonly').objectStore('images').getAllKeys();
        keysRequest.onerror = () => { database.close(); reject(keysRequest.error); };
        keysRequest.onsuccess = () => { database.close(); resolve(keysRequest.result.map(String)); };
      };
    });
    const openFixtureInEditor = async (fixture) => {
      await waitForEditor(
        () => editorRootElement.querySelector('[data-testid="button-open-projects"]')?.disabled === false,
        'the saved-project list button to be enabled before the in-flight photo test',
      );
      const list = editorRootElement.querySelector('[data-testid="button-open-projects"]');
      assert(list instanceof HTMLButtonElement, 'The editor did not offer the saved-project list before the in-flight photo test.');
      flushSync(() => list.click());
      await waitForEditor(
        () => editorRootElement.querySelector(`[data-testid="button-open-project-${fixture.id}"]`)?.disabled === false,
        `the in-flight photo fixture ${fixture.id} to be openable`,
      );
      flushSync(() => editorRootElement.querySelector(`[data-testid="button-open-project-${fixture.id}"]`).click());
      await waitForEditor(
        () => editorRootElement.querySelector('img[alt="Originele woningfoto"]') && !editorRootElement.querySelector('[data-testid="dialog-project-manager"]'),
        `the in-flight photo fixture ${fixture.id} to open in the editor`,
      );
    };
    const makeInFlightFixture = async (id) => {
      const fixture = {
        ...expectedProjects.alpha,
        id,
        projectName: `In-flight photo ${id}`,
        originalKey: `${id}-original`,
        resultKeys: {},
        selectedResult: null,
        updatedAt: '2099-11-01T12:00:00.000Z',
      };
      await savePropertyProjectWithImage(fixture, {
        key: fixture.originalKey,
        blob: new Blob([`${id} source`], { type: 'image/png' }),
        label: 'Originele foto',
        mimeType: 'image/png',
        isConcept: false,
        disclaimer: 'Source photo stored locally.',
        createdAt: fixture.updatedAt,
      });
      return fixture;
    };
    const assertDeletionStaysExplained = async (fixture, description) => {
      await waitForEditor(
        () => editorRootElement.querySelector('[data-testid="status-project-deleted-elsewhere"]')?.textContent.includes(fixture.projectName),
        `the editor to explain the deletion before ${description} finishes`,
      );
    };
    const assertNoLateWork = async (fixture, description, orphanPrefix) => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      assert(!(await loadPropertyProject(fixture.id)), `The ${description} restored the project deleted in the other tab.`);
      const orphanKeys = (await readImageKeys()).filter((key) => key.startsWith(orphanPrefix));
      assert(orphanKeys.length === 0, `The ${description} left a photo record behind: ${orphanKeys.join(', ')}.`);
      const notice = editorRootElement.querySelector('[data-testid="status-project-deleted-elsewhere"]');
      assert(notice?.textContent.includes(fixture.projectName), `The ${description} replaced the deletion explanation.`);
      assert(notice.textContent.includes('niet automatisch hersteld'), `The ${description} changed the deletion message.`);
      assert(!editorRootElement.querySelector('[data-testid="status-transform-success"]'), `The ${description} showed a save-success message.`);
      const alerts = [...editorRootElement.querySelectorAll('[role="alert"]')].filter((alert) => alert !== notice);
      assert(alerts.length === 0, `The ${description} showed a misleading error: ${alerts.map((alert) => alert.textContent).join(' | ')}`);
      assert(!editorRootElement.textContent.includes('lokaal opgeslagen.'), `The ${description} showed a save-success message.`);
    };

    const generatingFixture = await makeInFlightFixture('browser-in-flight-generation');
    await openFixtureInEditor(generatingFixture);
    const originalFetch = window.fetch;
    let releaseGeneration;
    let generationRequested = false;
    window.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (!url.includes('/api/property-transformations/virtual-staging')) return originalFetch.call(this, input, init);
      generationRequested = true;
      return new Promise((resolve) => {
        releaseGeneration = () => resolve(new Response(JSON.stringify({
          imageDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
          mimeType: 'image/jpeg',
          isConcept: true,
          disclaimer: 'AI concept, not a factual representation.',
        }), { status: 200, headers: { 'content-type': 'application/json' } }));
      });
    };
    try {
      flushSync(() => editorRootElement.querySelector('[data-testid="button-transform-stage"]').click());
      await waitForEditor(() => generationRequested, 'the concept request to be paused');
      await runWriterCommand('delete-project', { id: generatingFixture.id });
      await assertDeletionStaysExplained(generatingFixture, 'the concept request');
      releaseGeneration();
    } finally {
      window.fetch = originalFetch;
    }
    await assertNoLateWork(generatingFixture, 'late concept response', `${generatingFixture.id}-stage-`);

    const staleConceptFixture = await makeInFlightFixture('browser-stale-concept-visible');
    await openFixtureInEditor(staleConceptFixture);
    let releaseStaleGeneration;
    let staleGenerationRequested = false;
    window.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (!url.includes('/api/property-transformations/virtual-staging')) return originalFetch.call(this, input, init);
      staleGenerationRequested = true;
      return new Promise((resolve) => {
        releaseStaleGeneration = () => resolve(new Response(JSON.stringify({
          imageDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
          mimeType: 'image/jpeg',
          isConcept: true,
          disclaimer: 'AI concept, not a factual representation.',
        }), { status: 200, headers: { 'content-type': 'application/json' } }));
      });
    };
    try {
      flushSync(() => editorRootElement.querySelector('[data-testid="button-transform-stage"]').click());
      await waitForEditor(() => staleGenerationRequested, 'the stale concept request to start');
      await replacePropertySourceImage(staleConceptFixture.id, {
        key: `${staleConceptFixture.id}-replacement`,
        blob: new Blob(['replacement source'], { type: 'image/jpeg' }),
        label: 'Originele foto',
        mimeType: 'image/jpeg',
        isConcept: false,
        disclaimer: 'Replacement source photo stored locally.',
        createdAt: new Date().toISOString(),
      }, false, {});
      releaseStaleGeneration();
      await waitForEditor(
        () => editorRootElement.querySelector('[data-testid="button-save-pending-concept-alternative"]')
          && editorRootElement.querySelector('img[alt="Virtual stage alternatief concept"]'),
        'the rejected generated concept to remain visible with a save option',
      );
      editorRootElement.querySelector('[data-testid="button-compare-pending-concept"]').click();
      await waitForEditor(
        () => editorRootElement.querySelector('[data-testid="input-before-after-split"]'),
        'the generated concept comparison to appear',
      );
      editorRootElement.querySelector('[data-testid="button-save-pending-concept-alternative"]').click();
      await waitForEditor(
        () => editorRootElement.querySelector('[data-testid="section-saved-concept-alternatives"]'),
        'the generated concept to be saved as an alternative',
      );
      const savedStaleConceptProject = await loadPropertyProject(staleConceptFixture.id);
      assert(savedStaleConceptProject.originalKey === `${staleConceptFixture.id}-replacement`, 'Saving the alternative changed the replacement source.');
      assert(!savedStaleConceptProject.resultKeys.stage && savedStaleConceptProject.selectedResult === null, 'Saving the alternative replaced the selected concept.');
      assert(savedStaleConceptProject.alternativeResultKeys.stage.length === 1, 'The generated concept was not saved as a project alternative.');
    } finally {
      window.fetch = originalFetch;
    }
    await deletePropertyProject(await loadPropertyProject(staleConceptFixture.id));

    const uploadingFixture = await makeInFlightFixture('browser-in-flight-upload');
    await openFixtureInEditor(uploadingFixture);
    const jpegCanvas = document.createElement('canvas');
    jpegCanvas.width = 8;
    jpegCanvas.height = 8;
    jpegCanvas.getContext('2d').fillRect(0, 0, 8, 8);
    const jpegBlob = await new Promise((resolve) => jpegCanvas.toBlob(resolve, 'image/jpeg'));
    const originalCreateImageBitmap = window.createImageBitmap;
    let releaseDecode;
    let decodeRequested = false;
    window.createImageBitmap = function (...args) {
      decodeRequested = true;
      return new Promise((resolve, reject) => {
        releaseDecode = () => originalCreateImageBitmap.apply(window, args).then(resolve, reject);
      });
    };
    try {
      const fileInput = editorRootElement.querySelector('[data-testid="input-property-image"]');
      assert(fileInput instanceof HTMLInputElement, 'The editor did not offer a photo replacement input.');
      const transfer = new DataTransfer();
      transfer.items.add(new File([jpegBlob], 'replacement.jpg', { type: 'image/jpeg' }));
      fileInput.files = transfer.files;
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      await waitForEditor(() => decodeRequested, 'the replacement upload to be paused');
      await runWriterCommand('delete-project', { id: uploadingFixture.id });
      await assertDeletionStaysExplained(uploadingFixture, 'the replacement upload');
      releaseDecode();
    } finally {
      window.createImageBitmap = originalCreateImageBitmap;
    }
    await assertNoLateWork(uploadingFixture, 'late replacement upload', `${uploadingFixture.id}-original-`);

    for (const failure of [{ status: 500, label: 'failed' }, { status: 402, label: 'pro-beta-limited' }]) {
      const failingFixture = await makeInFlightFixture(`browser-in-flight-${failure.label}`);
      await openFixtureInEditor(failingFixture);
      let releaseFailure;
      let failureRequested = false;
      window.fetch = function (input, init) {
        const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
        if (!url.includes('/api/property-transformations/virtual-staging')) return originalFetch.call(this, input, init);
        failureRequested = true;
        return new Promise((resolve) => {
          releaseFailure = () => resolve(new Response(JSON.stringify({ error: 'simulated failure' }), {
            status: failure.status,
            headers: { 'content-type': 'application/json' },
          }));
        });
      };
      try {
        flushSync(() => editorRootElement.querySelector('[data-testid="button-transform-stage"]').click());
        await waitForEditor(() => failureRequested, `the ${failure.label} concept request to be paused`);
        await runWriterCommand('delete-project', { id: failingFixture.id });
        await assertDeletionStaysExplained(failingFixture, `the ${failure.label} concept request`);
        releaseFailure();
      } finally {
        window.fetch = originalFetch;
      }
      await assertNoLateWork(failingFixture, `late ${failure.label} concept response`, `${failingFixture.id}-stage-`);
    }

    // A sleeping editor misses the deletion broadcast; waking it must detect the missing record without recreating it.
    const sleepingFixture = await makeInFlightFixture('browser-sleeping-deleted-project');
    await openFixtureInEditor(sleepingFixture);
    simulatedVisibilityState = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    await runWriterCommand('delete-project-without-notification', { id: sleepingFixture.id });
    assert(!(await loadPropertyProject(sleepingFixture.id)), 'The second tab did not delete the project while the editor slept.');
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert(
      !editorRootElement.querySelector('[data-testid="status-project-deleted-elsewhere"]'),
      'The sleeping editor noticed the deletion before it became visible.',
    );
    let sleepingStaleSaveError = '';
    try {
      await updatePropertyProject(sleepingFixture);
    } catch (error) {
      sleepingStaleSaveError = error instanceof Error ? error.message : String(error);
    }
    assert(sleepingStaleSaveError.includes('bestaat niet meer'), 'Saving stale sleeping-editor state recreated the deleted project.');
    simulatedVisibilityState = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await assertDeletionStaysExplained(sleepingFixture, 'the sleeping editor waking');
    assert(editorRootElement.querySelector('[data-testid="button-recover-deleted-project"]'), 'The woken editor did not offer backup recovery.');
    assert(editorRootElement.querySelector('[data-testid="button-create-project"]'), 'The woken editor did not offer a new project.');
    await assertNoLateWork(sleepingFixture, 'sleeping editor wake-up', `${sleepingFixture.id}-stage-`);
  } finally {
    window.__simulateSleepingPhotoListTab = false;
    if (originalVisibilityDescriptor) {
      Object.defineProperty(document, 'visibilityState', originalVisibilityDescriptor);
    } else {
      delete document.visibilityState;
    }
    unsubscribe();
    writer?.close();
    await deletePropertyImage('browser-cross-tab-restored-original');
    root.unmount();
    editorRoot.unmount();
    editorQueryClient.clear();
  }
}

async function runPortfolioRestoreSuite() {
  const params = new URLSearchParams(location.search);
  const expectedEngine = normalizeExpectedEngine(params.get('expectedEngine'));
  const nativeEngine = detectNativeBrowserEngine();
  if (expectedEngine) {
    assert(
      nativeEngine === expectedEngine,
      `Expected portfolio restore suite to run in ${expectedEngine}, but navigator.userAgent resolved to ${nativeEngine} (${navigator.userAgent}).`,
    );
  }
  const engineGuidance = restoreBrowserProfiles[nativeEngine].guidance;
  result.textContent = `Running native ${nativeEngine} portfolio restore checks…`;

  await clearTestAccountStorage();
  for (const key of ['alpha-original', 'alpha-stage', 'beta-original', 'beta-dusk']) {
    await saveImage(key);
  }
  await savePropertyProject(expectedProjects.alpha);
  await savePropertyProject(expectedProjects.beta);

  const portfolioArchive = await exportPropertyPortfolio(await loadPropertyProjects());
  assert(portfolioArchive.format === 'realestatex-property-portfolio', 'The portfolio export used an unexpected format.');
  assert(portfolioArchive.projects.length === 2, 'The portfolio export did not include every saved project.');

  await deletePropertyProject(expectedProjects.alpha);
  await assertProjectList([expectedProjects.beta.id]);
  await assertProjectAndPhotos('beta');

  const nativeErrors = {};
  for (const mode of ['sync', 'request']) {
    for (const name of ['QuotaExceededError', 'NS_ERROR_DOM_QUOTA_REACHED', 'NotAllowedError', 'SecurityError', 'UnknownError', 'InvalidStateError']) {
      const message = await simulatePortfolioWriteFailure(portfolioArchive, name, 'native', mode);
      const expectedPrefix = name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED'
        ? 'Onvoldoende opslagruimte beschikbaar in je browser'
        : name === 'UnknownError' || name === 'InvalidStateError'
          ? 'Toegang tot lokale opslag is geblokkeerd of tijdelijk niet beschikbaar'
          : 'Toegang tot lokale opslag is geblokkeerd';
      assert(message.startsWith(expectedPrefix), `${nativeEngine}/${mode}/${name} did not retain the original error cause: ${message}`);
      assert(message.includes(engineGuidance), `${nativeEngine}/${mode}/${name} did not include ${nativeEngine} guidance (${engineGuidance}): ${message}`);
      if (mode === 'request') nativeErrors[name] = message;
    }
  }
  nativeErrors.ConstraintError = await simulatePortfolioWriteFailure(portfolioArchive, 'ConstraintError', 'native', 'request');

  assert(
    nativeErrors.QuotaExceededError.includes('Verwijder alleen ongebruikte projecten waarvan je een back-up hebt'),
    `${nativeEngine} quota failure did not include practical space-saving guidance: ${nativeErrors.QuotaExceededError}`,
  );
  assert(
    nativeErrors.SecurityError.includes('Sta siteopslag toe in je browserinstellingen')
      && nativeErrors.NotAllowedError.includes('Sta siteopslag toe in je browserinstellingen'),
    `${nativeEngine} storage-access failure did not explain how to re-enable browser storage.`,
  );
  assert(
    nativeErrors.UnknownError.includes('tijdelijk niet beschikbaar')
      && !nativeErrors.UnknownError.includes('Onvoldoende opslagruimte')
      && !nativeErrors.UnknownError.includes('Toegang tot lokale opslag is geblokkeerd. Sta'),
    `${nativeEngine} ambiguous storage error was misclassified: ${nativeErrors.UnknownError}`,
  );
  assert(
    nativeErrors.ConstraintError.includes('fout bij het opslaan in browseropslag')
      && !nativeErrors.ConstraintError.includes('Onvoldoende opslagruimte')
      && !nativeErrors.ConstraintError.includes('Toegang tot lokale opslag is geblokkeerd'),
    `${nativeEngine} unrelated IndexedDB error was misclassified: ${nativeErrors.ConstraintError}`,
  );

  for (const mode of ['sync', 'request']) {
    for (const name of ['SecurityError', 'NotAllowedError', 'UnknownError', 'InvalidStateError']) {
      const message = await simulatePortfolioOpenFailure(portfolioArchive, name, 'native', mode);
      const expectedPrefix = name === 'UnknownError' || name === 'InvalidStateError'
        ? 'Toegang tot lokale opslag is geblokkeerd of tijdelijk niet beschikbaar'
        : 'Toegang tot lokale opslag is geblokkeerd';
      assert(message.startsWith(expectedPrefix), `${nativeEngine}/open/${mode}/${name} did not retain the open error cause: ${message}`);
    }
  }
  await simulatePortfolioOpenFailure(portfolioArchive, 'blocked', 'native', 'blocked');

  // Verify the native engine renders the error alert and retry control clearly.
  for (const errorMessage of [nativeErrors.QuotaExceededError, nativeErrors.SecurityError, nativeErrors.NotAllowedError]) {
    runSavedProjectSearchUiChecks(errorMessage);
  }

  // Confirm that after every failed restore rolled back cleanly, a real restore succeeds.
  const restoredProjects = await importPropertyPortfolio(portfolioArchive);
  assert(restoredProjects.length === 2, `${nativeEngine} portfolio restore did not add both saved projects after rollback checks.`);
  await assertProjectList([expectedProjects.beta.id, ...restoredProjects.map((project) => project.id)]);
  for (const [keyName, original] of Object.entries(expectedProjects)) {
    const restored = restoredProjects.find((project) => project.projectName === original.projectName);
    assert(restored, `${nativeEngine} portfolio restore omitted ${original.projectName}.`);
    const images = await loadPropertyProjectImages(restored);
    assert(images.original && (await images.original.blob.text()) === imagePayloads[`${keyName}-original`].text, `${nativeEngine} portfolio restore altered ${original.projectName}'s source photo.`);
    const resultAction = Object.keys(original.resultKeys)[0];
    assert(images.results[resultAction] && (await images.results[resultAction].blob.text()) === imagePayloads[original.resultKeys[resultAction]].text, `${nativeEngine} portfolio restore altered ${original.projectName}'s concept.`);
  }
  await assertProjectAndPhotos('beta');

  result.dataset.status = 'passed';
  result.textContent = `Passed (${nativeEngine}): native portfolio restore rollback and guidance checks passed for quota, storage-access, blocked-open, and constraint errors with zero leaked projects or images (${engineGuidance}).`;
}

async function runCrossTabProjectUpdateSuite() {
  const params = new URLSearchParams(location.search);
  const disableBroadcastChannel = params.get('disableBroadcastChannel') === '1';
  if (disableBroadcastChannel) {
    try { delete window.BroadcastChannel; } catch { /* ignore */ }
    try {
      Object.defineProperty(window, 'BroadcastChannel', {
        configurable: true,
        writable: true,
        value: undefined,
      });
    } catch { /* ignore */ }
  }
  const expectedEngine = normalizeExpectedEngine(params.get('expectedEngine'));
  const nativeEngine = detectNativeBrowserEngine();
  if (expectedEngine) {
    assert(
      nativeEngine === expectedEngine,
      `Expected cross-tab project update suite to run in ${expectedEngine}, but navigator.userAgent resolved to ${nativeEngine} (${navigator.userAgent}).`,
    );
  }
  const transportLabel = disableBroadcastChannel ? 'storage-event fallback' : 'native cross-tab notifications';
  result.textContent = `Preparing ${nativeEngine} cross-tab project update fixture (${transportLabel})…`;

  await clearTestAccountStorage();
  const project = makeProject({
    id: 'project-cross-tab-details',
    name: 'Grachtenpand Oorspronkelijk',
    originalKey: 'cross-tab-details-original',
    resultAction: 'stage',
    resultKey: 'cross-tab-details-stage',
    style: 'modern',
    splitRatio: 45,
    flipHorizontal: false,
    purchasePrice: 430000,
    renovationCost: 42000,
    acquisitionCost: 11500,
    estimatedValue: 545000,
    monthlyRent: 2650,
    unitFlip: true,
    checklist: [
      ['ct-survey', 'Inspect foundation', true],
      ['ct-permit', 'Confirm permit', false],
    ],
  });
  project.address = 'Herengracht 10';
  project.updatedAt = '2026-10-01T10:00:00.000Z';

  await savePropertyProjectWithImage(project, {
    key: project.originalKey,
    blob: new Blob(['cross-tab details source photo'], { type: 'image/png' }),
    label: 'Originele foto',
    mimeType: 'image/png',
    isConcept: false,
    disclaimer: 'Source photo stored locally.',
    createdAt: '2026-10-01T10:00:00.000Z',
  });
  await savePropertyImage({
    key: project.resultKeys.stage,
    blob: new Blob(['cross-tab details concept photo'], { type: 'image/jpeg' }),
    label: 'Virtual stage',
    mimeType: 'image/jpeg',
    isConcept: true,
    disclaimer: 'AI concept, not a factual representation.',
    createdAt: '2026-10-01T10:00:00.000Z',
  });
  await saveImage('beta-original');
  await saveImage('beta-dusk');
  await savePropertyProject(expectedProjects.beta);

  const projectBefore = await loadPropertyProject(project.id);
  assert(projectBefore, 'The cross-tab details project was not saved.');
  const photosBefore = await loadPropertyProjectImages(projectBefore);
  const sourceContentBefore = await photosBefore.original?.blob.text();
  const conceptContentBefore = await photosBefore.results.stage?.blob.text();
  assert(sourceContentBefore === 'cross-tab details source photo', 'The initial source photo did not match.');
  assert(conceptContentBefore === 'cross-tab details concept photo', 'The initial concept photo did not match.');
  const healthBefore = await loadPropertyProjectsWithPhotoHealth();
  const projectHealthBefore = healthBefore.photoHealthById[project.id];
  assert(
    projectHealthBefore?.sourcePhoto === 'available' && projectHealthBefore.missingConcepts.length === 0,
    `The initial project photo-health status was not healthy: ${JSON.stringify(projectHealthBefore)}.`,
  );
  const betaSnapshotBefore = JSON.stringify({
    project: await loadPropertyProject(expectedProjects.beta.id),
    health: healthBefore.photoHealthById[expectedProjects.beta.id],
  });

  const editorRootElement = document.querySelector('#editor-cross-tab-photo-test-root');
  assert(editorRootElement instanceof HTMLElement, 'Missing #editor-cross-tab-photo-test-root container.');
  const editorRoot = createRoot(editorRootElement);
  const editorQueryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  editorRoot.render(
    React.createElement(QueryClientProvider, { client: editorQueryClient },
      React.createElement(Router, null,
        React.createElement(PropertyTransformer, {
          accountId: PROPERTY_STORAGE_TEST_ACCOUNT_ID,
          userEmail: '',
        }),
      ),
    ),
  );

  const waitUntil = async (predicate, description) => {
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      if (await predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`Timed out waiting for ${description}.`);
  };

  await waitUntil(
    () => editorRootElement.querySelector('[data-testid="button-open-projects"]'),
    'the project-list button in the first tab',
  );
  flushSync(() => {
    editorRootElement.querySelector('[data-testid="button-open-projects"]').click();
  });
  const readRow = () => {
    const row = editorRootElement.querySelector(`[data-testid="project-row-${project.id}"]`);
    const health = editorRootElement.querySelector(`[data-testid="status-project-photo-health-${project.id}"]`);
    return row
      ? { text: row.textContent ?? '', photoHealth: health?.textContent ?? '' }
      : null;
  };
  await waitUntil(() => {
    const row = readRow();
    return Boolean(
      row
      && row.text.includes(project.projectName)
      && row.text.includes(project.address)
      && row.photoHealth === 'Geen ontbrekende foto’s',
    );
  }, 'the first tab saved-project list to display the initial project and healthy photo status');

  const loadNonce = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  window.__crossTabProjectUpdateTest = {
    projectId: project.id,
    nativeEngine,
    transportLabel,
    loadNonce,
    broadcastChannelDisabled: typeof BroadcastChannel === 'undefined',
    readProjectRow() {
      return readRow();
    },
    async verifyUpdatedProject({ expectedName, expectedAddress, expectedWriterPhotoHealth }) {
      const row = readRow();
      assert(row, 'The updated project row disappeared from the first tab.');
      assert(
        row.text.includes(expectedName) && row.text.includes(expectedAddress),
        `The first tab open project list did not show "${expectedName}" and "${expectedAddress}". Row text: "${row.text}".`,
      );
      assert(
        row.photoHealth === 'Geen ontbrekende foto’s',
        `The first tab photo-health label changed unexpectedly to "${row.photoHealth}".`,
      );
      if (expectedWriterPhotoHealth) {
        assert(
          row.photoHealth === expectedWriterPhotoHealth,
          `The two open project lists showed different photo-health labels: "${row.photoHealth}" vs "${expectedWriterPhotoHealth}".`,
        );
      }
      const projectAfter = await loadPropertyProject(project.id);
      assert(projectAfter, 'The updated project disappeared from IndexedDB.');
      assert(projectAfter.projectName === expectedName, `Expected saved projectName "${expectedName}", got "${projectAfter.projectName}".`);
      assert(projectAfter.address === expectedAddress, `Expected saved address "${expectedAddress}", got "${projectAfter.address}".`);
      assert(
        projectAfter.originalKey === projectBefore.originalKey
          && JSON.stringify(projectAfter.resultKeys) === JSON.stringify(projectBefore.resultKeys)
          && projectAfter.selectedResult === projectBefore.selectedResult,
        'Updating project name/address across tabs changed its photo references.',
      );
      const photosAfter = await loadPropertyProjectImages(projectAfter);
      assert(
        await photosAfter.original?.blob.text() === sourceContentBefore,
        'Updating project name/address across tabs changed its source photo bytes.',
      );
      assert(
        await photosAfter.results.stage?.blob.text() === conceptContentBefore,
        'Updating project name/address across tabs changed its concept photo bytes.',
      );
      const healthAfter = await loadPropertyProjectsWithPhotoHealth();
      assert(
        JSON.stringify(healthAfter.photoHealthById[project.id]) === JSON.stringify(projectHealthBefore),
        'Updating project name/address across tabs changed its photo-health status.',
      );
      const betaSnapshotAfter = JSON.stringify({
        project: await loadPropertyProject(expectedProjects.beta.id),
        health: healthAfter.photoHealthById[expectedProjects.beta.id],
      });
      assert(betaSnapshotAfter === betaSnapshotBefore, 'Updating one project across tabs altered an unrelated saved project.');
      const summary = `Passed (${nativeEngine}, ${transportLabel}): two open saved-project lists stayed in sync without reload after updating project name and address; photo references, photo bytes, and photo-health status stayed unchanged.`;
      result.dataset.status = 'passed';
      result.textContent = summary;
      return summary;
    },
  };

  result.dataset.status = 'ready';
  result.textContent = `Ready (${nativeEngine}, ${transportLabel}): waiting for second tab project update.`;
}

async function run() {
  const mode = new URLSearchParams(location.search).get('mode');
  if (mode === 'portfolio-restore') {
    await runPortfolioRestoreSuite();
    return;
  }
  if (mode === 'cross-tab-project-update') {
    await runCrossTabProjectUpdateSuite();
    return;
  }
  const phase = sessionStorage.getItem(phaseKey);

  if (!phase) {
    result.textContent = 'Saving two projects and four photos…';
    for (const key of Object.keys(imagePayloads)) await saveImage(key);
    await savePropertyProject(expectedProjects.alpha);
    await savePropertyProject(expectedProjects.beta);
    result.textContent = 'Projects saved; reloading browser page…';
    sessionStorage.setItem(phaseKey, 'created');
    location.reload();
    return;
  }

  if (phase === 'created') {
    result.textContent = 'Checking both projects after reload…';
    await assertProjectList([expectedProjects.alpha.id, expectedProjects.beta.id]);
    await assertProjectAndPhotos('alpha');
    await assertProjectAndPhotos('beta');
    const completePhotoHealth = await loadPropertyProjectsWithPhotoHealth();
    assert(completePhotoHealth.photoHealthById[expectedProjects.alpha.id]?.sourcePhoto === 'available', 'A saved source photo was shown as missing in the list status.');
    assert(completePhotoHealth.photoHealthById[expectedProjects.alpha.id]?.missingConcepts.length === 0, 'An available concept photo was shown as missing in the list status.');

    const archive = await exportPropertyProject(expectedProjects.alpha);
    sessionStorage.setItem('property-transfer-archive', JSON.stringify(archive));
    const portfolioArchive = await exportPropertyPortfolio(await loadPropertyProjects());
    assert(portfolioArchive.format === 'realestatex-property-portfolio', 'The portfolio export used an unexpected format.');
    assert(portfolioArchive.projects.length === 2, 'The portfolio export did not include every saved project.');
    assert(portfolioArchive.projects.every((projectArchive) => projectArchive.images.length === 2), 'The portfolio export omitted a source photo or generated concept.');
    sessionStorage.setItem('property-portfolio-archive', JSON.stringify(portfolioArchive));
    await assertFailedProjectDeletePreservesData(expectedProjects.alpha);
    await deletePropertyProject(expectedProjects.alpha);
    assert(!(await loadPropertyProject(expectedProjects.alpha.id)), 'Deleted project A is still stored.');
    await assertProjectList([expectedProjects.beta.id]);
    for (const key of [expectedProjects.alpha.originalKey, ...Object.values(expectedProjects.alpha.resultKeys)]) {
      assert(!(await loadPropertyImage(key)), `Deleted project A left behind image ${key}.`);
    }
    await assertProjectAndPhotos('beta');

    sessionStorage.setItem(phaseKey, 'deleted');
    location.reload();
    return;
  }

  if (phase === 'deleted') {
    result.textContent = 'Checking surviving project after deletion and reload…';
    assert(!(await loadPropertyProject(expectedProjects.alpha.id)), 'Deleted project A returned after another reload.');
    await assertProjectList([expectedProjects.beta.id]);
    for (const key of [expectedProjects.alpha.originalKey, ...Object.values(expectedProjects.alpha.resultKeys)]) {
      assert(!(await loadPropertyImage(key)), `Image ${key} returned after deletion and reload.`);
    }
    await assertProjectAndPhotos('beta');

    const serializedPortfolio = sessionStorage.getItem('property-portfolio-archive');
    assert(serializedPortfolio, 'Portfolio export fixture was not retained for the restore test.');
    const portfolioArchive = JSON.parse(serializedPortfolio);
    const preview = await previewPropertyPortfolio(portfolioArchive);
    assert(preview.projects.every(({ name, photoCount, conceptCount }, index) =>
      name === portfolioArchive.projects[index].project.projectName && photoCount === 1 && conceptCount === 1),
    'The preview did not show the verified source photos and concepts separately.');
    await assertProjectList([expectedProjects.beta.id]);
    const damaged = structuredClone(portfolioArchive);
    damaged.projects[1].images[0].sha256 = '0'.repeat(64);
    await previewPropertyPortfolio(damaged).then(
      () => { throw new Error('A damaged photo was accepted for confirmation.'); },
      error => assert(error.message.includes('beschadigd'), 'Missing photo integrity error.'),
    );
    await assertProjectList([expectedProjects.beta.id]);
    const invalidPortfolio = structuredClone(portfolioArchive);
    invalidPortfolio.projects[1].images = invalidPortfolio.projects[1].images.filter(
      (image) => image.key !== invalidPortfolio.projects[1].project.originalKey,
    );
    let invalidPortfolioError = '';
    try {
      await importPropertyPortfolio(invalidPortfolio);
    } catch (error) {
      invalidPortfolioError = error instanceof Error ? error.message : String(error);
    }
    assert(invalidPortfolioError.includes('bronfoto ontbreekt'), 'A portfolio with one invalid project was not rejected with a clear error.');
    await assertProjectList([expectedProjects.beta.id]);

    const portfolioRestoreFailureErrors = {};
    // All variants run against real Chromium IndexedDB with simulated browser
    // identities/request errors. This does NOT claim native WebKit/Firefox runs.
    for (const browser of Object.keys(restoreBrowserProfiles)) {
      for (const mode of ['sync', 'request']) {
        for (const name of ['QuotaExceededError', 'NS_ERROR_DOM_QUOTA_REACHED', 'NotAllowedError', 'SecurityError', 'UnknownError', 'InvalidStateError']) {
          const message = await simulatePortfolioWriteFailure(portfolioArchive, name, browser, mode);
          const expectedPrefix = name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED'
            ? 'Onvoldoende opslagruimte beschikbaar in je browser'
            : name === 'UnknownError' || name === 'InvalidStateError'
              ? 'Toegang tot lokale opslag is geblokkeerd of tijdelijk niet beschikbaar'
              : 'Toegang tot lokale opslag is geblokkeerd';
          assert(message.startsWith(expectedPrefix), `${browser}/${mode}/${name} did not retain the original error cause: ${message}`);
          if (browser === 'chromium' && mode === 'sync') portfolioRestoreFailureErrors[name] = message;
          if (browser === 'webkit' && mode === 'request') portfolioRestoreFailureErrors[`WebKit${name}`] = message;
        }
      }
    }
    portfolioRestoreFailureErrors.ConstraintError = await simulatePortfolioWriteFailure(portfolioArchive, 'ConstraintError', 'chromium', 'request');
    assert(
      portfolioRestoreFailureErrors.QuotaExceededError.includes('Onvoldoende opslagruimte beschikbaar in je browser')
        && portfolioRestoreFailureErrors.QuotaExceededError.includes('Verwijder alleen ongebruikte projecten waarvan je een back-up hebt'),
      `A quota failure did not give practical space-saving guidance: ${portfolioRestoreFailureErrors.QuotaExceededError}`,
    );
    assert(
      portfolioRestoreFailureErrors.SecurityError.includes('Toegang tot lokale opslag is geblokkeerd')
        && portfolioRestoreFailureErrors.SecurityError.includes('Sta siteopslag toe in je browserinstellingen'),
      `A permission failure did not explain how to restore browser-storage access: ${portfolioRestoreFailureErrors.SecurityError}`,
    );
    assert(
      portfolioRestoreFailureErrors.NotAllowedError.includes('Toegang tot lokale opslag is geblokkeerd')
        && portfolioRestoreFailureErrors.NotAllowedError.includes('Sta siteopslag toe in je browserinstellingen'),
      `A browser-specific access failure did not explain how to restore browser-storage access: ${portfolioRestoreFailureErrors.NotAllowedError}`,
    );
    assert(
      portfolioRestoreFailureErrors.UnknownError.includes('tijdelijk niet beschikbaar')
        && !portfolioRestoreFailureErrors.UnknownError.includes('Onvoldoende opslagruimte')
        && !portfolioRestoreFailureErrors.UnknownError.includes('Toegang tot lokale opslag is geblokkeerd. Sta'),
      `An ambiguous browser error was incorrectly identified as quota or permission failure: ${portfolioRestoreFailureErrors.UnknownError}`,
    );
    assert(
      portfolioRestoreFailureErrors.ConstraintError.includes('fout bij het opslaan in browseropslag')
        && !portfolioRestoreFailureErrors.ConstraintError.includes('Onvoldoende opslagruimte')
        && !portfolioRestoreFailureErrors.ConstraintError.includes('Toegang tot lokale opslag is geblokkeerd'),
      `An unrelated IndexedDB error was incorrectly identified as a quota or permission problem: ${portfolioRestoreFailureErrors.ConstraintError}`,
    );
    sessionStorage.setItem('property-portfolio-write-failure-errors', JSON.stringify(portfolioRestoreFailureErrors));

    const portfolioImports = await importPropertyPortfolio(portfolioArchive);
    assert(portfolioImports.length === 2, 'Portfolio restore did not add every saved project.');
    assert(portfolioImports.every((project) => !Object.values(expectedProjects).some((expected) => expected.id === project.id)), 'Portfolio restore reused a source project ID.');
    const restoredByName = new Map(portfolioImports.map((project) => [project.projectName, project]));
    for (const [name, original] of Object.entries(expectedProjects)) {
      const restored = restoredByName.get(original.projectName);
      assert(restored, `Portfolio restore omitted ${original.projectName}.`);
      const images = await loadPropertyProjectImages(restored);
      assert(images.original && (await images.original.blob.text()) === imagePayloads[`${name}-original`].text, `Portfolio restore changed or omitted ${original.projectName}'s source photo.`);
      const resultAction = Object.keys(original.resultKeys)[0];
      assert(images.results[resultAction] && (await images.results[resultAction].blob.text()) === imagePayloads[Object.keys(original.resultKeys).map((key) => original.resultKeys[key])[0]].text, `Portfolio restore changed or omitted ${original.projectName}'s concept.`);
    }
    const importedAlphaFromPortfolio = portfolioImports.find((project) => project.projectName === expectedProjects.alpha.projectName);
    assert(importedAlphaFromPortfolio, 'Portfolio restore did not include the expected alpha project.');
    assert((await findMatchingSavedPropertyProject(portfolioArchive.projects.find((item) => item.project.projectName === expectedProjects.alpha.projectName)))?.id === importedAlphaFromPortfolio.id, 'An imported portfolio project was not recognized as a matching project.');
    sessionStorage.setItem('property-portfolio-imported-ids', JSON.stringify(portfolioImports.map((project) => project.id)));

    const serializedArchive = sessionStorage.getItem('property-transfer-archive');
    assert(serializedArchive, 'Project export fixture was not retained for the import test.');
    const archive = JSON.parse(serializedArchive);
    assert((await findMatchingSavedPropertyProject(archive))?.id === importedAlphaFromPortfolio.id, 'A single-project archive did not match its copy restored from the portfolio.');
    const incompleteArchive = structuredClone(archive);
    incompleteArchive.images = incompleteArchive.images.filter((image) => image.key !== expectedProjects.alpha.originalKey);
    let incompleteError = '';
    try {
      await importPropertyProject(incompleteArchive);
    } catch (error) {
      incompleteError = error instanceof Error ? error.message : String(error);
    }
    assert(incompleteError.includes('bronfoto ontbreekt'), 'An export without its source photo was not rejected with a clear error.');
    await assertProjectList([expectedProjects.beta.id, ...portfolioImports.map((project) => project.id)]);

    const damagedArchive = structuredClone(archive);
    damagedArchive.images[0].blobBase64 = btoa('altered image bytes');
    let damagedError = '';
    try {
      await importPropertyProject(damagedArchive);
    } catch (error) {
      damagedError = error instanceof Error ? error.message : String(error);
    }
    assert(damagedError.includes('beschadigd'), 'An archive with modified image bytes was not rejected with a clear error.');
    await assertProjectList([expectedProjects.beta.id, ...portfolioImports.map((project) => project.id)]);

    const imported = await importPropertyProject(archive);
    assert(imported.id !== expectedProjects.alpha.id, 'Import overwrote or reused the source project ID.');
    assert([imported.id, importedAlphaFromPortfolio.id].includes((await findMatchingSavedPropertyProject(archive))?.id), 'A saved import was not recognized as a matching project.');
    const editedArchive = structuredClone(archive);
    editedArchive.project.notes += ' edited';
    assert(!(await findMatchingSavedPropertyProject(editedArchive)), 'An archive with different project details was treated as a duplicate.');
    const changedPhotoArchive = structuredClone(archive);
    const changedPhotoBytes = new TextEncoder().encode('different but validly checksummed photo data');
    changedPhotoArchive.images[0].blobBase64 = btoa(String.fromCharCode(...changedPhotoBytes));
    const changedPhotoDigest = await crypto.subtle.digest('SHA-256', changedPhotoBytes);
    changedPhotoArchive.images[0].sha256 = [...new Uint8Array(changedPhotoDigest)]
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
    assert(!(await findMatchingSavedPropertyProject(changedPhotoArchive)), 'An archive with different photo contents was treated as a duplicate.');
    const secondCopy = await importPropertyProject(archive);
    assert(secondCopy.id !== imported.id, 'Importing another copy did not create a separate project.');
    const matchingCopies = [imported.id, secondCopy.id, importedAlphaFromPortfolio.id];
    assert(matchingCopies.includes((await findMatchingSavedPropertyProject(archive))?.id), 'Duplicate detection failed after an intentional extra copy was imported.');
    const comparable = (project) => {
      const copy = { ...project };
      delete copy.id;
      delete copy.originalKey;
      delete copy.resultKeys;
      return copy;
    };
    assert(JSON.stringify(comparable(imported)) === JSON.stringify(comparable(expectedProjects.alpha)), 'Imported project settings, checklist, or units changed.');
    const importedPhotos = await loadPropertyProjectImages(imported);
    assert(importedPhotos.original?.key === imported.originalKey, 'The imported source photo could not be reopened.');
    assert((await importedPhotos.original.blob.text()) === imagePayloads['alpha-original'].text, 'The imported source photo content changed.');
    assert(importedPhotos.results.stage?.key === imported.resultKeys.stage, 'The imported generated concept could not be reopened.');
    assert((await importedPhotos.results.stage.blob.text()) === imagePayloads['alpha-stage'].text, 'The imported generated concept content changed.');
    sessionStorage.setItem('property-transfer-imported-id', imported.id);
    sessionStorage.setItem('property-transfer-second-copy-id', secondCopy.id);
    sessionStorage.setItem(phaseKey, 'imported');
    location.reload();
    return;
  }

  if (phase === 'imported') {
    const portfolioRestoreFailureErrors = JSON.parse(sessionStorage.getItem('property-portfolio-write-failure-errors') ?? '{}');
    assert(
      portfolioRestoreFailureErrors.QuotaExceededError?.includes('Onvoldoende opslagruimte beschikbaar in je browser')
        && portfolioRestoreFailureErrors.SecurityError?.includes('Toegang tot lokale opslag is geblokkeerd')
        && portfolioRestoreFailureErrors.NS_ERROR_DOM_QUOTA_REACHED?.includes('Onvoldoende opslagruimte beschikbaar in je browser')
        && portfolioRestoreFailureErrors.NotAllowedError?.includes('Toegang tot lokale opslag is geblokkeerd')
        && portfolioRestoreFailureErrors.UnknownError?.includes('tijdelijk niet beschikbaar')
        && /er is niets toegevoegd/i.test(portfolioRestoreFailureErrors.ConstraintError ?? ''),
      'The portfolio restore failure messages were not retained for the user-interface check.',
    );
    const importedId = sessionStorage.getItem('property-transfer-imported-id');
    const secondCopyId = sessionStorage.getItem('property-transfer-second-copy-id');
    assert(importedId, 'Imported project ID was not retained across the reload.');
    assert(secondCopyId, 'Intentional extra-copy ID was not retained across the reload.');
    const portfolioImportedIds = JSON.parse(sessionStorage.getItem('property-portfolio-imported-ids') ?? '[]');
    assert(portfolioImportedIds.length === 2, 'Portfolio import IDs were not retained across the reload.');
    for (const id of portfolioImportedIds) {
      const restoredProject = await loadPropertyProject(id);
      assert(restoredProject, 'A portfolio project was not available after reload.');
      const restoredImages = await loadPropertyProjectImages(restoredProject);
      assert(restoredImages.original && restoredImages.results[Object.keys(restoredProject.resultKeys)[0]], 'A portfolio photo or concept was missing after reload.');
    }
    const imported = await loadPropertyProject(importedId);
    assert(imported, 'Imported project was not available after reload.');
    const comparable = (project) => {
      const copy = { ...project };
      delete copy.id;
      delete copy.originalKey;
      delete copy.resultKeys;
      return copy;
    };
    assert(JSON.stringify(comparable(imported)) === JSON.stringify(comparable(expectedProjects.alpha)), 'Imported project settings changed after reload.');
    const importedPhotos = await loadPropertyProjectImages(imported);
    assert((await importedPhotos.original?.blob.text()) === imagePayloads['alpha-original'].text, 'Imported source photo did not survive reload.');
    assert((await importedPhotos.results.stage?.blob.text()) === imagePayloads['alpha-stage'].text, 'Imported generated concept did not survive reload.');
    assert((await loadPropertyProject(secondCopyId)), 'The intentional extra copy was not available after reload.');
    await assertProjectList([expectedProjects.beta.id, importedId, secondCopyId, ...portfolioImportedIds]);
    for (const error of Object.values(portfolioRestoreFailureErrors)) {
      runSavedProjectSearchUiChecks(error);
    }

    const recoveryProject = makeProject({
      id: 'project-recovery',
      name: 'Photo recovery fixture',
      originalKey: 'recovery-original',
      resultAction: 'stage',
      resultKey: 'recovery-stage',
      style: 'industrial',
      splitRatio: 71,
      flipHorizontal: true,
      purchasePrice: 384000,
      renovationCost: 46250,
      acquisitionCost: 10750,
      estimatedValue: 498000,
      monthlyRent: 2180,
      unitFlip: true,
      checklist: [
        ['recovery-inspect', 'Inspect roof', true],
        ['recovery-contract', 'Confirm contractor', false],
      ],
    });
    recoveryProject.updatedAt = '2026-09-28T00:00:00.000Z';
    await savePropertyProjectWithImage(recoveryProject, {
      key: 'recovery-original',
      blob: new Blob([imagePayloads['recovery-original'].text], { type: 'image/png' }),
      label: imagePayloads['recovery-original'].label,
      mimeType: 'image/png',
      isConcept: false,
      disclaimer: 'Source photo stored locally.',
      createdAt: '2026-09-28T00:00:00.000Z',
    });
    await saveImage('recovery-stage');
    await removeImageForTest('recovery-stage');
    const missingConceptHealth = await loadPropertyProjectsWithPhotoHealth();
    assert(missingConceptHealth.photoHealthById[recoveryProject.id]?.sourcePhoto === 'available', 'Removing a concept changed the source-photo status.');
    assert(missingConceptHealth.photoHealthById[recoveryProject.id]?.missingConcepts.includes('stage'), 'Removing a concept did not refresh the saved-project status.');
    await removeImageForTest('recovery-original');
    const missingImages = await loadPropertyProjectImages(recoveryProject);
    assert(missingImages.missingOriginal, 'A missing source image was not identified.');
    assert(missingImages.missingConcepts.includes('stage'), 'A missing concept image was not identified.');
    assert(!missingImages.results.stage, 'A missing concept was returned as if its image existed.');
    assert(recoveryProject.selectedResult === 'stage', 'The selected scenario changed when its image went missing.');
    const missingPhotoHealth = await loadPropertyProjectsWithPhotoHealth();
    assert(missingPhotoHealth.photoHealthById[recoveryProject.id]?.sourcePhoto === 'missing', 'Removing the source photo did not refresh the saved-project status.');
    assert(missingPhotoHealth.photoHealthById[recoveryProject.id]?.missingConcepts.includes('stage'), 'The list status hid a missing concept when the source photo was also missing.');

    const restoredProject = { ...recoveryProject, originalKey: 'recovery-restored-original', updatedAt: '2026-09-28T00:01:00.000Z' };
    await savePropertyProjectWithImage(restoredProject, {
      key: 'recovery-restored-original',
      blob: new Blob(['replacement source photo'], { type: 'image/png' }),
      label: 'Originele foto',
      mimeType: 'image/png',
      isConcept: false,
      disclaimer: 'Source photo stored locally.',
      createdAt: '2026-09-28T00:01:00.000Z',
    });
    const storedRecovery = await loadPropertyProject(recoveryProject.id);
    assert(storedRecovery?.originalKey === 'recovery-restored-original', 'Replacement source photo was not saved with the project.');
    const settingsOnly = (project) => {
      const settings = { ...project };
      delete settings.originalKey;
      delete settings.updatedAt;
      return settings;
    };
    const storedSettings = settingsOnly(storedRecovery);
    const expectedSettings = settingsOnly(recoveryProject);
    assert(JSON.stringify(storedSettings) === JSON.stringify(expectedSettings), 'Source-photo recovery changed saved project settings.');
    const restoredImages = await loadPropertyProjectImages(storedRecovery);
    assert(restoredImages.original?.key === 'recovery-restored-original', 'Replacement source photo could not be loaded.');
    assert(restoredImages.missingConcepts.includes('stage'), 'Restoring the source photo hid the still-missing concept image.');
    assert(storedRecovery.selectedResult === 'stage', 'Restoring the source photo changed the selected scenario.');
    const recoveredPhotoHealth = await loadPropertyProjectsWithPhotoHealth();
    assert(recoveredPhotoHealth.photoHealthById[recoveryProject.id]?.sourcePhoto === 'available', 'Restoring the source photo did not clear its missing status.');
    assert(recoveredPhotoHealth.photoHealthById[recoveryProject.id]?.missingConcepts.includes('stage'), 'Restoring the source photo incorrectly cleared the missing concept status.');

    await saveImage('recovery-stage');
    const addedConceptHealth = await loadPropertyProjectsWithPhotoHealth();
    assert(addedConceptHealth.photoHealthById[recoveryProject.id]?.missingConcepts.length === 0, 'Adding the concept photo did not clear its missing status.');
    await removeImageForTest('recovery-stage');
    {
      // Two tabs hold the same loaded snapshot (base) and edit different or identical fields.
      const stored = await loadPropertyProject(recoveryProject.id);
      const base = structuredClone(stored);
      const tabA = { ...stored, projectName: 'Tab A name', updatedAt: new Date().toISOString() };
      const tabB = { ...stored, notes: 'Tab B notes', monthlyRent: 4321, roiFields: { ...stored.roiFields, monthlyRent: 4321 }, updatedAt: new Date().toISOString() };
      await updatePropertyProject(tabA, base);
      const mergedB = await updatePropertyProject(tabB, base);
      const afterMerge = await loadPropertyProject(recoveryProject.id);
      assert(afterMerge.projectName === 'Tab A name', 'A concurrent edit of the project name from another tab was reverted.');
      assert(afterMerge.notes === 'Tab B notes' && afterMerge.monthlyRent === 4321, 'The second tab did not keep its own edits.');
      assert(mergedB.projectName === 'Tab A name', 'The saved result did not include the other tab’s project name.');
      assert(afterMerge.originalKey === stored.originalKey && JSON.stringify(afterMerge.resultKeys) === JSON.stringify(stored.resultKeys), 'Merging project details changed photo references.');
      // Conflicting edits of the same field are reported and nothing is overwritten.
      const conflictingEdit = { ...stored, projectName: 'Tab B conflicting name', updatedAt: new Date().toISOString() };
      let conflictError = null;
      try { await updatePropertyProject(conflictingEdit, base); } catch (error) { conflictError = error; }
      assert(conflictError instanceof PropertyProjectConflictError && conflictError.fields.includes('projectName'), 'A conflicting edit of the same field was not identified.');
      assert((await loadPropertyProject(recoveryProject.id)).projectName === 'Tab A name', 'A conflicting edit overwrote the other tab’s project name.');
    }
    await runCrossTabPhotoHealthChecks();
    await runStartupStorageFailureChecks();
    result.dataset.status = 'passed';
    result.textContent = 'Passed: two open project lists stayed current after one tab deleted a project; the open editor explained the active-project deletion and created a separate new project without restoring it. The remaining project and shared photos stayed unchanged. The open editor and project list also refresh photo previews and warnings after cross-tab changes without overwriting in-progress edits. A failed startup storage read offered a retry without saving a placeholder, and retrying reloaded the saved project and photo. Portfolio restore, search, ordering, export, and import checks also passed.';
    return;
  }

  throw new Error(`Unknown test phase: ${phase}`);
}

run().catch((error) => {
  result.dataset.status = 'failed';
  result.textContent = error instanceof Error ? error.stack ?? error.message : String(error);
});

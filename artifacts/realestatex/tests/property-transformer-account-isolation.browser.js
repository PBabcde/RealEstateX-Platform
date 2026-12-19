import { createPropertyProjectStorage, deletePropertyProject, loadPropertyProjects, savePropertyImage, savePropertyProjectWithImage } from '../src/lib/property-transformer-db.ts';
import { PROPERTY_STORAGE_TEST_ACCOUNT_ID } from './property-storage-test-account.ts';

const result = document.querySelector('#test-result');
const secondAccountId = 'photo-recovery-secondary-test';
const accountA = createPropertyProjectStorage(PROPERTY_STORAGE_TEST_ACCOUNT_ID);
const accountB = createPropertyProjectStorage(secondAccountId);
const crossTabAccountIds = {
  a: 'property-privacy-cross-tab-account-a',
  b: 'property-privacy-cross-tab-account-b',
};
const legacyProject = {
  id: 'legacy-account-claim-project',
  address: '18 Old Harbor Road',
  municipality: 'Gorinchem',
  projectName: 'Legacy account claim fixture',
  notes: 'Project stored before account-level browser isolation.',
  selectedStyle: 'modern',
  originalKey: 'legacy-account-claim-source',
  resultKeys: { stage: 'legacy-account-claim-stage' },
  selectedResult: 'stage',
  purchasePrice: 195000,
  renovationCost: 18000,
  acquisitionCost: 4500,
  estimatedValue: 245000,
  monthlyRent: 1250,
  splitRatio: 63,
  flipHorizontal: false,
  roiFields: {
    purchasePrice: 195000,
    renovationCost: 18000,
    acquisitionCost: 4500,
    estimatedValue: 245000,
    monthlyRent: 1250,
  },
  units: [{ id: 'legacy-account-claim-unit', label: 'Unit A', area: 62, value: 245000, flipped: false }],
  checklist: [{ id: 'legacy-account-claim-check', label: 'Confirm measurements', done: true }],
  updatedAt: '2026-10-05T12:00:00.000Z',
};

function image(key, content, isConcept) {
  return {
    key,
    blob: new Blob([content], { type: 'image/png' }),
    label: isConcept ? 'Virtual stage' : 'Originele foto',
    mimeType: 'image/png',
    isConcept,
    disclaimer: isConcept ? 'AI-concept, not a factual representation.' : 'Source photo stored locally.',
    createdAt: legacyProject.updatedAt,
  };
}

function crossTabProject(accountKey) {
  const projectId = 'privacy-cross-tab-shared-project';
  const label = accountKey === 'a' ? 'Account A' : 'Account B';
  const purchasePrice = accountKey === 'a' ? 210000 : 315000;
  return {
    ...legacyProject,
    id: projectId,
    address: accountKey === 'a' ? '11 Private A Street' : '22 Private B Street',
    municipality: accountKey === 'a' ? 'Utrecht' : 'Leiden',
    projectName: `${label} private project`,
    notes: `${label} confidential backup notes`,
    purchasePrice,
    estimatedValue: purchasePrice + 50000,
    roiFields: { ...legacyProject.roiFields, purchasePrice, estimatedValue: purchasePrice + 50000 },
    units: [{ id: `${accountKey}-private-unit`, label: `${label} unit`, area: accountKey === 'a' ? 61 : 84, value: purchasePrice + 50000, flipped: false }],
    originalKey: 'privacy-cross-tab-shared-source',
    resultKeys: { stage: 'privacy-cross-tab-shared-concept' },
    selectedResult: 'stage',
  };
}

async function crossTabImage(key, marker, isConcept) {
  const color = marker.includes('account-a')
    ? (isConcept ? '#e06b45' : '#426f9c')
    : (isConcept ? '#a04c8e' : '#56816a');
  const canvas = document.createElement('canvas');
  canvas.width = 12;
  canvas.height = 12;
  const context = canvas.getContext('2d');
  assert(context, 'The browser could not create a canvas for the account-specific photo fixture.');
  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((value) => value ? resolve(value) : reject(new Error('The browser could not encode the account-specific photo fixture.')), 'image/png');
  });
  return {
    key,
    blob,
    label: isConcept ? marker : `${marker} source`,
    mimeType: 'image/png',
    isConcept,
    disclaimer: isConcept ? 'AI-concept, not a factual representation.' : 'Source photo stored locally.',
    createdAt: legacyProject.updatedAt,
  };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitFor(condition, description, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${description}.`);
}

async function prepare() {
  for (const project of await loadPropertyProjects()) await deletePropertyProject(project);
  for (const project of await accountA.loadPropertyProjects()) await accountA.deletePropertyProject(project);
  for (const project of await accountB.loadPropertyProjects()) await accountB.deletePropertyProject(project);
  await savePropertyProjectWithImage(legacyProject, image(legacyProject.originalKey, 'private legacy source bytes', false));
  await savePropertyImage(image(legacyProject.resultKeys.stage, 'private legacy concept bytes', true));

  window.__accountIsolationTest = {
    accountA,
    accountB,
    async listA() { return accountA.loadPropertyProjects(); },
    async listB() { return accountB.loadPropertyProjects(); },
    async legacyStatusA() { return accountA.getLegacyProjectClaimStatus(); },
    async legacyStatusB() { return accountB.getLegacyProjectClaimStatus(); },
    async legacyProjectRecord() { return loadPropertyProjects().then((projects) => projects.find((project) => project.id === legacyProject.id)); },
  };

  result.dataset.status = 'fixture-ready';
  result.textContent = 'Unclaimed local project prepared; opening the signed-in studio…';
  history.replaceState(null, '', '/property-transformer');
  await import('../src/main.tsx');
  result.dataset.status = 'app-started';
}

async function runCrossTabAccountScope() {
  const params = new URLSearchParams(location.search);
  const accountKey = params.get('account');
  assert(accountKey === 'a' || accountKey === 'b', 'The cross-tab account fixture received an invalid account scope.');
  const accountId = crossTabAccountIds[accountKey];
  const foreignKey = accountKey === 'a' ? 'b' : 'a';
  const project = crossTabProject(accountKey);
  const foreignProject = crossTabProject(foreignKey);
  const storage = createPropertyProjectStorage(accountId);

  if (params.get('seed') === '1') {
    for (const key of ['a', 'b']) {
      const fixture = crossTabProject(key);
      const scopedStorage = createPropertyProjectStorage(crossTabAccountIds[key]);
      await scopedStorage.deletePropertyProject(fixture);
      await scopedStorage.deletePropertyImage(fixture.originalKey);
      await scopedStorage.deletePropertyImage(fixture.resultKeys.stage);
      const marker = `privacy-${key === 'a' ? 'account-a' : 'account-b'}`;
      await scopedStorage.savePropertyProjectWithImage(
        fixture,
        await crossTabImage(fixture.originalKey, `${marker}-source`, false),
      );
      await scopedStorage.savePropertyImage(
        await crossTabImage(fixture.resultKeys.stage, `${marker}-concept`, true),
      );
    }
  }

  await import('./signed-in-auth.fixture.ts');
  assert(typeof window.__setPropertyTestUser === 'function', 'The cross-tab test could not configure its account identity.');
  window.__setPropertyTestUser(accountId, null);

  let notificationCount = 0;
  storage.subscribePropertyStorageChanges(() => { notificationCount += 1; });
  window.__accountIsolationCrossTabTest = {
    accountId,
    project,
    foreignProject,
    sourceMarker: `privacy-${accountKey === 'a' ? 'account-a' : 'account-b'}-source`,
    conceptMarker: `privacy-${accountKey === 'a' ? 'account-a' : 'account-b'}-concept`,
    foreignSourceMarker: `privacy-${foreignKey === 'a' ? 'account-a' : 'account-b'}-source`,
    foreignConceptMarker: `privacy-${foreignKey === 'a' ? 'account-a' : 'account-b'}-concept`,
    readOwnStorage: async () => {
      const [storedProject, source, concept] = await Promise.all([
        storage.loadPropertyProject(project.id),
        storage.loadPropertyImage(project.originalKey),
        storage.loadPropertyImage(project.resultKeys.stage),
      ]);
      const toBase64 = async (blob) => {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = '';
        for (const byte of bytes) binary += String.fromCharCode(byte);
        return btoa(binary);
      };
      return {
        projectId: storedProject?.id,
        projectName: storedProject?.projectName,
        address: storedProject?.address,
        municipality: storedProject?.municipality,
        originalKey: storedProject?.originalKey,
        conceptKey: storedProject?.resultKeys.stage,
        project: storedProject,
        sourceBytesBase64: source ? await toBase64(source.blob) : undefined,
        conceptBytesBase64: concept ? await toBase64(concept.blob) : undefined,
        sourceLabel: source?.label,
        conceptLabel: concept?.label,
        sourceMimeType: source?.mimeType,
        conceptMimeType: concept?.mimeType,
        sourceIsConcept: source?.isConcept,
        conceptIsConcept: concept?.isConcept,
      };
    },
    exportOwnArchives: async () => {
      const ownProject = await storage.loadPropertyProject(project.id);
      if (!ownProject) throw new Error('The account-scoped exporter could not load its own project.');
      return {
        project: await storage.exportPropertyProject(ownProject),
        portfolio: await storage.exportPropertyPortfolio([ownProject]),
      };
    },
    getNotificationCount: () => notificationCount,
    resetNotifications: () => { notificationCount = 0; },
    renameOwnProject: async (projectName) => {
      const storedProject = await storage.loadPropertyProject(project.id);
      if (!storedProject) throw new Error('The account-scoped writer could not load its own project.');
      await storage.savePropertyProject({ ...storedProject, projectName, updatedAt: new Date().toISOString() });
    },
    deleteOwnProject: async () => {
      const storedProject = await storage.loadPropertyProject(project.id);
      if (!storedProject) throw new Error('The account-scoped writer could not load its own project for deletion.');
      await storage.deletePropertyProject(storedProject);
    },
  };

  result.dataset.status = 'fixture-ready';
  result.textContent = `Account ${accountKey.toUpperCase()} project and photo fixture ready; opening its signed-in studio…`;
  history.replaceState(null, '', '/property-transformer');
  await import('../src/main.tsx');
  result.dataset.status = 'app-started';
}

async function run() {
  await prepare();
  await waitFor(() => document.querySelector('[data-testid="button-open-projects"]'), 'the signed-in studio');
  document.querySelector('[data-testid="button-open-projects"]').click();
  await waitFor(() => document.querySelector('[data-testid="button-claim-legacy-projects"]'), 'the explicit legacy-claim action');

  const dialog = document.querySelector('[data-testid="dialog-project-manager"]');
  assert(dialog, 'The project manager did not open.');
  assert(!dialog.textContent.includes(legacyProject.projectName), 'Unclaimed legacy project details were shown before the account owner claimed them.');
  assert(!dialog.textContent.includes(legacyProject.address), 'The unclaimed legacy address was shown before the account owner claimed it.');
  assert(await accountA.loadPropertyProjects().then((projects) => projects.length === 0), 'Account A could see a legacy project before claiming it.');
  assert(await accountB.loadPropertyProjects().then((projects) => projects.length === 0), 'Account B could see a legacy project before claiming it.');
  const beforeClaim = await accountA.getLegacyProjectClaimStatus();
  assert(beforeClaim.status === 'available' && beforeClaim.projectCount === 1, 'The unclaimed legacy project was not reported as available for an explicit claim.');

  document.querySelector('[data-testid="button-claim-legacy-projects"]').click();
  await waitFor(() => {
    const notice = document.querySelector('[data-testid="status-project-transfer-notice"]');
    const rows = Array.from(document.querySelectorAll('[data-testid^="project-row-"]'));
    return notice?.textContent.includes('aan deze account gekoppeld') && rows.some((row) => row.textContent.includes(legacyProject.projectName));
  }, 'the legacy project to appear only after explicit claim');

  const claimedProjects = await accountA.loadPropertyProjects();
  const claimedProject = claimedProjects.find((project) => project.projectName === legacyProject.projectName);
  assert(claimedProject, 'The claimed project was not copied into Account A storage.');
  const claimedImages = await accountA.loadPropertyProjectImages(claimedProject);
  assert((await claimedImages.original?.blob.text()) === 'private legacy source bytes', 'The claimed source image was not copied into Account A storage.');
  assert((await claimedImages.results.stage?.blob.text()) === 'private legacy concept bytes', 'The claimed concept image was not copied into Account A storage.');
  const statusA = await accountA.getLegacyProjectClaimStatus();
  const statusB = await accountB.getLegacyProjectClaimStatus();
  assert(statusA.status === 'claimed', 'The legacy claim was not recorded for Account A.');
  assert(statusB.status === 'unavailable' && statusB.projectCount === 0, 'Account B learned legacy project details after Account A claimed them.');
  assert((await accountB.claimLegacyPropertyProjects()).status === 'unavailable', 'Account B was allowed to claim Account A legacy projects.');
  assert(!(await accountB.loadPropertyProjects()).some((project) => project.projectName === legacyProject.projectName), 'Account B can read Account A legacy project details.');
  assert(!(await accountB.loadPropertyImage(claimedProject.originalKey)), 'Account B can read Account A image bytes.');

  const objectUrlsCreated = [];
  const objectUrlsRevoked = [];
  const createNative = URL.createObjectURL.bind(URL);
  const revokeNative = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (blob) => {
    const url = createNative(blob);
    objectUrlsCreated.push(url);
    return url;
  };
  URL.revokeObjectURL = (url) => {
    objectUrlsRevoked.push(url);
    revokeNative(url);
  };

  document.querySelector(`[data-testid="button-open-project-${claimedProject.id}"]`).click();
  await waitFor(() => Array.from(document.querySelectorAll('img')).filter((element) => element.src.startsWith('blob:')).length >= 2, 'the claimed project photos to load');
  const activeObjectUrls = Array.from(document.querySelectorAll('img'))
    .map((element) => element.src)
    .filter((url) => url.startsWith('blob:'));
  assert(activeObjectUrls.every((url) => objectUrlsCreated.includes(url)), 'The displayed project images were not tracked as active object URLs.');
  assert(activeObjectUrls.every((url) => !objectUrlsRevoked.includes(url)), 'Opening the Account A project revoked its own preview URLs before the account switch.');

  assert(typeof window.__setPropertyTestUser === 'function', 'The test auth fixture could not switch accounts.');
  window.__setPropertyTestUser(secondAccountId, null);
  await waitFor(async () => {
    const projects = await accountB.loadPropertyProjects();
    return projects.length > 0 && document.body.textContent.includes('Start met één listingfoto');
  }, 'the studio to load Account B local storage');
  await waitFor(() => activeObjectUrls.every((url) => objectUrlsRevoked.includes(url)), 'Account A image object URLs to be revoked on account switch');
  await waitFor(() => document.querySelector('[data-testid="button-open-projects"]'), 'the project-list button for Account B');
  document.querySelector('[data-testid="button-open-projects"]').click();
  await waitFor(() => document.querySelector('[data-testid="dialog-project-manager"]'), 'Account B project manager');
  const accountBDialog = document.querySelector('[data-testid="dialog-project-manager"]');
  assert(!accountBDialog.textContent.includes(legacyProject.projectName), 'Account B saw Account A project details after switching accounts.');
  assert(!(await accountB.loadPropertyProjects()).some((project) => project.projectName === legacyProject.projectName), 'Account B storage contains Account A projects after switching.');
  assert((await accountA.loadPropertyProjects()).some((project) => project.projectName === legacyProject.projectName), 'Switching accounts removed Account A project data.');

  document.querySelector('[data-testid="button-close-projects"]')?.click();
  window.__setPropertyTestUser(PROPERTY_STORAGE_TEST_ACCOUNT_ID, null);
  await waitFor(() => {
    const photos = Array.from(document.querySelectorAll('img')).filter((element) => element.src.startsWith('blob:'));
    return photos.length >= 2;
  }, 'Account A project photos to load again');
  const emptyProject = {
    ...legacyProject,
    id: 'account-a-delayed-photo-empty-project',
    projectName: 'Account A delayed-photo empty project',
    originalKey: '',
    resultKeys: {},
    selectedResult: null,
    updatedAt: new Date().toISOString(),
  };
  await accountA.savePropertyProject(emptyProject);
  document.querySelector('[data-testid="button-open-projects"]').click();
  await waitFor(() => document.querySelector(`[data-testid="button-open-project-${emptyProject.id}"]`), 'the empty Account A project to appear');
  document.querySelector(`[data-testid="button-open-project-${emptyProject.id}"]`).click();
  await waitFor(() => !document.querySelector('[data-testid="dialog-project-manager"]'), 'the empty Account A project to open');
  document.querySelector('[data-testid="button-open-projects"]').click();
  await waitFor(() => document.querySelector(`[data-testid="button-open-project-${claimedProject.id}"]`), 'Account A saved project to reopen');

  const delayedPhotoRead = { paused: false, release: null, intercepted: false };
  const nativeObjectStoreGet = IDBObjectStore.prototype.get;
  IDBObjectStore.prototype.get = function(key, ...options) {
    const request = nativeObjectStoreGet.call(this, key, ...options);
    if (this.name === 'images' && key === claimedProject.originalKey && !delayedPhotoRead.intercepted) {
      delayedPhotoRead.intercepted = true;
      queueMicrotask(() => {
        const onSuccess = request.onsuccess;
        request.onsuccess = (event) => {
          delayedPhotoRead.paused = true;
          delayedPhotoRead.release = () => onSuccess.call(request, event);
        };
      });
    }
    return request;
  };
  const lateUrlStart = objectUrlsCreated.length;
  const reopenButton = document.querySelector(`[data-testid="button-open-project-${claimedProject.id}"]`);
  assert(reopenButton && !reopenButton.disabled, 'The saved Account A project was not available for reopening.');
  reopenButton.click();
  await waitFor(() => delayedPhotoRead.intercepted, `Account A image read to start (key: ${claimedProject.originalKey})`, 5000);
  await waitFor(() => delayedPhotoRead.paused, 'Account A photo read to pause before returning');
  assert(delayedPhotoRead.intercepted && delayedPhotoRead.release, 'The test did not pause the account-scoped photo read.');
  window.__setPropertyTestUser(secondAccountId, null);
  await waitFor(() => document.body.textContent.includes('Start met één listingfoto')
    && Boolean(document.querySelector('[data-testid="button-open-projects"]'))
    && !Array.from(document.querySelectorAll('input')).some((input) => input.value === emptyProject.projectName),
  'Account B studio to load during the paused photo read');
  delayedPhotoRead.release();
  await waitFor(
    () => objectUrlsCreated.length >= lateUrlStart + 2
      && objectUrlsCreated.slice(lateUrlStart).every((url) => objectUrlsRevoked.includes(url)),
    'late Account A preview URLs to be revoked',
  );
  IDBObjectStore.prototype.get = nativeObjectStoreGet;
  const lateAccountUrls = objectUrlsCreated.slice(lateUrlStart);
  assert(
    !Array.from(document.querySelectorAll('img')).some((element) => lateAccountUrls.includes(element.src)),
    'An Account A image appeared in Account B after the delayed read completed.',
  );
  assert(
    lateAccountUrls.every((url) => objectUrlsRevoked.includes(url)),
    'A temporary object URL created by the delayed Account A read was not revoked.',
  );

  URL.createObjectURL = createNative;
  URL.revokeObjectURL = revokeNative;
  result.dataset.status = 'passed';
  result.textContent = 'Passed: unclaimed projects stayed hidden until claimed; account project data and photos stayed isolated; rendered and delayed photo URLs were revoked on account switch.';
}

const fail = (error) => {
  result.dataset.status = 'failed';
  const reason = error instanceof Error ? error.stack ?? error.message : String(error);
  result.textContent = `${reason}\nPage: ${document.body.innerText.slice(0, 1600)}`;
};

if (new URLSearchParams(location.search).get('crossTab') === '1') {
  runCrossTabAccountScope().catch(fail);
} else {
  run().catch(fail);
}

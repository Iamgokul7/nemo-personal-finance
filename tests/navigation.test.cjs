const assert = require('node:assert/strict');
const { existsSync, readFileSync, readdirSync } = require('node:fs');
const { dirname, resolve } = require('node:path');
const test = require('node:test');
const { loadTypeScript, root } = require('./loadTypeScript.cjs');

const { mainTabs, getMainTab, getFloatingTabGeometry, updateFloatingScroll } =
  loadTypeScript('src/navigation/mainTabs.ts');
const { colors } = loadTypeScript('src/theme/colors.ts');

test('Expo Router resolves all Android paths into the intended layout and supplies a not-found route', () => {
  const build = resolve(dirname(require.resolve('expo-router/package.json')), 'build');
  const { getRoutes } = require(resolve(build, 'getRoutes'));
  const { getNavigationConfig } = require(resolve(build, 'getLinkingConfig'));
  const { getStateFromPath } = require(resolve(build, 'fork/getStateFromPath'));
  const context = Object.assign(() => ({ default: () => null }), {
    keys: () => readdirSync(resolve(root, 'app'), { recursive: true })
      .filter((name) => name.endsWith('.tsx')).map((name) => `./${name.replaceAll('\\', '/')}`),
  });
  const routes = getRoutes(context, { platform: 'android', ignoreEntryPoints: true, importMode: 'lazy' });
  const config = getNavigationConfig(routes, true, { sitemap: false, notFound: true });
  for (const [group, names] of [
    ['(main)', mainTabs.map(({ name }) => name)],
    ['onboarding', ['welcome', 'profile', 'income', 'expenses', 'savings', 'goal', 'review']],
  ]) {
    for (const name of names) {
      const path = group === 'onboarding' ? `/onboarding/${name}` : `/${name}`;
      const route = getStateFromPath(path, config).routes[0].state.routes[0];
      assert.equal(route.name, group, path);
      assert.deepEqual(route.state.routes, [{ name, path }]);
    }
  }
  const fallback = getStateFromPath('/invalid-nemo-route', config).routes[0].state.routes[0];
  assert.equal(fallback.name, '+not-found');
});

test('one group owns the five main URLs and onboarding has a separate stack', () => {
  assert.deepEqual(mainTabs.map(({ href }) => href), ['/home', '/budget', '/goals', '/assistant', '/profile']);
  const group = resolve(root, 'app/(main)');
  assert.deepEqual(readdirSync(group).sort(), ['_layout.tsx', ...mainTabs.map(({ name }) => `${name}.tsx`)].sort());

  for (const tab of mainTabs) {
    assert.equal(getMainTab(tab.href), tab);
    assert.equal(getMainTab(tab.name), tab);
    assert.equal(existsSync(resolve(root, `app/${tab.name}.tsx`)), false);
  }
  assert.equal(getMainTab('/onboarding/profile'), undefined);
  assert.equal(getMainTab('/missing'), undefined);
  assert.equal(getMainTab(undefined), undefined);

  const shell = readFileSync(resolve(root, 'src/navigation/MainAppShell.tsx'), 'utf8');
  assert.match(shell, /backBehavior="history"/);
  assert.match(shell, /completed && !keyboardOpen/);
  const layout = readFileSync(resolve(root, 'app/_layout.tsx'), 'utf8');
  assert.match(layout, /name="onboarding"/);
  assert.match(layout, /name="\(main\)"/);
  const onboarding = readFileSync(resolve(root, 'app/onboarding/_layout.tsx'), 'utf8');
  assert.doesNotMatch(onboarding, /MainAppShell|FloatingTabBar/);
});

test('onboarding completion awaits persistence before replacing review with Home', () => {
  const step = readFileSync(resolve(root, 'src/onboarding/OnboardingStep.tsx'), 'utf8');
  assert.match(step, /const saved = await onComplete\(\)/);
  assert.match(step, /if \(saved\)\s*\{\s*router\.replace\('\/home'\)/);
  const home = readFileSync(resolve(root, 'app/(main)/home.tsx'), 'utf8');
  assert.match(home, /const ready = useOnboardingStore\(\(state\) => state\.ready\)/);
  assert.match(home, /if \(!ready\)\s*\{[\s\S]*Opening your financial picture[\s\S]*hydrate\(\)/);
});

test('navigation compacts after scrolling down and expands on up-scroll or near the top', () => {
  let state = updateFloatingScroll({ compact: false, anchor: 0 }, 32);
  assert.equal(state.compact, false);
  state = updateFloatingScroll(state, 85);
  assert.equal(state.compact, true);
  state = updateFloatingScroll(state, 101);
  assert.equal(updateFloatingScroll(state, 92).compact, true);
  state = updateFloatingScroll(state, 80);
  assert.equal(state.compact, false);
  assert.equal(updateFloatingScroll(state, 85).compact, false);
  state = updateFloatingScroll(state, 114);
  assert.equal(state.compact, true);
  assert.equal(updateFloatingScroll(state, 16).compact, false);
  assert.equal(updateFloatingScroll(state, NaN), state);
});

test('floating geometry fits small screens and preserves touch height and clearance in both themes', () => {
  const small = getFloatingTabGeometry(320, 1, 48, 4);
  const scaled = getFloatingTabGeometry(320, 2, 48, 4);
  assert.ok(small.expandedWidth <= 320);
  assert.ok(small.compactWidth < small.expandedWidth);
  assert.ok(small.compactHeight - 10 >= 48);
  assert.ok(small.expandedHeight > small.compactHeight);
  assert.ok(scaled.expandedHeight > small.expandedHeight);
  assert.equal(scaled.compactHeight, small.compactHeight);
  assert.notEqual(colors.light.navigationSurface, colors.dark.navigationSurface);
  for (const mode of ['light', 'dark']) assert.match(colors[mode].navigationSurface, /^#[a-f\d]{8}$/i);
});

test('light and dark text, warnings and control outlines meet contrast targets', () => {
  const rgb = (hex) => hex.slice(1, 7).match(/../g).map((value) => parseInt(value, 16) / 255);
  const luminance = (channels) => channels.reduce((sum, channel, index) => {
    const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    return sum + linear * [0.2126, 0.7152, 0.0722][index];
  }, 0);
  const contrast = (first, second) => {
    const [one, two] = [luminance(first), luminance(second)].sort((a, b) => b - a);
    return (one + 0.05) / (two + 0.05);
  };
  for (const [mode, palette] of Object.entries(colors)) {
    for (const role of ['text', 'textMuted', 'warning', 'danger', 'accent']) {
      for (const surface of ['background', 'surface', 'surfaceMuted']) {
        assert.ok(contrast(rgb(palette[role]), rgb(palette[surface])) >= 4.5, `${mode}: ${role} on ${surface}`);
      }
    }
    assert.ok(contrast(rgb(palette.onAccent), rgb(palette.accent)) >= 4.5, `${mode}: primary button`);
    for (const surface of ['background', 'surface']) {
      assert.ok(contrast(rgb(palette.controlBorder), rgb(palette[surface])) >= 3, `${mode}: control boundary`);
    }
    const alpha = parseInt(palette.navigationSurface.slice(7), 16) / 255;
    const nav = rgb(palette.navigationSurface).map((value, i) => value * alpha + rgb(palette.background)[i] * (1 - alpha));
    assert.ok(contrast(rgb(palette.textMuted), nav) >= 4.5, `${mode}: navigation label`);
  }
});

test('a saved theme change preserves onboarding finances and every other stored record', async () => {
  const disk = new Map([
    ['nemo.voice.v1', '{"preference":"female","voiceOutputEnabled":true}'],
    ['nemo.budget.v1.INR', 'saved budget'],
    ['nemo.goals.v1', 'saved goals'],
    ['nemo.assistant.v1', 'saved chat'],
  ]);
  const writes = [];
  const storage = {
    getItem: async (key) => disk.get(key) ?? null,
    setItem: async (key, data) => { writes.push(key); disk.set(key, data); },
  };
  const { initialDraft } = loadTypeScript('src/onboarding/model.ts');
  const draft = {
    ...initialDraft, name: 'Gokul', email: 'demo@example.test', income: '50000', fixedExpenses: '15000',
    variableExpenses: '10000', currentSavings: '20000', plannedMonthlySavings: '10000',
    goalTitle: 'Laptop', goalTarget: '50000', goalSaved: '10000', targetDate: '2099-06',
  };
  disk.set('nemo.onboarding', JSON.stringify({ version: 1, draft, currentStep: 'review', onboardingCompleted: true }));
  const baseline = new Map(disk);
  const fresh = () => loadTypeScript('src/store/onboardingStore.ts', {
    '@react-native-async-storage/async-storage': storage,
  }).useOnboardingStore.getState;
  let get = fresh();
  await get().hydrate();
  const initialSnapshot = get().snapshot;
  assert.equal(await get().setThemePreference('light'), true);
  get = fresh();
  await get().hydrate();
  assert.deepEqual(get().draft, { ...draft, theme: 'light' });
  assert.deepEqual(get().snapshot, { ...initialSnapshot, theme: 'light' });
  assert.equal(get().onboardingCompleted, true);
  assert.equal(get().currentStep, 'review');
  assert.deepEqual(writes, ['nemo.onboarding']);
  for (const [key, value] of baseline) {
    if (key !== 'nemo.onboarding') assert.equal(disk.get(key), value);
  }
});

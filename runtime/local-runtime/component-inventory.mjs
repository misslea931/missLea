// Pure projection of supplied evidence. No runtime, filesystem or service access.
const names = ['host','agent','subscriptionAdapter','apiAdapter','archiveWriter','archiveReader'];
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) ? value : null;
const compare = (a,b) => !a || !b ? 'unknown' : a === b ? 'match' : 'different';
const verdict = value => ['pass','fail'].includes(value) ? value : 'unknown';

// Callers provide trusted, independently collected observations, not settings.
// A test result applies only to the exact loaded artifact it exercised.
export function componentInventory(evidence = {}) {
  const components = {};
  for (const name of names) {
    const item = evidence?.components?.[name];
    const observed = digest(item?.observed);
    const selected = digest(item?.selected);
    const loaded = digest(item?.loaded);
    const packaged = digest(item?.packaged);
    const test = item?.behaviorTest;
    components[name] = {
      observed, selected, loaded, packaged,
      selectedVsLoaded: compare(selected,loaded),
      packagedVsLoaded: compare(packaged,loaded),
      observedVsLoaded: compare(observed,loaded),
      behavior: loaded && digest(test?.revision) === loaded ? verdict(test?.result) : 'unknown'
    };
  }
  const writer = components.archiveWriter.loaded;
  const reader = components.archiveReader.loaded;
  const pair = evidence?.archiveTest;
  const archiveCompatibility = writer && reader && digest(pair?.writer) === writer &&
    digest(pair?.reader) === reader ? verdict(pair?.result) : 'unknown';
  return {version:1,components,archiveCompatibility};
}

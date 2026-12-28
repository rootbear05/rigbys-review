// When is a mistyped word still the right word? "mitocondria" is mitochondria,
// but "hydrophilic" is not hydrophobic, although only two letters are different.

/** How many slips of the hand lie between two words. Two neighbours swapped ("nuetron") are one slip. */
export function slips(a: string, b: string): number {
  let two: number[] = [];
  let one = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(one[j] + 1, cur[j - 1] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], two[j - 2] + 1);
    }
    [two, one] = [one, cur];
  }
  return one[b.length];
}

const sets = (l: string[]) => l.map((x) => x.split(' '));

/** pieces that make a word another thing: alkane / alkene, anion / cation, methyl / ethyl, osteoblast / osteoclast */
const PIECES: ['start' | 'end' | 'any', string[][]][] = [
  ['start', sets(['hyper hypo', 'inter intra intro', 'endo exo ecto epi meso', 'end ex', 'macro micro', 'max min', 'mono homo', 'uni bi di tri ha', 'an cat cati ani', 'pro pho', 'mei mit', 'gluc glyc gluca glyco', 'geno pheno', 'pa ma', 'kilo mega giga tera milli micro nano pico centi deci deca hecto'])],
  ['any', sets(['meth eth prop but pent hex hept oct non dec', 'phob phil', 'blast clast', 'carp tars', 'opol opson', 'refle refra'])],
  ['end', sets(['ane ene yne yl', 'ate one', 'anol enol ynol', 'anal enal ynal', 'anone enone', 'anoic enoic', 'anoate enoate', 'anyl enyl ynyl', 'ate ite ide ine', 'ose ase', 'er ee', 'or ee', 'ous ic', 'ol al one yl', 'tide side', 'itis osis', 'ectomy otomy ostomy', 'gram graph'])],
];
/** beginnings that turn a word into another one: induction / reduction, expression / repression, evolution / revolution */
const FRONT = 'a ab ac ad af ag al an ap as at be bi by co com con de di dis e ef em en ex im in ob oc op per pre pro re se sub sup un up'.split(' ');
/** … but these are only other spellings of each other ("discribe", "inviroment", "preform", "unregular") */
const ALIKE = sets(['un in im dis a an', 'em en im in', 'com con co', 'de di dis', 'pre per', 'ab ap ob op', 'sub sup']);
/** a beginning too much or too few: sexual / asexual, stable / unstable, action / reaction, male / female */
const BEFORE = 'a ab an bi by co de di e en ex fe il im in ir re se un up'.split(' ');
/** the rest can be a word of its own: "sexual", but not "lkane" */
const STARTS = /^(?:[aeiouy]|[bcdfghjklmnpqrstvwxz][aeiouy]|[bcfgkp][lr]|[dt]r|[cgkprstw]h|s[cklmnpqtw]|[gk]n|p[nst]|tw|wr)/;
/** other things that only look like a slip of the hand */
const LOOKALIKES = sets([
  'northeast southeast northwest southwest', 'northeastern southeastern northwestern southwestern', 'austria australia', 'ireland iceland', 'zambia gambia', 'altitude latitude attitude aptitude', 'stalactite stalagmite', 'manometer nanometer',
  'nucleus nucleolus', 'chromatin chromatid', 'adenine adenosine', 'guanine guanosine', 'thymine thymidine', 'insulin inulin', 'cysteine cystine', 'glycine glycerine', 'histidine histamine', 'creatine creatinine', 'aspartate aspartame', 'malate maleate malonate', 'galactose lactose',
  'ilium ileum', 'ureter urethra', 'malleus malleolus', 'perineum peritoneum', 'perineal peroneal peritoneal', 'artery arteriole', 'arterial arteriolar', 'anterior interior inferior exterior', 'ventral central', 'median medial', 'hindbrain midbrain', 'expiration respiration inspiration perspiration aspiration', 'oviparous viviparous', 'sporophyte saprophyte', 'selection election', 'maturation saturation',
  'hemostasis homeostasis', 'dysphagia dysphasia', 'aphagia aphasia', 'arteritis arthritis', 'palpation palpitation', 'epistasis epistaxis',
  'conduction convection conversion', 'conductive convective', 'conducting convecting', 'elastic plastic', 'elasticity plasticity', 'neutron neuron', 'isotope isotone', 'orbit orbital', 'electron electrode', 'emission omission remission', 'weight height', 'radius radium',
  'cerium cesium', 'cerium caesium', 'erbium terbium ytterbium yttrium', 'rhenium ruthenium', 'boron boson', 'silicon silicone', 'molarity molality', 'molar molal', 'titrant titrand', 'alkyl aryl allyl acyl', 'amine imine', 'amide imide', 'amino imino amido', 'carbonyl carboxyl', 'benzyl benzoyl',
  'emigration immigration migration', 'emigrant immigrant migrant', 'emigrate immigrate migrate', 'nationalism rationalism', 'nationalist rationalist', 'egoism egotism', 'legislator legislature', 'casual causal', 'martial marital', 'trial trail', 'dairy diary', 'calvary cavalry', 'allusion illusion', 'perimeter parameter', 'seventy seventh', 'eighty eighth',
]);
/** one and many: nucleus / nuclei, bacterium / bacteria, hypothesis / hypotheses, vertex / vertices */
const MANY = sets(['i us', 'a um', 'a on', 'ae a', 'es is', 'ices ex', 'ices ix', 'ies y', 'men man']);

/** the word, and what it could be the plural of: gases → gas (or gase), phases → phase (or phas) */
const singles = (w: string) => (w.length > 3 && /[^su]s$/.test(w) ? [w, w.slice(0, -1), ...(/(?:ses|xes|zes|ches|shes)$/.test(w) ? [w.slice(0, -2)] : /ies$/.test(w) ? [`${w.slice(0, -3)}y`] : [])] : [w]);
/** one cell, two cells */
export function sameWord(x: string, y: string): boolean {
  const pair = (many: string, one: string) => MANY.some(([m, o]) => many.endsWith(m) && one.endsWith(o) && many.length > m.length + 1 && many.slice(0, -m.length) === one.slice(0, -o.length));
  return x === y || singles(x).some((w) => singles(y).includes(w)) || pair(x, y) || pair(y, x);
}

/** Two words that only look alike, each with a meaning of its own. */
export function areTwins(a: string, b: string): boolean {
  if (a === b) return false;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  const rest = long.slice(0, -short.length);
  if (short.length > 3 && long.endsWith(short) && BEFORE.includes(rest) && STARTS.test(short)) return true;
  if (LOOKALIKES.some((l) => l.includes(a) && l.includes(b))) return true;
  for (const p of FRONT) {
    if (!a.startsWith(p) || a.length < p.length + 4) continue;
    const q = b.endsWith(a.slice(p.length)) ? b.slice(0, b.length - a.length + p.length) : '';
    if (q && q !== p && FRONT.includes(q) && !p.startsWith(q) && !q.startsWith(p) && !ALIKE.some((l) => l.includes(p) && l.includes(q))) return true;
  }
  return PIECES.some(([where, list]) => list.some((set) => set.some((p) => {
    for (let i = a.indexOf(p); i >= 0; i = a.indexOf(p, i + 1)) {
      if (where === 'start' && i > 0) break;
      const after = a.slice(i + p.length);
      // "definate" is only a misspelled "definite"
      if (a.length < p.length + 2 || (where === 'end' && (after || a.slice(0, i).endsWith('fin')))) continue;
      if (set.some((q) => q !== p && b.length > q.length + 1 && a.slice(0, i) + q + after === b)) return true;
    }
    return false;
  })));
}

/** the slips a word of this length may have */
const room = (n: number) => (n <= 4 ? 0 : n <= 8 ? 1 : 2);

/**
 * Nearly the same name: a slip or two, but every word of it is still the right one ("DNA polymerase" is not "RNA polymerase").
 * `fixed` holds the words that must be right to the letter: DNA, NADPH.
 */
export function nearly(given: string, expected: string, fixed: Set<string> = new Set()): boolean {
  const [g, e] = [given.split(' '), expected.split(' ')];
  if (g.length !== e.length) return Math.abs(given.length - expected.length) <= room(expected.length) && slips(given, expected) <= room(expected.length);
  let all = 0;
  for (let i = 0; i < e.length; i++) {
    const [x, y] = [g[i], e[i]];
    if (sameWord(x, y)) continue;
    if (fixed.has(y) || singles(x).some((v) => singles(y).some((w) => areTwins(v, w)))) return false;
    // a letter too few in a short word of a longer name ("cell wal"), but not another letter ("cell ball")
    const kept = e.length > 1 && y.length === 4 && (x.length !== 4 || [...x].sort().join('') === [...y].sort().join(''));
    const n = Math.abs(x.length - y.length) > 2 ? 9 : slips(x, y);
    if (n > (kept ? 1 : e.length > 1 && y.length >= 7 && x[0] === y[0] ? 2 : room(y.length))) return false;
    all += n;
  }
  return all <= (expected.length > 20 ? 3 : 2);
}

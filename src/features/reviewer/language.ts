// Small language helpers for turning a file into a reviewer. Everything here is plain rules (English and
// Filipino word lists plus punctuation), so it works offline and gives the same result every time.

const list = (s: string) => s.trim().split(/\s+/);

export const STOP = new Set(list(`
the a an and or but if then than of to in on at by for with from as is are was were be been being am do does did done
have has had having will would shall should can could may might must not no nor so too very just also only own same such
this that these those it its he him his she her hers they them their theirs we us our ours you your yours i me my mine
who whom whose which what when where why how all any both each few more most other others some one two three four five six
seven eight nine ten about above after again against because before below between during further here into once out over
there through under until up down while per via etc eg ie vs using used use uses given called known within without upon
among across however therefore thus hence many much several often usually generally commonly different various certain
make makes made get gets like include includes including example examples first second third new way ways thing things
ang ng sa na at ay mga si ni kay sina nina kina ito iyan iyon nito niyan niyon dito diyan doon siya sila kami tayo kayo
ako ikaw ka ko mo niya nila namin natin ninyo kanya kanyang kanila kanilang amin atin inyo akin iyo hindi huwag wala may
mayroon kung kapag pag dahil upang para o pero ngunit subalit habang bilang isang isa dalawa dalawang tatlo tatlong rin
din lamang lang pa po opo ba kaya nga naman yung yun nung noong nang lahat bawat ilan ilang iba ibang mula hanggang ukol
tungkol ayon gaya tulad maaaring maaari dapat salita salitang ginagamit tumutukoy tinatawag kabilang bagay
`));

/** verbs in their base form: used to tell a sentence from a phrase, and an instruction from a term */
const VERBS = list(`
accept account accumulate achieve act adapt add adjust admit adopt affect agree aid aim allow alter amend analyze appear apply
appoint approve argue arise arrange ask assert assess assign assist associate assume attach attack attain attempt attract
avoid balance base bear become begin behave believe belong bind block blow bond break breathe bring build burn calculate
call carry catch cause change charge check choose circulate claim clarify classify clean clear close code collapse collect
combine come command commit communicate compare compete complete compose compute concern conclude conduct confirm connect
consider consist constitute construct consume contain continue contract contribute control convert convey cool cooperate
correspond cost cover crave create cross cut damage deal decay decide declare decline decompose decrease defend define
deliver demand demonstrate deny depend derive describe design destroy detect determine develop differ differentiate digest
direct discover discuss display dissociate dissolve distinguish distribute divide dominate donate draw drive drop earn eat
elect eliminate embrace emerge emit emphasize employ enable encourage end enforce engage enhance ensure enter equal
establish estimate evaluate evaporate evolve examine exceed exchange execute exercise exert exist expand expect experience
explain explore express extend extract face fail fall favor feed feel fight fill find finish fit fix flow focus follow forbid
force form found free freeze fulfill function gain gather generate get give go govern grant grow guarantee guide handle
happen hate have hear heat help hold identify ignore illustrate imagine imply impose improve include increase indicate
induce infer influence inform inherit inhibit initiate insert inspire install integrate intend interact interfere interpret
introduce invade invent invest involve isolate issue join judge keep kill know lack last lead learn leave lend let lie limit
link list live locate look lose love lower maintain make manage manifest manipulate mark match matter mean measure meet melt
merge migrate mix modify motivate move multiply name need negotiate neutralize note notice nourish observe obtain occupy
occur offer open operate oppose order organize originate overcome owe own oxidize participate pass pay perceive perform
permit persuade place plan plant play possess practice precede predict prefer prepare present preserve press prevent
proceed process produce prohibit promote promulgate propose protect prove provide publish pull punish purchase push put
raise range ratify reach react read realize receive recognize recommend record recover reduce refer reflect refuse regard
register regulate reject relate release rely remain remember remove render repel replace replicate report represent
reproduce require resemble reserve resist resolve respect respond rest restrict result retain return reveal revise rise
rotate rule run say search secure see seek select sell send separate serve set settle shape share shift show shrink sign
signal simplify solve sort speak specify speed spend split spread stand start state stay stem stimulate stop store
strengthen strike structure study submit substitute succeed suffer suggest supply support suppose surround survive sustain
symbolize synthesize take talk tax teach tell tend terminate test think threaten throw touch trace trade train transfer
transform translate transmit transport travel treat trigger try turn undergo understand unite use utilize vary view violate
visit vote want warm warn waste watch weaken wear weigh win withdraw wonder work write yield
abide amplify annihilate anticommute bounce broaden cease coincide commute converge decouple diagonalize diverge entail
equate factorize generalize idealize lessen linger normalize obey orbit oscillate penetrate polarize postulate precess
propagate quantize radiate satisfy specialize superpose truncate vanish vibrate wander widen
absorb accelerate accompany acquire activate adhere advise agitate alleviate alternate announce anticipate arouse assassinate assemble
assimilate authorize bathe bend betray boil borrow bury buy capture carve celebrate characterize cite civilize cleave climb cling
clot coagulate codify coexist colonize commemorate commence compel compensate compile compress comprise conceal conceive concentrate
condemn condense confer confess confine conform confuse conquer conserve consolidate consult contaminate contradict convene converse
convince correspond corrode counteract criticize crush crystallize cultivate deceive decorate dedicate deform degenerate degrade
dehydrate delocalize denature denote depict deplete deposit deprive descend deserve detach deteriorate devote diagnose dictate die
diffuse dilute diminish disappear disclose discourage disperse displace dispose disprove disrupt dissipate disturb dwell educate eject
elaborate elapse elevate elicit elongate emigrate empower enact encode encounter endanger endure enlarge enlist enrich enroll entertain
entitle equip eradicate erode erupt evoke exceed excite exclude exemplify exhale exhaust expel explode exploit expose extinguish fade
fascinate fasten ferment fertilize flee flourish fluctuate forgive formulate foster frustrate germinate glorify grasp graze greet
grind harden hatch heal hide hinder hire hydrolyze immigrate immunize imprison incline incorporate incur inhabit inhale inject injure
innovate inquire insist instruct insulate intensify intercept intersect intervene invite invoke ionize irrigate irritate justify kneel
lengthen liberate linearize liquefy listen lubricate magnify marry mature maximize memorize mention metabolize minimize moisten
multiply mutate narrate navigate neglect nominate notify nourish nurture oblige obscure obstruct occur ooze oppress ordain originate
outweigh overthrow oxygenate paralyze penalize persecute persist personify perturb photosynthesize pierce plunge pollinate pollute pour
preach predominate prescribe preside presume prevail proclaim prolong pronounce prosper provoke purify pursue qualify quit rebuild recall
receive reclaim reconcile reconstruct recur recycle redeem redirect refract refrain regain regenerate reinforce relax reminisce remind
renew renounce repay resent reside resign restore resume retrieve reunite revere revert revive revolutionize revolve ripen saturate save
scatter secrete sediment seem seize sharpen shed shine shorten sing sit skip slaughter smuggle soak soften solidify span specialise
squeeze stabilize starve stir strive subdue sublime subside subsidize subtract succumb suffocate summarize supersede supervise suppress
surpass surrender suspend swallow swell swim symbolise tempt testify thicken thrive tighten tolerate transcend transcribe transpire
undergo undermine unfold unify uphold urge vaporize verify visualize vomit wait wake weaken weave weep whiten withstand worsen worship
wrap yearn
`);
/** as a noun just as common as as a verb ("the arrest", "two pumps"): only the past form is a sure sign of a sentence */
const PAST = list(`
abandoned abused accented accused acted addressed adjourned advanced advocated allied annexed appealed archived arrested attributed audited
awarded banned bargained bleached blended bloomed bombed boosted bordered bored branched broadcasted budgeted campaigned cancelled centered
chaired challenged channeled chartered cheated cheered circled clashed clothed coated coded coined colored comforted commanded compounded
confronted contacted contested contrasted cooked copied corrected counted coupled credited crowned cured curved danced dated debated debuted
delayed delegated departed deported desired dismissed dissented dominated doubled doubted drafted dreamed drifted dried ended engineered
engraved entered equated escaped exhibited exiled expired exported factored farmed favored feared figured filmed filtered financed fired
fished flavored flooded floated folded formatted founded fractured fragmented framed fueled funded fused gathered gazed governed graded
guarded handed harmed harvested headed helped highlighted honored hosted housed hunted imaged impacted imported impressed installed
insulted interviewed journeyed jumped kicked killed knocked labeled labored lacked landed lasted laughed launched layered leaked leaned
licensed lifted limped lined loaded loaned located locked lodged looted mandated marched mastered melted mentored migrated mined minted
mirrored missed molded monitored mounted mourned murdered numbered objected offended oriented orbited outlawed outlined overlapped painted
paired paralleled parted patented patrolled peaked petitioned photographed pioneered planted plotted pointed poisoned polled posed
positioned posted praised prayed precipitated premiered pressured prided printed probed profited programmed projected prompted
published pumped questioned quoted rained rallied ranked rationed reacted reasoned rebelled recruited reformed regretted reigned
repaired repeated rescued researched resided retired retreated revolted rewarded ridiculed risked roamed robbed rolled ruined ruled rushed
sacrificed sailed sampled sanctioned scaled scheduled schooled scored screened sealed sensed sentenced served settled sheltered shipped
shocked shortened shouted signaled signed skilled slipped slowed smelled smiled smoked spelled spilled sponsored spotted sprouted
squared stained stated stationed stepped stored stormed strained streamed stressed stretched studied styled surged surveyed suspected
switched talked targeted tasted terrorized thanked tied titled tortured toured tracked traveled triumphed tricked tripled
trusted united updated upgraded utilized vaccinated ventured vested visited voiced volunteered voted walked warred washed waved wedded
welcomed whispered witnessed worried wounded wrapped
`);
const IRREGULAR = list(`
is are was were am be been has have had do does did can could will would shall should may might must became began began bore
bought bound broke brought built came caught chose cut dealt did drew drove ate fell felt fought found flew forbade forgot
froze gave went grew held kept knew laid led left lent lay lost made meant met paid put read rode rose ran said saw sought
sold sent set shook shone shot showed shrank shut sang sank sat slept slid spoke spent spread stood stole struck swam took
taught tore told thought threw understood undertook woke wore won withdrew wrote written known born given taken seen
beat bent bled blew bred burnt clung crept dug drank fed felt fled flung forgot forgave ground hid hung leapt lit overcame overthrew paid
rang rebuilt repaid rid slew spun sprang stuck stung strove swept swore swung underwent upheld wept withstood wove
ay nagsasabi tumutukoy naglalarawan ginagamit tinatawag nagbibigay nagpapakita
`);

const verbForms = new Set<string>([...IRREGULAR, ...PAST]);
/** "functions" → "function" */
const third = new Map<string, string>();
for (const v of VERBS) {
  verbForms.add(v);
  third.set(/(?:s|x|z|ch|sh|o)$/.test(v) ? `${v}es` : /[^aeiou]y$/.test(v) ? `${v.slice(0, -1)}ies` : `${v}s`, v);
  if (v.endsWith('e')) verbForms.add(`${v}d`);
  else if (/[^aeiou]y$/.test(v)) verbForms.add(`${v.slice(0, -1)}ied`);
  else { verbForms.add(`${v}ed`); if (/[^aeiou][aeiou][bdgklmnprt]$/.test(v)) verbForms.add(`${v}${v.at(-1)}ed`); }
}
const baseVerbs = new Set(VERBS);
for (const v of third.keys()) verbForms.add(v);
/** verbs that are nouns, or describe one, just as often: "a change", "two functions", "an open system" */
const NOUN_TOO = new Set(list(`
account act aim attack attempt balance base block blow bond break call catch cause change charge check claim code collapse command concern conduct contract control
cost cover cross cut damage deal decay decline decrease demand deposit design display drive drop end estimate exchange exercise experience extract face fall feed feel fight
find fit fix flow focus force form freeze function gain grant ground guarantee guide heat help hold increase influence insert intercept issue judge lack lead limit link list look love mark
match matter mean measure mix move name need note notice object offer orbit order pass pay place plan plant play practice press process pull purchase push range reach record
register release report request reserve respect rest result return rise rule run search set shape share shift show sign signal sort span speed split spread stand start state stay
stem stop store structure study substitute supply support surrender swallow swim talk tax test touch trace trade transfer transport travel treat trigger try turn use view visit
vote wait waste watch wear win wonder work wrap yield
bound born clean clear close complete cool degenerate direct equal free left live lower mature open own present secure separate warm welcome
`));
const several = (w: string) => (/(?:[^suio]s|ies|oes)$/.test(w) && !/(?:ics|^gas|^bias|^lens|^atlas|^canvas|^pancreas|^series|^species)$/.test(w)) || /^(?:people|children|men|women|data|bacteria|police|criteria|phenomena|mitochondria)$/.test(w);
const ARTICLE = /^(?:the|an?|its|their|his|her|our|your|my|this|these|those|no|any|each|every|some|all|both)$/;
const ONE_NAME = /^(?:balance|bond|charge|conduct|contract|control|damage|decay|demand|design|drive|estimate|exchange|experience|extract|force|heat|influence|judge|limit|love|matter|object|orbit|plant|practice|process|range|record|report|reserve|respect|shape|share|signal|stem|structure|supply|support|surrender|tax|trade|transfer|transport|trigger|vote|waste|yield)$/;
/** "fine structure", "phase shift", "wave function": words that could be verbs, but here they name something. Not "never touch wires", "span the space". */
export function isName(t: string): boolean {
  const b = wordsOf(t).map(bare);
  // one word: only when it is hardly ever used as a verb ("by all means" is not about the mean)
  if (b.length === 1) return !verbForms.has(b[0]) || ONE_NAME.test(b[0]);
  return b.every((x, i) => {
    if (!verbForms.has(x) || third.has(x)) return true;
    if (AUX.has(x) || ARTICLE.test(b[i + 1] ?? '')) return false;
    if (!i || /^(?:and|or)$/.test(b[i - 1])) return NOUN_TOO.has(x);
    return !several(b[i - 1]) && !/^(?:never|always|not|do|don['’]?t|to|please|we|you|they|i)$|ly$/.test(b[i - 1]);
  });
}

export const bare = (w: string) => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/['’]s$/, '');
export const wordsOf = (s: string) => s.split(/\s+/).filter(Boolean);
export const FIL_WORDS = new Set('ang ng mga sa ay at na si ni kay nina sina ito iyon para mula ayon hindi may mayroon kung kapag dahil upang isang siya sila nito niya nila'.split(' '));
export function looksFilipino(text: string): boolean {
  const w = wordsOf(text).slice(0, 600);
  return w.length > 5 && w.filter((x) => FIL_WORDS.has(bare(x))).length / w.length > 0.14;
}
export const isVerb = (w: string) => verbForms.has(bare(w));
export const isBaseVerb = (w: string) => baseVerbs.has(bare(w));

/** A phrase such as "Divide by four nucleons" or "Identify the element": something to do, not something to know. */
const DO_WORDS = new Set(list(`
add apply arrange answer assume balance calculate cancel check choose circle click combine compare complete compute consider
construct convert copy count create define demonstrate derive describe determine differentiate discuss distinguish distribute
divide draw encircle ensure enumerate estimate evaluate examine expand explain express factor find follow get give go graph
group identify illustrate imagine infer integrate isolate justify keep label let list locate look make match measure memorize
multiply name note notice observe open order organize perform pick place plot plug practice predict prepare press prove provide
put read rearrange recall recognize record remember repeat replace rewrite round select set show simplify sketch solve sort
start state stop study submit subtract substitute suppose take tell think trace transpose try turn underline use verify watch
write avoid look identify
isulat ibigay tukuyin ilarawan ipaliwanag sagutin gumawa hanapin bilugan itala suriin basahin
`));
export function isInstruction(s: string): boolean {
  const w = wordsOf(s);
  if (w.length < 2 || !DO_WORDS.has(bare(w[0]))) return false;
  // "Set of integers", "Use of force", "Read-only memory" are things, not orders
  return !/^(?:of|in)$/i.test(w[1]) && !w[0].includes('-') && !isSubject(w);
}
/** of these, the ones that also stand in front of a noun: "set theory", "stop codons", "open systems" */
const NAMES_TOO = new Set(list(`
answer balance check circle click combine complete construct copy count divide express factor graph group label list match measure name open order place plot plug practice press put record repeat
round select set sort start state stop study substitute trace turn use
`));
const STOPS = /^(?:to|by|but|if|so|then|that|which|who|whose|what|when|where|why|how|whether|because|until|while|before|after|it|they|he|she|we|you|i|them|him|us|me|not|only|up|down|out|off|now|here|there)$/;
const TAKES = /^(?:the|an?|its|their|his|her|our|this|these|those|that|how|when|why|what|where|all|full|each|every|both|some|many|most|more|less|no|only|people|them|him|it|us|you)$/;
const MOSTLY_VERB = /^(?:causes|feels|helps|holds|lacks|leads|matters|shows|supports|takes|waits|yields)$/;
const ONLY_PAST = /^(?:ate|became|began|broke|came|chose|drew|drove|fell|flew|forgot|froze|gave|grew|knew|ran|rode|rose|saw|shook|spoke|stole|swam|threw|took|went|woke|wore|wrote)$/;
/** "Set theory is …", "Stop codons end …", "Practice makes …": the first word could be an order, but a verb that fits it comes later */
function isSubject(w: string[]): boolean {
  const b = w.map(bare);
  if (!NAMES_TOO.has(b[0])) return false;
  for (let i = 1; i < Math.min(b.length, 10); i++) {
    const x = b[i], prev = b[i - 1], next = b[i + 1] ?? '', after = i > 1 && w[i - 1] !== 'A' && BEFORE_NOUN.has(prev);
    if (STOPS.test(x) || (/^(?:and|or)$/.test(x) && DO_WORDS.has(next))) return false;
    // "Label the …" is an order, "Complete combustion of a fuel …" is none
    // ("Set A contains …": a label)
    if (w[i] === 'A') continue;
    if (ARTICLE.test(x)) { if (!after || ARTICLE.test(prev)) return false; continue; }
    if (after) continue;
    if (AUX.has(x)) return true;
    // "Plot vertex, intercepts, and …"
    if (/,$/.test(w[i - 1])) continue;
    const v = third.get(x);
    if (v && !several(prev) && (!NOUN_TOO.has(v) || (i > 1 && TAKES.test(next)) || /^(?:helps|holds|lacks|leads|matters|yields)$/.test(x))) return true;
    if (i < 2 || !next) continue;
    if (baseVerbs.has(x) && several(prev) && (/^(?:found|left|set|cut|put|read|bound)$/.test(x) ? TAKES.test(next) : !NOUN_TOO.has(x) || !/^(?:of|in|with|and|or)$/.test(next))) return true;
    if (ONLY_PAST.test(x) || (/(?:ed|[^aeiou]t|ld|nt)$/.test(x) && verbForms.has(x) && !baseVerbs.has(x) && ARTICLE.test(next))) return true;
  }
  return false;
}
/** "Group velocity", "Complete combustion", "Stop codon": a name although its first word could be an order; "Complete sentences", "Graph function" stay orders */
export function isCompound(t: string): boolean {
  const b = wordsOf(t).map(bare);
  return b.length === 2 && /^(?:circle|complete|construct|express|factor|graph|group|match|open|order|plot|round|set|start|state|stop|study|substitute|trace)$/.test(b[0]) && !several(b[1]) && !STOPS.test(b[1]) && !ARTICLE.test(b[1]) && /^\p{L}{3,}$/u.test(b[1])
    && !/ly$|^(?:answer|reason|evidence|fact|table|form|item|task|step|exercise|sentence|statement|equation|activity|chart|diagram|blank|test|quiz|homework|assignment|worksheet|module|lesson|number|value|data|again|early|late|hard|together|one|two|three|four|five)$/.test(b[1]) && !(/^(?:graph|plot)$/.test(b[0]) && /^(?:function|point|curve|line|graph)$/.test(b[1]))
    || (b.length === 2 && /^(?:place (?:value|holder|name)|balance (?:sheet|beam|point)|check (?:digit|valve)|record (?:label|company)|measure theory|copy number|count noun|put option|press (?:release|freedom)|label maker|name tag|use case)s?$/.test(b.join(' ')));
}

export const hasVerb = (s: string) => wordsOf(s).some((w, i) => {
  const b = bare(w);
  if (verbForms.has(b)) return i > 0 || IRREGULAR.includes(b);
  return i > 0 && /^(?:nag|mag|nakaka|pina|ipina|pinag|kina|tina|gina|sina|bina)\p{L}{3,}$/u.test(b);
});

/** split a paragraph into sentences without breaking at "Dr.", "e.g.", initials or decimals */
const ABBR = /(?:^|[\s(])(?:mr|mrs|ms|dr|prof|sr|jr|st|sto|sta|vs|etc|e\.g|i\.e|cf|al|figs?|eqs?|nos?|vol|pp?|art|secs?|ch|inc|ltd|co|corp|gen|gov|sen|rep|pres|rev|hon|dept|univ|approx|ca|gng|bb|gg|atty|engr|sgt|capt|col|lt|brgy|ph\.d|m\.d|b\.c|a\.d|a\.m|p\.m|u\.s|u\.k|u\.n|[\p{Lu}])\.$/iu;
export function sentencesOf(text: string): string[] {
  const t = text.replace(/\s+/g, ' ').trim();
  if (!t) return [];
  const out: string[] = [];
  let from = 0;
  const re = /[.!?]+["”’')\]]*\s+(?=["“‘'(¿¡]*[\p{Lu}\p{N}\uFFF9\u{F0000}-\u{10FFFD}])|[。！？।]\s*/gu;
  for (let m = re.exec(t); m; m = re.exec(t)) {
    const end = m.index + m[0].length;
    const piece = t.slice(from, end).trim();
    if (m[0][0] === '.' && (ABBR.test(piece.replace(/["”’')\]]+$/, '')) || /^\(?(?:\d{1,3}|[a-zA-Z])\.$/.test(piece))) continue;
    out.push(piece);
    from = end;
  }
  const rest = t.slice(from).trim();
  if (rest) out.push(rest);
  return out;
}

/** take out "(James, 1980)", "(Foote, 1956; Heiman, 1967)", "[12]" and "(see Equation 2.4)" */
export const withoutRefs = (s: string) => s
  .replace(/\s*[([](?:(?:see|see also|cf\.?|compare|recall|from|by|as in|e\.g\.,?)\s+)?(?:equations?|eqs?\.?|problems?|sections?|secs?\.?|figures?|figs?\.?|examples?|exercises?|footnotes?|chapters?|tables?|appendix|page|pp?\.)\s+[\dA-Z][^()[\]]{0,40}[)\]]/giu, (m) => (/\d/.test(m) ? '' : m))
  .replace(/\s*\((?:[^()]*?\p{Lu}[^()]*?,?\s*)?(?:1[5-9]|20)\d\d[a-z]?(?:\s*;[^()]*)?(?:,\s*pp?\.\s*[\d–-]+)?\)/gu, (m) => (/^\s*\(\s*(?:1[5-9]|20)\d\d\s*\)$/.test(m) ? m : ''))
  .replace(/\s*\[\d+(?:\s*[,–-]\s*\d+)*\]/g, '')
  .replace(/\s+([.,;:])/g, '$1').trim();

export const endMark = (s: string) => (/[.!?…]["”’')\]]*$/.test(s) ? s : `${s.replace(/[,;:–-]+$/, '')}.`);
export const noEnd = (s: string) => s.replace(/[\s.;:,]+$/, '');
export const upFirst = (s: string) => s.replace(/^(["“‘'(]*)(\p{Ll})/u, (_, q: string, c: string) => q + c.toUpperCase());

/** shorten at a sentence or clause edge; adds "…" when something was left out */
export function shorten(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max + 1);
  const edges = [/^.*[.!?](?=\s)/s, /^.*[;:](?=\s)/s, /^.*,(?=\s)/s, /^.*(?=\s)/s];
  for (const [i, re] of edges.entries()) {
    const m = cut.match(re);
    if (m && m[0].length > max * (i === 0 ? 0.35 : i < 3 ? 0.55 : 0.4)) return i === 0 ? m[0] : `${m[0].replace(/[\s,;:]+$/, '')}…`;
  }
  return `${cut.slice(0, max)}…`;
}

// ---------- words of one document ----------
export interface Lexicon {
  /** how often a word appears */
  count: Map<string, number>;
  /** words seen in small letters in the middle of a sentence */
  common: Set<string>;
  /** words that keep a capital in the middle of a sentence */
  proper: Set<string>;
}

export function makeLexicon(texts: string[]): Lexicon {
  const count = new Map<string, number>();
  const low = new Map<string, number>(), cap = new Map<string, number>();
  for (const t of texts) for (const s of sentencesOf(t)) {
    const ws = wordsOf(s);
    const shout = ws.filter((w) => /\p{L}{2}/u.test(w)).every((w) => w === w.toUpperCase());
    const titled = ws.length > 2 && ws.filter((w) => /^\p{Lu}/u.test(w)).length / ws.length > 0.6;
    ws.forEach((w, i) => {
      const b = bare(w);
      if (!b) return;
      count.set(b, (count.get(b) ?? 0) + 1);
      if (shout || (titled && /^\p{Lu}/u.test(w)) || i === 0 || /[:.–—•“"(]$/.test(ws[i - 1])) return;
      const c = w.replace(/^[^\p{L}\p{N}]+/u, '');
      if (/^\p{Ll}/u.test(c)) low.set(b, (low.get(b) ?? 0) + 1);
      else if (/^\p{Lu}/u.test(c)) cap.set(b, (cap.get(b) ?? 0) + 1);
    });
  }
  const common = new Set([...low].filter(([w, n]) => n >= (cap.get(w) ?? 0)).map(([w]) => w));
  const proper = new Set([...cap].filter(([w, n]) => n > (low.get(w) ?? 0) * 3).map(([w]) => w));
  return { count, common, proper };
}

const SAFE_LOW = new Set(list('the a an any all each every one some many most when where what who which how it its if in on at by for with as this that these those there their they he she his her process act state ability set group type kind form part number amount method study science way'));
/** lower-case the first letter unless the word is a name, an acronym or a formula */
export function lowFirst(s: string, lex?: Lexicon): string {
  const m = s.match(/^([“"'(]*)(\p{Lu})([\p{Ll}'’-]*)(?=[\s,.;:)”"]|$)/u);
  if (!m) return s;
  const w = (m[2] + m[3]).toLowerCase();
  if (!m[3] && w !== 'a') return s;
  if (lex?.proper.has(w)) return s;
  // "National Territory" is a name; "Cell membrane" is not
  if (wordsOf(s).slice(1).some((x) => /^\p{Lu}\p{Ll}{2,}/u.test(x))) return s;
  if (!SAFE_LOW.has(w) && !STOP.has(w) && !lex?.common.has(w) && !verbForms.has(w)) return s;
  return m[1] + m[2].toLowerCase() + s.slice(m[1].length + 1);
}

/** plain key words of a text, most telling first */
export function topWords(text: string, lex: Lexicon, n = 6): string[] {
  const seen = new Map<string, { n: number; w: string }>();
  for (const w of wordsOf(text)) {
    const b = bare(w);
    if (b.length < 4 || STOP.has(b) || !/^\p{L}[\p{L}\p{M}'’-]+$/u.test(b)) continue;
    const e = seen.get(b);
    if (e) e.n++; else seen.set(b, { n: 1, w: b });
  }
  const score = (b: string, k: number) => k * (1 + Math.log(1 + (lex.count.get(b) ?? 1))) * (verbForms.has(b) || /(?:ly|ing|ed)$/.test(b) ? 0.45 : 1) * (b.length > 6 ? 1.2 : 1);
  return [...seen].sort((a, b) => score(b[0], b[1].n) - score(a[0], a[1].n)).slice(0, n).map(([, v]) => v.w);
}

// ---------- sentences that can stand alone ----------
const BAD_START = /^(?:it|its|this|that|these|those|they|their|he|she|his|her|him|them|we|our|you|your|i|my|here|there|such|so|and|but|or|nor|yet|then|also|however|therefore|thus|hence|moreover|furthermore|consequently|likewise|similarly|instead|otherwise|meanwhile|finally|lastly|next|first(?:ly)?|second(?:ly)?|third(?:ly)?|in addition|in contrast|in other words|in this|in these|in that|in such|for example|for instance|for this|for these|as (?:shown|seen|a result|mentioned|discussed|you)|on the other hand|at this|after this|after that|because|note|recall|given|answer|solution|step|examples?|some examples|common examples|figure|table|page|source|see|hint|tip|who|what|when|where|why|how|which|another|other|others|both|either|neither|one of|some of|each of|most of|all of|the (?:former|latter|following|above|same|first|second|third|other|next|difference|result|answer|rest|sum|total|outcome|reason|last|remaining|given|new)|now|obviously|clearly|indeed|relative to|with(?:out)? (?:this|that|these|those|the above)|by (?:this|these)|from (?:this|these)|of course|please|not until|in short|in (?:doing|other) |supplied with|say,|like,|ito|iyon|iyan|siya|sila|kaya|ngunit|subalit|dahil dito|halimbawa|samakatuwid)\b/i;
const POINTS_AWAY = /\b(?:figures?|fig\.|tables? \d|diagram|illustration|shown|(?:as|listed|given|stated|mentioned|discussed|see) (?:above|below|earlier|previously)|the following|as follows|above|below|that (?:line|point|day|year|time|case|moment|place|way|table|graph)|(?:dotted|dashed|solid|shaded|colou?red|red|blue|green|gray|grey) (?:line|area|region|part|dots?|curve)|this (?:module|lesson|chapter|unit|section|course|slide|handout|paper|document|example|problem|case|figure|topic|video)|we (?:will|can|have|are|shall|use|say)|let us|let['’]s|click|next (?:slide|page|lesson|module)|previous|sumusunod)\b|https?:|www\.|@|_{2,}|\.{4,}/i;

// ---------- a real sentence, not a piece of one ----------
const AUX = new Set(list('is are was were am has have had do does did can could will would shall should may might must cannot became ay'));
const BEFORE_NOUN = new Set(list('the a an of for in on at by with from into its their his her our your my this that these those no any each every some and or as than per'));
const INTRANS = /^(?:started|began|ended|occurred|happened|died|lived|emerged|arose|served|existed|appeared|lasted|returned|resulted|contributed|participated|arrived|belonged|depended|agreed|worked|moved|traveled|succeeded|failed|declined|collapsed|evolved|developed|increased|decreased|expanded|grew|rose|fell)$/;
const FILIPINO = /(?:^|\s)(?:ang|ng|mga|sa|ay|ni|si|na|nina|sina|ito|noong)(?=\s)/giu;
const FIL_VERB = /(?:^|\s)(?:(?:nag|mag|nang|mang|naka|naki|ipin|itin|isin|inil|ini|pina|pinag|na|ma)[a-z]{4,}|[bdghklmnprstwy](?:in|um)[aeiou][a-z]{2,}|um[aeiou][a-z]{2,}|in[aeiou][a-z]{3,})(?=[\s,.])/iu;
/** Has a subject and a finite verb: "Neutrons add nuclear attraction", but not "Freedom of speech and the press". */
export function isSentence(s: string): boolean {
  const w = wordsOf(s);
  const b = w.map(bare);
  if ((s.match(FILIPINO) ?? []).length >= 2) return /\say\s/i.test(s) || FIL_VERB.test(s);
  let relative = -9;
  const OBJ = /^(?:the|an?|its|their|his|her|all|that|how|full|each|every|both|some|many|people|them|him|it)$/;
  for (let i = 0; i < w.length; i++) {
    const x = b[i];
    if (/^(?:who|which|that|where|when|whose|whom|while|because|if|although|since|as|until|unless|after|before|and\/or|whether|how|why)$/.test(x) && i > 0 && !(x === 'as' && b[i - 1] === 'such')) relative = i; // ("plants such as ferns have …")
    if (i === 0) continue;
    // "Plan A needs …": a label, not an article
    const prev = i > 1 && w[i - 1] === 'A' ? 'x' : b[i - 1];
    // a verb this file does not list: "The State pursues an …", "They surmised that …"
    const guess = !verbForms.has(x) && OBJ.test(b[i + 1] ?? '') && !BEFORE_NOUN.has(prev) && ((/[^sui]s$/.test(x) && !/s$/.test(prev)) || /[^e]ed$/.test(x));
    if (!verbForms.has(x) && !guess) continue;
    const comma = /,$/.test(w[i - 1]);
    let finite = false;
    if (guess) finite = true;
    else if (AUX.has(x)) finite = !(BEFORE_NOUN.has(prev) && /^(?:will|may|can|might|must|do)$/.test(x) && prev !== 'and' && prev !== 'or');
    else if (prev === 'to' || BEFORE_NOUN.has(prev)) finite = false;
    else if (baseVerbs.has(x)) finite = /[^s]s$|^(?:people|children|men|women|data|bacteria|they|we|you|police|can|may|must|will|should|could|would|might|shall|not|and|who|which|that)$/.test(prev) || (/ly$/.test(prev) && /s$/.test(b[i - 2] ?? ''))
      || (i < w.length - 1 && !/^(?:of|in|on|at|by|for|from|and|or|to)$/.test(b[i + 1]) && b.slice(0, i).some((y) => y === 'and' || (/[^su]s$/.test(y) && !BEFORE_NOUN.has(y))));
    else if (/ed$/.test(x) && !/^(?:led|fed|bred|shed|bled|fled|sped)$/.test(x)) finite = i < w.length - 1 && (!/^(?:by|in|on|to|as|with|for|at|from|under|during|through|into|near|between|among|against|upon|over|within)$/.test(b[i + 1] ?? '') || INTRANS.test(x) || /\b(?:1[5-9]|20)\d\d\b/.test(s));
    else finite = true;
    // "the place where the person intends …": the verb belongs to the smaller part
    if (finite && !(i - relative <= 6 && relative > 0 && !comma)) return true;
    if (finite) relative = -9;
  }
  return false;
}
const PIECE_START = /^(?:while|whereas|although|though|because|since|if|when|whenever|once|after|before|unless|until|as|by|with|without|through|during|for|in|on|at|from|to|given|using|based|according)\b[^,]*$/i;
const NUMBERED_WORD = /^(?:condition|case|step|part|type|phase|rule|property|axiom|number) (?:one|two|three|four|five|six|seven)\b\s*[,:.–—-]/i;
/** "…, let m be an integer s.t.", "Since …, hence it is a group" */
const UNFINISHED = /(?:^|,\s*)(?:let|suppose|assume|consider)\s|\b(?:s\.\s?t|i\.e|e\.g|viz|resp|w\.r\.t)\.$|,\s*(?:hence|thus|therefore|so)\s+(?:it|this|that|they)\b/i;
const NUMBERED = /^(?:case|step|example|figure|fig|table|note|part|item|phase|problem|exercise|activity|number|no) (?:\d+|[a-z]|[ivx]+)\b\s*[.:–—-]/i;
const CUT_END = /\b(?:the|an?|of|to|in|for|with|by|from|and|or|on|at|as|is|are|was|were|that|which|terms of|such as|gives|yields|reads|becomes|satisfies|of (?:this|these|it)|than (?:this|that))[.]?$/i;

const LEAD = /^(?:(?:of course not|proof|remark|comment|hint|conclusion|result|note):\s+|(?:in fact|of course(?!\s+not)|moreover|furthermore|evidently|incidentally|curiously|fortunately|unfortunately|not surprisingly|surprisingly|interestingly|remarkably|by the way|after all|as promised|as you know|as you might expect|as we have seen|as we shall see|as it turns out|it turns out that|it so happens that|notice that|note that|remember that|recall that|in other words|more precisely|to be precise|strictly speaking|as always|as usual|as ever|as expected|by the same token|on the other hand|to begin with|once again)\b,?\s+|(?:again|rather),\s+|(?:indeed|actually|however|nevertheless|now|well|but|and|so|for example|for instance|in particular)\b(?:,\s*|\s+(?=(?:the|an?|every|all|any|no|each|if|when|in|for|\p{Lu})\b)))+/iu;
// "As we saw in the last chapter, …", "As mentioned earlier, …", "It is important to remember that …"
const PLACE = '(?: (?:earlier|before|above|below|previously|already|now|so far|in (?:(?:the|this|our|an?) )?(?:(?:last|previous|first|next|earlier|preceding|following) )?(?:chapters?|lessons?|sections?|modules?|units?|parts?|examples?|figures?|tables?|topics?|class|video|lecture)(?: \\d+(?:\\.\\d+)*)?))*';
const SEEN = '(?:see|seen|saw|learn(?:ed|t)?|discuss(?:ed)?|mention(?:ed)?|noted?|notic(?:e|ed)|show[ns]?|showed|know|expect(?:ed)?|explain(?:ed)?|recall|remember|found|find|sa(?:id|y)|studied|stated?|described?|defined?)';
const TOLD = new RegExp(`^(?:as (?:(?:we|you|i) (?:(?:have|had|already|just|will|shall|can|could|may|might|all) )*${SEEN}|(?:was |is |has been )?(?:already )?(?:mentioned|noted|shown|discussed|explained|stated|described|seen|indicated|illustrated|said|defined|pointed out))${PLACE},\\s+|(?:in (?:the|this|our) (?:last|previous|first|earlier|preceding) (?:chapter|lesson|section|module|unit|part|class|topic),? )?(?:we|you) (?:(?:have|already|just|also|can|now|will) )*(?:seen|saw|see|learned|learnt|know|showed|shown|found)${PLACE} that |(?:please |always |do )?(?:keep in mind|bear in mind|take note|be aware|remember|note|recall) that |(?:it|this) (?:is|was|should be|must be|has to be) (?:(?:also|very|most|quite|well|always|widely|generally) )?(?:important|worth|necessary|useful|good|helpful|crucial|essential|interesting|noted|known|remembered|mentioned|understood|clear|obvious)(?: (?:to (?:note|remember|know|understand|mention|point out|recognize|keep in mind)|noting|remembering|mentioning))? that )`, 'i');
/** "In fact, the lifetime …" → "The lifetime …": what leads over from the sentence before says nothing on its own */
export function withoutLead(s: string): string {
  let t = s.replace(LEAD, '').replace(TOLD, '');
  // "however, as we saw earlier, in fact …"
  if (t !== s) t = t.replace(LEAD, '');
  return t === s || wordsOf(t).length < 5 ? s : upFirst(t);
}
/** A sentence that is too long to be asked for: without its asides, or only its first statement. */
export function shortened(s: string, most = 34): string {
  if (wordsOf(s).length <= most) return s;
  let t = s.replace(/\s*\([^()]*\)/g, '').replace(/\s*—[^—;.]{3,120}—\s*/g, ' ');
  if (wordsOf(t).length > most) for (const re of [/;\s/, /\s*—/, /:\s/, /,\s+(?:so|but|and|which|where|for|since|because|whereas|while|although|though|no longer|thereby|with|treating|using|making|giving)\s/]) {
    const at = t.search(re);
    const first = at > 0 ? t.slice(0, at) : '';
    if (first && wordsOf(first).length >= 7 && wordsOf(first).length <= most && isSentence(first) && !/^(?:if|when|since|because|although|though|while|whereas|as)\b/i.test(first)) { t = first; break; }
  }
  return wordsOf(t).length <= most ? endMark(t) : s;
}
/** The end of a long sentence that runs into a formula: without its asides and without the statement before it. */
export function shortenedEnd(s: string, most: number): string {
  if (wordsOf(s).length <= most) return s;
  let t = s.replace(/\s*\([^()]*\)/g, '').replace(/\s*—[^—;.]{3,120}—\s*/g, ' ');
  for (const re of [/^.*;\s+/, /^.*?[^\d]:\s+/, /^.*?,\s+(?:and so|so|and hence|hence|but|and)\s+/]) { if (wordsOf(t).length <= most) break; const r = t.replace(re, ''); if (wordsOf(r).length >= 6) t = r; }
  return upFirst(t);
}
/** points to a numbered thing somewhere else in the book */
const NUMBERED_REF = /\b(?:equations?|eqs?\.?|problems?|examples?|exercises?|figures?|tables?|footnotes?)\s+[[(]?\d|\b(?:sections?|chapters?)\s+\d+\.\d|\b(?:in|see) (?:chapter|appendix) (?:\d|[A-Z]\b)/i;
/** the author speaks about the book, not about the subject */
const AUTHOR = /(?:^|\s)I(?:['’](?:ll|ve|m|d)\b|\s+(?:have|had|am|was|will|would|can|cannot|could|shall|should|may|might|must|do|did|don['’]t|think|believe|hope|mean|want|wanted|use|used|call|called|say|said|know|like|prefer|propose|suggest|leave|left|assume|assumed|claim|mentioned|introduced|chose|need|made|make|give|gave|tacitly|just|also|now|only|simply)\b)|\b(?:let me|my own|me to|tell you|you['’]ll|you['’]re|you['’]ve|if you (?:like|want|prefer|insist|must)|we['’]ll|we['’]ve|we['’]re|we shall|let us|let['’]s|this book|earlier chapters?|so far|up to this point|by now|at this stage|in passing|as before)\b/;

/** "Among physicists it has never been …", "On this question …": what it speaks about stands in the sentence before */
const FAR = /^(?:in|on|at|among|for|from|with|by|to|under|within|after|before|since|between|during)\s[^,]{2,60}?,?\s+(?:it|they|he|she|this|these)\s+(?!is (?:not |never )?(?:\w+ly )?(?:possible|impossible|easy|difficult|hard|necessary|important|customary|true|clear|useful|convenient|best|better|common)\b)(?:is|are|was|were|has|have|had|can|could|will|would|does|do|did|may|might|must|\p{L}+s)\b|\b(?:this|these|that|those|such) (?:question|point|matter|respect|sense|reason|result|equation|expression|formula|solutions?|situation|sort|conditions?|quantity|procedure|quantities|requirement|two|three)\b/iu;

/** "an analogous thing happens", "some interesting properties", "and here the distinction": says nothing on its own */
/** "If they are identical bosons, …", "the situation is fundamentally different", "the term in square brackets": which ones? */
const WHAT_WAS = /^(?:if|when|since|because|while|although|once|unless) (?:they|these|those|this (?:is|was|were|happens|occurs))\b|\bthe situation (?:is|was|becomes|became|changes|changed|gets|looks)\b|\b(?:terms?|expressions?|quantity|quantities|factors?|integrals?|functions?|sums?) in (?:the )?(?:square |curly |round )?(?:brackets|parentheses|braces)\b|\bthere (?:is|are|was|were|will be|would be) (?:\S+ ){1,3}of them\b/iu;
const EMPTY = /\b(?:an?|the) (?:analogous|similar|related|corresponding) (?:thing|fashion|manner|way|argument|situation|remark|result|story)\b|\b(?:interesting|important|remarkable|curious|nice|useful|special|peculiar)(?:,? and \w+)? (?:propert(?:y|ies)|features?|things?|consequences?)\b(?!\s+(?:of|is|are|that|called|:))|[,;] (?:and |but |so )?here (?:the|it|we|there)\b|\bequally (?:simple|easy|good|well|bad)\b|\bexamples? (?:is|are) (?:\w+ly )?(?:provided|given|found|furnished|offered)\b|\beven (?:more|less|better|worse)\b(?!.*\bthan\b)/i;
const SOMEONE = /\b(?:person|people|man|men|woman|women|child|children|student|teacher|patient|nurse|doctor|parent|mother|father|king|queen|president|leader|author|writer|artist|scientist|physicist|chemist|philosopher|someone|anyone|everyone|one|who|whoever|citizen|worker|employee|manager|customer|consumer|buyer|seller|speaker|listener|reader|researcher|observer|farmer|hero|god|baby|infant|boy|girl|friend|player|user|owner|judge|priest|soldier|individual|human)s?\b/i;
/** "this distinction", "these numbers", "he can decide": the thing or the person was named in the sentence before */
function leansBack(t: string): boolean {
  for (const m of t.matchAll(/(?<!\bdo |\blike |\bof |\bby )\b(?:this|these)\s+(\p{L}[\p{L}-]*)(?:\s+(\p{L}[\p{L}-]*))?/giu)) {
    const before = t.slice(0, m.index).toLowerCase(), a = m[1].toLowerCase(), b = (m[2] ?? '').toLowerCase();
    // "When the two are equal, this is called …", "… this means that": it speaks about the first half of the same sentence
    if (/^(?:is|are|was|were|has|have|had|can|could|will|would|may|might|must|does|do|did|means?|gives?|makes?|leads?|causes?|shows?|happens?|occurs?|implies|allows?|requires?|creates?|results?|becomes?|in|to|by|and|or|kind|type|sort|way|day|days|century|year|time)$/.test(a)) continue;
    const known = (w: string) => w.length > 3 && new RegExp(`\\b${w.replace(/(?:es|s)$/, '')}`).test(before);
    if (!known(a) && !known(b)) return true;
  }
  const who = /\b(?:he|she|him|her|his|hers)\b/i.exec(t);
  return !!who && who.index > 0 && !SOMEONE.test(t.slice(0, who.index)) && !/(?:^|\s)\p{Lu}\p{Ll}+/u.test(t.slice(wordsOf(t)[0].length, who.index)) && (STOP.has(bare(wordsOf(t)[0])) || !/^\p{Lu}\p{Ll}+$/u.test(wordsOf(t)[0]));
}

/** Why a sentence cannot be understood without the text around it; null when it can. */
export function weakness(s: string): string | null {
  const t = s.trim();
  const w = wordsOf(t);
  if (w.length < 5 || w.length > 34 || t.length > 230) return 'length';
  if (/[?]\s*$/.test(t) || /[:;,–—-]$/.test(t) || /[:;]\s*\(?\d{1,2}[.)]*$/.test(t)) return 'open end';
  // "While a constant is something that does not vary, and it only …": the main clause is missing
  if (/^(?:while|whereas)\b[^,]*(?:,\s*(?:and|or|but)\b[^,]*)?$/i.test(t)) return 'piece';
  if (w.length < 8 && /^\d[\d.,]*%? (?:is|are|was|were)\b/.test(t)) return 'speaks about the sentence before';
  if (BAD_START.test(t)) return 'start';
  // "Helium: , and its energy would be …": something in it was lost
  if (/^[,;.]|[:(]\s*[,;]/.test(t)) return 'piece';
  if (/^[([]/.test(t) || FAR.test(t) || WHAT_WAS.test(t) || leansBack(t)) return 'speaks about the sentence before';
  if (EMPTY.test(t)) return 'says nothing on its own';
  if (POINTS_AWAY.test(t) || NUMBERED_REF.test(t)) return 'points away';
  // "If you doubt that this is a solution, by all means check it!"
  if (AUTHOR.test(t) || (/!$/.test(t) && /\byou\b/i.test(t))) return 'author';
  // "Love the life given to you": a verb and what it is about ("Act No. 10" is a name)
  if (baseVerbs.has(bare(w[0])) && ARTICLE.test(bare(w[1])) && w[1] !== 'A' && bare(w[1]) !== 'no') return 'task';
  if (isInstruction(t) || /\(\s*\)|\b(?:[Ss]tudent|[Pp]erson|group|[Pp]layer|[Cc]ompany|[Ii]tem|case) [A-Z]\b/.test(t)) return 'task';
  if (/^[\p{Ll}]/u.test(t) || (w.length < 9 && /\b(?:is|are|was|were|has|have) also\b|\bas well\b/i.test(t))) return 'goes on';
  const letters = (t.match(/\p{L}/gu) ?? []).length;
  if (letters / t.length < 0.6 || t === t.toUpperCase()) return 'few letters';
  if ((t.match(/\(/g) ?? []).length !== (t.match(/\)/g) ?? []).length) return 'brackets';
  if ((t.match(/[“"]/g) ?? []).length !== (t.match(/[”"]/g) ?? []).length && !/"/.test(t)) return 'quotes';
  if (NUMBERED.test(t) || NUMBERED_WORD.test(t) || UNFINISHED.test(t) || CUT_END.test(t) || (PIECE_START.test(t) && !/^(?:in|on|at|by|with|through|during|from|using)\b/i.test(t))) return 'piece';
  // "Absorbs light from the sun.", "Changes the color of the leaf.", but not "Plants usually absorb …"
  const does = third.get(bare(w[0]));
  if (does && !verbForms.has(bare(w[1])) && !/^(?:in|of|on|are|were|have|can|may|must|and)$/i.test(bare(w[1])) && (!NOUN_TOO.has(does) || MOSTLY_VERB.test(bare(w[0])) || ARTICLE.test(bare(w[1])))) return 'no subject';
  return isSentence(t.replace(/\s*\([^()]*\)/g, '')) ? null : 'no verb';
}
/** 0 = not usable on its own; higher is better */
export function standsAlone(s: string, lex: Lexicon): number {
  if (weakness(s)) return 0;
  const t = s.trim();
  const w = wordsOf(t);
  // a pronoun later on is fine once the sentence has named what it is about
  let score = 1;
  if (w.length >= 7 && w.length <= 24) score += 1;
  if (/\b(?:1[5-9]|20)\d\d\b/.test(t)) score += 0.7;
  if (/\b(?:is|are|was|were) (?:a|an|the|called|known|defined)\b|\brefers? to\b|\bmeans\b/i.test(t)) score += 0.6;
  if (w.slice(1).some((x) => lex.proper.has(bare(x)))) score += 0.3;
  if (/\b(?:you|your|we|our|us|I|me|my)\b/.test(t)) score -= 1.2;
  if (/\b(?:may|might|perhaps|probably|seems?)\b/i.test(t)) score -= 0.3;
  if (/\s(?:this|these)\s/.test(t)) score -= 0.6;
  return Math.max(0, score);
}

// ---------- opposites, for false statements that are really false ----------
const PAIRS = list(`
increase/decrease increases/decreases increased/decreased increasing/decreasing higher/lower highest/lowest high/low
greater/smaller larger/smaller largest/smallest maximum/minimum gains/loses gaining/losing gained/lost accepts/donates
accept/donate acceptance/donation acidic/basic acid/base acids/bases oxidation/reduction oxidized/reduced
exothermic/endothermic absorbs/releases absorbed/released positive/negative positively/negatively attracts/repels attract/repel
attraction/repulsion cation/anion cations/anions internal/external inside/outside before/after north/south northern/southern
east/west eastern/western left/right top/bottom horizontal/vertical parallel/perpendicular always/never same/different
directly/inversely converges/diverges convergent/divergent even/odd prime/composite rational/irrational finite/infinite
dependent/independent active/passive aerobic/anaerobic prokaryotic/eukaryotic prokaryotes/eukaryotes diploid/haploid
dominant/recessive homozygous/heterozygous arteries/veins vertebrates/invertebrates producers/consumers producer/consumer
assets/liabilities asset/liability debit/credit debited/credited revenue/expense revenues/expenses profit/loss inflation/deflation
imports/exports import/export public/private formal/informal legal/illegal objective/subjective primary/secondary
qualitative/quantitative inductive/deductive explicit/implicit conscious/unconscious voluntary/involuntary
strengthens/weakens expands/contracts hotter/colder warmer/cooler heavier/lighter faster/slower stronger/weaker
strong/weak ancient/modern urban/rural majority/minority longest/shortest longer/shorter oldest/newest older/younger
mental/physical natural/artificial temporary/permanent simple/complex local/global national/local renewable/nonrenewable
tumataas/bumababa mataas/mababa malaki/maliit pinakamalaki/pinakamaliit nadagdagan/nabawasan
`).map((p) => p.split('/') as [string, string]);
const OPPOSITE = new Map<string, string>();
for (const [a, b] of PAIRS) { if (!OPPOSITE.has(a)) OPPOSITE.set(a, b); if (!OPPOSITE.has(b)) OPPOSITE.set(b, a); }

const matchCase = (model: string, w: string) => (model === model.toUpperCase() && model.length > 1 ? w.toUpperCase() : /^\p{Lu}/u.test(model) ? upFirst(w) : w);

/** "an dependent" → "a dependent" */
export const articles = (s: string) => s.replace(/\b([Aa])(n?)(\s+[“"'‘(]?)(\p{L}[\p{L}-]*)/gu, (m, a: string, n: string, gap: string, w: string) => {
  if (/^\p{Lu}+$/u.test(w) || /^(?:hour|honest|honou?r|heir|uni[^mn]|union|unit|use|usu|euro|eu|one|once|ubiq|uran|urin|uter|util)/i.test(w)) return m;
  const vowel = /^[aeiou]/i.test(w);
  return vowel === (n === 'n') ? m : `${a}${vowel ? 'n' : ''}${gap}${w}`;
});

const isPlural = (w: string) => /(?:[^suo]s|ies)$/i.test(w);
/** "Rayleigh’s formula": a name that stands without "the" */
const OWNED = /^\p{Lu}[\p{L}-]*(?:[’']s|s[’'])\s/u;
export const isOwned = (t: string) => OWNED.test(t);
/** Puts another name where one stood, with or without "the" as the new one needs it */
export function putName(s: string, at: number, long: number, name: string): string {
  const old = s.slice(at, at + long);
  let before = s.slice(0, at);
  if (isOwned(name) && !isOwned(old)) before = before.replace(/(^|[\s(“"])(?:the|an?)\s+$/i, '$1');
  else if (isOwned(old) && !isOwned(name) && !isPlural(name) && !/\b(?:the|an?|this|that|of the)\s+$/i.test(before)) before += before.trim() ? 'the ' : 'The ';
  return articles(before + name + s.slice(at + long));
}
/** Swap the one word that has a clear opposite. Null when there is none, or when the sentence holds both sides. */
export function flip(s: string): { text: string; right: string; wrong: string } | null {
  if (/\b(?:not|never|no|neither|nor|unless|except|without|versus|vs|whereas|while|although|but|hindi)\b/i.test(s)) return null;
  const ws = [...s.matchAll(/[\p{L}]+(?:-[\p{L}]+)*/gu)];
  const low = ws.map((m) => m[0].toLowerCase());
  // "as always" has no opposite
  const hits = ws.filter((_, i) => OPPOSITE.has(low[i]) && !(low[i - 1] === 'as' && /^(?:always|never|before|after)$/.test(low[i])));
  if (hits.length !== 1) return null;
  const right = hits[0][0];
  const opp = OPPOSITE.get(right.toLowerCase())!;
  if (low.includes(opp) || low.filter((x) => x === right.toLowerCase()).length > 1) return null;
  // "directly or indirectly" already holds both sides
  if (low.some((x) => x.length > right.length && /^(?:in|un|im|ir|dis|non-?|ab)/.test(x) && x.endsWith(right.toLowerCase()))) return null;
  if (/^objective$/i.test(right) && /^(?:of|is|are|was|to)$/i.test(low[ws.indexOf(hits[0]) + 1] ?? '')) return null;
  // "right angle", "left behind", "base pair", "even though" are not about the opposite
  const after = low[ws.indexOf(hits[0]) + 1] ?? '';
  if (/^(?:right|left|even|same|high|low|natural|simple|prime|base|public|private|active|national|primary|secondary|before|after)$/i.test(right)
    && !(/^(?:before|after)$/i.test(right) ? ws.indexOf(hits[0]) > 1 : /^(?:number|numbers|side|function|functions|source|sources|sector|voice|effect|level|levels|pressure|temperature|concentration|energy|frequency|pH|density)$/i.test(after))) return null;
  const wrong = matchCase(right, opp);
  const at = hits[0].index!;
  // "is different" → "is the same", "the same energy" → "a different energy"; "two different states" has no such opposite
  if (/^(?:same|different)$/i.test(right)) {
    const same = /^same$/i.test(right), before = s.slice(0, at), rest = s.slice(at + right.length);
    const lead = /(?:^|\s)(an?|the)\s+$/i.exec(before)?.[1] ?? '', from = lead ? before.lastIndexOf(lead) : at;
    const ends = /^\s*(?:$|[.,;:)?!])/.test(rest), than = /^\s+(?:from|as)\b/i.exec(rest)?.[0] ?? '';
    if (same ? !/^the$/i.test(lead) : /^the$/i.test(lead) || (!lead && !ends && !than)) return null;
    const thing = /^\s+([\p{L}-]+)/u.exec(rest)?.[1] ?? '';
    const swap = matchCase(lead || right, !same ? 'the same' : ends || than || isPlural(thing) ? 'different' : 'a different');
    return { text: s.slice(0, from) + swap + (than ? (same ? ' from' : ' as') : '') + rest.slice(than.length), right, wrong: swap };
  }
  return { text: articles(s.slice(0, at) + wrong + s.slice(at + right.length)), right, wrong };
}

/** a steady number for a text, used for keys and for choosing between wordings */
export function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
/** Remembers the results of a function of one text. A long file asks the same things thousands of times; the memory it takes stays limited. */
export function remember<T>(f: (s: string) => T, most = 20_000): (s: string) => T {
  let known = new Map<string, T>();
  return (s) => {
    let v = known.get(s);
    if (v === undefined) { v = f(s); if (known.size >= most) known = new Map(); known.set(s, v); }
    return v;
  };
}
const makeKey = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const shortKey = remember(makeKey);
export const keyOf = (s: string) => (s.length <= 300 ? shortKey(s) : makeKey(s));

const PLURAL_SAFE = /(?:ss|us|is|ous|ics|news|series|species)$/i;
export const singular = (w: string) => (w.length < 4 || PLURAL_SAFE.test(w) ? w : /ies$/i.test(w) ? w.replace(/ies$/i, 'y') : /(?:ses|xes|zes|ches|shes)$/i.test(w) ? w.replace(/es$/i, '') : /s$/i.test(w) ? w.slice(0, -1) : w);
/** the same term with or without its plural ending, article or bracketed part */
export function sameTerm(a: string, b: string): boolean {
  const f = (x: string) => keyOf(x.replace(/\([^)]*\)/g, ' ')).replace(/^(?:the|a|an|ang|mga) /, '').split(' ').map(singular).join(' ');
  return f(a) === f(b);
}

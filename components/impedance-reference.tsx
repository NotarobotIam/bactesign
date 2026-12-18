'use client';
import { useMemo, useState } from 'react';
import impedance from '../data/bios14040176-impedance.json';
import table2 from '../data/bios14040176-table2.json';
import CultureMediumFields, { emptyMedium } from './culture-medium-fields';
import { validateCultureMedium } from '../lib/culture-media';
import { EIS_METHOD } from '../lib/result-shape';

// Published reference data from Childs et al., Biosensors 2024, 14(4), 176 (CC BY 4.0):
// the electrochemical impedance growth curves from Supplementary Tables S2-S5 and the
// susceptibility measurements from Table 2. This screen lets a researcher search those
// numbers and compare their own measurements against them. It compares against three
// named ATCC type strains measured under one protocol; it is not an identification.

type Row = { t: number; v: number[]; sd: number[] };
type Note = {
  measure: string; organism: string; t: number; field: 'v' | 'sd'; freq: string;
  printed: string; used: number; kind: 'repaired' | 'suspect'; reason: string;
};

const DATA = impedance.data as unknown as Record<string, Record<string, Row[]>>;
const NOTES = impedance.notes as unknown as Note[];
const MEASURES = impedance.measures;
const FREQS = impedance.frequencies;
const ORGS = impedance.organisms;
const TIMES = impedance.method.timepoints_h;

// Categorical slots 1-4 of the validated default palette, assigned to entities in a
// fixed order. Identity is never colour alone: every line is also named at its end,
// listed in the legend, and present in the table below the chart.
const COLOR: Record<string, string> = { control: '#257de0', ab: '#f47230', pa: '#00b894', bs: '#f2a600' };
const INK = '#1a3231', INK2 = '#7d8b79', GRID = '#e7ede7';

const SUP: Record<string, string> = { '-': '\u207b', '0': '\u2070', '1': '\u00b9', '2': '\u00b2', '3': '\u00b3', '4': '\u2074', '5': '\u2075', '6': '\u2076', '7': '\u2077', '8': '\u2078', '9': '\u2079' };
function sci(x: number, digits = 3) {
  if (x === 0) return '0';
  const e = Math.floor(Math.log10(Math.abs(x)));
  const m = x / Math.pow(10, e);
  return `${m.toFixed(digits)} \u00d7 10${String(e).split('').map(c => SUP[c] ?? c).join('')}`;
}
const isCap = (m: string) => m === 'capacitance';
const fmt = (measure: string, x: number) => (isCap(measure) ? sci(x) : x.toFixed(3));
const measureOf = (k: string) => MEASURES.find(m => m.key === k)!;
const freqIndex = (k: string) => FREQS.findIndex(f => f.key === k);
const orgOf = (k: string) => ORGS.find(o => o.key === k)!;

function cellAt(measure: string, org: string, t: number, freq: string) {
  const row = DATA[measure]?.[org]?.find(r => r.t === t);
  const i = freqIndex(freq);
  if (!row || i < 0) return null;
  return { v: row.v[i], sd: row.sd[i] };
}
function noteAt(measure: string, org: string, t: number, freq: string) {
  return NOTES.filter(n => n.measure === measure && n.organism === org && n.t === t && n.freq === freq);
}

// ---------------------------------------------------------------- chart

// `overlay` is the reader's own measurement drawn over the reference curves. It is not
// another category, so it wears the text ink and a dashed line rather than a fifth hue.
function Chart({ measure, freq, orgs, band, overlay = [], annotate }: {
  measure: string; freq: string; orgs: string[]; band: boolean;
  overlay?: { t: number; v: number }[]; annotate?: Record<string, string>;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const fi = freqIndex(freq), m = measureOf(measure);
  const series = orgs.map(o => ({ org: o, pts: DATA[measure][o].map(r => ({ t: r.t, v: r.v[fi], sd: r.sd[fi] })) }));
  const marks = overlay.filter(p => TIMES.includes(p.t) && Number.isFinite(p.v));
  const all = [...series.flatMap(s => s.pts.flatMap(p => (band ? [p.v, p.v - p.sd, p.v + p.sd] : [p.v]))), ...marks.map(p => p.v)];
  if (!series.length || !all.length) return <p className="helper">Select at least one reference dataset to plot.</p>;

  // These curves span several orders of magnitude once a culture takes off, so a log
  // axis on |value| is the default when the range demands it. It is always labelled.
  const mags = all.map(Math.abs).filter(x => x > 0);
  const ratio = Math.max(...mags) / Math.min(...mags);
  const log = ratio > 100;
  const allNeg = all.every(x => x <= 0);
  const tx = (x: number) => (log ? Math.log10(Math.max(Math.abs(x), Math.min(...mags) / 2)) : x);
  const vals = all.map(tx);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;

  const W = 760, H = 310, L = 66, R = 112, T = 32, B = 38;
  const px = (t: number) => L + (TIMES.indexOf(t) / (TIMES.length - 1)) * (W - L - R);
  const py = (v: number) => T + (1 - (tx(v) - lo) / (hi - lo)) * (H - T - B);
  const ticks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4);
  const tickLabel = (y: number) => {
    const v = log ? Math.pow(10, y) * (allNeg ? -1 : 1) : y;
    return isCap(measure) || Math.abs(v) >= 10000 ? sci(v, 1) : v.toFixed(Math.abs(v) < 10 ? 1 : 0);
  };

  return (
    <div className="imp-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`${m.label} at ${FREQS[fi].label} over 48 hours for ${orgs.map(o => orgOf(o).short).join(', ')}. The same numbers are in the table below.`}
        tabIndex={0}
        onBlur={() => setHover(null)}
        onKeyDown={e => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          setHover(h => {
            const next = (h ?? 0) + (e.key === 'ArrowRight' ? 1 : -1);
            return Math.max(0, Math.min(TIMES.length - 1, next));
          });
        }}
        onPointerLeave={() => setHover(null)}
        onPointerMove={e => {
          const r = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - r.left) / r.width) * W;
          const f = (x - L) / (W - L - R) * (TIMES.length - 1);
          setHover(Math.max(0, Math.min(TIMES.length - 1, Math.round(f))));
        }}>
        {ticks.map((y, i) => (
          <g key={i}>
            <line x1={L} x2={W - R} y1={T + (1 - (y - lo) / (hi - lo)) * (H - T - B)} y2={T + (1 - (y - lo) / (hi - lo)) * (H - T - B)} stroke={GRID} strokeWidth={1} />
            <text x={L - 9} y={T + (1 - (y - lo) / (hi - lo)) * (H - T - B) + 3} textAnchor="end" fontSize={9} fill={INK2}>{tickLabel(y)}</text>
          </g>
        ))}
        {TIMES.map(t => <text key={t} x={px(t)} y={H - 20} textAnchor="middle" fontSize={9} fill={INK2}>{t}</text>)}
        <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle" fontSize={9} fill={INK2}>Time (h)</text>
        <text x={14} y={13} fontSize={9} fill={INK2}>{log ? `|${m.axis}|, log scale` : m.axis}</text>

        {hover !== null && <line x1={px(TIMES[hover])} x2={px(TIMES[hover])} y1={T} y2={H - B} stroke={INK2} strokeWidth={1} strokeDasharray="3 3" />}

        {band && series.map(s => (
          <path key={s.org} fill={COLOR[s.org]} fillOpacity={0.12} stroke="none"
            d={[...s.pts.map((p, i) => `${i ? 'L' : 'M'}${px(p.t)},${py(p.v + p.sd)}`),
            ...[...s.pts].reverse().map(p => `L${px(p.t)},${py(p.v - p.sd)}`), 'Z'].join('')} />
        ))}
        {series.map(s => (
          <path key={s.org} fill="none" stroke={COLOR[s.org]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
            d={s.pts.map((p, i) => `${i ? 'L' : 'M'}${px(p.t)},${py(p.v)}`).join('')} />
        ))}
        {series.map(s => s.pts.map(p => (
          <circle key={s.org + p.t} cx={px(p.t)} cy={py(p.v)} r={hover !== null && TIMES[hover] === p.t ? 5 : 4}
            fill={COLOR[s.org]} stroke="#fff" strokeWidth={2} />
        )))}
        {marks.length > 1 && (
          <path fill="none" stroke={INK} strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round"
            d={[...marks].sort((a, b) => a.t - b.t).map((p, i) => `${i ? 'L' : 'M'}${px(p.t)},${py(p.v)}`).join('')} />
        )}
        {marks.map(p => (
          <g key={'mark' + p.t}>
            <circle cx={px(p.t)} cy={py(p.v)} r={6} fill="#fff" stroke={INK} strokeWidth={2} />
            <circle cx={px(p.t)} cy={py(p.v)} r={2.5} fill={INK} />
          </g>
        ))}
        {/* Direct end labels: identity without relying on colour, and the relief the
            lighter slots need against a white surface. */}
        {(() => {
          const ends = series.map(s => ({ org: s.org, y: py(s.pts[s.pts.length - 1].v) })).sort((a, b) => a.y - b.y);
          for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 13);
          const over = ends.length ? ends[ends.length - 1].y - (H - B) : 0;
          if (over > 0) ends.forEach(e => { e.y -= over; });
          return ends.map(e => (
            <text key={e.org} x={W - R + 12} y={e.y + 3} fontSize={10} fill={INK}>
              {orgOf(e.org).short}{annotate?.[e.org] ? <tspan fill={INK2}> {annotate[e.org]}</tspan> : null}
            </text>
          ));
        })()}
      </svg>
      <div className="imp-readout" role="status">
        {hover === null
          ? <span className="helper">Hover the chart, or focus it and use the arrow keys, for every value at one timepoint. Mean of n&nbsp;=&nbsp;3 {band ? '· shaded band is \u00b1 1 SD' : ''}</span>
          : <>
            <strong>{TIMES[hover]} h</strong>
            {marks.filter(p => p.t === TIMES[hover]).map(p => (
              <span key={'you' + p.t}><i className="imp-youdot" />Your sample: {fmt(measure, p.v)} {m.unit}</span>
            ))}
            {series.map(s => {
              const p = s.pts[hover];
              return <span key={s.org}><i style={{ background: COLOR[s.org] }} />{orgOf(s.org).short}: {fmt(measure, p.v)} ± {fmt(measure, p.sd)} {m.unit}</span>;
            })}
          </>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- recording

// "0 276.5", "0, 276.5", "0: 276.5 (7.2)" -> { t, v, sd? }. Anything else is skipped and
// reported, rather than guessed at.
export function parseReadings(text: string) {
  const points: { t: number; v: number; sd?: number }[] = [];
  const skipped: string[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(-?[\d.]+)[\s,;:]+(-?[\d.]+(?:[eE][-+]?\d+)?)(?:[\s,;:(]+(-?[\d.]+(?:[eE][-+]?\d+)?)\)?)?$/);
    const t = m ? Number(m[1]) : NaN, v = m ? Number(m[2]) : NaN;
    const sd = m && m[3] != null ? Number(m[3]) : undefined;
    if (!m || !Number.isFinite(t) || t < 0 || !Number.isFinite(v) || (sd != null && (!Number.isFinite(sd) || sd < 0))) {
      skipped.push(line);
      continue;
    }
    points.push(sd == null ? { t, v } : { t, v, sd });
  }
  points.sort((a, b) => a.t - b.t);
  return { points, skipped };
}

const FREQ_PRESETS = FREQS.map(f => ({ ...f }));

function RecordReading({ onSaved, onIdentify }: { onSaved?: () => void; onIdentify?: () => void }) {
  const [sample, setSample] = useState('');
  const [cell, setCell] = useState('');
  const [measure, setMeasure] = useState('real_impedance');
  const [hz, setHz] = useState(String(FREQS[0].hz));
  const [text, setText] = useState('');
  const [medium, setMedium] = useState(emptyMedium);
  const [instrument, setInstrument] = useState('');
  const [conditions, setConditions] = useState('');
  const [qc, setQc] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const parsed = useMemo(() => parseReadings(text), [text]);
  const m = measureOf(measure);

  async function save() {
    setMsg('');
    const mediumData = {
      mediumType: medium.mediumType,
      mediumName: medium.mediumSelection === 'custom' ? medium.mediumCustomName.trim() : medium.mediumSelection,
      mediumCustom: medium.mediumSelection === 'custom',
      mediumSupplements: medium.mediumSupplements.trim(),
      mediumLot: medium.mediumLot.trim(),
    };
    const mediumError = validateCultureMedium({ ...mediumData, method: EIS_METHOD });
    if (mediumError) { setMsg(mediumError); return; }
    if (!sample.trim()) { setMsg('Add a sample ID so this reading can be found again.'); return; }
    if (!parsed.points.length) { setMsg('Add at least one reading, as “hours value” on its own line.'); return; }
    if (!Number.isFinite(Number(hz)) || Number(hz) <= 0) { setMsg('Enter the measurement frequency in hertz.'); return; }
    if (!qc) { setMsg('Confirm you reviewed the readings and the controls before saving.'); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/results', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...mediumData,
          sample: sample.trim(),
          cell: cell.trim() || 'Unknown — identification pending',
          method: EIS_METHOD,
          measure, unit: m.unit,
          frequencyHz: Number(hz),
          points: parsed.points,
          instrument: instrument.trim(),
          conditions: conditions.trim(),
          qcConfirmed: true,
          value: parsed.points.length,
          status: 'Research · recorded manually',
        }),
      });
      if (!r.ok) {
        const detail = await r.json().catch(() => null) as { error?: string } | null;
        setMsg(detail?.error ?? 'Could not save this reading. Your input is still here.');
      } else {
        setMsg(`Saved ${parsed.points.length} reading${parsed.points.length > 1 ? 's' : ''} to the results database.`);
        setText(''); setQc(false);
        onSaved?.();
      }
    } catch {
      setMsg('Could not reach the results database. Your input is still here.');
    } finally { setBusy(false); }
  }

  return (
    <section className="panel imp-record">
      <div className="sectionheading">
        <div>
          <h2>Record an impedance reading</h2>
          <p>Saved to the same results database as your plate analyses, against the same sample ID.</p>
        </div>
      </div>
      <div className="fields">
        <label>Sample ID *<input value={sample} onChange={e => setSample(e.target.value)} placeholder="e.g. EC-043" /></label>
        <label>Cell / organism<input value={cell} onChange={e => setCell(e.target.value)} placeholder="Leave blank if unknown" /></label>
        <label>Measure *<select value={measure} onChange={e => setMeasure(e.target.value)}>
          {MEASURES.map(x => <option key={x.key} value={x.key}>{x.label} ({x.unit})</option>)}</select></label>
        <label>Frequency (Hz) *
          <input inputMode="decimal" value={hz} onChange={e => setHz(e.target.value)} list="imp-freq-presets" />
          <datalist id="imp-freq-presets">{FREQ_PRESETS.map(f => <option key={f.key} value={f.hz}>{f.label}</option>)}</datalist>
        </label>
      </div>
      <label>Readings *, one per line as <code>hours value</code> — a standard deviation in brackets is optional
        <textarea rows={6} value={text} onChange={e => setText(e.target.value)} placeholder={'0 292.844 (41.682)\n1 275.850\n2 268.194'} />
      </label>
      <p className="helper">
        {parsed.points.length
          ? `${parsed.points.length} reading${parsed.points.length > 1 ? 's' : ''} from ${parsed.points[0].t} to ${parsed.points[parsed.points.length - 1].t} h in ${m.unit}.`
          : 'No readings yet.'}
        {parsed.skipped.length > 0 && ` ${parsed.skipped.length} line${parsed.skipped.length > 1 ? 's' : ''} could not be read and will not be saved: ${parsed.skipped.slice(0, 3).map(l => `“${l}”`).join(', ')}${parsed.skipped.length > 3 ? '…' : ''}`}
      </p>
      <CultureMediumFields value={medium} onChange={setMedium} method={EIS_METHOD} />
      <div className="fields">
        <label>Instrument<input value={instrument} onChange={e => setInstrument(e.target.value)} placeholder="e.g. Bode 100 vector network analyzer" /></label>
        <label>Electrode and conditions<input value={conditions} onChange={e => setConditions(e.target.value)} placeholder="e.g. IDE in µbiochamber, 37 °C" /></label>
      </div>
      <label className="check">
        <input type="checkbox" checked={qc} onChange={e => setQc(e.target.checked)} />
        I reviewed these readings and verified the control measurement.
      </label>
      {msg && <div role="status" className="notice">{msg}</div>}
      <button className="primary wide" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save reading to the results database'} ↗</button>
      <p className="helper">
        Impedance depends on the medium, electrode, inoculum and instrument, so readings are only comparable with the
        published reference values when the protocol matches. Nothing recorded here is a diagnostic result.
      </p>
      {onIdentify && (
        <p className="helper">
          Saved a reading? <button className="textbutton" onClick={onIdentify}>Match it against the reference data ↗</button>
        </p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- matching

type ImpInput = { id: number; measure: string; freq: string; t: number; value: string };
type SusInput = { id: number; idx: number; method: 'kirby' | 'stencil'; value: string };
const SUS_ORG: Record<string, string> = { ab: 'AB', bs: 'BS', pa: 'PA' };
const susRows = table2.rows as unknown as Record<string, number | string | undefined>[];
const susValue = (idx: number, org: string, method: string) => {
  const code = SUS_ORG[org];
  if (!code) return null;
  const v = susRows[idx]?.[`${code}_${method}`];
  return typeof v === 'number' ? v : null;
};

// A saved frequency counts as one of the reference frequencies only if it is within 1%.
const freqKeyFor = (hz: number) => FREQS.find(f => Math.abs(hz - f.hz) / f.hz < 0.01)?.key ?? null;
// "30 µg", "30ug", "30" -> 30
const doseUg = (s: unknown) => {
  const m = String(s ?? '').match(/-?[\d.]+/);
  return m ? Number(m[0]) : NaN;
};
const antibioticRow = (molecule: string, dose: number) =>
  susRows.findIndex(r => String(r.antibiotic).toLowerCase() === molecule.trim().toLowerCase() && Number(r.massUg) === dose);

// Rank the reference datasets against one impedance value, so a reader sees what a
// number resembles while typing it rather than only after the whole form is filled.
function nearestImp(measure: string, freq: string, t: number, x: number) {
  return ORGS
    .map(o => {
      const ref = cellAt(measure, o.key, t, freq);
      if (!ref || !(ref.sd > 0)) return null;
      return { org: o, z: Math.abs(x - ref.v) / ref.sd };
    })
    .filter((c): c is { org: typeof ORGS[number]; z: number } => c != null)
    .sort((a, b) => a.z - b.z);
}
function nearestSus(idx: number, method: string, x: number) {
  return Object.keys(SUS_ORG)
    .map(k => {
      const ref = susValue(idx, k, method);
      return ref == null ? null : { org: orgOf(k), d: Math.abs(x - ref) };
    })
    .filter((c): c is { org: typeof ORGS[number]; d: number } => c != null)
    .sort((a, b) => a.d - b.d);
}

export function PathogenIdentification({ rows = [], onOpenResults, onRecord }: { rows?: any[]; onOpenResults?: () => void; onRecord?: () => void } = {}) {
  let nextId = 0;
  const [imp, setImp] = useState<ImpInput[]>([{ id: nextId++, measure: 'real_impedance', freq: 'f482', t: 24, value: '' }]);
  const [sus, setSus] = useState<SusInput[]>([]);
  const [paste, setPaste] = useState('');
  const [pasteTarget, setPasteTarget] = useState({ measure: 'real_impedance', freq: 'f482' });
  const [open, setOpen] = useState<string | null>(null);
  const [sampleId, setSampleId] = useState('');
  const [asRadius, setAsRadius] = useState(false);
  const [loadNote, setLoadNote] = useState('');
  const [plotKey, setPlotKey] = useState('');
  const uid = () => Date.now() + Math.random();

  // Every sample in the results database that has something this screen can use.
  const samples = useMemo(() => {
    const byId = new Map<string, { eis: any[]; disk: any[] }>();
    for (const r of rows) {
      if (!r?.sample) continue;
      const entry = byId.get(r.sample) ?? { eis: [], disk: [] };
      if (r.method === EIS_METHOD) entry.eis.push(r);
      else if (r.method === 'Disk diffusion') entry.disk.push(r);
      byId.set(r.sample, entry);
    }
    return [...byId.entries()]
      .filter(([, e]) => e.eis.length || e.disk.length)
      .map(([id, e]) => ({ id, ...e }));
  }, [rows]);

  // Pull one sample's saved work into the form: impedance readings and disk diffusion
  // results together, which is the combination this comparison is for.
  function loadSample(id: string, radius = asRadius) {
    setSampleId(id);
    if (!id) { setLoadNote(''); return; }
    const s = samples.find(x => x.id === id);
    if (!s) return;
    const nextImp: ImpInput[] = [];
    const notes: string[] = [];
    let offGrid = 0, offFreq = 0;
    for (const r of s.eis) {
      const fk = freqKeyFor(Number(r.frequencyHz));
      if (!fk) { offFreq++; continue; }
      for (const pt of (r.points ?? [])) {
        if (!TIMES.includes(pt.t)) { offGrid++; continue; }
        nextImp.push({ id: uid(), measure: r.measure, freq: fk, t: pt.t, value: String(pt.v) });
      }
    }
    const nextSus: SusInput[] = [];
    let noMatch = 0;
    for (const r of s.disk) {
      const idx = antibioticRow(String(r.molecule ?? ''), doseUg(r.dose));
      if (idx < 0) { noMatch++; continue; }
      const mm = Number(r.value);
      if (!Number.isFinite(mm)) continue;
      nextSus.push({ id: uid(), idx, method: 'kirby', value: String(radius ? (mm - 6) / 2 : mm) });
    }
    setImp(nextImp.length ? nextImp : [{ id: uid(), measure: 'real_impedance', freq: 'f482', t: 24, value: '' }]);
    setSus(nextSus);

    notes.push(`${nextImp.length} impedance point${nextImp.length === 1 ? '' : 's'} and ${nextSus.length} susceptibility measurement${nextSus.length === 1 ? '' : 's'} loaded from ${id}.`);
    if (offFreq) notes.push(`${offFreq} reading${offFreq === 1 ? ' was' : 's were'} skipped: the frequency is not one of the three the paper reports.`);
    if (offGrid) notes.push(`${offGrid} point${offGrid === 1 ? ' was' : 's were'} skipped: the paper only measured at ${TIMES.join(', ')} h.`);
    if (noMatch) notes.push(`${noMatch} disk diffusion result${noMatch === 1 ? ' was' : 's were'} skipped: no antibiotic and disk content in Table 2 matches.`);
    setLoadNote(notes.join(' '));
  }

  const result = useMemo(() => {
    const impUsed = imp.filter(r => r.value.trim() !== '' && Number.isFinite(Number(r.value)));
    const susUsed = sus.filter(r => r.value.trim() !== '' && Number.isFinite(Number(r.value)));
    if (!impUsed.length && !susUsed.length) return null;

    const cands = ORGS.map(o => {
      const impDetail = impUsed.map(r => {
        const ref = cellAt(r.measure, o.key, r.t, r.freq);
        const x = Number(r.value);
        // Spread of the four reference means against their typical SD: a point where the
        // datasets sit on top of each other cannot tell them apart, whatever the input.
        const means = ORGS.map(c => cellAt(r.measure, c.key, r.t, r.freq)?.v).filter((v): v is number => v != null);
        const sds = ORGS.map(c => cellAt(r.measure, c.key, r.t, r.freq)?.sd).filter((v): v is number => v != null);
        const spread = Math.max(...means) - Math.min(...means);
        const typicalSd = sds.reduce((a, b) => a + b, 0) / (sds.length || 1);
        return {
          key: r.id, label: `${measureOf(r.measure).label}, ${FREQS[freqIndex(r.freq)].label}, ${r.t} h`,
          measure: r.measure, x, mean: ref?.v ?? null, sd: ref?.sd ?? null,
          z: ref && ref.sd > 0 ? Math.abs(x - ref.v) / ref.sd : null,
          weak: spread < typicalSd,
        };
      });
      const susDetail = susUsed.map(r => {
        const row = susRows[r.idx];
        const ref = susValue(r.idx, o.key, r.method);
        const x = Number(r.value);
        const refs = Object.keys(SUS_ORG).map(k => susValue(r.idx, k, r.method)).filter((v): v is number => v != null);
        return {
          key: r.id, label: `${row.antibiotic} ${row.massUg} \u00b5g, ${table2.methods[r.method as 'kirby' | 'stencil']}`,
          x, ref, d: ref == null ? null : Math.abs(x - ref),
          weak: refs.length > 1 && Math.max(...refs) - Math.min(...refs) < 0.01,
        };
      });
      const zs = impDetail.map(d => d.z).filter((z): z is number => z != null);
      const ds = susDetail.map(d => d.d).filter((d): d is number => d != null);
      return {
        org: o,
        impDetail, susDetail,
        rms: zs.length ? Math.sqrt(zs.reduce((a, z) => a + z * z, 0) / zs.length) : null,
        within1: zs.filter(z => z <= 1).length, zn: zs.length,
        mad: ds.length ? ds.reduce((a, d) => a + d, 0) / ds.length : null,
      };
    });

    // Each metric ranks the candidates on its own scale; the order shown is the mean of
    // whichever ranks exist. Impedance sigma and millimetres are never added together.
    const rankBy = (get: (c: typeof cands[number]) => number | null) => {
      const ok = cands.filter(c => get(c) != null).sort((a, b) => get(a)! - get(b)!);
      const r = new Map<string, number>();
      ok.forEach((c, i) => r.set(c.org.key, i + 1));
      return r;
    };
    const rz = rankBy(c => c.rms), rd = rankBy(c => c.mad);
    const scored = cands.map(c => {
      const parts = [rz.get(c.org.key), rd.get(c.org.key)].filter((x): x is number => x != null);
      return { ...c, order: parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 99 };
    }).sort((a, b) => a.order - b.order);
    return { scored, nImp: impUsed.length, nSus: susUsed.length };
  }, [imp, sus]);

  function applyPaste() {
    const parsed: ImpInput[] = [];
    for (const line of paste.split('\n')) {
      const m = line.trim().match(/^(-?[\d.]+)[\s,;:]+(-?[\d.eE+\u00d7\u2212-]+)$/);
      if (!m) continue;
      const t = Number(m[1]);
      const v = m[2].replace(/\u2212/g, '-').replace(/\u00d710/, 'e');
      if (!TIMES.includes(t) || !Number.isFinite(Number(v))) continue;
      parsed.push({ id: uid(), measure: pasteTarget.measure, freq: pasteTarget.freq, t, value: String(Number(v)) });
    }
    if (parsed.length) { setImp(c => [...c.filter(r => r.value.trim() !== ''), ...parsed]); setPaste(''); }
  }

  return (
    <>
    <div className="notice">
      Bactesign does not identify an organism. This screen ranks the four reference datasets published in
      {' '}<a href={impedance.source.url} target="_blank" rel="noreferrer">Childs et al., {impedance.source.journal} {impedance.source.year}</a>
      {' '}by how far they sit from the numbers you give it — three ATCC type strains and an uninoculated control,
      measured under one protocol. A sample may be none of them. Confirm identity with a validated identification method.
    </div>
    <section className="panel imp-match">
      <div className="sectionheading">
        <div>
          <h2>Match a sample against the published reference data</h2>
          <p>Enter impedance points, susceptibility measurements, or both. One assay narrows it down; the two together narrow it further. Every candidate is shown with its distance, never a single answer.</p>
        </div>
      </div>

      <div className="imp-loadsample">
        <label>Load a saved sample
          <select value={sampleId} onChange={e => loadSample(e.target.value)}>
            <option value="">Enter values by hand…</option>
            {samples.map(s => (
              <option key={s.id} value={s.id}>
                {s.id} — {s.eis.length} impedance, {s.disk.length} disk diffusion
              </option>
            ))}
          </select>
        </label>
        <label className="check imp-radius">
          <input type="checkbox" checked={asRadius} onChange={e => { setAsRadius(e.target.checked); if (sampleId) loadSample(sampleId, e.target.checked); }} />
          <span>My disk diffusion results are zone <strong>diameters</strong>: convert to the paper&rsquo;s inhibition radius as (diameter − 6 mm) ÷ 2</span>
        </label>
        {!samples.length && (
          <p className="helper">
            No saved samples yet. Record an impedance reading above, or save a plate analysis, and the sample will appear here.
            {onOpenResults && <> <button className="textbutton" onClick={onOpenResults}>Open the results database ↗</button></>}
          </p>
        )}
        {loadNote && <p className="helper" role="status">{loadNote}</p>}
        <p className="helper">
          Table 2 reports the <strong>radius and stencil area</strong> of inhibition, not a Kirby–Bauer zone diameter, so saved
          zone diameters are not directly comparable. Leave the box unticked unless your saved values are already radii; the
          conversion above is an assumption, not something the paper states.
        </p>
      </div>

      <h3 className="imp-h3">Impedance points</h3>
      {imp.map(r => (
        <div className="imp-inputrow" key={r.id}>
          <label>Measure<select value={r.measure} onChange={e => setImp(c => c.map(x => x.id === r.id ? { ...x, measure: e.target.value } : x))}>
            {MEASURES.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}</select></label>
          <label>Frequency<select value={r.freq} onChange={e => setImp(c => c.map(x => x.id === r.id ? { ...x, freq: e.target.value } : x))}>
            {FREQS.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}</select></label>
          <label>Time<select value={r.t} onChange={e => setImp(c => c.map(x => x.id === r.id ? { ...x, t: Number(e.target.value) } : x))}>
            {TIMES.map(t => <option key={t} value={t}>{t} h</option>)}</select></label>
          <label>Your value ({measureOf(r.measure).unit})<input inputMode="decimal" placeholder={isCap(r.measure) ? 'e.g. 2.5e-6' : 'e.g. 231.4'}
            value={r.value} onChange={e => setImp(c => c.map(x => x.id === r.id ? { ...x, value: e.target.value } : x))} /></label>
          <button className="textbutton" aria-label="Remove this point" onClick={() => setImp(c => c.filter(x => x.id !== r.id))}>Remove</button>
          {(() => {
            const x = Number(r.value);
            if (r.value.trim() === '' || !Number.isFinite(x)) return null;
            const near = nearestImp(r.measure, r.freq, r.t, x);
            if (!near.length) return null;
            const spread = near[near.length - 1].z - near[0].z;
            return (
              <p className="imp-hint" role="status">
                {spread < 0.5
                  ? <span className="imp-hint-weak">Every reference dataset is about equally close here, so this point does not separate them.</span>
                  : near.slice(0, 3).map(c => (
                    <span key={c.org.key}><i style={{ background: COLOR[c.org.key] }} />{c.org.short} {c.z.toFixed(2)}σ</span>
                  ))}
              </p>
            );
          })()}
        </div>
      ))}
      <button className="textbutton" onClick={() => setImp(c => [...c, { id: uid(), measure: 'real_impedance', freq: 'f482', t: 24, value: '' }])}>＋ Add an impedance point</button>

      <details className="imp-paste">
        <summary>Paste a whole time course</summary>
        <div className="imp-inputrow">
          <label>Measure<select value={pasteTarget.measure} onChange={e => setPasteTarget(p => ({ ...p, measure: e.target.value }))}>
            {MEASURES.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}</select></label>
          <label>Frequency<select value={pasteTarget.freq} onChange={e => setPasteTarget(p => ({ ...p, freq: e.target.value }))}>
            {FREQS.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}</select></label>
        </div>
        <label>One line per reading, as <code>hours value</code>
          <textarea rows={4} value={paste} onChange={e => setPaste(e.target.value)} placeholder={'0 292.8\n6 279.0\n24 278.0'} /></label>
        <button className="textbutton" onClick={applyPaste}>Add these points</button>
        <p className="helper">Only the {TIMES.length} timepoints measured in the paper ({TIMES.join(', ')} h) are accepted; other lines are ignored.</p>
      </details>

      <h3 className="imp-h3">Susceptibility measurements</h3>
      {sus.length === 0 && <p className="helper">None added. These come from Table 2 of the same paper.</p>}
      {sus.map(r => (
        <div className="imp-inputrow" key={r.id}>
          <label>Antibiotic and disk content<select value={r.idx} onChange={e => setSus(c => c.map(x => x.id === r.id ? { ...x, idx: Number(e.target.value) } : x))}>
            {susRows.map((row, i) => <option key={i} value={i}>{row.antibiotic} · {row.massUg} µg</option>)}</select></label>
          <label>Method<select value={r.method} onChange={e => setSus(c => c.map(x => x.id === r.id ? { ...x, method: e.target.value as 'kirby' | 'stencil' } : x))}>
            <option value="kirby">{table2.methods.kirby}</option><option value="stencil">{table2.methods.stencil}</option></select></label>
          <label>Your value (mm)<input inputMode="decimal" placeholder="e.g. 7.9" value={r.value}
            onChange={e => setSus(c => c.map(x => x.id === r.id ? { ...x, value: e.target.value } : x))} /></label>
          <button className="textbutton" aria-label="Remove this measurement" onClick={() => setSus(c => c.filter(x => x.id !== r.id))}>Remove</button>
          {(() => {
            const x = Number(r.value);
            if (r.value.trim() === '' || !Number.isFinite(x)) return null;
            const near = nearestSus(r.idx, r.method, x);
            if (!near.length) return null;
            const refs = Object.keys(SUS_ORG).map(k => susValue(r.idx, k, r.method)).filter((v): v is number => v != null);
            const flat = refs.length > 1 && Math.max(...refs) - Math.min(...refs) < 0.01;
            return (
              <p className="imp-hint" role="status">
                {flat
                  ? <span className="imp-hint-weak">All three strains have the same published value here, so this cannot separate them.</span>
                  : near.map(c => (
                    <span key={c.org.key}><i style={{ background: COLOR[c.org.key] }} />{c.org.short} {c.d.toFixed(2)} mm</span>
                  ))}
              </p>
            );
          })()}
        </div>
      ))}
      <button className="textbutton" onClick={() => setSus(c => [...c, { id: uid(), idx: 0, method: 'kirby', value: '' }])}>＋ Add a susceptibility measurement</button>
      <p className="helper">{table2.quantity}</p>

      {result && (
        <>
          {(() => {
            // Plot the measure/frequency the reader has given the most points for.
            const groups = new Map<string, { measure: string; freq: string; pts: { t: number; v: number }[] }>();
            for (const r of imp) {
              const x = Number(r.value);
              if (r.value.trim() === '' || !Number.isFinite(x)) continue;
              const key = `${r.measure}|${r.freq}`;
              const g = groups.get(key) ?? { measure: r.measure, freq: r.freq, pts: [] };
              g.pts.push({ t: r.t, v: x });
              groups.set(key, g);
            }
            if (!groups.size) return null;
            const keys = [...groups.keys()].sort((a, b) => groups.get(b)!.pts.length - groups.get(a)!.pts.length);
            const key = keys.includes(plotKey) ? plotKey : keys[0];
            const g = groups.get(key)!;
            const sigma = Object.fromEntries(
              result.scored.map(c => {
                const zs = c.impDetail.filter(d => d.measure === g.measure && d.z != null).map(d => d.z as number);
                return [c.org.key, zs.length ? `${Math.sqrt(zs.reduce((a, z) => a + z * z, 0) / zs.length).toFixed(1)}\u03c3` : ''];
              }),
            );
            return (
              <>
                <h3 className="imp-h3">Your measurement against every reference dataset</h3>
                {keys.length > 1 && (
                  <label className="imp-plotpick">Plotting
                    <select value={key} onChange={e => setPlotKey(e.target.value)}>
                      {keys.map(k => {
                        const gg = groups.get(k)!;
                        return <option key={k} value={k}>{measureOf(gg.measure).label} at {FREQS[freqIndex(gg.freq)].label} ({gg.pts.length} point{gg.pts.length === 1 ? '' : 's'})</option>;
                      })}
                    </select>
                  </label>
                )}
                <Chart measure={g.measure} freq={g.freq} orgs={ORGS.map(o => o.key)} band overlay={g.pts} annotate={sigma} />
                <p className="helper imp-youkey">
                  <i className="imp-youdot" /> Your sample, drawn over the published curves. Each name carries its distance
                  from your points at this measure. Shaded bands are ± 1 SD of the published mean.
                  {keys.length > 1 && ' Points you entered at another measure or frequency still count towards the ranking below.'}
                </p>
              </>
            );
          })()}

          <h3 className="imp-h3">Closest published reference datasets</h3>
          <div className="tablewrap">
            <table>
              <thead><tr>
                <th>Reference dataset</th><th>Impedance distance</th><th>Points within 1 SD</th><th>Susceptibility distance</th><th></th>
              </tr></thead>
              <tbody>
                {result.scored.map((c, i) => (
                  <tr key={c.org.key}>
                    <td><span className="imp-dot" style={{ background: COLOR[c.org.key] }} />
                      <strong>{c.org.short}</strong>{i === 0 && <span className="tag imp-closest">Closest</span>}
                      <small>{c.org.strain ?? 'No inoculum'}{c.org.od600 != null ? ` · OD600 ${c.org.od600}` : ''}</small></td>
                    <td className="number">{c.rms != null ? <>{c.rms.toFixed(2)} <span>σ</span></> : '—'}</td>
                    <td className="number">{c.zn ? `${c.within1} of ${c.zn}` : '—'}</td>
                    <td className="number">{c.mad != null ? <>{c.mad.toFixed(2)} <span>mm</span></> : '—'}</td>
                    <td><button className="textbutton" onClick={() => setOpen(open === c.org.key ? null : c.org.key)}>
                      {open === c.org.key ? 'Hide points' : 'Show points'}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.scored.filter(c => open === c.org.key).map(c => (
            <div className="imp-detail" key={c.org.key}>
              <h4>{c.org.name} — every point you entered</h4>
              <div className="tablewrap"><table>
                <thead><tr><th>Point</th><th>Your value</th><th>Published reference</th><th>Difference</th></tr></thead>
                <tbody>
                  {c.impDetail.map(d => (
                    <tr key={'i' + d.key}>
                      <td>{d.label}{d.weak && <small>This point barely separates the datasets.</small>}</td>
                      <td className="number">{fmt(d.measure, d.x)}</td>
                      <td className="number">{d.mean != null ? <>{fmt(d.measure, d.mean)} <span>± {fmt(d.measure, d.sd!)}</span></> : '—'}</td>
                      <td className="number">{d.z != null ? <>{d.z.toFixed(2)} <span>σ</span></> : '—'}</td>
                    </tr>
                  ))}
                  {c.susDetail.map(d => (
                    <tr key={'s' + d.key}>
                      <td>{d.label}{d.weak && <small>All three strains have the same published value here, so this point cannot separate them.</small>}</td>
                      <td className="number">{d.x.toFixed(2)} <span>mm</span></td>
                      <td className="number">{d.ref != null ? <>{d.ref.toFixed(2)} <span>mm</span></> : '—'}</td>
                      <td className="number">{d.d != null ? <>{d.d.toFixed(2)} <span>mm</span></> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            </div>
          ))}
          <div className="notice">
            This ranks four published reference datasets by distance from the numbers you entered. It is not an identification
            and not a diagnostic result. A sample may be none of these organisms, and impedance depends on the medium,
            electrode, inoculum and instrument — the reference values hold only for {impedance.method.media} on the
            paper&rsquo;s interdigitated electrode, at the inoculum and OD600 that paper used. Confirm identity with a
            validated identification method.
            {result.nImp > 0 && <> Impedance distance is the root-mean-square of |your value − published mean| ÷ published SD across {result.nImp} point{result.nImp > 1 ? 's' : ''}.</>}
            {result.nSus > 0 && <> Susceptibility distance is the mean absolute difference in millimetres across {result.nSus} measurement{result.nSus > 1 ? 's' : ''}; Table 2 reports no SD, so no σ is available.</>}
            {result.nImp > 0 && result.nSus > 0 && <> The two distances are on different scales and are ranked separately, then averaged by rank.</>}
          </div>
        </>
      )}
      {!result && (
        <p className="helper imp-empty">
          Nothing to compare yet. Load a saved sample above, or type in an impedance point or a susceptibility
          measurement{onRecord && <> — or <button className="textbutton" onClick={onRecord}>record an impedance reading first ↗</button></>}.
        </p>
      )}
    </section>
    </>
  );
}

// ---------------------------------------------------------------- screen

export default function ImpedanceReference({ onSaved, onIdentify }: { onSaved?: () => void; onIdentify?: () => void } = {}) {
  const [measure, setMeasure] = useState('real_impedance');
  const [freq, setFreq] = useState('f482');
  const [orgs, setOrgs] = useState<string[]>(ORGS.map(o => o.key));
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(48);
  const [band, setBand] = useState(false);

  const shownTimes = TIMES.filter(t => t >= from && t <= to);
  const shownOrgs = ORGS.filter(o => orgs.includes(o.key));
  const m = measureOf(measure);

  function exportCSV() {
    const head = ['measure', 'unit', 'frequency_hz', 'organism', 'strain', 'od600', 'time_h', 'mean', 'sd', 'flag'];
    const lines = [head.join(',')];
    for (const o of shownOrgs) for (const t of shownTimes) {
      const c = cellAt(measure, o.key, t, freq); if (!c) continue;
      const flags = noteAt(measure, o.key, t, freq).map(n => n.kind).join(' ');
      lines.push([m.label, m.unit, FREQS[freqIndex(freq)].hz, o.name, o.strain ?? '', o.od600 ?? '', t, c.v, c.sd, flags]
        .map(x => (typeof x === 'string' && /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : String(x))).join(','));
    }
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url; a.download = `bactesign-${measure}-${freq}.csv`; a.click();
    URL.revokeObjectURL(url);
  }

  const shownNotes = NOTES.filter(n => n.measure === measure && n.freq === freq && orgs.includes(n.organism) && shownTimes.includes(n.t));

  return (
    <>
      <div className="notice">
        Published reference data from <a href={impedance.source.url} target="_blank" rel="noreferrer">{impedance.source.title}</a>,
        {' '}{impedance.source.journal} {impedance.source.year}, {impedance.source.volume}({impedance.source.issue}), {impedance.source.article},
        {' '}{impedance.source.license}. {impedance.source.tables} These are three ATCC type strains measured under one protocol —
        reference growth curves, not a validated identification model and not a clinical reference range.
      </div>

      <section className="panel">
        <div className="sectionheading">
          <div><h2>Search the impedance data</h2><p>{impedance.method.replicate_note} · {TIMES.length} timepoints over 48 h · {FREQS.length} frequencies · {MEASURES.length} measures</p></div>
          <button className="primary" onClick={exportCSV}>Export CSV ↓</button>
        </div>

        <div className="imp-filters">
          <label>Measure<select value={measure} onChange={e => setMeasure(e.target.value)}>
            {MEASURES.map(x => <option key={x.key} value={x.key}>{x.label} ({x.unit}) · Table {x.table}</option>)}</select></label>
          <label>Frequency<select value={freq} onChange={e => setFreq(e.target.value)}>
            {FREQS.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}</select></label>
          <label>From<select value={from} onChange={e => setFrom(Number(e.target.value))}>
            {TIMES.filter(t => t <= to).map(t => <option key={t} value={t}>{t} h</option>)}</select></label>
          <label>To<select value={to} onChange={e => setTo(Number(e.target.value))}>
            {TIMES.filter(t => t >= from).map(t => <option key={t} value={t}>{t} h</option>)}</select></label>
        </div>
        <div className="imp-legend">
          {ORGS.map(o => (
            <label key={o.key} className="imp-check">
              <input type="checkbox" checked={orgs.includes(o.key)}
                onChange={e => setOrgs(c => (e.target.checked ? [...c, o.key] : c.filter(k => k !== o.key)))} />
              <i style={{ background: COLOR[o.key] }} />{o.short}
            </label>
          ))}
          <label className="imp-check"><input type="checkbox" checked={band} onChange={e => setBand(e.target.checked)} />Show ± 1 SD band</label>
        </div>

        <Chart measure={measure} freq={freq} orgs={orgs} band={band} />

        <div className="tablewrap">
          <table>
            <thead><tr><th>Time (h)</th>{shownOrgs.map(o => <th key={o.key}>{o.short} ({m.unit})</th>)}</tr></thead>
            <tbody>
              {shownTimes.map(t => (
                <tr key={t}>
                  <td><strong>{t}</strong></td>
                  {shownOrgs.map(o => {
                    const c = cellAt(measure, o.key, t, freq);
                    const n = noteAt(measure, o.key, t, freq);
                    return <td key={o.key} className="number">
                      {c ? <>{fmt(measure, c.v)} <span>± {fmt(measure, c.sd)}</span></> : '—'}
                      {n.length > 0 && <span className="imp-flag" title={n.map(x => x.reason).join(' ')}>{n.some(x => x.kind === 'repaired') ? '†' : '‡'}</span>}
                    </td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!shownOrgs.length && <p className="empty">Select a reference dataset above to see its values.</p>}

        {shownNotes.length > 0 && (
          <div className="imp-notes">
            {shownNotes.map((n, i) => (
              <p key={i}>
                <b>{n.kind === 'repaired' ? '†' : '‡'}</b> {TIMES.includes(n.t) ? `${n.t} h` : ''}, {orgOf(n.organism).short}, {n.field === 'sd' ? 'SD' : 'value'} printed as <code>{n.printed}</code>
                {n.kind === 'repaired' ? <> and used here as <code>{fmt(n.measure, n.used)}</code>.</> : <> and used here unchanged.</>} {n.reason}
              </p>
            ))}
          </div>
        )}
        <p className="helper">
          {impedance.quantity_note} Measured with {impedance.method.instrument}; {impedance.method.sweep}.
          Electrode: {impedance.method.electrode}. Medium: {impedance.method.media}.
          {' '}<a href={impedance.source.supplementary_url} target="_blank" rel="noreferrer">Published supplementary material ↗</a>
        </p>
      </section>

      <RecordReading onSaved={onSaved} onIdentify={onIdentify} />
    </>
  );
}

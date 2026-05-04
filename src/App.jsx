
// BEITA Agent-Based Model Simulation
// Replicating Lustick, Miodownik & Eidelson (2004)
// "Secessionism in Multicultural States: Does Sharing Power Prevent or Encourage It?"
// American Political Science Review, 98(2): 209-229
//
// Based on:
//  - Lustick (2000) JASSS ABIR model rules
//  - Miodownik (2006) JASSS Ethniland parameters (Appendix A & B)
//  - PS-I platform documentation

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, ReferenceLine, Cell
} from "recharts";

// ============================================================
// CONSTANTS & CONFIGURATION
// ============================================================
const GW = 66, GH = 66;         // Grid dimensions (total)
const B = 1;                     // Border thickness
const IW = GW - 2 * B;          // Inner width  = 26
const IH = GH - 2 * B;          // Inner height = 26
const QW = Math.floor(IW / 2);  // Quadrant width  = 13
const QH = Math.floor(IH / 2);  // Quadrant height = 13
const CELL_PX = 10;             // Pixels per cell for canvas

// Identity IDs
const ID_NAT  = 5;  // National (dominant)
const ID_MIN  = 10; // Minority (secessionist potential)
const ID_ALLY = 4;  // Allied minority
const NI = 20;      // Number of identities

const ID_INFO = [
  { name: "Identity 0",  short: "ID0",  col: "#8b0000", lightCol: "#fca5a5" }, // Dark red
  { name: "Identity 1",  short: "ID1",  col: "#006400", lightCol: "#86efac" }, // Dark green
  { name: "Identity 2",  short: "ID2",  col: "#808000", lightCol: "#d2b48c" }, // Olive/khaki
  { name: "Identity 3",  short: "ID3",  col: "#d2b48c", lightCol: "#f5deb3" }, // Tan
  { name: "Allied",      short: "All",  col: "#008b8b", lightCol: "#67e8f9" }, // Cyan/teal blue
  { name: "National",    short: "Nat",  col: "#004d4d", lightCol: "#93c5fd" }, // Darker teal
  { name: "Identity 6",  short: "ID6",  col: "#808080", lightCol: "#d1d5db" }, // Gray
  { name: "Identity 7",  short: "ID7",  col: "#f4a460", lightCol: "#fdba74" }, // Sandy/tan
  { name: "Identity 8",  short: "ID8",  col: "#000080", lightCol: "#93c5fd" }, // Navy
  { name: "Identity 9",  short: "ID9",  col: "#a0522d", lightCol: "#fdba74" }, // Orange-brown
  { name: "Minority",    short: "Min",  col: "#ff8c00", lightCol: "#fca5a5" }, // Orange
  { name: "Identity 11", short: "ID11", col: "#ff00ff", lightCol: "#fca5a5" }, // Magenta/pink
  { name: "Identity 12", short: "ID12", col: "#32cd32", lightCol: "#86efac" }, // Lime green
  { name: "Identity 13", short: "ID13", col: "#4b0082", lightCol: "#c4b5fd" }, // Dark purple
  { name: "Identity 14", short: "ID14", col: "#9370db", lightCol: "#c4b5fd" }, // Medium purple
  { name: "Identity 15", short: "ID15", col: "#2e8b57", lightCol: "#86efac" }, // Medium green
  { name: "Identity 16", short: "ID16", col: "#ffff00", lightCol: "#fef08a" }, // Yellow
  { name: "Identity 17", short: "ID17", col: "#ff69b4", lightCol: "#fca5a5" }, // Hot pink
  { name: "Identity 18", short: "ID18", col: "#00ffff", lightCol: "#67e8f9" }, // Aqua
  { name: "Identity 19", short: "ID19", col: "#d3d3d3", lightCol: "#f3f4f6" }, // Light gray
];

// Agent types
const T_IMUT = 0; // immutable border
const T_BASIC = 1;
const T_ENT  = 2; // entrepreneur
const T_BH   = 3; // bureaucrat high influence
const T_BM   = 4; // bureaucrat mid influence
const T_BL   = 5; // bureaucrat low influence

// Quadrants
const QNW = 0, QNE = 1, QSW = 2, QSE = 3;

// Moore neighbor offsets
const NDELTA = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];

// ============================================================
// SEEDED RNG (LCG)
// ============================================================
function createRNG(seed) {
  let s = (seed == null ? (Math.random() * 2**32) : seed) >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ============================================================
// DEFAULT PARAMETERS
// ============================================================
const DEFAULT_MODEL = {
  runLength: 508,
  volatility: 0.005,
  biasJumpFactor: 1.0,
  minBias: -2,
  maxBias: 2,
  borderProb: 0.20,
  culturalDiff: 0.45,
  scramblePeriod: 8,
  entrepreneurDensity: 0.05,
  initialBiases: [0, 0, 0, 0, -1, 1, 0, 0, 0, 0, -2, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};

const DEFAULT_EXP = {
  numRuns: 100,
  seed: 42,
  conditions: [
    {
      id: "control",
      name: "Control (Repression)",
      description: "Minority identity bias remains negative throughout.",
      color: "#475569",
      enabled: true,
      punctuations: [],
    },
    {
      id: "ps_early",
      name: "Power-Sharing (Early, t=50)",
      description: "Minority bias raised to +1.5 at time step 50.",
      color: "#b91c1c",
      enabled: true,
      punctuations: [{ time: 50, biasChanges: { 10: 1 }, addBureaucracy: false }],
    },
    {
      id: "ps_late",
      name: "Power-Sharing (Late, t=150)",
      description: "Minority bias raised to +1.5 at time step 150.",
      color: "#1d4ed8",
      enabled: true,
      punctuations: [{ time: 150, biasChanges: { 10: 1 }, addBureaucracy: false }],
    },
    {
      id: "confederal",
      name: "Confederal Arrangement (t=50)",
      description: "Strong positive bias for minority + allied identity (t=50). Represents autonomy granted.",
      color: "#15803d",
      enabled: true,
      punctuations: [{ time: 50, biasChanges: { 10: 2, 4: 1 }, addBureaucracy: true }],
    },
  ],
};

// ============================================================
// GRID INITIALIZATION
// ============================================================
function getQuadrant(r, c) {
  const midR = B + QH;
  const midC = B + QW;
  if (r < midR && c < midC) return QNW;
  if (r < midR && c >= midC) return QNE;
  if (r >= midR && c < midC) return QSW;
  return QSE;
}

function isBorderPos(r, c) {
  return r < B || r >= GH - B || c < B || c >= GW - B;
}

function initGrid(params, rng) {
  const N = GW * GH;
  const activated   = new Int8Array(N).fill(-1);
  const agentType   = new Uint8Array(N).fill(T_IMUT);
  const agentInfl   = new Uint8Array(N).fill(0);
  const agentQuad   = new Uint8Array(N).fill(255);
  const borderCell  = new Uint8Array(N).fill(0); // secessionist border transform
  const mutable     = new Uint8Array(N).fill(0);
  const reps = new Array(N).fill(null);

  const actProbs = [
    0.0720, 0.0000, 0.0032, 0.0422, 0.0022, 0.6100, 0.0083, 0.0068, 0.0129, 0.0471,
    0.1221, 0.0222, 0.0000, 0.0029, 0.0020, 0.0186, 0.0122, 0.0020, 0.0000, 0.0076
  ];
  const subProbs = [
    0.3141, 0.3232, 0.1073, 0.3309, 0.6339, 0.1741, 0.2361, 0.2382, 0.0974, 0.1870,
    0.1871, 0.3373, 0.0898, 0.6523, 0.1107, 0.3458, 0.1182, 0.1223, 0.1011, 0.1235
  ];

  for (let r = 0; r < GH; r++) {
    for (let c = 0; c < GW; c++) {
      const idx = r * GW + c;
      if (isBorderPos(r, c)) continue;

      const q = getQuadrant(r, c);
      agentQuad[idx] = q;
      mutable[idx] = 1;

      let act = ID_NAT;
      const rv = rng();
      if (q === QSE) {
        if (rv < 0.48) act = ID_MIN;
        else if (rv < 0.70) act = ID_NAT;
        else {
          let roll = rng(), cum = 0;
          for(let i=0; i<NI; i++) {
            cum += actProbs[i];
            if(roll < cum) { act = i; break; }
          }
        }
      } else {
        if (rv < 0.75) act = ID_NAT;
        else {
          let roll = rng(), cum = 0;
          for(let i=0; i<NI; i++) {
            cum += actProbs[i];
            if(roll < cum) { act = i; break; }
          }
        }
      }

      agentType[idx] = rng() < params.entrepreneurDensity ? T_ENT : T_BASIC;
      agentInfl[idx] = agentType[idx] === T_ENT ? 2 : 1;

      const rep = [act];
      for (let i = 0; i < NI; i++) {
        if (i !== act && rng() < subProbs[i]) rep.push(i);
      }

      reps[idx] = [...new Set(rep)];
      activated[idx] = act;
    }
  }

  return { activated, agentType, agentInfl, agentQuad, borderCell, mutable, reps };
}

// ============================================================
// SIMULATION STEP
// ============================================================
function simStep(state, biases, params, rng, isScramble) {
  const { activated, agentType, agentInfl, agentQuad, borderCell, mutable, reps } = state;
  const N = GW * GH;

  // Update biases with volatility
  const vol = isScramble ? params.volatility * 25 : params.volatility;
  const newBiases = [...biases];
  for (let id = 0; id < NI; id++) {
    if (rng() < vol) {
      if (rng() < params.biasJumpFactor) {
        // Jump: pick any valid integer bias uniformly in [minBias, maxBias]
        newBiases[id] = Math.floor(rng() * (params.maxBias - params.minBias + 1)) + params.minBias;
      } else {
        // Walk: +/- 1
        const delta = rng() < 0.5 ? 1 : -1;
        newBiases[id] = Math.max(params.minBias, Math.min(params.maxBias, newBiases[id] + delta));
      }
    }
  }

  // Snapshot of current state for neighbor lookups
  const snapAct = activated.slice();

  const newAct = activated.slice();
  const newReps = reps.map(r => r ? [...r] : null);

  // Two passes: entrepreneurs first, then basic
  for (let pass = 0; pass < 2; pass++) {
    for (let r = 0; r < GH; r++) {
      for (let c = 0; c < GW; c++) {
        const idx = r * GW + c;
        if (!mutable[idx] || borderCell[idx]) continue;
        if (agentType[idx] === T_IMUT) continue;

        const isEnt = agentType[idx] === T_ENT;
        if (pass===0 && !isEnt) continue;
        if (pass===1 && isEnt) continue;

        const myRep = newReps[idx];
        if (!myRep || myRep.length === 0) continue;
        const myAct = newAct[idx];

        // Compute identity weights: bias + neighbor influence
        // Only for identities in repertoire (plus all for acquire check)
        const iwRep = {};  // weights for repertoire identities
        const iwAll = {};  // weights for all identities

        for (const id of myRep) iwRep[id] = newBiases[id];
        for (let id = 0; id < NI; id++) iwAll[id] = newBiases[id];

        for (const [dr,dc] of NDELTA) {
          const nr=r+dr, nc=c+dc;
          if (nr<0||nr>=GH||nc<0||nc>=GW) continue;
          const nIdx = nr*GW+nc;
          if (agentType[nIdx]===T_IMUT || snapAct[nIdx]<0) continue;
          const nAct = snapAct[nIdx];
          const nInf = agentInfl[nIdx];
          if (iwRep[nAct] !== undefined) iwRep[nAct] += nInf;
          iwAll[nAct] += nInf;
        }

        const myIW = iwRep[myAct] ?? 0;

        // Find candidates
        let rotId=-1, rotIW=-Infinity;
        let swapId=-1, swapIW=Infinity;
        for (const id of myRep) {
          if (id===myAct) continue;
          if (iwRep[id] > rotIW) { rotIW=iwRep[id]; rotId=id; }
          if (iwRep[id] < swapIW) { swapIW=iwRep[id]; swapId=id; }
        }

        let acqId=-1, acqIW=-Infinity;
        for (let id=0; id<NI; id++) {
          if (!myRep.includes(id) && iwAll[id]>acqIW) {
            acqIW=iwAll[id]; acqId=id;
          }
        }

        // Thresholds: entrepreneur is more sensitive
        const rotThr  = isEnt ? 1 : 2;
        const swpThr  = isEnt ? 3 : 5;
        const acqActT = isEnt ? 5 : 7;

        // Apply rules (priority: acquire-activate > rotate > swap)
        if (acqId>=0 && acqIW >= myIW+acqActT) {
          newAct[idx] = acqId;
          if (!newReps[idx].includes(acqId)) {
            if (swapId>=0) newReps[idx] = newReps[idx].filter(id=>id!==swapId);
            newReps[idx].push(acqId);
          }
        } else if (rotId>=0 && rotIW >= myIW+rotThr) {
          newAct[idx] = rotId;
        } else if (acqId>=0 && acqIW >= myIW+swpThr && swapId>=0) {
          newReps[idx] = newReps[idx].filter(id=>id!==swapId);
          newReps[idx].push(acqId);
        }
      }
    }
  }

  // Border cell transformation check
  // 1. Count minority size
  let totalAgents=0, minTotal=0, minWithNat=0;
  for (let idx=0; idx<N; idx++) {
    if (agentType[idx]===T_IMUT || newAct[idx]<0) continue;
    totalAgents++;
    if (newAct[idx]===ID_MIN) {
      minTotal++;
      if (newReps[idx]?.includes(ID_NAT)) minWithNat++;
    }
  }

  const newBorderCell = borderCell.slice();
  const minPct = totalAgents>0 ? minTotal/totalAgents : 0;
  const alienationOK = minTotal===0 || (minWithNat/minTotal)<0.20;

  if (minPct >= 0.10 && alienationOK) {
    for (let r=0; r<GH; r++) {
      for (let c=0; c<GW; c++) {
        const idx = r*GW+c;
        if (agentType[idx]===T_IMUT || newBorderCell[idx]) continue;
        if (agentQuad[idx]!==QSE) continue;
        if (newAct[idx]!==ID_MIN) continue;
        // Check isolation: >=3 neighbors differ
        let diff=0;
        for (const [dr,dc] of NDELTA) {
          const nr=r+dr, nc=c+dc;
          if (nr<0||nr>=GH||nc<0||nc>=GW) continue;
          const nIdx=nr*GW+nc;
          if (agentType[nIdx]!==T_IMUT && newAct[nIdx]>=0 && newAct[nIdx]!==ID_MIN) diff++;
        }
        if (diff>=3 && rng()<params.borderProb) {
          newBorderCell[idx]=1;
        }
      }
    }
  }

  return {
    ...state,
    activated: newAct,
    borderCell: newBorderCell,
    reps: newReps,
    biases: newBiases,
  };
}

// ============================================================
// MEASURE OUTCOMES
// ============================================================
function measureOutcomes(state) {
  const { activated, agentType, agentQuad, borderCell, reps } = state;
  const N = GW * GH;

  const idCounts = new Array(NI).fill(0);
  let total=0, seTotal=0, seMin=0, borderCount=0;
  let tension=0, tensorPairs=0, conflict=0;
  const biases = state.biases || DEFAULT_MODEL.initialBiases;

  for (let r=0; r<GH; r++) {
    for (let c=0; c<GW; c++) {
      const idx=r*GW+c;
      if (agentType[idx]===T_IMUT || activated[idx]<0) continue;
      total++;
      const act=activated[idx];
      idCounts[act]++;
      if (agentQuad[idx]===QSE) { seTotal++; if (act===ID_MIN) seMin++; }
      if (borderCell[idx]) borderCount++;

      // Tension
      for (const [dr,dc] of NDELTA) {
        const nr=r+dr, nc=c+dc;
        if (nr<0||nr>=GH||nc<0||nc>=GW) continue;
        const nIdx=nr*GW+nc;
        if (agentType[nIdx]!==T_IMUT && activated[nIdx]>=0) {
          tensorPairs++;
          if (activated[nIdx]!==act) tension++;
        }
      }

      // Conflict: activated has negative bias but has better alternative
      const rep = reps[idx];
      if (rep && biases[act]<0) {
        const hasBetter = rep.some(id=>id!==act && biases[id]>biases[act]+1);
        if (hasBetter) conflict++;
      }
    }
  }

  return {
    idCounts,
    total,
    seTotal,
    seMin,
    seMinPct: seTotal>0 ? seMin/seTotal : 0,
    minPct: total>0 ? idCounts[ID_MIN]/total : 0,
    natPct: total>0 ? idCounts[ID_NAT]/total : 0,
    borderCells: borderCount,
    hasSecessionism: borderCount>0,
    tension: tensorPairs>0 ? tension/tensorPairs : 0,
    conflict: total>0 ? conflict/total : 0,
  };
}

// ============================================================
// RUN FULL SIMULATION (synchronous, for batch mode)
// ============================================================
function runSimulation(params, condition, seed) {
  let rng = createRNG(seed);
  let state = initGrid(params, rng);
  let biases = [...params.initialBiases];
  state.biases = biases;

  const snapshots = []; // every 10 steps

  for (let t=0; t<params.runLength; t++) {
    // Apply punctuations
    for (const punc of (condition.punctuations||[])) {
      if (punc.time === t) {
        biases = [...biases];
        for (const [id,val] of Object.entries(punc.biasChanges)) {
          biases[parseInt(id)] = val;
        }
        state.biases = biases;
      }
    }

    const isScramble = t < params.scramblePeriod;
    state = simStep(state, biases, params, rng, isScramble);
    biases = state.biases;

    if (t%10===0 || t===params.runLength-1) {
      const out = measureOutcomes(state);
      snapshots.push({ t, ...out, biases: [...biases] });
    }
  }

  const final = snapshots[snapshots.length-1];
  return { snapshots, final };
}

// ============================================================
// STATISTICS
// ============================================================
function normalCDF(x) {
  const sign = x<0 ? -1 : 1;
  x = Math.abs(x)/Math.SQRT2;
  const t = 1/(1+0.3275911*x);
  const y = 1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-0.284496736)*t+0.254829592)*t*Math.exp(-x*x);
  return 0.5*(1+sign*y);
}

function tTest(a, b) {
  const n1=a.length, n2=b.length;
  if (n1<2||n2<2) return { t:0, p:1, d:0, mean1:0, mean2:0, sd1:0, sd2:0, ci:[0,0] };
  const m1=a.reduce((s,v)=>s+v,0)/n1;
  const m2=b.reduce((s,v)=>s+v,0)/n2;
  const v1=a.reduce((s,v)=>s+(v-m1)**2,0)/(n1-1);
  const v2=b.reduce((s,v)=>s+(v-m2)**2,0)/(n2-1);
  const se=Math.sqrt(v1/n1+v2/n2);
  if (se<1e-12) return { t:0, p:1, d:0, mean1:m1, mean2:m2, sd1:Math.sqrt(v1), sd2:Math.sqrt(v2), ci:[0,0] };
  const tStat=(m1-m2)/se;
  const df=(v1/n1+v2/n2)**2/((v1/n1)**2/(n1-1)+(v2/n2)**2/(n2-1));
  const p=2*(1-normalCDF(Math.abs(tStat)));
  const pooledSD=Math.sqrt((v1*(n1-1)+v2*(n2-1))/(n1+n2-2));
  const d=pooledSD>0?(m1-m2)/pooledSD:0;
  const ciHalf=1.96*se;
  return {
    t: tStat, p, df: Math.round(df), d,
    mean1: m1, mean2: m2, sd1: Math.sqrt(v1), sd2: Math.sqrt(v2),
    ci: [m1-m2-ciHalf, m1-m2+ciHalf]
  };
}

function propTest(p1, n1, p2, n2) {
  const pPool=(p1*n1+p2*n2)/(n1+n2);
  const se=Math.sqrt(pPool*(1-pPool)*(1/n1+1/n2));
  if (se<1e-12) return { z:0, p:1 };
  const z=(p1-p2)/se;
  const p=2*(1-normalCDF(Math.abs(z)));
  return { z, p };
}

function formatP(p) {
  if (p<0.001) return "<.001";
  if (p<0.01)  return "<.01";
  if (p<0.05)  return "<.05";
  return p.toFixed(3);
}

function mean(arr) { return arr.length ? arr.reduce((a,b)=>a+b,0)/arr.length : 0; }
function sd(arr) {
  if (arr.length<2) return 0;
  const m = mean(arr);
  return Math.sqrt(arr.reduce((a,b)=>a+(b-m)**2,0)/(arr.length-1));
}

// ============================================================
// CANVAS RENDERING
// ============================================================
function drawGrid(canvas, state, vizMode) {
  if (!canvas || !state) return;
  const ctx = canvas.getContext("2d");
  const { activated, agentType, agentQuad, borderCell, agentInfl } = state;
  const biases = state.biases || DEFAULT_MODEL.initialBiases;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let r=0; r<GH; r++) {
    for (let c=0; c<GW; c++) {
      const idx = r*GW+c;
      const x = c*CELL_PX, y = r*CELL_PX;

      if (agentType[idx]===T_IMUT) {
        ctx.fillStyle = "#111827";
        ctx.fillRect(x,y,CELL_PX,CELL_PX);
        continue;
      }

      if (activated[idx]<0) {
        ctx.fillStyle = "#6b7280";
        ctx.fillRect(x,y,CELL_PX,CELL_PX);
        continue;
      }

      if (borderCell[idx]) {
        ctx.fillStyle = "#000000";
        ctx.fillRect(x,y,CELL_PX,CELL_PX);
        // Draw border cell marker
        ctx.fillStyle = "#ff0000";
        ctx.fillRect(x+2,y+2,CELL_PX-4,CELL_PX-4);
        continue;
      }

      let color;
      const act = activated[idx];

      if (vizMode==="identity") {
        color = ID_INFO[act].col;
        // Lighten for basic agents vs darken for bureaucrats
        if (agentType[idx]===T_BASIC || agentType[idx]===T_ENT) color = ID_INFO[act].col;
      } else if (vizMode==="tension") {
        // Count different neighbors
        let diff=0, total=0;
        for (const [dr,dc] of NDELTA) {
          const nr=r+dr, nc=c+dc;
          if (nr<0||nr>=GH||nc<0||nc>=GW) continue;
          const nIdx=nr*GW+nc;
          if (agentType[nIdx]!==T_IMUT && activated[nIdx]>=0) {
            total++;
            if (activated[nIdx]!==act) diff++;
          }
        }
        const t = total>0?diff/total:0;
        const g=Math.round(255*(1-t)), rb=Math.round(255*t);
        color = `rgb(${rb},${g},0)`;
      } else if (vizMode==="quadrant") {
        const qColors = ["#1e3a8a","#166534","#7c2d12","#991b1b"];
        color = agentQuad[idx]<4 ? qColors[agentQuad[idx]] : "#6b7280";
      } else if (vizMode==="conflict") {
        const rep = state.reps?.[idx] || [];
        const actBias = biases[act]||0;
        const hasBetter = rep.some(id=>id!==act && (biases[id]||0)>actBias+1);
        color = hasBetter ? "#dc2626" : "#1d4ed8";
      } else {
        color = ID_INFO[act].col;
      }

      ctx.fillStyle = color;
      ctx.fillRect(x,y,CELL_PX,CELL_PX);

      // Mark bureaucrats and entrepreneurs
      if (agentType[idx]===T_BH || agentType[idx]===T_BM || agentType[idx]===T_BL) {
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.fillRect(x+3,y+3,CELL_PX-6,CELL_PX-6);
        ctx.fillStyle = color;
        ctx.fillRect(x+4,y+4,CELL_PX-8,CELL_PX-8);
      } else if (agentType[idx]===T_ENT) {
        ctx.strokeStyle = "rgba(255,255,255,0.7)";
        ctx.lineWidth = 1;
        ctx.strokeRect(x+1,y+1,CELL_PX-2,CELL_PX-2);
      }

      // Grid line
      ctx.strokeStyle = "rgba(0,0,0,0.1)";
      ctx.lineWidth = 0.3;
      ctx.strokeRect(x,y,CELL_PX,CELL_PX);
    }
  }

  // Draw quadrant labels
  const labels = ["NW (State Core)","NE (Region 1)","SW (Region 2)","SE (Minority)"];
  const qCoords = [
    [B*CELL_PX+2, B*CELL_PX+2],
    [(B+QW)*CELL_PX+2, B*CELL_PX+2],
    [B*CELL_PX+2, (B+QH)*CELL_PX+2],
    [(B+QW)*CELL_PX+2, (B+QH)*CELL_PX+2],
  ];
  ctx.font = "8px monospace";
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  for (let i=0; i<4; i++) {
    ctx.fillText(labels[i].split(" ")[0], qCoords[i][0], qCoords[i][1]+8);
  }
}

// ============================================================
// MAIN COMPONENT
// ============================================================
export default function BEITASimulation() {
  const [tab, setTab]               = useState(0);
  const [modelParams, setModelParams] = useState(DEFAULT_MODEL);
  const [expParams, setExpParams]   = useState(DEFAULT_EXP);
  const [allRuns, setAllRuns]       = useState([]);   // [{condId, final, snapshots}]
  const [isRunning, setIsRunning]   = useState(false);
  const [progress, setProgress]     = useState(0);
  const [vizMode, setVizMode]       = useState("identity");
  const [hoveredAgent, setHoveredAgent] = useState(null);
  const [liveState, setLiveState]   = useState(null); // for current run tab
  const [liveHistory, setLiveHistory]=useState([]);   // time series for current run
  const [liveT, setLiveT]           = useState(0);
  const [isStepRunning, setIsStepRunning] = useState(false);
  const [selectedCondId, setSelectedCondId] = useState("control");
  const [currentRunIdx, setCurrentRunIdx]   = useState(0);
  const [showHelp, setShowHelp]     = useState(false);

  const canvasRef     = useRef(null);
  const animRef       = useRef(null);
  const runnerRef     = useRef(null);
  const liveStateRef  = useRef(null);
  const liveBiasRef   = useRef(null);
  const liveRngRef    = useRef(null);
  const liveTRef      = useRef(0);
  const liveCondRef   = useRef(null);

  // Redraw canvas when liveState or vizMode changes
  useEffect(() => {
    if (canvasRef.current && liveState) {
      drawGrid(canvasRef.current, liveState, vizMode);
    }
  }, [liveState, vizMode]);

  // --- Initialize a fresh run ---
  const initRun = useCallback((condId, seed) => {
    const cond = expParams.conditions.find(c=>c.id===condId) || expParams.conditions[0];
    const rng = createRNG(seed ?? expParams.seed);
    const state = initGrid(modelParams, rng);
    const biases = [...modelParams.initialBiases];
    state.biases = biases;
    liveStateRef.current  = state;
    liveBiasRef.current   = biases;
    liveRngRef.current    = rng;
    liveTRef.current      = 0;
    liveCondRef.current   = cond;
    setLiveState({ ...state, biases });
    setLiveHistory([]);
    setLiveT(0);
  }, [modelParams, expParams]);

  // --- Step the live simulation ---
  const doStep = useCallback(() => {
    const t = liveTRef.current;
    const params = modelParams;
    const cond = liveCondRef.current;
    let state = liveStateRef.current;
    let biases = liveBiasRef.current;
    const rng = liveRngRef.current;

    // Apply punctuations
    for (const punc of (cond?.punctuations||[])) {
      if (punc.time === t) {
        biases = [...biases];
        for (const [id,val] of Object.entries(punc.biasChanges)) biases[parseInt(id)]=val;
      }
    }

    const isScramble = t < params.scramblePeriod;
    const nextState = simStep(state, biases, params, rng, isScramble);
    biases = nextState.biases;

    liveStateRef.current = nextState;
    liveBiasRef.current  = biases;
    liveTRef.current     = t+1;

    const out = measureOutcomes(nextState);
    setLiveState({ ...nextState, biases });
    setLiveT(t+1);

    if (t%5===0 || t===params.runLength-1) {
      setLiveHistory(prev => [...prev, { t, ...out }]);
    }

    return t+1 >= params.runLength;
  }, [modelParams]);

  // --- Start/stop live stepping ---
  const startLiveRun = useCallback((condId, seed) => {
    if (animRef.current) cancelAnimationFrame(animRef.current);
    initRun(condId, seed);
    setIsStepRunning(true);
    let done = false;
    const loop = () => {
      if (!liveStateRef.current) return;
      done = doStep();
      if (!done) {
        animRef.current = requestAnimationFrame(loop);
      } else {
        setIsStepRunning(false);
      }
    };
    animRef.current = requestAnimationFrame(loop);
  }, [initRun, doStep]);

  const stopLiveRun = useCallback(() => {
    if (animRef.current) cancelAnimationFrame(animRef.current);
    setIsStepRunning(false);
  }, []);

  // --- Run batch experiment ---
  const runExperiment = useCallback(async () => {
    if (isRunning) return;
    setIsRunning(true);
    setAllRuns([]);
    setProgress(0);

    const enabledConds = expParams.conditions.filter(c=>c.enabled);
    const totalRuns = enabledConds.length * expParams.numRuns;
    let done = 0;
    const results = [];

    // Interleave conditions
    const seeds = Array.from({length: expParams.numRuns}, (_,i) => expParams.seed + i * 7919);

    const runBatch = (ci, ri) => {
      if (ci >= enabledConds.length) {
        if (ri+1 < expParams.numRuns) {
          setTimeout(()=>runBatch(0, ri+1), 0);
        } else {
          setIsRunning(false);
          setProgress(100);
        }
        return;
      }
      const cond = enabledConds[ci];
      const seed = seeds[ri] + ci*997;
      const run = runSimulation(modelParams, cond, seed);
      results.push({ condId: cond.id, condName: cond.name, ...run.final, snapshots: run.snapshots });
      done++;
      setAllRuns([...results]);
      setProgress(Math.round(100*done/totalRuns));
      setTimeout(()=>runBatch(ci+1, ri), 0);
    };

    setTimeout(()=>runBatch(0, 0), 10);
  }, [isRunning, expParams, modelParams]);

  // --- CSV download ---
  const downloadCSV = useCallback(() => {
    const header = "condId,condName,runIdx,borderCells,hasSecessionism,seMinPct,minPct,natPct,tension,conflict";
    const rows = allRuns.map((r,i)=>
      `${r.condId},${r.condName},${i},${r.borderCells},${r.hasSecessionism?1:0},${r.seMinPct.toFixed(4)},${r.minPct.toFixed(4)},${r.natPct.toFixed(4)},${r.tension.toFixed(4)},${r.conflict.toFixed(4)}`
    );
    const csv = [header,...rows].join("\n");
    const blob = new Blob([csv],{type:"text/csv"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href=url; a.download="beita_results.csv"; a.click();
    URL.revokeObjectURL(url);
  }, [allRuns]);

  // --- Export/Import params ---
  const exportParams = () => {
    const data = JSON.stringify({ modelParams, expParams }, null, 2);
    const blob = new Blob([data],{type:"application/json"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href=url; a.download="beita_params.json"; a.click();
    URL.revokeObjectURL(url);
  };

  const importParams = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const data = JSON.parse(ev.target.result);
        if (data.modelParams) setModelParams(data.modelParams);
        if (data.expParams) setExpParams(data.expParams);
      } catch(err) { alert("Invalid parameter file."); }
    };
    reader.readAsText(file);
  };

  // ============================================================
  // Derived stats for results tab
  // ============================================================
  const stats = useMemo(() => {
    if (!allRuns.length) return null;
    const conds = expParams.conditions.filter(c=>c.enabled);
    return conds.map(cond => {
      const runs = allRuns.filter(r=>r.condId===cond.id);
      if (!runs.length) return null;
      const secRuns    = runs.filter(r=>r.hasSecessionism);
      const borderArr  = runs.map(r=>r.borderCells);
      const seMinArr   = runs.map(r=>r.seMinPct*100);
      const tensionArr = runs.map(r=>r.tension*100);
      return {
        condId: cond.id,
        condName: cond.name,
        color: cond.color,
        n: runs.length,
        secPct: secRuns.length/runs.length*100,
        meanBorder: mean(borderArr),
        sdBorder: sd(borderArr),
        meanSeMin: mean(seMinArr),
        sdSeMin: sd(seMinArr),
        meanTension: mean(tensionArr),
        borderArr, seMinArr, tensionArr,
      };
    }).filter(Boolean);
  }, [allRuns, expParams.conditions]);

  const compareStats = useMemo(() => {
    if (!stats || stats.length < 2) return [];
    const ctrl = stats.find(s=>s.condId==="control") || stats[0];
    return stats.filter(s=>s.condId!==ctrl.condId).map(exp => {
      const borderTest = tTest(exp.borderArr, ctrl.borderArr);
      const seMinTest  = tTest(exp.seMinArr, ctrl.seMinArr);
      const propT      = propTest(exp.secPct/100, exp.n, ctrl.secPct/100, ctrl.n);
      return {
        condName: exp.condName,
        color: exp.color,
        borderTest, seMinTest, propTest: propT,
        diffSecPct: exp.secPct - ctrl.secPct,
      };
    });
  }, [stats]);

  // ============================================================
  // TAB STYLES
  // ============================================================
  const S = {
    app: {
      fontFamily: "'Georgia', 'Times New Roman', serif",
      minHeight: "100vh",
      background: "#f8f7f4",
      color: "#1a1a2e",
    },
    header: {
      background: "linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)",
      color: "white",
      padding: "20px 28px 14px",
      borderBottom: "3px solid #e2b04a",
    },
    headerTitle: { fontSize: 20, fontWeight: "bold", letterSpacing: "0.5px", margin: 0 },
    headerSub: { fontSize: 11, opacity: 0.75, marginTop: 3, fontFamily: "sans-serif" },
    tabs: {
      display: "flex",
      background: "#16213e",
      borderBottom: "2px solid #0f3460",
      gap: 2,
      padding: "0 12px",
    },
    tab: active => ({
      padding: "9px 16px",
      cursor: "pointer",
      fontSize: 12,
      fontFamily: "'Arial', sans-serif",
      fontWeight: active ? "bold" : "normal",
      color: active ? "#e2b04a" : "#9ca3af",
      borderBottom: active ? "3px solid #e2b04a" : "3px solid transparent",
      background: "none",
      border: "none",
      borderBottom: active ? "3px solid #e2b04a" : "3px solid transparent",
      letterSpacing: "0.3px",
      transition: "all 0.2s",
      whiteSpace: "nowrap",
    }),
    content: { padding: "20px 24px", maxWidth: 1200, margin: "0 auto" },
    card: {
      background: "white",
      border: "1px solid #e5e7eb",
      borderRadius: 4,
      padding: 20,
      marginBottom: 16,
      boxShadow: "0 1px 4px rgba(0,0,0,0.06)",
    },
    h2: { fontSize: 15, fontWeight: "bold", marginBottom: 12, color: "#1a1a2e", borderBottom: "1px solid #e5e7eb", paddingBottom: 8 },
    h3: { fontSize: 13, fontWeight: "bold", marginBottom: 8, color: "#374151" },
    label: { fontSize: 11, fontFamily: "sans-serif", color: "#6b7280", display: "block", marginBottom: 3 },
    input: {
      width: "100%", padding: "5px 8px",
      border: "1px solid #d1d5db", borderRadius: 3,
      fontSize: 12, fontFamily: "sans-serif",
      boxSizing: "border-box",
    },
    row: { display: "flex", gap: 16, flexWrap: "wrap" },
    col: flex => ({ flex: flex||1, minWidth: 180 }),
    slider: { width: "100%", accentColor: "#1a1a2e" },
    btn: (primary) => ({
      padding: "7px 16px",
      background: primary ? "#1a1a2e" : "white",
      color: primary ? "white" : "#1a1a2e",
      border: "1px solid #1a1a2e",
      borderRadius: 3,
      cursor: "pointer",
      fontSize: 12,
      fontFamily: "sans-serif",
      fontWeight: "bold",
      letterSpacing: "0.3px",
    }),
    tag: col => ({
      display: "inline-block", padding: "2px 8px",
      background: col+"22", color: col,
      border: "1px solid "+col+"55",
      borderRadius: 2, fontSize: 11,
      fontFamily: "sans-serif", fontWeight: "bold",
    }),
    table: {
      width: "100%", borderCollapse: "collapse",
      fontSize: 12, fontFamily: "sans-serif",
    },
    th: {
      background: "#f3f4f6",
      padding: "8px 10px",
      textAlign: "left",
      fontWeight: "bold",
      fontSize: 11,
      borderBottom: "2px solid #d1d5db",
      color: "#374151",
    },
    td: {
      padding: "7px 10px",
      borderBottom: "1px solid #f3f4f6",
      verticalAlign: "middle",
    },
    progress: {
      height: 6, background: "#e5e7eb", borderRadius: 3, overflow: "hidden",
      marginTop: 8,
    },
    progressBar: pct => ({
      height: "100%", width: `${pct}%`,
      background: "linear-gradient(90deg, #1a1a2e, #e2b04a)",
      transition: "width 0.3s",
    }),
  };

  const TABS = ["Model Parameters","Experiment Design","Current Run","History Distribution","Experimental Results"];

  // ============================================================
  // RENDER
  // ============================================================
  return (
    <div style={S.app}>
      {/* HEADER */}
      <div style={S.header}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start" }}>
          <div>
            <div style={S.headerTitle}>BEITA — Agent-Based Model of Secessionism</div>
            <div style={S.headerSub}>
              Lustick, Miodownik &amp; Eidelson (2004) · APSR 98(2): 209–229 · Based on PS-I / ABIR Platform
            </div>
          </div>
          <button style={{...S.btn(false), borderColor:"#9ca3af", color:"#d1d5db", background:"transparent", fontSize:11}}
            onClick={()=>setShowHelp(h=>!h)}>
            {showHelp ? "Hide Guide" : "? User Guide"}
          </button>
        </div>
      </div>

      {/* HELP PANEL */}
      {showHelp && (
        <div style={{ background:"#f0f4ff", borderBottom:"1px solid #c7d2fe", padding:"16px 24px", fontSize:12, fontFamily:"sans-serif", lineHeight:1.6 }}>
          <b>About this model:</b> BEITA (Beita Experiment on Institutional Theory &amp; Agency) simulates a virtual multicultural state with four quadrants: a state core (NW), two integrated regions (NE, SW), and a disaffected minority region (SE). Agents have identity repertoires and switch identities based on neighborhood composition and environmental biases.
          <br/><b>Key concept:</b> "Power-sharing" is operationalized as a change in the environmental bias for the minority identity — from negative (repression) to positive (legitimization). The timing of this change is the primary experimental manipulation.
          <br/><b>Workflow:</b> (1) Adjust model parameters → (2) Set experiment design → (3) Explore a single run → (4) Run the experiment to build distributions → (5) Examine statistical results.
          <br/><b>Replicating Table 1:</b> Run 80–200 simulations per condition. The key finding is that early power-sharing tends to <i>increase</i> secessionism compared to sustained repression, while the effects of late or confederal arrangements are more mixed.
        </div>
      )}

      {/* TABS */}
      <div style={S.tabs}>
        {TABS.map((name,i) => (
          <button key={i} style={S.tab(tab===i)} onClick={()=>setTab(i)}>{name}</button>
        ))}
      </div>

      <div style={S.content}>

        {/* ======================================================
            TAB 0: MODEL PARAMETERS
        ====================================================== */}
        {tab===0 && (
          <div>
            <div style={S.card}>
              <div style={S.h2}>Model Description</div>
              <p style={{fontSize:12,fontFamily:"sans-serif",color:"#6b7280",lineHeight:1.7,margin:0}}>
                Beita is a 26×26 agent grid (inside a 28×28 border) divided into four quadrants. 
                Agents have identity repertoires (2–6 identities) and switch their activated identity 
                based on neighborhood composition and environmental biases. 
                The Southeast (SE) quadrant contains a disaffected minority whose identity (<span style={{color:ID_INFO[3].col,fontWeight:"bold"}}>Minority</span>) 
                has an initial negative environmental bias — representing repression. 
                Secessionism emerges when border cells form in the SE quadrant.
              </p>
            </div>

            <div style={S.card}>
              <div style={S.h2}>Landscape &amp; Run Settings</div>
              <div style={S.row}>
                <div style={S.col(1)}>
                  <label style={S.label}>Run Length (time steps)</label>
                  <input type="number" style={S.input} value={modelParams.runLength}
                    onChange={e=>setModelParams(p=>({...p,runLength:+e.target.value}))} min={50} max={1000}/>
                </div>
                <div style={S.col(1)}>
                  <label style={S.label}>Scramble Period (high volatility initial steps)</label>
                  <input type="number" style={S.input} value={modelParams.scramblePeriod}
                    onChange={e=>setModelParams(p=>({...p,scramblePeriod:+e.target.value}))} min={0} max={50}/>
                </div>
                <div style={S.col(1)}>
                  <label style={S.label}>Cultural Differentiation (SE minority subscription %)</label>
                  <div style={{display:"flex",gap:8,alignItems:"center"}}>
                    <input type="range" style={S.slider} min={0.2} max={0.8} step={0.05}
                      value={modelParams.culturalDiff}
                      onChange={e=>setModelParams(p=>({...p,culturalDiff:+e.target.value}))}/>
                    <span style={{fontSize:12,fontFamily:"sans-serif",minWidth:36}}>{(modelParams.culturalDiff*100).toFixed(0)}%</span>
                  </div>
                </div>
              </div>
            </div>

            <div style={S.card}>
              <div style={S.h2}>Environmental Bias System</div>
              <div style={S.row}>
                <div style={S.col(1)}>
                  <label style={S.label}>Bias Volatility (prob. of change per step)</label>
                  <div style={{display:"flex",gap:8,alignItems:"center"}}>
                    <input type="range" style={S.slider} min={0.001} max={0.05} step={0.001}
                      value={modelParams.volatility}
                      onChange={e=>setModelParams(p=>({...p,volatility:+e.target.value}))}/>
                    <span style={{fontSize:12,fontFamily:"sans-serif",minWidth:42}}>{modelParams.volatility.toFixed(3)}</span>
                  </div>
                </div>
                <div style={S.col(1)}>
                  <label style={S.label}>Moderated Bias Jump Factor</label>
                  <div style={{display:"flex",gap:8,alignItems:"center"}}>
                    <input type="range" style={S.slider} min={0} max={1} step={0.1}
                      value={modelParams.biasJumpFactor}
                      onChange={e=>setModelParams(p=>({...p,biasJumpFactor:+e.target.value}))}/>
                    <span style={{fontSize:12,fontFamily:"sans-serif",minWidth:45}}>{modelParams.biasJumpFactor === 0 ? "Walk" : modelParams.biasJumpFactor === 1 ? "Jump" : modelParams.biasJumpFactor.toFixed(1)}</span>
                  </div>
                </div>
                <div style={S.col(1)}>
                  <label style={S.label}>Border Transformation Probability</label>
                  <div style={{display:"flex",gap:8,alignItems:"center"}}>
                    <input type="range" style={S.slider} min={0.05} max={0.40} step={0.01}
                      value={modelParams.borderProb}
                      onChange={e=>setModelParams(p=>({...p,borderProb:+e.target.value}))}/>
                    <span style={{fontSize:12,fontFamily:"sans-serif",minWidth:36}}>{(modelParams.borderProb*100).toFixed(0)}%</span>
                  </div>
                </div>
              </div>

              <div style={{marginTop:16}}>
                <div style={S.h3}>Initial Identity Biases</div>
                <div style={S.row}>
                  {ID_INFO.map((info,id)=>(
                    <div key={id} style={{flex:"0 0 200px"}}>
                      <label style={{...S.label, color:info.col, fontWeight:"bold"}}>{info.name}</label>
                      <div style={{display:"flex",gap:8,alignItems:"center"}}>
                        <input type="range" style={{...S.slider,accentColor:info.col}}
                          min={-2} max={2} step={1}
                          value={modelParams.initialBiases[id]}
                          onChange={e=>{
                            const nb=[...modelParams.initialBiases]; nb[id]=+e.target.value;
                            setModelParams(p=>({...p,initialBiases:nb}));
                          }}/>
                        <span style={{fontSize:12,fontFamily:"sans-serif",minWidth:36}}>
                          {modelParams.initialBiases[id]>0?"+":""}{modelParams.initialBiases[id].toFixed(0)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div style={S.card}>
              <div style={S.h2}>Agent Configuration</div>
              <div style={S.row}>
                <div style={S.col(1)}>
                  <label style={S.label}>Entrepreneur Density</label>
                  <div style={{display:"flex",gap:8,alignItems:"center"}}>
                    <input type="range" style={S.slider} min={0} max={0.15} step={0.01}
                      value={modelParams.entrepreneurDensity}
                      onChange={e=>setModelParams(p=>({...p,entrepreneurDensity:+e.target.value}))}/>
                    <span style={{fontSize:12,fontFamily:"sans-serif",minWidth:36}}>{(modelParams.entrepreneurDensity*100).toFixed(0)}%</span>
                  </div>
                </div>
              </div>
              <div style={{marginTop:12,fontSize:11,fontFamily:"sans-serif",color:"#6b7280"}}>
                <b>Agent types:</b> Basic agents (influence=1), Entrepreneurs (influence=2–3, act first, more sensitive to change), 
                Low/Mid/High Bureaucrats (influence=2–4, anchored to national identity). 
                Agents update via: rotate (switch to better repertoire identity), swap (replace weakest repertoire element), 
                or acquire-activate (add new identity from outside repertoire and activate).
              </div>
            </div>

            <div style={{display:"flex",gap:10}}>
              <button style={S.btn(true)} onClick={exportParams}>Export Parameters (JSON)</button>
              <label style={{...S.btn(false), cursor:"pointer"}}>
                Import Parameters
                <input type="file" accept=".json" style={{display:"none"}} onChange={importParams}/>
              </label>
              <button style={S.btn(false)} onClick={()=>setModelParams(DEFAULT_MODEL)}>Reset Defaults</button>
            </div>
          </div>
        )}

        {/* ======================================================
            TAB 1: EXPERIMENT DESIGN
        ====================================================== */}
        {tab===1 && (
          <div>
            <div style={S.card}>
              <div style={S.h2}>Experimental Parameters</div>
              <div style={S.row}>
                <div style={S.col(1)}>
                  <label style={S.label}>Number of Runs per Condition</label>
                  <input type="number" style={S.input} value={expParams.numRuns}
                    onChange={e=>setExpParams(p=>({...p,numRuns:+e.target.value}))} min={10} max={500}/>
                </div>
                <div style={S.col(1)}>
                  <label style={S.label}>Random Seed (for reproducibility)</label>
                  <input type="number" style={S.input} value={expParams.seed}
                    onChange={e=>setExpParams(p=>({...p,seed:+e.target.value}))}/>
                </div>
              </div>
              <div style={{marginTop:10,fontSize:11,fontFamily:"sans-serif",color:"#6b7280"}}>
                Each run uses a unique seed derived from the base seed. Runs are interleaved across conditions 
                so results accumulate in parallel as the experiment runs.
              </div>
            </div>

            <div style={S.card}>
              <div style={S.h2}>Experimental Conditions</div>
              <p style={{fontSize:11,fontFamily:"sans-serif",color:"#6b7280",marginBottom:12}}>
                Each condition can include "punctuations" — sudden changes to environmental biases at specific time steps. 
                This operationalizes power-sharing (positive bias for minority identity) or repression (negative bias).
              </p>

              {expParams.conditions.map((cond,ci)=>(
                <div key={cond.id} style={{
                  border:`2px solid ${cond.enabled?cond.color:"#e5e7eb"}`,
                  borderRadius:4, padding:14, marginBottom:12,
                  opacity: cond.enabled?1:0.5,
                }}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                    <div style={{display:"flex",alignItems:"center",gap:10}}>
                      <div style={{width:14,height:14,background:cond.color,borderRadius:2}}/>
                      <span style={{fontWeight:"bold",fontSize:13}}>{cond.name}</span>
                    </div>
                    <label style={{display:"flex",alignItems:"center",gap:6,fontSize:12,fontFamily:"sans-serif",cursor:"pointer"}}>
                      <input type="checkbox" checked={cond.enabled}
                        onChange={e=>{
                          const nc=[...expParams.conditions];
                          nc[ci]={...nc[ci],enabled:e.target.checked};
                          setExpParams(p=>({...p,conditions:nc}));
                        }}/>
                      Enabled
                    </label>
                  </div>

                  <p style={{fontSize:11,fontFamily:"sans-serif",color:"#6b7280",margin:"0 0 10px"}}>{cond.description}</p>

                  {cond.punctuations.length===0 ? (
                    <div style={{fontSize:11,fontFamily:"sans-serif",color:"#9ca3af",fontStyle:"italic"}}>No punctuations — baseline condition</div>
                  ) : cond.punctuations.map((punc,pi)=>(
                    <div key={pi} style={{background:"#f9fafb",borderRadius:3,padding:10,marginBottom:6}}>
                      <div style={{fontSize:12,fontFamily:"sans-serif",fontWeight:"bold",marginBottom:6}}>
                        Punctuation at t = {" "}
                        <input type="number" style={{...S.input,width:70,display:"inline",padding:"2px 6px"}}
                          value={punc.time}
                          onChange={e=>{
                            const nc=[...expParams.conditions];
                            const np=[...nc[ci].punctuations];
                            np[pi]={...np[pi],time:+e.target.value};
                            nc[ci]={...nc[ci],punctuations:np};
                            setExpParams(p=>({...p,conditions:nc}));
                          }}/>
                      </div>
                      <div style={{display:"flex",flexWrap:"wrap",gap:12}}>
                        {ID_INFO.map((info,id)=>(
                          <div key={id} style={{display:"flex",alignItems:"center",gap:6}}>
                            <div style={{width:10,height:10,background:info.col,borderRadius:1}}/>
                            <label style={{fontSize:11,fontFamily:"sans-serif",color:info.col,fontWeight:"bold"}}>{info.short}:</label>
                            <input type="number" style={{...S.input,width:56,padding:"2px 5px"}}
                              value={punc.biasChanges[id]??"-"}
                              placeholder="—"
                              onChange={e=>{
                                const val = e.target.value===""||e.target.value==="—" ? undefined : +e.target.value;
                                const nc=[...expParams.conditions];
                                const np=[...nc[ci].punctuations];
                                const nb={...np[pi].biasChanges};
                                if (val==null) delete nb[id]; else nb[id]=val;
                                np[pi]={...np[pi],biasChanges:nb};
                                nc[ci]={...nc[ci],punctuations:np};
                                setExpParams(p=>({...p,conditions:nc}));
                              }}/>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}

                  <button style={{...S.btn(false),marginTop:6,fontSize:11}} onClick={()=>{
                    const nc=[...expParams.conditions];
                    nc[ci]={...nc[ci],punctuations:[...nc[ci].punctuations,{time:50,biasChanges:{3:1.5},addBureaucracy:false}]};
                    setExpParams(p=>({...p,conditions:nc}));
                  }}>+ Add Punctuation</button>
                </div>
              ))}
            </div>

            <div style={{display:"flex",gap:10,alignItems:"center"}}>
              <button style={{...S.btn(true), padding:"10px 24px", fontSize:13}}
                onClick={runExperiment} disabled={isRunning}>
                {isRunning ? `Running… ${progress}%` : "▶ Run Experiment"}
              </button>
              {isRunning && (
                <div style={{flex:1,maxWidth:300}}>
                  <div style={S.progress}><div style={S.progressBar(progress)}/></div>
                  <div style={{fontSize:10,fontFamily:"sans-serif",color:"#9ca3af",marginTop:3}}>{allRuns.length} runs completed</div>
                </div>
              )}
              {allRuns.length>0 && !isRunning && (
                <button style={S.btn(false)} onClick={downloadCSV}>↓ Download CSV</button>
              )}
            </div>
          </div>
        )}

        {/* ======================================================
            TAB 2: CURRENT RUN
        ====================================================== */}
        {tab===2 && (
          <div>
            <div style={{...S.card, padding:14}}>
              <div style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"center",marginBottom:10}}>
                <div style={{fontWeight:"bold",fontSize:13}}>Live Simulation</div>
                <select style={{...S.input,width:220}} value={selectedCondId}
                  onChange={e=>setSelectedCondId(e.target.value)}>
                  {expParams.conditions.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <button style={S.btn(true)} onClick={()=>startLiveRun(selectedCondId, expParams.seed + Math.floor(Math.random()*1000))}>
                  ▶ New Run
                </button>
                {isStepRunning && <button style={S.btn(false)} onClick={stopLiveRun}>⏸ Pause</button>}
                {!isStepRunning && liveState && <button style={S.btn(false)} onClick={()=>{setIsStepRunning(true); const loop=()=>{const done=doStep(); if(!done) { animRef.current=requestAnimationFrame(loop); } else setIsStepRunning(false);}; animRef.current=requestAnimationFrame(loop);}}>▶ Resume</button>}
                {liveState && !isStepRunning && <button style={S.btn(false)} onClick={doStep}>⏭ Step</button>}
                <span style={{fontSize:11,fontFamily:"sans-serif",color:"#6b7280",marginLeft:"auto"}}>
                  t = {liveT} / {modelParams.runLength}
                </span>
              </div>

              <div style={{display:"flex",gap:8,marginBottom:10}}>
                {["identity","tension","quadrant","conflict"].map(m=>(
                  <button key={m} style={{
                    ...S.btn(vizMode===m),
                    padding:"4px 10px", fontSize:10,
                    background: vizMode===m?"#1a1a2e":"#f3f4f6",
                    color: vizMode===m?"white":"#374151",
                    borderColor: "#d1d5db",
                  }} onClick={()=>setVizMode(m)}>
                    {m.charAt(0).toUpperCase()+m.slice(1)}
                  </button>
                ))}
                <div style={{marginLeft:12,fontSize:10,fontFamily:"sans-serif",color:"#9ca3af",display:"flex",alignItems:"center",gap:6}}>
                  <span style={{width:10,height:10,background:"#111827",display:"inline-block"}}/> Border
                  {vizMode==="identity" && ID_INFO.map((info,id)=>(
                    <span key={id} style={{display:"flex",alignItems:"center",gap:3}}>
                      <span style={{width:10,height:10,background:info.col,display:"inline-block"}}/>
                      {info.short}
                    </span>
                  ))}
                </div>
              </div>

              <div style={{display:"flex",gap:20,flexWrap:"wrap"}}>
                {/* Canvas */}
                <div style={{position: "relative"}}>
                  <canvas 
                    ref={canvasRef} 
                    width={GW*CELL_PX} 
                    height={GH*CELL_PX}
                    onMouseMove={(e) => {
                      if (!canvasRef.current || !liveState) return;
                      const rect = canvasRef.current.getBoundingClientRect();
                      const x = e.clientX - rect.left;
                      const y = e.clientY - rect.top;
                      const c = Math.floor(x / CELL_PX);
                      const r = Math.floor(y / CELL_PX);
                      if (r >= 0 && r < GH && c >= 0 && c < GW) {
                        setHoveredAgent({ idx: r * GW + c, r, c, mx: e.clientX, my: e.clientY });
                      } else {
                        setHoveredAgent(null);
                      }
                    }}
                    onMouseLeave={() => setHoveredAgent(null)}
                    style={{border:"1px solid #d1d5db",borderRadius:2,display:"block", cursor: "crosshair"}}
                  />
                  
                  {hoveredAgent && liveState && (
                    <div style={{
                      position: 'fixed',
                      left: hoveredAgent.mx + 15,
                      top: hoveredAgent.my + 15,
                      backgroundColor: 'rgba(255, 255, 255, 0.95)',
                      border: '1px solid #1a1a2e',
                      padding: '8px 12px',
                      borderRadius: '4px',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
                      zIndex: 1000,
                      pointerEvents: 'none',
                      fontSize: '11px',
                      fontFamily: 'sans-serif',
                      minWidth: '160px',
                      lineHeight: '1.5'
                    }}>
                      <div style={{fontWeight:'bold', borderBottom: '1px solid #eee', marginBottom: '4px', paddingBottom: '2px'}}>
                        Agent ({hoveredAgent.r}, {hoveredAgent.c})
                      </div>
                      {liveState.agentType[hoveredAgent.idx] === T_IMUT ? (
                        <div style={{color: '#666'}}>Immutable Border</div>
                      ) : (
                        <>
                          <div style={{display:'flex', justifyContent:'space-between'}}>
                            <span>Identity:</span>
                            <b style={{color: ID_INFO[liveState.activated[hoveredAgent.idx]].col}}>{ID_INFO[liveState.activated[hoveredAgent.idx]].name}</b>
                          </div>
                          <div style={{display:'flex', justifyContent:'space-between'}}>
                            <span>Type:</span>
                            <span>{liveState.agentType[hoveredAgent.idx] === T_ENT ? "Entrepreneur" : liveState.agentType[hoveredAgent.idx] >= 3 ? "Bureaucrat" : "Basic"}</span>
                          </div>
                          <div style={{display:'flex', justifyContent:'space-between'}}>
                            <span>Current Bias:</span>
                            <b>{liveState.biases[liveState.activated[hoveredAgent.idx]]}</b>
                          </div>
                          <div style={{marginTop:'4px', fontSize:'10px', color:'#666', fontStyle:'italic'}}>
                            Repertoire: {liveState.reps[hoveredAgent.idx]?.map(id => ID_INFO[id].short).join(", ") || "None"}
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {liveState && (
                    <div style={{display:"flex",flexWrap:"wrap",gap:6,marginTop:8}}>
                      {[
                        ["Border Cells", liveHistory.length ? (liveHistory[liveHistory.length-1].borderCells||0) : 0, liveHistory.length && liveHistory[liveHistory.length-1].hasSecessionism ? "#991b1b" : "#6b7280"],
                        ["SE Minority", liveHistory.length ? (liveHistory[liveHistory.length-1].seMinPct*100).toFixed(1)+"%" : "0%", "#991b1b"],
                        ["Tension", liveHistory.length ? (liveHistory[liveHistory.length-1].tension*100).toFixed(1)+"%" : "0%", "#6b7280"],
                        ["National", liveHistory.length ? (liveHistory[liveHistory.length-1].natPct*100).toFixed(1)+"%" : "0%", "#1e3a8a"],
                      ].map(([label,val,col])=>(
                        <div key={label} style={{textAlign:"center",padding:"4px 10px",background:"#f9fafb",border:"1px solid #e5e7eb",borderRadius:3}}>
                          <div style={{fontSize:16,fontWeight:"bold",color:col}}>{val}</div>
                          <div style={{fontSize:9,fontFamily:"sans-serif",color:"#9ca3af"}}>{label}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Time series chart */}
                <div style={{flex:1,minWidth:300}}>
                  <div style={{fontSize:12,fontFamily:"sans-serif",fontWeight:"bold",marginBottom:6,color:"#374151"}}>Outcomes Over Time</div>
                  {liveHistory.length > 1 ? (
                    <ResponsiveContainer width="100%" height={300}>
                      <LineChart data={liveHistory} margin={{top:5,right:20,bottom:5,left:0}}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0"/>
                        <XAxis dataKey="t" tick={{fontSize:10}} label={{value:"Time Step",position:"insideBottom",offset:-3,fontSize:10}}/>
                        <YAxis tick={{fontSize:10}} tickFormatter={v=>(v*100).toFixed(0)+"%"}/>
                        <Tooltip
                          contentStyle={{fontSize:11,fontFamily:"sans-serif"}}
                          formatter={(v,n)=>[(v*100).toFixed(1)+"%",n]}/>
                        <Legend wrapperStyle={{fontSize:10,fontFamily:"sans-serif"}}/>
                        <Line dataKey="seMinPct" name="SE Minority" stroke="#991b1b" dot={false} strokeWidth={2}/>
                        <Line dataKey="natPct" name="National" stroke="#1e3a8a" dot={false} strokeWidth={1.5} strokeDasharray="4 2"/>
                        <Line dataKey="tension" name="Tension" stroke="#6b7280" dot={false} strokeWidth={1} strokeDasharray="2 2"/>
                        {/* Show punctuation lines */}
                        {(expParams.conditions.find(c=>c.id===selectedCondId)?.punctuations||[]).map((p,i)=>(
                          <ReferenceLine key={i} x={p.time} stroke="#e2b04a" strokeDasharray="4 2"
                            label={{value:`t=${p.time}`,fill:"#e2b04a",fontSize:9}}/>
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  ) : (
                    <div style={{height:300,display:"flex",alignItems:"center",justifyContent:"center",color:"#9ca3af",fontSize:12,fontFamily:"sans-serif",border:"1px dashed #e5e7eb",borderRadius:3}}>
                      Start a run to see live data
                    </div>
                  )}

                  {/* Identity bar chart */}
                  {liveHistory.length>0 && (
                    <div style={{marginTop:16}}>
                      <div style={{fontSize:11,fontFamily:"sans-serif",fontWeight:"bold",marginBottom:4,color:"#374151"}}>Current Identity Distribution</div>
                      <ResponsiveContainer width="100%" height={120}>
                        <BarChart data={ID_INFO.map((info,id)=>({name:info.short,pct:liveHistory.length?(liveHistory[liveHistory.length-1].idCounts?.[id]||0)/Math.max(1,liveHistory[liveHistory.length-1].total||1)*100:0,col:info.col}))}
                          margin={{top:5,right:10,bottom:5,left:0}}>
                          <XAxis dataKey="name" tick={{fontSize:9}}/>
                          <YAxis tick={{fontSize:9}} tickFormatter={v=>v.toFixed(0)+"%"}/>
                          <Tooltip contentStyle={{fontSize:10}} formatter={v=>[v.toFixed(1)+"%"]}/>
                          <Bar dataKey="pct" name="Activated %">
                            {ID_INFO.map((info,id)=><Cell key={id} fill={info.col}/>)}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  {/* Bias bar chart */}
                  {liveState && (
                    <div style={{marginTop:16}}>
                      <div style={{fontSize:11,fontFamily:"sans-serif",fontWeight:"bold",marginBottom:4,color:"#374151"}}>Current Environmental Biases</div>
                      <ResponsiveContainer width="100%" height={120}>
                        <BarChart data={ID_INFO.map((info,id)=>({name:info.short,bias:liveState.biases[id],col:info.col}))}
                          margin={{top:5,right:10,bottom:5,left:0}}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0"/>
                          <XAxis dataKey="name" tick={{fontSize:9}}/>
                          <YAxis tick={{fontSize:9}} domain={[-2, 2]} />
                          <Tooltip contentStyle={{fontSize:10}} formatter={v=>[v, "Bias"]}/>
                          <ReferenceLine y={0} stroke="#666" strokeWidth={1}/>
                          <Bar dataKey="bias" name="Environmental Bias">
                            {ID_INFO.map((info,id)=><Cell key={id} fill={info.col}/>)}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Saved runs from experiment */}
            {allRuns.length>0 && (
              <div style={S.card}>
                <div style={S.h2}>Browse Completed Runs ({allRuns.length} total)</div>
                <div style={{display:"flex",gap:10,flexWrap:"wrap",marginBottom:12}}>
                  <select style={{...S.input,width:220}} value={selectedCondId}
                    onChange={e=>setSelectedCondId(e.target.value)}>
                    {[...new Set(allRuns.map(r=>r.condId))].map(id=>(
                      <option key={id} value={id}>{expParams.conditions.find(c=>c.id===id)?.name||id}</option>
                    ))}
                  </select>
                  <select style={{...S.input,width:100}} value={currentRunIdx}
                    onChange={e=>setCurrentRunIdx(+e.target.value)}>
                    {allRuns.filter(r=>r.condId===selectedCondId).map((_,i)=>(
                      <option key={i} value={i}>Run {i+1}</option>
                    ))}
                  </select>
                </div>
                {/* Show saved snapshots for selected run */}
                {(() => {
                  const condRuns = allRuns.filter(r=>r.condId===selectedCondId);
                  const run = condRuns[currentRunIdx];
                  if (!run?.snapshots?.length) return null;
                  return (
                    <ResponsiveContainer width="100%" height={220}>
                      <LineChart data={run.snapshots} margin={{top:5,right:20,bottom:5,left:0}}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0"/>
                        <XAxis dataKey="t" tick={{fontSize:10}}/>
                        <YAxis tick={{fontSize:10}} tickFormatter={v=>(v*100).toFixed(0)+"%"}/>
                        <Tooltip contentStyle={{fontSize:11}} formatter={(v,n)=>[(v*100).toFixed(1)+"%",n]}/>
                        <Legend wrapperStyle={{fontSize:10}}/>
                        <Line dataKey="seMinPct" name="SE Minority" stroke="#991b1b" dot={false} strokeWidth={2}/>
                        <Line dataKey="natPct" name="National" stroke="#1e3a8a" dot={false} strokeWidth={1.5}/>
                        <Line dataKey="tension" name="Tension" stroke="#6b7280" dot={false} strokeWidth={1}/>
                        {(expParams.conditions.find(c=>c.id===selectedCondId)?.punctuations||[]).map((p,i)=>(
                          <ReferenceLine key={i} x={p.time} stroke="#e2b04a" strokeDasharray="4 2"/>
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  );
                })()}
              </div>
            )}
          </div>
        )}

        {/* ======================================================
            TAB 3: HISTORY DISTRIBUTION
        ====================================================== */}
        {tab===3 && (
          <div>
            {allRuns.length===0 ? (
              <div style={{...S.card,textAlign:"center",padding:40,color:"#9ca3af",fontFamily:"sans-serif",fontSize:13}}>
                No runs yet. Go to Experiment Design to run the simulation.
              </div>
            ) : (
              <>
                <div style={S.card}>
                  <div style={S.h2}>Multi-History Time Series — SE Minority Support</div>
                  <p style={{fontSize:11,fontFamily:"sans-serif",color:"#6b7280",marginBottom:12}}>
                    Each line represents one simulation run. Shading indicates variability across the distribution.
                    Vertical lines mark punctuations (institutional interventions).
                  </p>
                  <div style={{display:"flex",gap:8,marginBottom:10,flexWrap:"wrap"}}>
                    {expParams.conditions.filter(c=>c.enabled).map(cond=>(
                      <span key={cond.id} style={S.tag(cond.color)}>
                        {cond.name} (n={allRuns.filter(r=>r.condId===cond.id).length})
                      </span>
                    ))}
                  </div>
                  <ResponsiveContainer width="100%" height={300}>
                    <LineChart margin={{top:5,right:20,bottom:5,left:0}}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0"/>
                      <XAxis dataKey="t" type="number" domain={[0,modelParams.runLength]} tick={{fontSize:10}}
                        label={{value:"Time Step",position:"insideBottom",offset:-3,fontSize:10}}/>
                      <YAxis tick={{fontSize:10}} tickFormatter={v=>(v*100).toFixed(0)+"%"}
                        label={{value:"SE Minority %",angle:-90,position:"insideLeft",fontSize:10}}/>
                      <Tooltip contentStyle={{fontSize:11}} formatter={(v,n)=>[(v*100).toFixed(1)+"%",n]}/>
                      {expParams.conditions.filter(c=>c.enabled).map(cond=>{
                        const condRuns = allRuns.filter(r=>r.condId===cond.id);
                        // Show up to 20 runs as faint lines, plus the mean
                        const sample = condRuns.slice(0,20);
                        return sample.map((run,ri)=>{
                          if (!run.snapshots) return null;
                          const data = run.snapshots.map(s=>({t:s.t,v:s.seMinPct}));
                          return (
                            <Line key={`${cond.id}-${ri}`} data={data} dataKey="v" dot={false}
                              stroke={cond.color} strokeOpacity={0.18} strokeWidth={1}
                              legendType="none" isAnimationActive={false}/>
                          );
                        });
                      })}
                      {/* Mean lines per condition */}
                      {expParams.conditions.filter(c=>c.enabled).map(cond=>{
                        const condRuns = allRuns.filter(r=>r.condId===cond.id);
                        if (!condRuns.length || !condRuns[0].snapshots) return null;
                        const timePoints = condRuns[0].snapshots.map(s=>s.t);
                        const meanData = timePoints.map(t=>{
                          const vals = condRuns.map(r=>(r.snapshots||[]).find(s=>s.t===t)?.seMinPct||0);
                          return { t, v: mean(vals) };
                        });
                        return (
                          <Line key={`${cond.id}-mean`} data={meanData} dataKey="v" dot={false}
                            stroke={cond.color} strokeWidth={2.5} name={cond.name}
                            isAnimationActive={false}/>
                        );
                      })}
                      {/* Punctuation reference lines from first experimental condition */}
                      {expParams.conditions.filter(c=>c.enabled&&c.punctuations.length)[0]?.punctuations.map((p,i)=>(
                        <ReferenceLine key={i} x={p.time} stroke="#e2b04a" strokeDasharray="5 3"
                          label={{value:`t=${p.time}`,fill:"#e2b04a",fontSize:9}}/>
                      ))}
                      <Legend wrapperStyle={{fontSize:11,fontFamily:"sans-serif"}}/>
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                <div style={S.card}>
                  <div style={S.h2}>Final Outcome Distributions</div>
                  <div style={{display:"flex",gap:16,flexWrap:"wrap"}}>
                    {/* Histogram: SE Minority Support */}
                    <div style={{flex:1,minWidth:280}}>
                      <div style={S.h3}>SE Minority Support at End of Run</div>
                      {(() => {
                        const bins = 10;
                        const condData = expParams.conditions.filter(c=>c.enabled).map(cond=>({
                          cond, vals: allRuns.filter(r=>r.condId===cond.id).map(r=>r.seMinPct*100)
                        }));
                        const allVals = condData.flatMap(d=>d.vals);
                        if (!allVals.length) return null;
                        const maxV = Math.max(...allVals);
                        const binW = (maxV+1)/bins;
                        const chartData = Array.from({length:bins},(_,i)=>{
                          const lo=i*binW, hi=(i+1)*binW;
                          const obj={name:`${lo.toFixed(0)}-${hi.toFixed(0)}%`};
                          condData.forEach(({cond,vals})=>{
                            obj[cond.id]=vals.filter(v=>v>=lo&&v<hi).length;
                          });
                          return obj;
                        });
                        return (
                          <ResponsiveContainer width="100%" height={220}>
                            <BarChart data={chartData} margin={{top:5,right:10,bottom:20,left:0}}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0"/>
                              <XAxis dataKey="name" tick={{fontSize:8}} angle={-30} textAnchor="end"/>
                              <YAxis tick={{fontSize:9}}/>
                              <Tooltip contentStyle={{fontSize:10}}/>
                              <Legend wrapperStyle={{fontSize:10}}/>
                              {condData.map(({cond})=>(
                                <Bar key={cond.id} dataKey={cond.id} name={cond.name} fill={cond.color} fillOpacity={0.7}/>
                              ))}
                            </BarChart>
                          </ResponsiveContainer>
                        );
                      })()}
                    </div>

                    {/* Bar: Secessionism rate */}
                    <div style={{flex:1,minWidth:280}}>
                      <div style={S.h3}>Secessionism Rate (% Runs with Border Cells)</div>
                      <ResponsiveContainer width="100%" height={220}>
                        <BarChart
                          data={expParams.conditions.filter(c=>c.enabled).map(cond=>{
                            const runs=allRuns.filter(r=>r.condId===cond.id);
                            return {name:cond.name, pct:runs.length?runs.filter(r=>r.hasSecessionism).length/runs.length*100:0, col:cond.color};
                          })}
                          margin={{top:5,right:10,bottom:40,left:0}}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0"/>
                          <XAxis dataKey="name" tick={{fontSize:9}} angle={-20} textAnchor="end" interval={0}/>
                          <YAxis tick={{fontSize:9}} tickFormatter={v=>v+"%"} domain={[0,100]}/>
                          <Tooltip contentStyle={{fontSize:10}} formatter={v=>[v.toFixed(1)+"%","Secessionism Rate"]}/>
                          <Bar dataKey="pct" name="% with Secessionism">
                            {expParams.conditions.filter(c=>c.enabled).map((cond,i)=>(
                              <Cell key={i} fill={cond.color}/>
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    {/* Box-plot-style: Mean border cells */}
                    <div style={{flex:1,minWidth:280}}>
                      <div style={S.h3}>Mean Border Cells at End of Run</div>
                      <ResponsiveContainer width="100%" height={220}>
                        <BarChart
                          data={expParams.conditions.filter(c=>c.enabled).map(cond=>{
                            const runs=allRuns.filter(r=>r.condId===cond.id);
                            const bc=runs.map(r=>r.borderCells);
                            return {name:cond.name,mean:mean(bc),sd:sd(bc),col:cond.color};
                          })}
                          margin={{top:5,right:10,bottom:40,left:0}}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0"/>
                          <XAxis dataKey="name" tick={{fontSize:9}} angle={-20} textAnchor="end" interval={0}/>
                          <YAxis tick={{fontSize:9}}/>
                          <Tooltip contentStyle={{fontSize:10}}
                            formatter={(v,n,p)=>[`${v.toFixed(2)} (SD=${p.payload.sd?.toFixed(2)||"N/A"})`, n]}/>
                          <Bar dataKey="mean" name="Mean Border Cells">
                            {expParams.conditions.filter(c=>c.enabled).map((cond,i)=>(
                              <Cell key={i} fill={cond.color}/>
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ======================================================
            TAB 4: EXPERIMENTAL RESULTS
        ====================================================== */}
        {tab===4 && (
          <div>
            {!stats ? (
              <div style={{...S.card,textAlign:"center",padding:40,color:"#9ca3af",fontFamily:"sans-serif",fontSize:13}}>
                No experimental results yet. Run the experiment first.
              </div>
            ) : (
              <>
                {/* Publication-style table */}
                <div style={S.card}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:12}}>
                    <div>
                      <div style={{fontWeight:"bold",fontSize:14,marginBottom:3}}>
                        Table 1. Secessionism Outcomes Under Different Institutional Arrangements
                      </div>
                      <div style={{fontSize:11,fontFamily:"sans-serif",color:"#6b7280"}}>
                        Results from {allRuns.length} simulation runs across {stats.length} conditions.
                        Each run = {modelParams.runLength} time steps. Landscape: {GW}×{GH} agent grid (4 quadrants).
                      </div>
                    </div>
                  </div>

                  <table style={S.table}>
                    <thead>
                      <tr>
                        <th style={S.th}>Condition</th>
                        <th style={{...S.th,textAlign:"center"}}>n</th>
                        <th style={{...S.th,textAlign:"center"}}>Mean Border Cells<br/><span style={{fontWeight:"normal",fontSize:9}}>(p vs control)</span></th>
                        <th style={{...S.th,textAlign:"center"}}>SE Minority Support<br/><span style={{fontWeight:"normal",fontSize:9}}>Mean % (p vs control)</span></th>
                        <th style={{...S.th,textAlign:"center"}}>% Secessionism<br/><span style={{fontWeight:"normal",fontSize:9}}>(p-value vs control)</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.map((s,i)=>{
                        const ctrl = stats.find(x=>x.condId==="control");
                        const comp = s.condId!=="control" && ctrl ? tTest(s.borderArr, ctrl.borderArr) : null;
                        const seMinComp = s.condId!=="control" && ctrl ? tTest(s.seMinArr, ctrl.seMinArr) : null;
                        const propComp = s.condId!=="control" && ctrl ? propTest(s.secPct/100, s.n, ctrl.secPct/100, ctrl.n) : null;
                        return (
                          <tr key={i} style={{background:i%2===0?"white":"#fafafa"}}>
                            <td style={S.td}>
                              <div style={{display:"flex",alignItems:"center",gap:8}}>
                                <div style={{width:10,height:10,background:s.color,borderRadius:2,flexShrink:0}}/>
                                <span style={{fontWeight:"bold",fontSize:12}}>{s.condName}</span>
                              </div>
                            </td>
                            <td style={{...S.td,textAlign:"center"}}>{s.n}</td>
                            <td style={{...S.td,textAlign:"center"}}>
                              {s.meanBorder.toFixed(2)}<br/>
                              <span style={{fontSize:10,color:comp?.p < 0.05 ? "#991b1b" : "#6b7280"}}>
                                ({comp ? "p=" + formatP(comp.p) : "ref."})
                              </span>
                            </td>
                            <td style={{...S.td,textAlign:"center"}}>
                              {s.meanSeMin.toFixed(1)}%<br/>
                              <span style={{fontSize:10,color:seMinComp?.p < 0.05 ? "#991b1b" : "#6b7280"}}>
                                ({seMinComp ? "p=" + formatP(seMinComp.p) : "ref."})
                              </span>
                            </td>
                            <td style={{...S.td,textAlign:"center",fontWeight:"bold",color:s.secPct>30?"#991b1b":s.secPct>15?"#d97706":"#166534"}}>
                              {s.secPct.toFixed(1)}%<br/>
                              <span style={{fontSize:10,fontWeight:"normal",color:propComp?.p < 0.05 ? "#991b1b" : "#6b7280"}}>
                                ({propComp ? "p=" + formatP(propComp.p) : "ref."})
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  <div style={{marginTop:8,fontSize:10,fontFamily:"sans-serif",color:"#9ca3af"}}>
                    Notes: t-statistics computed using Welch's two-sample t-test comparing each condition to the control (repression) baseline.
                    Cohen's d = effect size for mean border cells. Secessionism defined as presence of any border cell transformation in the SE quadrant.
                    Statistical significance flagged at p &lt; .05, p &lt; .01, p &lt; .001.
                    Border cell rule: alienation (&lt;20% minority-activated with national in repertoire) + non-trivial size (≥10% of agents) + isolation (≥3 mismatched neighbors) + random probability ({(modelParams.borderProb*100).toFixed(0)}%).
                  </div>
                </div>

                {/* Additional statistical comparisons */}
                {compareStats.length>0 && (
                  <div style={S.card}>
                    <div style={S.h2}>Pairwise Comparisons vs. Control (Repression Baseline)</div>
                    <div style={{display:"flex",gap:16,flexWrap:"wrap"}}>
                      {compareStats.map((comp,i)=>(
                        <div key={i} style={{flex:1,minWidth:220,border:`1px solid ${comp.color}33`,borderRadius:4,padding:12}}>
                          <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:8}}>
                            <div style={{width:10,height:10,background:comp.color,borderRadius:2}}/>
                            <b style={{fontSize:12}}>{comp.condName}</b>
                          </div>
                          <table style={{...S.table,fontSize:11}}>
                            <tbody>
                              {[
                                ["Δ Secessionism Rate", `${comp.diffSecPct>0?"+":""}${comp.diffSecPct.toFixed(1)}%`,
                                  comp.propTest.p<0.05?"#991b1b":"#6b7280"],
                                ["Proportion test (z)", `z=${comp.propTest.z.toFixed(2)}, p=${formatP(comp.propTest.p)}`,
                                  comp.propTest.p<0.05?"#991b1b":"#374151"],
                                ["Border cells t-test", `t(${comp.borderTest.df})=${comp.borderTest.t.toFixed(2)}, p=${formatP(comp.borderTest.p)}`,
                                  comp.borderTest.p<0.05?"#991b1b":"#374151"],
                                ["Cohen's d (border)", `d=${comp.borderTest.d.toFixed(3)}`,
                                  Math.abs(comp.borderTest.d)>0.5?"#991b1b":Math.abs(comp.borderTest.d)>0.2?"#d97706":"#374151"],
                                ["SE Minority t-test", `t(${comp.seMinTest.df})=${comp.seMinTest.t.toFixed(2)}, p=${formatP(comp.seMinTest.p)}`,
                                  comp.seMinTest.p<0.05?"#991b1b":"#374151"],
                                ["95% CI (border Δ)", `[${comp.borderTest.ci[0].toFixed(2)}, ${comp.borderTest.ci[1].toFixed(2)}]`,
                                  "#374151"],
                              ].map(([label,val,col])=>(
                                <tr key={label}>
                                  <td style={{...S.td,paddingLeft:0,color:"#6b7280",fontWeight:"normal"}}>{label}</td>
                                  <td style={{...S.td,color:col,fontWeight:"bold"}}>{val}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Effect visualization */}
                <div style={S.card}>
                  <div style={S.h2}>Effect of Institutional Arrangement on Secessionism</div>
                  <div style={{display:"flex",gap:16,flexWrap:"wrap"}}>
                    <div style={{flex:1,minWidth:280}}>
                      <div style={S.h3}>Secessionism Rate by Condition (%)</div>
                      <ResponsiveContainer width="100%" height={250}>
                        <BarChart
                          data={stats.map(s=>({name:s.condName,rate:s.secPct,col:s.color}))}
                          margin={{top:5,right:20,bottom:60,left:0}}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0"/>
                          <XAxis dataKey="name" tick={{fontSize:9}} angle={-25} textAnchor="end" interval={0}/>
                          <YAxis tick={{fontSize:10}} domain={[0,100]} tickFormatter={v=>v+"%"}/>
                          <Tooltip contentStyle={{fontSize:11}} formatter={v=>[v.toFixed(1)+"%","Secessionism Rate"]}/>
                          <ReferenceLine y={0} stroke="#000"/>
                          <Bar dataKey="rate" name="% Secessionism" radius={[2,2,0,0]}>
                            {stats.map((s,i)=><Cell key={i} fill={s.color}/>)}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <div style={{flex:1,minWidth:280}}>
                      <div style={S.h3}>Mean SE Minority Support by Condition</div>
                      <ResponsiveContainer width="100%" height={250}>
                        <BarChart
                          data={stats.map(s=>({name:s.condName,seMin:s.meanSeMin,err:s.sdSeMin,col:s.color}))}
                          margin={{top:5,right:20,bottom:60,left:0}}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0"/>
                          <XAxis dataKey="name" tick={{fontSize:9}} angle={-25} textAnchor="end" interval={0}/>
                          <YAxis tick={{fontSize:10}} tickFormatter={v=>v.toFixed(0)+"%"}/>
                          <Tooltip contentStyle={{fontSize:11}}
                            formatter={(v,n,p)=>[`${v.toFixed(1)}% ± ${p.payload.err?.toFixed(1)||"?"} SD`,n]}/>
                          <Bar dataKey="seMin" name="Mean SE Minority %" radius={[2,2,0,0]}>
                            {stats.map((s,i)=><Cell key={i} fill={s.color}/>)}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div style={{marginTop:12,padding:12,background:"#f8f7f4",borderRadius:3,borderLeft:"3px solid #e2b04a"}}>
                    <div style={{fontSize:12,fontWeight:"bold",marginBottom:4}}>Interpretation</div>
                    <div style={{fontSize:11,fontFamily:"sans-serif",lineHeight:1.7,color:"#374151"}}>
                      The BEITA model tests whether power-sharing arrangements prevent or encourage secessionist mobilization. 
                      In the original Lustick, Miodownik &amp; Eidelson (2004) paper, the key finding is that <b>timing matters</b>: 
                      early power-sharing can <i>increase</i> secessionism by legitimizing and strengthening the minority identity 
                      before national consolidation can occur, while later or more nuanced arrangements may reduce it.
                      The model captures the constructivist insight that identities are fluid, responsive to incentive structures,
                      and that institutional interventions have path-dependent effects.
                      {stats.length>=2 && (() => {
                        const ctrl = stats.find(s=>s.condId==="control");
                        const earlyPS = stats.find(s=>s.condId==="ps_early");
                        if (ctrl&&earlyPS) {
                          const dir = earlyPS.secPct > ctrl.secPct ? "higher" : "lower";
                          return ` In this batch (N=${allRuns.length}), early power-sharing produced ${dir} secessionism (${earlyPS.secPct.toFixed(0)}% vs ${ctrl.secPct.toFixed(0)}% in control).`;
                        }
                        return "";
                      })()}
                    </div>
                  </div>
                </div>

                {/* Citation box */}
                <div style={{...S.card,background:"#f8f9fa",borderLeft:"4px solid #1a1a2e"}}>
                  <div style={{fontSize:11,fontFamily:"sans-serif",lineHeight:1.7,color:"#374151"}}>
                    <b>Reference:</b> Lustick, Ian S., Dan Miodownik, and Roy J. Eidelson. 2004. "Secessionism in Multicultural States: Does Sharing Power Prevent or Encourage It?" 
                    <i>American Political Science Review</i> 98(2): 209–229.
                    <br/>
                    <b>Model basis:</b> Lustick, Ian S. 2000. "Agent-Based Modelling of Collective Identity: Testing Constructivist Theory." 
                    <i>Journal of Artificial Societies and Social Simulation</i> 3(1).
                    Miodownik, Dan. 2006. "Cultural Differences and Economic Incentives." <i>JASSS</i> 9(4).
                    <br/>
                    <b>Implementation note:</b> This JavaScript/React implementation approximates the PS-I/ABIR platform.
                    Results may differ from original due to grid size, simplified agent initialization, and browser execution context.
                  </div>
                </div>
              </>
            )}
          </div>
        )}

      </div>
    </div>
  );
}

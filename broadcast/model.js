/* Minute offsets from 20:17. Intermediate returns are reconstructions. */
(function (root) {
  'use strict';
  const start = 20 * 60 + 17;
  const duration = 343;
  const total = 98945;
  const finalVotes = { dem: 49651, ppp: 48516, other: 778 };
  const checkpoints = [
    { minute: 0, progress: 0 },
    { minute: 13, progress: 4, side: 'ppp', share: 50.4, simDem: 45.6 },
    { minute: 103, progress: 35, side: 'dem', share: 54.7, simDem: 50.7 },
    { minute: 273, progress: 87, side: 'ppp', share: 50.4, simDem: 45.6 },
    { minute: duration, progress: 100, simDem: 46.2 }
  ];
  function clock(offset) {
    const time = start + offset;
    return [Math.floor(time / 60) % 24, time % 60].map(n => String(n).padStart(2, '0')).join(':');
  }
  function anchor(point, historical) {
    const counted = Math.round(total * point.progress / 100);
    if (point.minute === duration && historical) return { ...point, counted, ...finalVotes };
    const other = historical ? Math.round(finalVotes.other * point.progress / 100) : 0;
    let dem = 0;
    if (counted) {
      if (!historical) dem = Math.round(counted * point.simDem / 100);
      else {
        const top = Math.round(counted * point.share / 100);
        dem = point.side === 'dem' ? top : counted - other - top;
      }
    }
    return { ...point, counted, dem, ppp: counted - dem - other, other };
  }
  function race(historical) {
    const anchors = checkpoints.map(point => anchor(point, historical));
    const batches = [];
    function add(minute, counted, dem, other, observed) {
      const ppp = counted - dem - other;
      const previous = batches[batches.length - 1];
      const lead = dem === ppp ? null : dem > ppp ? 'dem' : 'ppp';
      const margin = Math.abs(dem - ppp);
      const complete = counted === total;
      let likely = false;
      // In the simulated two-way race, compare the trailing candidate's required
      // share of remaining votes with their best share in the last three batches.
      if (!historical && lead && counted >= .8 * total && counted < total && batches.length >= 3) {
        const last = batches.slice(-3);
        const runner = lead === 'dem' ? 'ppp' : 'dem';
        const current = { counted, dem, ppp, lead };
        const recent = [last[1], last[2], current];
        const shares = recent.map((b,i) => (b[runner] - last[i][runner]) / (b.counted - last[i].counted));
        const remaining = total - counted;
        const required = (Math.floor((remaining + margin) / 2) + 1) / remaining;
        likely = recent.every(b => b.lead === lead) && required > Math.max(...shares);
      }
      batches.push({ minute, counted, dem, ppp, other, lead, margin, complete, observed,
        reversal: Boolean(previous && previous.lead && lead && previous.lead !== lead),
        likely, locked: Boolean(lead && margin > total - counted),
        progress: counted / total * 100 });
    }
    add(0, 0, 0, 0, true);
    for (let i = 1; i < anchors.length; i++) {
      const a = anchors[i - 1], b = anchors[i];
      const steps = Math.max(1, Math.round((b.minute - a.minute) / 15));
      for (let j = 1; j <= steps; j++) {
        const u = j / steps, t = u * u * (3 - 2 * u);
        const blend = key => Math.round(a[key] + (b[key] - a[key]) * t);
        add(Math.round(a.minute + u * (b.minute - a.minute)), blend('counted'), blend('dem'), blend('other'), j === steps);
      }
    }
    function indexAt(minute) {
      let i = 0;
      while (i + 1 < batches.length && batches[i + 1].minute <= minute) i++;
      return i;
    }
    return { historical, batches, indexAt };
  }
  root.ElectionDesk = { clock, duration, total, checkpoints, history: race(true), simulation: race(false) };
})(globalThis);

(() => {
  'use strict';
  const desk = window.ElectionDesk;
  const district = window.ElectionDistrict;
  const get = id => document.getElementById(id);
  const inSimulator = window.parent !== window && location.hash === '#simulator';
  if (inSimulator) {
    const back = () => parent.postMessage('v36:return-to-simulator', '*');
    for (const link of document.querySelectorAll('[data-return]')) {
      link.addEventListener('click', event => { event.preventDefault(); back(); });
    }
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !document.fullscreenElement && !document.querySelector('.screen-mode')) {
        event.preventDefault(); back();
      }
    }, true);
  }
  const names = { dem: '김민석', ppp: '박용찬' };
  const number = new Intl.NumberFormat('ko-KR');
  const format = n => number.format(n);
  const percent = (votes, total) => (100 * votes / total).toFixed(1);
  const svgNS = 'http://www.w3.org/2000/svg';
  let mode = 'history', race = desk.history, minute = 0, lastIndex = -1;
  let timer = null, lastTick = 0, carry = 0;
  let flashTimer = null, context = null, soundOn = false;
  const analysisAnchor = document.createComment('map position');
  get('analysis').before(analysisAnchor);
  function showMap(on) {
    const map = get('analysis');
    if (on) get('deskline').before(map);
    else analysisAnchor.after(map);
    get('match').hidden = on;
    get('mapSwitch').setAttribute('aria-pressed',String(on));
    write('mapSwitch', on ? '후보 화면' : '승부처 지도');
  }
  get('mapSwitch').addEventListener('click', () => showMap(!get('match').hidden));
  function clearFlash() {
    window.clearTimeout(flashTimer);
    get('flash').hidden = true;
  }
  get('sound').addEventListener('click', async () => {
    if (!soundOn) {
      try {
        context ||= new (window.AudioContext || window.webkitAudioContext)();
        await context.resume();
      } catch { return; }
    }
    soundOn = !soundOn;
    get('sound').setAttribute('aria-pressed',String(soundOn));
    get('sound').title = soundOn ? '속보 효과음 끄기' : '속보 효과음 켜기';
    get('sound').setAttribute('aria-label',get('sound').title);
  });
  function flashEvent(batch, kind) {
    clearFlash();
    const flash = get('flash');
    flash.dataset.side = batch.lead; flash.dataset.kind = kind;
    write('flashTag', kind === 'reversal' ? '1위 교체' : batch.complete ? '당선' : '당선 확실');
    write('flashName', names[batch.lead]); write('flashDetail', format(batch.margin) + '표 차');
    void flash.offsetWidth; flash.hidden = false;
    flashTimer = window.setTimeout(clearFlash,2800);
    if (soundOn && context && context.state === 'running') {
      const tones = kind === 'winner' ? [392,493.88,587.33] : [349.23,523.25];
      tones.forEach((hz,i) => {
        const oscillator = context.createOscillator(), gain = context.createGain();
        const start = context.currentTime + i * .12;
        oscillator.type = 'sine'; oscillator.frequency.value = hz;
        gain.gain.setValueAtTime(.001,start); gain.gain.exponentialRampToValueAtTime(.08,start+.018);
        gain.gain.exponentialRampToValueAtTime(.001,start+.36);
        oscillator.connect(gain); gain.connect(context.destination);
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
        oscillator.start(start); oscillator.stop(start+.37);
      });
    }
  }
  function write(id, value) {
    const el = get(id);
    if (el.textContent !== value) el.textContent = value;
  }
  function svgPath(d) {
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', d);
    return path;
  }
  function showArea(value) {
    const region = value === 'outside' ? district.outside : district.dongs[Number(value)];
    const labels = ['김민석', '박용찬', '김정기'];
    get('areaResults').replaceChildren(...labels.map((name, i) => {
      const row = document.createElement('div'), vote = document.createElement('b');
      row.className = 'area-row'; row.append(name, vote);
      vote.textContent = format(region.votes[i]) + '표';
      return row;
    }));
    [...get('districtMap').children].forEach((path, i) => path.classList.toggle('selected', String(i) === value));
    get('area').value = value;
  }
  district.dongs.forEach((d, i) => {
    get('headMap').append(svgPath(d.path));
    const area = svgPath(d.path);
    area.setAttribute('fill', d.votes[0] > d.votes[1] ? '#326bc1' : '#df4855');
    const title = document.createElementNS(svgNS, 'title'); title.textContent = d.name;
    area.append(title); area.addEventListener('click', () => showArea(String(i)));
    get('districtMap').append(area); get('area').add(new Option(d.name, String(i)));
  });
  get('area').add(new Option('관외사전투표', 'outside'));
  get('area').addEventListener('change', e => showArea(e.target.value)); showArea('0');

  function drawChart(index) {
    const points = race.batches.slice(1, index + 1);
    get('plotEmpty').hidden = points.length > 0;
    for (const side of ['dem', 'ppp']) {
      let d = '';
      for (const row of points) {
        const x = (row.minute / desk.duration * 600).toFixed(2);
        const y = (112 - (row[side] / row.counted * 100 - 40) * 5.4).toFixed(2);
        d += d ? ' H' + x + ' V' + y : 'M' + x + ' ' + y;
        // A zero-length round segment also marks the first return.
        d += ' h0';
      }
      get(side+'Line').setAttribute('d', d); get(side+'Line').setAttribute('stroke-linecap','round');
    }
    updateCursor();
  }
  function updateCursor() {
    const x = (minute / desk.duration * 600).toFixed(2);
    get('cursor').setAttribute('x1', x); get('cursor').setAttribute('x2', x);
    const batch = race.batches[race.indexAt(minute)];
    for (const side of ['dem','ppp']) {
      const hold = get(side+'Hold');
      if (!hold) continue;
      hold.style.display = batch.counted ? '' : 'none';
      if (batch.counted) {
        const y = 112 - (batch[side] / batch.counted * 100 - 40) * 5.4;
        hold.setAttribute('x1', batch.minute / desk.duration * 600); hold.setAttribute('x2', x);
        hold.setAttribute('y1', y); hold.setAttribute('y2', y);
      }
    }
  }
  for (const side of ['dem','ppp']) {
    const hold = document.createElementNS(svgNS,'line');
    hold.id = side+'Hold'; hold.setAttribute('class','plot-line '+side+'-line');
    get('plot').insertBefore(hold,get('cursor'));
  }

  function headline(b, index) {
    const name = names[b.lead];
    if (!b.counted) return ['개표 시작', '영등포을, 첫 집계를 기다립니다', 'open'];
    if (b.complete) return ['당선', name + ', ' + format(b.margin) + '표 차로 영등포을 당선', 'winner'];
    if (b.locked) return ['당선 확실', name + ', 남은 표보다 큰 ' + format(b.margin) + '표 차', 'winner'];
    if (!b.lead) return ['동률', '김민석·박용찬, 같은 표로 접전', 'ordinary'];
    if (b.reversal) return ['1위 교체', name + ', ' + format(b.margin) + '표 차로 역전', 'reversal'];
    if (b.likely) return ['당선 유력', name + ' 우세 지속… ' + format(b.margin) + '표 앞서', 'projection'];
    if (index === 1) return ['첫 집계', name + ' ' + percent(b[b.lead], b.counted) + '%, 첫 투표함에서 앞서', 'ordinary'];
    return [b.margin / b.counted < .02 ? '접전' : '개표 속보', name + ' 선두… 두 후보 ' + format(b.margin) + '표 차', 'ordinary'];
  }
  function render(force = false, moving = false) {
    const index = race.indexAt(minute), b = race.batches[index];
    const clock = desk.clock(minute);
    write('clock', clock); get('clock').dateTime = clock;
    write('date', race.historical ? (minute < 223 ? '4월 10일' : '4월 11일') : (minute < 223 ? '개표 당일' : '다음 날'));
    get('seek').value = minute; get('seek').setAttribute('aria-valuetext', clock);
    if (lastIndex === index && !force) { updateCursor(); return; }
    const changed = lastIndex !== index;
    lastIndex = index;
    write('progressPct', b.progress.toFixed(1) + '%');
    write('totalVotes', format(b.counted) + ' / ' + format(desk.total) + '표');
    get('progressBar').style.width = b.progress + '%';
    for (const side of ['dem','ppp']) {
      write(side+'Pct', b.counted ? percent(b[side], b.counted) : '—');
      write(side+'Votes', b.counted ? format(b[side]) + '표' : '집계 대기');
      const rank = get(side+'Rank');
      rank.hidden = !b.counted;
      rank.classList.toggle('winner', b.locked && b.lead === side);
      write(side+'Rank', !b.lead ? '동률' : b.lead !== side ? '2위' : b.complete ? '당선' : b.locked ? '확실' : b.likely ? '유력' : '1위');
    }
    write('otherVotes', b.counted ? format(b.other) + '표 · ' + percent(b.other,b.counted) + '%' : '집계 대기');
    const [strap, news, event] = headline(b, index);
    write('strap', strap); write('headline', news); get('deskline').dataset.event = event;
    const source = !race.historical ? '가상 집계' : b.complete ? '최종 확정 득표' : !b.counted ? '개표 재구성' : b.observed ? '방송 관측 기준' : '중간 집계 추정';
    write('attribution', desk.clock(b.minute) + ' · ' + source);
    get('deskline').classList.remove('cue');
    if (changed && moving && (event === 'reversal' || event === 'winner')) {
      void get('deskline').offsetWidth; get('deskline').classList.add('cue');
      if (event === 'reversal' || b.complete || !race.batches[index-1]?.locked) flashEvent(b,event);
    }
    const finalMap = race.historical && b.complete;
    if (!finalMap && get('match').hidden) showMap(false);
    get('analysis').hidden = get('mapSwitch').hidden = !finalMap;
    get('next').disabled = b.complete;
    const stamps = desk.checkpoints.slice(1).filter(point => point.minute <= minute);
    const active = stamps[stamps.length - 1];
    [...get('chapters').children].forEach(button => button.setAttribute('aria-current', String(Boolean(active && Number(button.value) === active.minute))));
    get('plot').setAttribute('aria-label', b.counted ? desk.clock(b.minute)+' 누적 득표율. 김민석 '+percent(b.dem,b.counted)+'%, 박용찬 '+percent(b.ppp,b.counted)+'%.' : '누적 득표율. 첫 집계 대기 중.');
    drawChart(index);
  }
  function playLabel() {
    write('playText', timer !== null ? '일시정지' : minute === desk.duration ? '다시 재생' : minute ? '이어서 재생' : '방송 시작');
    write('playIcon', timer === null ? '▶' : 'Ⅱ');
  }
  function stop() {
    if (timer !== null) window.clearInterval(timer);
    timer = null; carry = 0; playLabel();
  }
  function seek(time) {
    clearFlash();
    minute = Math.max(0,Math.min(desk.duration,Math.floor(Number(time) || 0)));
    stop(); render(true);
  }
  function tick() {
    const now = performance.now(), elapsed = now - lastTick;
    lastTick = now;
    if (elapsed > 3000 || document.hidden) { stop(); return; }
    carry += elapsed * Number(get('speed').value);
    if (carry < 1000) return;
    const steps = Math.floor(carry / 1000); carry %= 1000;
    minute = Math.min(desk.duration, minute + steps);
    render(false, true);
    if (minute === desk.duration) stop();
  }
  function startPlayback() {
    if (minute === desk.duration) seek(0);
    lastTick = performance.now(); timer = window.setInterval(tick, 100); playLabel();
  }
  get('play').addEventListener('click', () => {
    if (timer !== null) stop(); else startPlayback();
  });
  get('next').addEventListener('click', () => {
    const i = race.indexAt(minute), next = race.batches[i+1];
    if (!next) return;
    seek(next.minute);
    if (next.reversal) flashEvent(next,'reversal');
    else if (next.complete || (next.locked && !race.batches[i].locked)) flashEvent(next,'winner');
  });
  get('replayTurn').addEventListener('click', () => {
    const turn = race.batches.filter(b => b.reversal).pop();
    if (turn) { seek(turn.minute-2); startPlayback(); get('studio').scrollIntoView({block:'start'}); }
  });
  get('reset').addEventListener('click', () => seek(0));
  get('seek').addEventListener('input', e => seek(e.target.value));
  get('speed').addEventListener('change', () => { lastTick = performance.now(); carry = 0; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('pagehide', stop);

  function selectMode(selected) {
    if (timer !== null) stop();
    clearFlash();
    mode = selected; race = desk[mode]; lastIndex = -1;
    for (const key of ['history','simulation']) get(key).setAttribute('aria-pressed', String(key === mode));
    write('edition', race.historical ? '제22대 총선 · 개표 재구성' : '가상 개표 · 전국 양 진영 50 대 50');
    get('thirdline').hidden = !race.historical;
    write('plotNote', race.historical ? '누적 유효표 기준 · 관측 시점 사이의 집계는 추정' : '3년 합산 PVI · 영등포을 국힘+3.8 · 양자 가상 대결');
    const copy = race.historical ? [
      '최종 득표는 2024년 제22대 총선 영등포구을 개표 자료의 후보별 유효표 98,945표입니다. 개표율은 재구성한 유효표 집계의 진행률입니다.',
      '20시 30분, 22시, 0시 50분의 개표율과 당시 선두 득표율은 사용자가 방송에서 확인한 근삿값입니다. 해당 시점의 김정기 득표는 최종 득표 비중으로 추정했습니다. 그 사이의 누적표와 역전 시각은 보간한 값입니다. 02시는 개표 완료 장면의 기준 시각입니다.',
      '기본 속도에서는 실제 1초에 방송 시계가 1분 흐릅니다. 약 15분마다 집계하며, 1·2위 표 차가 남은 유효표보다 커지면 당선을 확정합니다.'
    ] : [
      '전국 범민주·범국힘이 각각 50%인 조건에서 3년 합산 PVI 국힘+3.8을 적용한 가상 대결입니다. 최종 득표율은 김민석 46.2%, 박용찬 53.8%입니다.',
      '2024년의 두 주요 후보와 총 유효표 규모를 사용합니다. 당시 관측된 개표 흐름을 양자 구도로 조정해 약 15분마다 집계합니다. 기본 속도는 실제 1초당 방송 1분입니다.',
      '가상 방송의 ‘유력’은 개표 80% 이후 세 차례 연속 선두를 유지하고, 상대가 역전하려면 최근 세 차례 집계 중 가장 높았던 득표율을 넘겨야 할 때 표시합니다. ‘확실’은 표 차가 남은 모든 유효표를 넘은 시점, ‘당선’은 최종 집계입니다.'
    ];
    get('methodBody').replaceChildren(...copy.map(line => { const p = document.createElement('p'); p.textContent = line; return p; }));
    const labels = ['첫 투표함', '밤 10시 판세', '자정 이후 접전', '최종 개표'];
    if (!race.historical) labels[2] = '자정 이후 판세';
    get('chapters').replaceChildren(...desk.checkpoints.slice(1).map((point,i) => {
      const button = document.createElement('button');
      button.value = point.minute; button.className = 'scene';
      const time = document.createElement('time'), label = document.createElement('strong'), pct = document.createElement('small');
      time.textContent = desk.clock(point.minute); label.textContent = labels[i]; pct.textContent = '개표 '+point.progress+'%';
      button.append(time,label,pct); button.addEventListener('click', () => seek(point.minute)); return button;
    }));
    // Keep the time so the two broadcasts can be compared at the same return.
    render(true); playLabel();
  }
  for (const key of ['history','simulation']) get(key).addEventListener('click', () => { if (mode !== key) selectMode(key); });
  const studio = get('studio');
  function syncFullscreen() {
    const active = document.fullscreenElement === studio || studio.classList.contains('screen-mode');
    get('expand').setAttribute('aria-pressed',String(active));
    get('expand').title = active ? '전체화면 닫기' : '방송 전체화면';
    get('expand').setAttribute('aria-label', get('expand').title);
    document.body.classList.toggle('full',active);
  }
  get('expand').addEventListener('click', async () => {
    if (document.fullscreenElement === studio) await document.exitFullscreen();
    else if (studio.classList.contains('screen-mode')) studio.classList.remove('screen-mode');
    else {
      try { await studio.requestFullscreen(); }
      catch { studio.classList.add('screen-mode'); }
    }
    syncFullscreen();
  });
  document.addEventListener('fullscreenchange',syncFullscreen);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && studio.classList.contains('screen-mode')) { studio.classList.remove('screen-mode'); syncFullscreen(); get('expand').focus(); } });
  selectMode('history'); syncFullscreen();
  if (inSimulator) parent.postMessage('broadcast:ready','*');
})();

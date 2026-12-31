// Series combination of parallel RC elements. R in Ω, C in F, f in Hz.
// Horizontal cursor positions are inverted through Re(Z), which is monotonic.
export const grainC = 100e-12;
export const boundaryC = 100e-9;

export function response(f, grainR, boundaryR) {
  const omega = 2 * Math.PI * f;
  const a = omega * grainR * grainC;
  const b = omega * boundaryR * boundaryC;
  const x1 = grainR / (1 + a * a);
  const x2 = boundaryR / (1 + b * b);
  const grainLoss = a * x1, boundaryLoss = b * x2;
  return {
    real: x1 + x2, loss: grainLoss + boundaryLoss,
    fraction: boundaryLoss / (grainLoss + boundaryLoss)
  };
}

export function createSpectrum(figure) {
  const $ = query => figure.querySelector(query);
  const input = $('#frequency');
  const readout = $('.frequency-readout output');
  const region = $('.region');
  const path = $('.plot-path');
  const dots = $('.plot-points');
  const cursor = $('.cursor');
  const guide = $('.cursor-line');
  const values = [$('#r-grain'), $('#r-boundary')];
  const ticks = [...figure.querySelectorAll('[data-tick]')];
  const stops = [...figure.querySelectorAll('#trace stop')];
  let grainR, boundaryR, total, scale, grainF, boundaryF;
  let fixed = null;
  let lastValue = null;
  const point = f => {
    const z = response(f,grainR,boundaryR);
    return { x: 34 + z.real*scale, y: 119 - z.loss*scale, fraction:z.fraction };
  };
  const precision = value => value < 10 ? value.toFixed(1) : Math.round(value);
  const frequencyText = f => f >= 1e6 ? precision(f/1e6) + ' MHz'
    : f >= 1e3 ? precision(f/1e3) + ' kHz'
      : f >= 1 ? precision(f) + ' Hz' : precision(f*1000) + ' mHz';

  // Reserve space for the largest permitted arc while the sliders are in use.
  function fitPlot() {
    const peak = (Math.max(grainR,boundaryR)*.5 + grainR*.004)*scale;
    const size = figure.closest('dialog') ? 196 : Math.ceil(Math.max(164, peak + 67));
    const extra = size - 155;
    $('.nyquist').setAttribute('viewBox','0 ' + (-extra) + ' 434 ' + size);
    $('.axis-path').setAttribute('d', 'M34 ' + (15-extra) + ' V119 H380');
    $('.loss-label').setAttribute('y',11-extra);
  }
  function refresh() {
    [grainR,boundaryR] = values.map(el => Number(el.value)*1000);
    for (const el of values) {
      $('[for="' + el.id + '"] output').value = el.value + ' kΩ';
      el.setAttribute('aria-valuetext',el.value + ' kilohms');
    }
    total = grainR + boundaryR;
    scale = 320 / total;
    fitPlot();
    ticks.forEach(tick => { tick.textContent = +(Number(tick.dataset.tick) * total / 1000).toFixed(1); });
    grainF = 1 / (2*Math.PI * grainR * grainC);
    boundaryF = 1 / (2*Math.PI * boundaryR * boundaryC);
    stops[1].setAttribute('offset', grainR/total-.045);
    stops[2].setAttribute('offset', grainR/total+.045);

    const coords = [];
    dots.replaceChildren();
    for (let i=0; i<=360; i++) {
      const f = grainF * 250 * Math.pow(boundaryF / grainF / 62500,i/360);
      const {x,y,fraction} = point(f);
      coords.push(x.toFixed(2) + ',' + y.toFixed(2));
      if (i%6 === 0 && (Math.abs(Math.log10(f/grainF)) < 1.04 || Math.abs(Math.log10(f/boundaryF)) < 1.04)) {
        const circle = document.createElementNS('http://www.w3.org/2000/svg','circle');
        circle.setAttribute('cx',x);
        circle.setAttribute('cy',y);
        circle.setAttribute('r',2.55);
        circle.setAttribute('stroke',fraction < .5 ? 'var(--bulk)' : 'var(--interface)');
        dots.append(circle);
      }
    }
    path.setAttribute('d','M' + coords.join(' L'));
  }
  function frequencyAt(t) {
    const target = Math.max(.0001,Math.min(.9999,t))*total;
    let lo = -3, hi = 9;
    for (let i=0; i<34; i++) {
      const mid = (lo + hi)/2;
      if (response(10**mid,grainR,boundaryR).real < target) hi = mid;
      else lo = mid;
    }
    return 10**((lo+hi)/2);
  }
  function display(f) {
    const {x,y,fraction} = point(f);
    const label = frequencyText(f);
    cursor.style.color = fraction < .5 ? 'var(--bulk)' : 'var(--interface)';
    cursor.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
    guide.setAttribute('d', 'M0 0V' + (119-y));
    const active = fraction < .5 ? 'Grain' : 'Boundary';
    if (region.textContent !== active) {
      region.textContent = active;
      region.style.color = cursor.style.color;
    }
    if (label !== lastValue) {
      readout.value = label;
      input.setAttribute('aria-valuetext',label);
      lastValue = label;
    }
    input.value = Math.round((x-34)/.32);
    return fraction;
  }
  refresh();
  cursor.removeAttribute('visibility');
  input.hidden = false;
  return {
    fitPlot,
    setup(redraw) {
      input.addEventListener('input', () => {
        fixed = frequencyAt(input.value / 1000);
        redraw();
      });
      values.forEach((el,index) => el.addEventListener('input', () => {
        refresh();
        fixed = index === 0 ? grainF : boundaryF;
        redraw();
      }));
    },
    reset() {
      values.forEach(el => { el.value = el.defaultValue; });
      fixed = null;
      refresh();
    },
    release() { fixed = null; },
    render(time, mode) {
      const sweep = .5 + .467 * Math.cos(time * .47 + 1.15);
      const mid = grainR / total;
      let x = sweep;
      if (mode === 'point') x = mid * (.5 + .38 * Math.sin(time*.56));
      if (mode === 'boundary') x = mid + (1-mid)*(.5+.38*Math.sin(time*.56));
      return display(fixed ?? frequencyAt(x));
    }
  };
}

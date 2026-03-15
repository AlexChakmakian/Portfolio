(function () {
  'use strict';

  var CFG = {
    spacing: 30,
    dotBase: 1.5,
    magRadius: 150,
    magStrength: 25,
    spring: 0.065,
    damping: 0.8,
    mobileSpacing: 40
  };

  function DotGrid(canvas) {
    this.cvs = canvas;
    this.ctx = canvas.getContext('2d');
    this.dots = [];
    this.ptr = { x: -9999, y: -9999, hover: false };
    this.dark = document.body.classList.contains('dark-mode');
    this.w = 0;
    this.h = 0;
    this.t = 0;
    this.raf = null;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.mobile = window.innerWidth < 768;
    this._resizeTimer = null;
    this._touchTimer = null;

    this._init();
  }

  DotGrid.prototype._init = function () {
    this._size();
    this._listen();
    this._loop();
  };

  DotGrid.prototype._size = function () {
    var p = this.cvs.parentElement;
    var r = p.getBoundingClientRect();
    this.w = r.width;
    this.h = r.height;
    this.cvs.width = this.w * this.dpr;
    this.cvs.height = this.h * this.dpr;
    this.cvs.style.width = this.w + 'px';
    this.cvs.style.height = this.h + 'px';
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.mobile = window.innerWidth < 768;
    this._buildDots();
  };

  DotGrid.prototype._buildDots = function () {
    this.dots = [];
    var sp = this.mobile ? CFG.mobileSpacing : CFG.spacing;
    var cols = Math.ceil(this.w / sp) + 2;
    var rows = Math.ceil(this.h / sp) + 2;
    var ox = (this.w - (cols - 1) * sp) / 2;
    var oy = (this.h - (rows - 1) * sp) / 2;

    for (var c = 0; c < cols; c++) {
      for (var r = 0; r < rows; r++) {
        var x = ox + c * sp;
        var y = oy + r * sp;
        this.dots.push({ ox: x, oy: y, x: x, y: y, vx: 0, vy: 0 });
      }
    }
  };

  DotGrid.prototype._listen = function () {
    var self = this;
    var el = this.cvs.parentElement;

    el.addEventListener('mousemove', function (e) {
      var r = el.getBoundingClientRect();
      self.ptr.x = e.clientX - r.left;
      self.ptr.y = e.clientY - r.top;
      self.ptr.hover = true;
    });

    el.addEventListener('mouseleave', function () {
      self.ptr.hover = false;
    });

    el.addEventListener('touchmove', function (e) {
      var r = el.getBoundingClientRect();
      self.ptr.x = e.touches[0].clientX - r.left;
      self.ptr.y = e.touches[0].clientY - r.top;
      self.ptr.hover = true;
      clearTimeout(self._touchTimer);
      self._touchTimer = setTimeout(function () { self.ptr.hover = false; }, 3000);
    }, { passive: true });

    el.addEventListener('touchend', function () {
      self.ptr.hover = false;
    });

    window.addEventListener('resize', function () {
      clearTimeout(self._resizeTimer);
      self._resizeTimer = setTimeout(function () { self._size(); }, 120);
    });

    new MutationObserver(function () {
      self.dark = document.body.classList.contains('dark-mode');
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  };

  DotGrid.prototype._loop = function () {
    var self = this;
    this.t += 0.016;
    this._physics();
    this._draw();
    this.raf = requestAnimationFrame(function () { self._loop(); });
  };

  DotGrid.prototype._physics = function () {
    var mr = CFG.magRadius;
    var ms = CFG.magStrength;
    var sp = CFG.spring;
    var dp = CFG.damping;
    var mr2 = mr * mr;
    var mx, my;

    if (this.ptr.hover) {
      mx = this.ptr.x;
      my = this.ptr.y;
    } else {
      var tt = this.t;
      mx = this.w * 0.5 + Math.sin(tt * 0.35) * this.w * 0.3 + Math.sin(tt * 0.73) * this.w * 0.07;
      my = this.h * 0.5 + Math.cos(tt * 0.28) * this.h * 0.25 + Math.cos(tt * 0.61) * this.h * 0.05;
    }

    for (var i = 0, len = this.dots.length; i < len; i++) {
      var d = this.dots[i];
      var dx = mx - d.ox;
      var dy = my - d.oy;
      var d2 = dx * dx + dy * dy;
      var tx = d.ox, ty = d.oy;

      if (d2 < mr2) {
        var dist = Math.sqrt(d2) || 1;
        var f = 1 - dist / mr;
        var force = f * f * ms;
        tx += (dx / dist) * force;
        ty += (dy / dist) * force;
      }

      d.vx = (d.vx + (tx - d.x) * sp) * dp;
      d.vy = (d.vy + (ty - d.y) * sp) * dp;
      d.x += d.vx;
      d.y += d.vy;
    }
  };

  DotGrid.prototype._draw = function () {
    var ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    var base = CFG.dotBase;
    var ms = CFG.magStrength;
    var dk = this.dark;
    var inv = 1 / (ms * 0.55);
    var THRESHOLD = 0.08;

    var restColor = dk ? 'rgba(129,140,248,0.25)' : 'rgba(99,102,241,0.22)';
    var restPath = new Path2D();
    var activeDots = [];

    for (var i = 0, len = this.dots.length; i < len; i++) {
      var d = this.dots[i];
      var ex = d.x - d.ox;
      var ey = d.y - d.oy;
      var disp = Math.sqrt(ex * ex + ey * ey);
      var s = disp * inv;
      if (s > 1) s = 1;

      if (s < THRESHOLD) {
        restPath.moveTo(d.x + base, d.y);
        restPath.arc(d.x, d.y, base, 0, 6.2832);
      } else {
        activeDots.push(d.x, d.y, s);
      }
    }

    ctx.fillStyle = restColor;
    ctx.fill(restPath);

    for (var j = 0; j < activeDots.length; j += 3) {
      var ax = activeDots[j];
      var ay = activeDots[j + 1];
      var s = activeDots[j + 2];
      var alpha = (dk ? 0.25 : 0.22) + (dk ? 0.7 : 0.58) * s;
      var rad = base + base * 2.0 * s;

      var cr, cg, cb;
      if (dk) {
        cr = (129 + 50 * s) | 0;
        cg = (140 + 80 * s) | 0;
        cb = 248;
      } else {
        cr = 99;
        cg = 102;
        cb = 241;
      }

      ctx.beginPath();
      ctx.arc(ax, ay, rad, 0, 6.2832);
      ctx.fillStyle = 'rgba(' + cr + ',' + cg + ',' + cb + ',' + alpha + ')';
      ctx.fill();

      if (s > 0.3) {
        ctx.beginPath();
        ctx.arc(ax, ay, rad * 3.5, 0, 6.2832);
        ctx.fillStyle = 'rgba(' + cr + ',' + cg + ',' + cb + ',' + (s * (dk ? 0.08 : 0.04)) + ')';
        ctx.fill();
      }
    }
  };

  var prefersStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function boot() {
    var cvs = document.getElementById('hero-dot-canvas');
    if (!cvs) return;
    var grid = new DotGrid(cvs);
    if (prefersStill) {
      requestAnimationFrame(function () { cancelAnimationFrame(grid.raf); });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

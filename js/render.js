/**
 * 可爱治愈系 3D 麻将牌面（含万/筒/条/字牌矢量萌绘）、包厢桌面与气泡渲染器
 */
(function (root) {
  const TABLE_SKINS = [
    {
      id: 'sakura',
      name: '🌸 樱花和室',
      bgOuter: '#4a1d34',
      bgInner: '#702b4f',
      tileBack: '#f472b6',
      tileLip: '#fbcfe8'
    },
    {
      id: 'emerald',
      name: '🍵 翡翠茶室',
      bgOuter: '#14332a',
      bgInner: '#1e5242',
      tileBack: '#10b981',
      tileLip: '#a7f3d0'
    },
    {
      id: 'starlight',
      name: '✨ 星夜包厢',
      bgOuter: '#131633',
      bgInner: '#1f2552',
      tileBack: '#6366f1',
      tileLip: '#c7d2fe'
    }
  ];

  function rrPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function fillRR(ctx, x, y, w, h, r, fill, stroke = null, lw = 1.5) {
    rrPath(ctx, x, y, w, h, r);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
  }

  function drawTableBg(ctx, W, H, skinId) {
    const skin = TABLE_SKINS.find((s) => s.id === skinId) || TABLE_SKINS[0];
    const grad = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.65);
    grad.addColorStop(0, skin.bgInner);
    grad.addColorStop(1, skin.bgOuter);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    rrPath(ctx, 10, 10, W - 20, H - 20, 24);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2 - 10, 130, 0, Math.PI * 2);
    ctx.stroke();

    return skin;
  }

  // 筒子圆点布局
  const TONG_LAYOUTS = {
    1: [[0, 0]],
    2: [[0, -0.45], [0, 0.45]],
    3: [[-0.45, -0.48], [0, 0], [0.45, 0.48]],
    4: [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]],
    5: [[-0.45, -0.45], [0.45, -0.45], [0, 0], [-0.45, 0.45], [0.45, 0.45]],
    6: [[-0.4, -0.52], [0.4, -0.52], [-0.4, 0], [0.4, 0], [-0.4, 0.52], [0.4, 0.52]],
    7: [[-0.45, -0.56], [0, -0.4], [0.45, -0.24], [-0.4, 0.18], [0.4, 0.18], [-0.4, 0.58], [0.4, 0.58]],
    8: [[-0.4, -0.58], [0.4, -0.58], [-0.4, -0.2], [0.4, -0.2], [-0.4, 0.2], [0.4, 0.2], [-0.4, 0.58], [0.4, 0.58]],
    9: [[-0.5, -0.54], [0, -0.54], [0.5, -0.54], [-0.5, 0], [0, 0], [0.5, 0], [-0.5, 0.54], [0, 0.54], [0.5, 0.54]]
  };

  function drawCuteDot(ctx, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.32, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBambooStick(ctx, x, y, w, h, color) {
    fillRR(ctx, x - w / 2, y - h / 2, w, h, w / 2, color);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillRect(x - w * 0.4, y - 0.8, w * 0.8, 1.6);
  }

  /**
   * 绘制可爱风圆润立体麻将牌
   */
  function drawTile(ctx, tileId, x, y, w, h, opts = {}) {
    const {
      isWild = false,
      isDingque = false,
      selected = false,
      highlight = false,
      lipColor = '#fbcfe8',
      small = false
    } = opts;

    const ty = selected ? y - 13 : y;
    const rad = small ? 6 : 9;
    ctx.save();

    if (isDingque) ctx.globalAlpha = 0.82;

    // 柔和阴影
    ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
    rrPath(ctx, x + 1.5, ty + 4.5, w, h, rad);
    ctx.fill();

    // 糖果色立体底座
    fillRR(ctx, x, ty + 3.5, w, h - 1, rad, isWild ? '#fcd34d' : lipColor);

    // 奶白圆润牌面
    fillRR(
      ctx,
      x,
      ty,
      w,
      h - 3.5,
      rad,
      isWild ? '#fffbeb' : isDingque ? '#fff1f2' : '#fffdf9',
      isWild ? '#f59e0b' : highlight ? '#38bdf8' : isDingque ? '#fb7185' : '#f1f5f9',
      isWild || highlight ? 2 : 1.2
    );

    // 顶部高光小弧线
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    fillRR(ctx, x + 4, ty + 2, w - 8, 3, 2, 'rgba(255,255,255,0.75)');

    const cx = x + w / 2;
    const cy = ty + (h - 3.5) / 2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (tileId >= 0 && tileId <= 8) {
      // 万子（圆润数字 + 珊瑚红萬）
      const labels = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
      ctx.fillStyle = '#334155';
      ctx.font = `800 ${small ? 12.5 : 18}px sans-serif`;
      ctx.fillText(labels[tileId], cx, cy - (small ? 5 : 8));
      ctx.fillStyle = '#f43f5e';
      ctx.font = `700 ${small ? 9.5 : 13}px sans-serif`;
      ctx.fillText('萬', cx, cy + (small ? 6 : 9));
    } else if (tileId >= 9 && tileId <= 17) {
      // 筒子（糖果彩点）
      const num = tileId - 8;
      if (num === 1) {
        const r = Math.min(w, h) * 0.28;
        drawCuteDot(ctx, cx, cy, r, '#fb7185');
        drawCuteDot(ctx, cx, cy, r * 0.52, '#fde047');
      } else {
        const pts = TONG_LAYOUTS[num];
        const spanX = w * 0.3;
        const spanY = (h - 6) * 0.32;
        const dotR = num >= 7 ? (small ? 2.3 : 3.4) : num >= 4 ? (small ? 2.8 : 4.1) : (small ? 3.5 : 5);
        const colors = ['#ec4899', '#3b82f6', '#10b981'];
        pts.forEach(([px, py], i) => {
          drawCuteDot(ctx, cx + px * spanX, cy + py * spanY, dotR, colors[i % colors.length]);
        });
      }
    } else if (tileId >= 18 && tileId <= 26) {
      // 条子（可爱嫩绿竹节 / 1条小萌芽）
      const num = tileId - 17;
      if (num === 1) {
        drawBambooStick(ctx, cx, cy + 2, small ? 4 : 6, small ? 14 : 20, '#10b981');
        drawCuteDot(ctx, cx - (small ? 3 : 4), cy - (small ? 5 : 8), small ? 2.5 : 3.8, '#f59e0b');
        drawCuteDot(ctx, cx + (small ? 3 : 4), cy - (small ? 5 : 8), small ? 2.5 : 3.8, '#ec4899');
      } else {
        const cols = num <= 3 ? num : num <= 6 ? 3 : 3;
        const rows = num <= 3 ? 1 : num <= 6 ? 2 : 3;
        const stickW = small ? 3 : 4.2;
        const stickH = rows === 1 ? (small ? 14 : 22) : rows === 2 ? (small ? 7 : 11) : (small ? 5 : 8);
        const gapX = small ? 6 : 9;
        const gapY = rows === 2 ? (small ? 10 : 15) : (small ? 7 : 11);
        for (let i = 0; i < num; i++) {
          const r = Math.floor(i / cols);
          const c = i % cols;
          const itemsInRow = r === rows - 1 && num % cols !== 0 ? num % cols : cols;
          const ox = (c - (itemsInRow - 1) / 2) * gapX;
          const oy = (r - (rows - 1) / 2) * gapY;
          drawBambooStick(ctx, cx + ox, cy + oy, stickW, stickH, i % 2 === 0 ? '#10b981' : '#0ea5e9');
        }
      }
    } else if (tileId >= 27 && tileId <= 33) {
      const honors = ['东', '南', '西', '北', '中', '發', '白'];
      const ch = honors[tileId - 27];
      if (ch === '白') {
        fillRR(ctx, x + w * 0.22, ty + h * 0.2, w * 0.56, (h - 6) * 0.58, 5, '#eff6ff', '#60a5fa', small ? 1.5 : 2.2);
        ctx.fillStyle = '#93c5fd';
        ctx.font = `700 ${small ? 8 : 11}px sans-serif`;
        ctx.fillText('✦', cx, cy);
      } else {
        ctx.fillStyle = ch === '中' ? '#e11d48' : ch === '發' ? '#059669' : '#4f46e5';
        ctx.font = `800 ${small ? 14 : 20}px sans-serif`;
        ctx.fillText(ch, cx, cy + 1);
      }
    }

    // 右上角 福/宝 萌徽章
    if (isWild) {
      fillRR(ctx, x + w - (small ? 13 : 16), ty + 2, small ? 11 : 14, small ? 11 : 13, 5, '#f59e0b');
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${small ? 7.5 : 9}px sans-serif`;
      ctx.fillText('福', x + w - (small ? 7.5 : 9), ty + (small ? 8 : 9));
    }

    // 左上角 定缺提示标签
    if (isDingque) {
      fillRR(ctx, x + 2, ty + 2, small ? 11 : 14, small ? 11 : 13, 5, '#fb7185');
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${small ? 7.5 : 9}px sans-serif`;
      ctx.fillText('缺', x + (small ? 7.5 : 9), ty + (small ? 8 : 9));
    }

    ctx.restore();
  }

  function drawTileBack(ctx, x, y, w, h, backColor) {
    ctx.save();
    fillRR(ctx, x, y + 2, w, h, 6, 'rgba(0,0,0,0.2)');
    fillRR(ctx, x, y, w, h - 2, 6, backColor, 'rgba(255,255,255,0.55)', 1);
    ctx.restore();
  }

  function drawSeatAvatar(ctx, seat, x, y, isTurn) {
    ctx.save();
    if (isTurn) {
      ctx.shadowColor = '#fde047';
      ctx.shadowBlur = 16;
    }
    fillRR(ctx, x - 36, y - 22, 72, 44, 15, 'rgba(15, 23, 42, 0.8)', isTurn ? '#fde047' : 'rgba(255,255,255,0.26)', isTurn ? 2 : 1.2);
    ctx.shadowBlur = 0;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '18px sans-serif';
    ctx.fillText(seat.avatar, x - 15, y - 5);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 11px sans-serif';
    ctx.fillText(seat.name, x + 13, y - 6);

    ctx.fillStyle = seat.won ? '#4ade80' : '#fcd34d';
    ctx.font = '600 10px sans-serif';
    ctx.fillText(seat.won ? '✨已胡!' : `豆${seat.beans}`, x + 2, y + 12);

    if (seat.bubble && seat.bubbleTimer > 0) {
      const bw = Math.max(76, ctx.measureText(seat.bubble).width + 20);
      const bx = Math.max(12, Math.min(960 - bw - 12, x - bw / 2));
      const by = y < 80 ? y + 28 : y - 54;
      fillRR(ctx, bx, by, bw, 26, 12, '#fffbeb', '#f59e0b', 1.4);
      ctx.fillStyle = '#92400e';
      ctx.font = '700 11px sans-serif';
      ctx.fillText(seat.bubble, bx + bw / 2, by + 13.5);
    }

    ctx.restore();
  }

  const exported = {
    TABLE_SKINS,
    fillRR,
    drawTableBg,
    drawTile,
    drawTileBack,
    drawSeatAvatar
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  else root.MJRender = exported;
})(typeof globalThis !== 'undefined' ? globalThis : this);

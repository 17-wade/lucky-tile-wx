/**
 * 写实精致风 3D 麻将牌面（象牙白牌面 + 翡翠立体底座 + 正宗大饼/竹节/幺鸡/蓝框白板）、包厢桌面与气泡渲染器
 */
(function (root) {
  const TABLE_SKINS = [
    {
      id: 'emerald',
      name: '🍵 翡翠茶室',
      bgOuter: '#0f2d23',
      bgInner: '#1b4d3e',
      tileBack: '#0d9488',
      tileLip: '#0f766e'
    },
    {
      id: 'sakura',
      name: '🌸 樱花和室',
      bgOuter: '#42192e',
      bgInner: '#6b2849',
      tileBack: '#db2777',
      tileLip: '#be185d'
    },
    {
      id: 'starlight',
      name: '✨ 星夜包厢',
      bgOuter: '#111633',
      bgInner: '#1e2756',
      tileBack: '#4f46e5',
      tileLip: '#3730a3'
    }
  ];

  // 正宗麻将三原色
  const C_RED = '#dc2626';
  const C_GREEN = '#15803d';
  const C_BLUE = '#1d4ed8';
  const C_INK = '#1e293b';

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

    // 桌边木框质感描边
    rrPath(ctx, 8, 8, W - 16, H - 16, 20);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2 - 14, 128, 0, Math.PI * 2);
    ctx.stroke();

    return skin;
  }

  // ==================== 正宗麻将筒子绘制 ====================
  function drawMahjongCircle(ctx, x, y, r, color) {
    // 外圈
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    // 内白环
    ctx.fillStyle = '#fffdf7';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.66, 0, Math.PI * 2);
    ctx.fill();

    // 中心色圆
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.42, 0, Math.PI * 2);
    ctx.fill();

    // 极细中心亮点
    ctx.fillStyle = '#fffdf7';
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.8, r * 0.16), 0, Math.PI * 2);
    ctx.fill();
  }

  function drawOneTong(ctx, cx, cy, r) {
    // 外翠绿花瓣环
    ctx.fillStyle = C_GREEN;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // 8瓣雕花点缀
    ctx.fillStyle = '#fffdf7';
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72, Math.max(1.2, r * 0.14), 0, Math.PI * 2);
      ctx.fill();
    }

    // 中间白底 + 朱红大圆心
    ctx.fillStyle = '#fffdf7';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.56, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = C_RED;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.44, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1.2, r * 0.16), 0, Math.PI * 2);
    ctx.fill();
  }

  // [px, py, color] 坐标相对牌面中心归一化 (-1..1)
  const TONG_PATTERNS = {
    2: [[0, -0.46, C_GREEN], [0, 0.46, C_BLUE]],
    3: [[-0.48, -0.52, C_BLUE], [0, 0, C_RED], [0.48, 0.52, C_GREEN]],
    4: [[-0.44, -0.46, C_BLUE], [0.44, -0.46, C_GREEN], [-0.44, 0.46, C_GREEN], [0.44, 0.46, C_BLUE]],
    5: [[-0.48, -0.5, C_BLUE], [0.48, -0.5, C_GREEN], [0, 0, C_RED], [-0.48, 0.5, C_GREEN], [0.48, 0.5, C_BLUE]],
    6: [[-0.44, -0.58, C_GREEN], [0.44, -0.58, C_GREEN], [-0.44, 0.1, C_RED], [0.44, 0.1, C_RED], [-0.44, 0.62, C_RED], [0.44, 0.62, C_RED]],
    7: [[-0.52, -0.66, C_GREEN], [0, -0.5, C_GREEN], [0.52, -0.34, C_GREEN], [-0.42, 0.18, C_RED], [0.42, 0.18, C_RED], [-0.42, 0.64, C_RED], [0.42, 0.64, C_RED]],
    8: [[-0.44, -0.64, C_BLUE], [0.44, -0.64, C_BLUE], [-0.44, -0.22, C_BLUE], [0.44, -0.22, C_BLUE], [-0.44, 0.22, C_BLUE], [0.44, 0.22, C_BLUE], [-0.44, 0.64, C_BLUE], [0.44, 0.64, C_BLUE]],
    9: [
      [-0.56, -0.58, C_BLUE], [0, -0.58, C_BLUE], [0.56, -0.58, C_BLUE],
      [-0.56, 0, C_RED], [0, 0, C_RED], [0.56, 0, C_RED],
      [-0.56, 0.58, C_GREEN], [0, 0.58, C_GREEN], [0.56, 0.58, C_GREEN]
    ]
  };

  // ==================== 正宗麻将条子（竹节 + 幺鸡）绘制 ====================
  function drawRealBamboo(ctx, x, y, w, h, color, angle = 0) {
    ctx.save();
    ctx.translate(x, y);
    if (angle) ctx.rotate(angle);

    // 上下两段竹节主体
    const r = w * 0.48;
    fillRR(ctx, -w / 2, -h / 2, w, h, r, color);

    // 竹节两端略微加宽结节
    fillRR(ctx, -w * 0.62, -h / 2, w * 1.24, Math.max(2, h * 0.2), r, color);
    fillRR(ctx, -w * 0.62, h / 2 - Math.max(2, h * 0.2), w * 1.24, Math.max(2, h * 0.2), r, color);

    // 中间白色竹节腰环
    ctx.fillStyle = '#fffdf7';
    ctx.fillRect(-w * 0.55, -Math.max(0.8, h * 0.06), w * 1.1, Math.max(1.6, h * 0.12));

    // 竖向高光刻槽
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.fillRect(-w * 0.12, -h * 0.36, Math.max(1, w * 0.24), h * 0.26);
    ctx.fillRect(-w * 0.12, h * 0.1, Math.max(1, w * 0.24), h * 0.26);

    ctx.restore();
  }

  function drawOneTiaoBird(ctx, cx, cy, w, h) {
    // 传统幺鸡（翠绿+朱红麻雀造型，清晰好认）
    const s = Math.min(w, h);
    ctx.save();
    ctx.translate(cx, cy);

    // 尾羽（翠绿+蓝）
    ctx.fillStyle = C_GREEN;
    ctx.beginPath();
    ctx.moveTo(-s * 0.12, s * 0.18);
    ctx.lineTo(-s * 0.32, s * 0.42);
    ctx.lineTo(s * 0.02, s * 0.36);
    ctx.closePath();
    ctx.fill();

    // 身体（圆润翠绿）
    ctx.fillStyle = C_GREEN;
    ctx.beginPath();
    ctx.ellipse(0, s * 0.08, s * 0.25, s * 0.2, -0.25, 0, Math.PI * 2);
    ctx.fill();

    // 朱红翅膀斑纹
    ctx.fillStyle = C_RED;
    ctx.beginPath();
    ctx.ellipse(-s * 0.02, s * 0.08, s * 0.14, s * 0.1, -0.35, 0, Math.PI * 2);
    ctx.fill();

    // 头部
    ctx.fillStyle = C_GREEN;
    ctx.beginPath();
    ctx.arc(s * 0.12, -s * 0.18, s * 0.15, 0, Math.PI * 2);
    ctx.fill();

    // 红冠
    ctx.fillStyle = C_RED;
    ctx.beginPath();
    ctx.arc(s * 0.09, -s * 0.33, s * 0.06, 0, Math.PI * 2);
    ctx.fill();

    // 嘴巴
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.moveTo(s * 0.24, -s * 0.2);
    ctx.lineTo(s * 0.38, -s * 0.15);
    ctx.lineTo(s * 0.24, -s * 0.11);
    ctx.closePath();
    ctx.fill();

    // 眼睛
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(s * 0.16, -s * 0.2, Math.max(1.5, s * 0.05), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C_INK;
    ctx.beginPath();
    ctx.arc(s * 0.17, -s * 0.2, Math.max(0.8, s * 0.025), 0, Math.PI * 2);
    ctx.fill();

    // 小爪
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = Math.max(1.2, s * 0.04);
    ctx.beginPath();
    ctx.moveTo(0, s * 0.26);
    ctx.lineTo(0, s * 0.4);
    ctx.moveTo(s * 0.1, s * 0.25);
    ctx.lineTo(s * 0.12, s * 0.39);
    ctx.stroke();

    ctx.restore();
  }

  function drawTiaoPattern(ctx, num, cx, cy, fw, fh) {
    if (num === 1) {
      drawOneTiaoBird(ctx, cx, cy + fh * 0.02, fw, fh);
      return;
    }

    const bw = Math.max(3.2, fw * 0.135);
    const bh2 = fh * 0.34;
    const bh3 = fh * 0.24;

    if (num === 2) {
      drawRealBamboo(ctx, cx, cy - fh * 0.22, bw * 1.15, bh2, C_BLUE);
      drawRealBamboo(ctx, cx, cy + fh * 0.22, bw * 1.15, bh2, C_GREEN);
    } else if (num === 3) {
      drawRealBamboo(ctx, cx, cy - fh * 0.22, bw * 1.1, bh2, C_BLUE);
      drawRealBamboo(ctx, cx - fw * 0.24, cy + fh * 0.22, bw * 1.1, bh2, C_GREEN);
      drawRealBamboo(ctx, cx + fw * 0.24, cy + fh * 0.22, bw * 1.1, bh2, C_GREEN);
    } else if (num === 4) {
      drawRealBamboo(ctx, cx - fw * 0.22, cy - fh * 0.22, bw * 1.05, bh2, C_GREEN);
      drawRealBamboo(ctx, cx + fw * 0.22, cy - fh * 0.22, bw * 1.05, bh2, C_BLUE);
      drawRealBamboo(ctx, cx - fw * 0.22, cy + fh * 0.22, bw * 1.05, bh2, C_BLUE);
      drawRealBamboo(ctx, cx + fw * 0.22, cy + fh * 0.22, bw * 1.05, bh2, C_GREEN);
    } else if (num === 5) {
      drawRealBamboo(ctx, cx - fw * 0.28, cy - fh * 0.23, bw, bh2 * 0.94, C_GREEN);
      drawRealBamboo(ctx, cx + fw * 0.28, cy - fh * 0.23, bw, bh2 * 0.94, C_BLUE);
      drawRealBamboo(ctx, cx, cy, bw, bh2 * 0.94, C_RED);
      drawRealBamboo(ctx, cx - fw * 0.28, cy + fh * 0.23, bw, bh2 * 0.94, C_BLUE);
      drawRealBamboo(ctx, cx + fw * 0.28, cy + fh * 0.23, bw, bh2 * 0.94, C_GREEN);
    } else if (num === 6) {
      [-0.28, 0, 0.28].forEach((ox) => {
        drawRealBamboo(ctx, cx + fw * ox, cy - fh * 0.22, bw * 0.95, bh2 * 0.96, C_GREEN);
        drawRealBamboo(ctx, cx + fw * ox, cy + fh * 0.22, bw * 0.95, bh2 * 0.96, C_GREEN);
      });
    } else if (num === 7) {
      drawRealBamboo(ctx, cx, cy - fh * 0.31, bw * 0.95, bh3, C_RED);
      [-0.28, 0, 0.28].forEach((ox) => {
        drawRealBamboo(ctx, cx + fw * ox, cy + fh * 0.01, bw * 0.92, bh3, C_BLUE);
        drawRealBamboo(ctx, cx + fw * ox, cy + fh * 0.31, bw * 0.92, bh3, C_GREEN);
      });
    } else if (num === 8) {
      // 经典八条 M/W 造型
      [-0.3, 0, 0.3].forEach((ox) => {
        drawRealBamboo(ctx, cx + fw * ox, cy - fh * 0.28, bw * 0.88, bh3, C_GREEN);
        drawRealBamboo(ctx, cx + fw * ox, cy + fh * 0.28, bw * 0.88, bh3, C_BLUE);
      });
      drawRealBamboo(ctx, cx - fw * 0.16, cy, bw * 0.85, bh3 * 0.92, C_GREEN, 0.55);
      drawRealBamboo(ctx, cx + fw * 0.16, cy, bw * 0.85, bh3 * 0.92, C_GREEN, -0.55);
    } else if (num === 9) {
      const cols = [[-0.29, C_GREEN], [0, C_RED], [0.29, C_BLUE]];
      [-0.3, 0, 0.3].forEach((oy) => {
        cols.forEach(([ox, col]) => {
          drawRealBamboo(ctx, cx + fw * ox, cy + fh * oy, bw * 0.88, bh3, col);
        });
      });
    }
  }

  /**
   * 绘制写实精致 3D 麻将牌（象牙白牌面 + 翡翠立体底座 + 清晰牌面图案与数字角标）
   */
  function drawTile(ctx, tileId, x, y, w, h, opts = {}) {
    const {
      isWild = false,
      isDingque = false,
      selected = false,
      highlight = false,
      lipColor = '#0f766e',
      small = false,
      wildBadge = '混',
      jiQiangBadge = ''
    } = opts;

    const ty = selected ? y - 14 : y;
    const rad = Math.max(4, Math.min(8, w * 0.15));
    const depth = Math.max(3, Math.round(h * 0.08));
    const faceH = h - depth;

    ctx.save();
    if (isDingque) ctx.globalAlpha = 0.78;

    // 1. 柔和地面阴影
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    rrPath(ctx, x + 1.5, ty + depth + 2.5, w, faceH, rad);
    ctx.fill();

    // 2. 翡翠/主题色 3D 麻将牌背厚底
    fillRR(ctx, x, ty + depth, w, faceH, rad, isWild ? '#d97706' : lipColor);

    // 3. 中层骨白侧壁过渡
    fillRR(ctx, x, ty + Math.max(1.5, depth * 0.45), w, faceH, rad, isWild ? '#fde68a' : '#e7e0d2');

    // 4. 象牙白牌面（带轻微立体渐变）
    const faceGrad = ctx.createLinearGradient(x, ty, x, ty + faceH);
    if (isWild) {
      faceGrad.addColorStop(0, '#fffbeb');
      faceGrad.addColorStop(1, '#fef08a');
    } else if (isDingque) {
      faceGrad.addColorStop(0, '#fff1f2');
      faceGrad.addColorStop(1, '#ffe4e6');
    } else {
      faceGrad.addColorStop(0, '#fffefb');
      faceGrad.addColorStop(1, '#f4ede1');
    }

    const borderCol = selected
      ? '#f59e0b'
      : isWild
        ? '#f59e0b'
        : highlight
          ? '#38bdf8'
          : isDingque
            ? '#fb7185'
            : '#d6cdc0';
    const borderW = selected || highlight || isWild ? 2.2 : 1.1;
    fillRR(ctx, x, ty, w, faceH, rad, faceGrad, borderCol, borderW);

    // 顶部柔和反光边
    fillRR(ctx, x + 3, ty + 1.5, w - 6, 2.5, 1.5, 'rgba(255, 255, 255, 0.85)');

    const cx = x + w / 2;
    const cy = ty + faceH / 2;
    const fw = w - 6;
    const fh = faceH - 6;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 左上角清晰小数字角标（万/筒/条，防误认 6/7/8/9）
    if (tileId >= 0 && tileId <= 26 && !isDingque && w >= 30) {
      const idxNum = (tileId % 9) + 1;
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = tileId <= 8 ? 'rgba(185, 28, 28, 0.72)' : tileId <= 17 ? 'rgba(29, 78, 216, 0.72)' : 'rgba(21, 128, 61, 0.78)';
      ctx.font = `800 ${Math.max(8.5, Math.round(w * 0.2))}px sans-serif`;
      ctx.fillText(String(idxNum), x + 3.5, ty + 2.5);
      ctx.restore();
    }

    if (tileId >= 0 && tileId <= 8) {
      // 万子：深墨数字 + 朱红「萬」
      const labels = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
      ctx.fillStyle = C_INK;
      ctx.font = `900 ${Math.round(w * 0.44)}px "Songti SC", "STSong", "PingFang SC", serif`;
      ctx.fillText(labels[tileId], cx, cy - faceH * 0.18);

      ctx.fillStyle = C_RED;
      ctx.font = `900 ${Math.round(w * 0.4)}px "Songti SC", "STSong", "PingFang SC", serif`;
      ctx.fillText('萬', cx, cy + faceH * 0.21);
    } else if (tileId >= 9 && tileId <= 17) {
      // 筒子：正宗同心圆彩饼
      const num = tileId - 8;
      if (num === 1) {
        drawOneTong(ctx, cx, cy, Math.min(fw, fh) * 0.39);
      } else {
        const pts = TONG_PATTERNS[num];
        const spanX = fw * 0.34;
        const spanY = fh * 0.36;
        const dotR = num >= 8
          ? Math.min(fw, fh) * 0.125
          : num >= 6
            ? Math.min(fw, fh) * 0.145
            : num >= 4
              ? Math.min(fw, fh) * 0.165
              : Math.min(fw, fh) * 0.195;
        pts.forEach(([px, py, col]) => {
          drawMahjongCircle(ctx, cx + px * spanX, cy + py * spanY, dotR, col);
        });
      }
    } else if (tileId >= 18 && tileId <= 26) {
      // 条子：正宗竹节与幺鸡
      const num = tileId - 17;
      drawTiaoPattern(ctx, num, cx, cy, fw, fh);
    } else if (tileId >= 27 && tileId <= 33) {
      const honors = ['東', '南', '西', '北', '中', '發', '白'];
      const ch = honors[tileId - 27];
      if (ch === '白') {
        // 正宗双线蓝框白板
        const bx = x + w * 0.19;
        const by = ty + faceH * 0.15;
        const bw = w * 0.62;
        const bh = faceH * 0.7;
        fillRR(ctx, bx, by, bw, bh, 3, '#f8fafc', C_BLUE, Math.max(1.6, w * 0.048));
        fillRR(ctx, bx + 3, by + 3, bw - 6, bh - 6, 2, null, '#60a5fa', 1);
      } else {
        ctx.fillStyle = ch === '中' ? C_RED : ch === '發' ? C_GREEN : C_INK;
        ctx.font = `900 ${Math.round(w * 0.56)}px "Songti SC", "STSong", "PingFang SC", serif`;
        ctx.fillText(ch, cx, cy + 1);
      }
    }

    // 右上角 混牌 / 宝牌 / 鸡枪 徽章
    if (isWild) {
      const bs = small ? 13 : 17;
      fillRR(ctx, x + w - bs - 2, ty + 2, bs, bs, 4, '#f59e0b');
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${small ? 8.5 : 10.5}px sans-serif`;
      ctx.fillText(wildBadge, x + w - bs / 2 - 2, ty + bs / 2 + 2.5);
    } else if (jiQiangBadge) {
      const bs = small ? 13 : 16;
      fillRR(ctx, x + w - bs - 2, ty + 2, bs, bs, 4, jiQiangBadge === '鸡' ? '#e11d48' : '#7c3aed');
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${small ? 8 : 10}px sans-serif`;
      ctx.fillText(jiQiangBadge, x + w - bs / 2 - 2, ty + bs / 2 + 2.5);
    }

    // 左上角 定缺提示标签
    if (isDingque) {
      const bs = small ? 12 : 16;
      fillRR(ctx, x + 2, ty + 2, bs, bs, 4, '#e11d48');
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${small ? 8 : 10}px sans-serif`;
      ctx.fillText('缺', x + bs / 2 + 2, ty + bs / 2 + 2.5);
    }

    ctx.restore();
  }

  function drawTileBack(ctx, x, y, w, h, backColor, label = '') {
    ctx.save();
    const rad = Math.max(4, Math.min(7, w * 0.18));
    fillRR(ctx, x + 1, y + 3, w, h - 1, rad, 'rgba(0,0,0,0.28)');
    fillRR(ctx, x, y + 2, w, h - 2, rad, '#e7e0d2');
    fillRR(ctx, x, y, w, h - 3, rad, backColor, 'rgba(255,255,255,0.45)', 1);
    fillRR(ctx, x + 2.5, y + 2.5, w - 5, h - 8, Math.max(2, rad - 2), null, 'rgba(255,255,255,0.22)', 0.8);
    if (label) {
      ctx.fillStyle = '#fef08a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.max(10, Math.round(w * 0.42))}px sans-serif`;
      ctx.fillText(label, x + w / 2, y + (h - 3) / 2);
    }
    ctx.restore();
  }

  function drawSeatAvatar(ctx, seat, x, y, isTurn) {
    ctx.save();
    if (isTurn) {
      ctx.shadowColor = '#fde047';
      ctx.shadowBlur = 16;
    }
    fillRR(ctx, x - 34, y - 22, 68, 44, 14, 'rgba(15, 23, 42, 0.84)', isTurn ? '#fde047' : 'rgba(255,255,255,0.26)', isTurn ? 2 : 1.2);
    ctx.shadowBlur = 0;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '17px sans-serif';
    ctx.fillText(seat.avatar, x - 14, y - 5);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 10.5px sans-serif';
    ctx.fillText(seat.name, x + 12, y - 6);

    ctx.fillStyle = seat.won ? '#4ade80' : '#fcd34d';
    ctx.font = '700 9.5px sans-serif';
    ctx.fillText(seat.won ? '✨已胡' : `豆${seat.beans}`, x + 2, y + 12);

    // 庄家角标
    if (seat.isDealer) {
      fillRR(ctx, x - 38, y - 28, 18, 18, 6, '#dc2626', '#fde047', 1.2);
      ctx.fillStyle = '#fef08a';
      ctx.font = '800 10.5px sans-serif';
      ctx.fillText('庄', x - 29, y - 18.5);
    }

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

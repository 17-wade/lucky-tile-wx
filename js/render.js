/**
 * 写实精致风 3D 麻将牌面（象牙白牌面 + 翡翠立体底座 + 正宗大饼/竹节/幺鸡/蓝框白板）、包厢桌面与气泡渲染器
 */
(function (root) {
  const TABLE_SKINS = [
    {
      id: 'emerald',
      name: '🍵 翡翠茶室',
      price: 0,
      bgOuter: '#0f2d23',
      bgInner: '#1b4d3e',
      tileBack: '#0d9488',
      tileLip: '#0f766e',
      accent: '#34d399'
    },
    {
      id: 'sakura',
      name: '🌸 樱花和室',
      price: 0,
      bgOuter: '#42192e',
      bgInner: '#6b2849',
      tileBack: '#db2777',
      tileLip: '#be185d',
      accent: '#f472b6'
    },
    {
      id: 'starlight',
      name: '✨ 星夜包厢',
      price: 0,
      bgOuter: '#111633',
      bgInner: '#1e2756',
      tileBack: '#4f46e5',
      tileLip: '#3730a3',
      accent: '#818cf8'
    },
    {
      id: 'dongbei',
      name: '🌺 东北大花炕',
      price: 300,
      bgOuter: '#5b111a',
      bgInner: '#8f1d28',
      tileBack: '#dc2626',
      tileLip: '#991b1b',
      accent: '#fbbf24',
      pattern: 'peony'
    },
    {
      id: 'neon',
      name: '🌃 霓虹麻将馆',
      price: 500,
      bgOuter: '#120829',
      bgInner: '#23114f',
      tileBack: '#0891b2',
      tileLip: '#155e75',
      accent: '#22d3ee',
      pattern: 'neon'
    }
  ];

  const TILE_BACK_SKINS = [
    { id: 'auto', name: '🎨 随桌主题', price: 0, tileBack: '', tileLip: '' },
    { id: 'jade', name: '💚 翡翠绿玉', price: 0, tileBack: '#0d9488', tileLip: '#0f766e' },
    { id: 'amber', name: '🧡 琥珀鎏金', price: 200, tileBack: '#d97706', tileLip: '#b45309' },
    { id: 'blossom', name: '🌸 粉樱碎花', price: 250, tileBack: '#db2777', tileLip: '#be185d' },
    { id: 'luckycat', name: '🧧 招财福红', price: 400, tileBack: '#dc2626', tileLip: '#991b1b' },
    { id: 'obsidian', name: '👑 黑金雀王', price: 600, tileBack: '#1e293b', tileLip: '#0f172a' }
  ];

  const WIN_FX_STYLES = [
    { id: 'classic', name: '✨ 经典金光', price: 0, desc: '大气金色射线与星辉庆祝' },
    { id: 'sakura_rain', name: '🌸 樱花漫天', price: 300, desc: '漫天粉色樱花瓣旋风飘落' },
    { id: 'dragon_fire', name: '🐉 青龙腾云', price: 450, desc: '翡翠龙息光环席卷全桌' },
    { id: 'gold_rain', name: '🧧 金元宝雨', price: 600, desc: '漫天金光宝气祥瑞洒满屏幕' }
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

  /**
   * 精准中英文自动换行测量辅助（彻底杜绝长规则文本溢出屏幕！）
   */
  function wrapText(ctx, text, maxWidth) {
    const str = String(text || '');
    if (!str) return [];
    const lines = [];
    let cur = '';
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === '\n') {
        lines.push(cur);
        cur = '';
        continue;
      }
      const next = cur + ch;
      if (cur && ctx.measureText(next).width > maxWidth) {
        lines.push(cur);
        cur = ch;
      } else {
        cur = next;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  /**
   * 立体质感游戏按钮（底部3D厚边 + 缎面渐变 + 顶部柔和反光 + 金属镶边，借鉴欢乐麻将/雀魂工艺）
   */
  function drawGlossyBtn(ctx, x, y, w, h, r, opts = {}) {
    const {
      top = '#fbbf24',
      bottom = '#d97706',
      lip = '#92400e',
      stroke = 'rgba(255, 248, 220, 0.72)',
      lw = 1.4,
      shadow = true
    } = opts;
    ctx.save();
    if (shadow) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      rrPath(ctx, x + 1, y + 4.5, w, h, r);
      ctx.fill();
    }
    // 3D 底部立体厚边
    fillRR(ctx, x, y + 2.6, w, h, r, lip);
    // 主体缎面渐变
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    fillRR(ctx, x, y, w, h, r, g, stroke, lw);
    // 顶部玻璃高光反射层
    ctx.save();
    rrPath(ctx, x + 2, y + 1.5, w - 4, Math.max(6, h * 0.44), Math.max(3, r - 2));
    const gloss = ctx.createLinearGradient(x, y, x, y + h * 0.46);
    gloss.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
    gloss.addColorStop(1, 'rgba(255, 255, 255, 0.02)');
    ctx.fillStyle = gloss;
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  /**
   * 国风鎏金玻璃卡片（分层渐变底 + 顶部内高光边 + 选中态流光描边）
   */
  function drawGlassCard(ctx, x, y, w, h, r, opts = {}) {
    const {
      top = 'rgba(26, 39, 64, 0.92)',
      bottom = 'rgba(13, 21, 38, 0.94)',
      border = 'rgba(255, 255, 255, 0.18)',
      lw = 1.3,
      glow = ''
    } = opts;
    ctx.save();
    if (glow) {
      ctx.shadowColor = glow;
      ctx.shadowBlur = 14;
    }
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    fillRR(ctx, x, y, w, h, r, g, border, lw);
    ctx.shadowBlur = 0;
    // 顶部细微高光线
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + r, y + 1.5);
    ctx.lineTo(x + w - r, y + 1.5);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * 精品国风鎏金弹窗主框（深漆底渐变 + 暖金双框线 + 四角中式回纹包角 + 顶栏光晕）
   */
  function drawPanelFrame(ctx, x, y, w, h, r, opts = {}) {
    const {
      accent = '#f5c451',
      headerH = 50
    } = opts;
    ctx.save();
    // 外部立体阴影
    ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
    ctx.shadowBlur = 28;
    const bg = ctx.createLinearGradient(x, y, x, y + h);
    bg.addColorStop(0, '#18243b');
    bg.addColorStop(0.5, '#10192b');
    bg.addColorStop(1, '#0b1220');
    fillRR(ctx, x, y, w, h, r, bg, accent, 2.2);
    ctx.shadowBlur = 0;

    // 顶栏暖色丝绒底条
    if (headerH > 0) {
      ctx.save();
      rrPath(ctx, x + 2, y + 2, w - 4, headerH, Math.max(6, r - 2));
      const hg = ctx.createLinearGradient(x, y, x, y + headerH);
      hg.addColorStop(0, 'rgba(251, 191, 36, 0.16)');
      hg.addColorStop(1, 'rgba(251, 191, 36, 0.02)');
      ctx.fillStyle = hg;
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = 'rgba(251, 191, 36, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 18, y + headerH);
      ctx.lineTo(x + w - 18, y + headerH);
      ctx.stroke();
    }

    // 内层极细鎏金线
    fillRR(ctx, x + 5, y + 5, w - 10, h - 10, Math.max(6, r - 4), null, 'rgba(254, 240, 138, 0.2)', 1);

    // 四角精巧鎏金装饰点
    const corners = [
      [x + 13, y + 13],
      [x + w - 13, y + 13],
      [x + 13, y + h - 13],
      [x + w - 13, y + h - 13]
    ];
    ctx.fillStyle = accent;
    corners.forEach(([cx, cy]) => {
      ctx.beginPath();
      ctx.arc(cx, cy, 2.3, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  function drawCornerBracket(ctx, x, y, sx, sy, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sx, sy);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 22);
    ctx.lineTo(0, 4);
    ctx.quadraticCurveTo(0, 0, 4, 0);
    ctx.lineTo(22, 0);
    ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(6, 15);
    ctx.lineTo(6, 6);
    ctx.lineTo(15, 6);
    ctx.stroke();
    ctx.restore();
  }

  function drawPeonyWatermark(ctx, cx, cy, r) {
    ctx.save();
    ctx.translate(cx, cy);
    // 外层绿叶
    ctx.fillStyle = 'rgba(34, 197, 94, 0.14)';
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3 + 0.25);
      ctx.beginPath();
      ctx.ellipse(r * 0.92, 0, r * 0.45, r * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // 牡丹红粉花瓣
    ctx.fillStyle = 'rgba(251, 113, 133, 0.16)';
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 4);
      ctx.beginPath();
      ctx.ellipse(r * 0.48, 0, r * 0.42, r * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // 暖金花蕊
    ctx.fillStyle = 'rgba(253, 224, 71, 0.2)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawTableBg(ctx, W, H, skinId, tileBackId = 'auto') {
    const baseSkin = TABLE_SKINS.find((s) => s.id === skinId) || TABLE_SKINS[0];
    const tbSkin = tileBackId && tileBackId !== 'auto'
      ? TILE_BACK_SKINS.find((b) => b.id === tileBackId)
      : null;
    const skin = {
      ...baseSkin,
      tileBack: (tbSkin && tbSkin.tileBack) || baseSkin.tileBack,
      tileLip: (tbSkin && tbSkin.tileLip) || baseSkin.tileLip
    };

    // 1. 外层实木/包厢边框底色
    const frameColors = skin.id === 'dongbei'
      ? ['#4a0c12', '#7c1a22', '#f59e0b']
      : skin.id === 'neon'
        ? ['#0b0620', '#1d1042', '#22d3ee']
        : skin.id === 'sakura'
          ? ['#341223', '#521e38', '#f472b6']
          : skin.id === 'starlight'
            ? ['#0d1229', '#1b2450', '#818cf8']
            : ['#2b1810', '#4a2a1c', '#d4a259']; // 经典翡翠桌配红木金边！

    const frameGrad = ctx.createLinearGradient(0, 0, W, H);
    frameGrad.addColorStop(0, frameColors[1]);
    frameGrad.addColorStop(0.5, frameColors[0]);
    frameGrad.addColorStop(1, frameColors[1]);
    ctx.fillStyle = frameGrad;
    ctx.fillRect(0, 0, W, H);

    // 2. 内嵌高级丝绒麻将桌台面（聚光中心 + 深邃边缘）
    const inset = 9;
    ctx.save();
    rrPath(ctx, inset, inset, W - inset * 2, H - inset * 2, 18);
    ctx.clip();

    const grad = ctx.createRadialGradient(W / 2, H / 2 - 12, 30, W / 2, H / 2, W * 0.62);
    grad.addColorStop(0, skin.bgInner);
    grad.addColorStop(0.72, skin.bgOuter);
    grad.addColorStop(1, '#07130f');
    ctx.fillStyle = grad;
    ctx.fillRect(inset, inset, W - inset * 2, H - inset * 2);

    // 顶部柔和环境光晕（增强空间景深感）
    const topGlow = ctx.createRadialGradient(W / 2, 30, 20, W / 2, 30, W * 0.48);
    topGlow.addColorStop(0, 'rgba(255, 248, 220, 0.08)');
    topGlow.addColorStop(1, 'rgba(255, 248, 220, 0)');
    ctx.fillStyle = topGlow;
    ctx.fillRect(inset, inset, W - inset * 2, H * 0.5);

    // 特色桌布底纹（东北大花炕牡丹纹 / 霓虹麻将馆赛博网格 / 经典暗纹双环）
    if (skin.pattern === 'peony') {
      drawPeonyWatermark(ctx, 130, 120, 54);
      drawPeonyWatermark(ctx, W - 130, 120, 54);
      drawPeonyWatermark(ctx, 140, H - 135, 50);
      drawPeonyWatermark(ctx, W - 140, H - 135, 50);
      drawPeonyWatermark(ctx, W / 2, H / 2 - 14, 76);
    } else if (skin.pattern === 'neon') {
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.09)';
      ctx.lineWidth = 1;
      for (let gx = 40; gx < W; gx += 48) {
        ctx.beginPath(); ctx.moveTo(gx, 12); ctx.lineTo(gx, H - 12); ctx.stroke();
      }
      for (let gy = 40; gy < H; gy += 48) {
        ctx.beginPath(); ctx.moveTo(12, gy); ctx.lineTo(W - 12, gy); ctx.stroke();
      }
    }

    // 中央国风暗纹八角花环
    ctx.strokeStyle = skin.pattern === 'neon' ? 'rgba(244, 114, 182, 0.16)' : 'rgba(253, 224, 71, 0.075)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2 - 14, 132, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W / 2, H / 2 - 14, 118, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 3. 实木内凹阴阴影 + 鎏金金属镶边
    rrPath(ctx, inset, inset, W - inset * 2, H - inset * 2, 18);
    if (skin.pattern === 'neon') {
      ctx.save();
      ctx.shadowColor = '#22d3ee';
      ctx.shadowBlur = 14;
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.strokeStyle = frameColors[2];
      ctx.lineWidth = 2.2;
      ctx.stroke();
      rrPath(ctx, inset + 3, inset + 3, W - (inset + 3) * 2, H - (inset + 3) * 2, 15);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 4. 四角中式鎏金包角
    const bCol = skin.pattern === 'neon' ? 'rgba(34, 211, 238, 0.72)' : 'rgba(245, 196, 81, 0.58)';
    drawCornerBracket(ctx, inset + 4, inset + 4, 1, 1, bCol);
    drawCornerBracket(ctx, W - inset - 4, inset + 4, -1, 1, bCol);
    drawCornerBracket(ctx, inset + 4, H - inset - 4, 1, -1, bCol);
    drawCornerBracket(ctx, W - inset - 4, H - inset - 4, -1, -1, bCol);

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

  // [px, py, color] 坐标相对牌面中心归一化 (-1..1)，拉开间距确保 6/7/8/9 筒颗粒分明不粘连
  const TONG_PATTERNS = {
    2: [[0, -0.48, C_GREEN], [0, 0.48, C_BLUE]],
    3: [[-0.56, -0.56, C_BLUE], [0, 0, C_RED], [0.56, 0.56, C_GREEN]],
    4: [[-0.52, -0.48, C_BLUE], [0.52, -0.48, C_GREEN], [-0.52, 0.48, C_GREEN], [0.52, 0.48, C_BLUE]],
    5: [[-0.56, -0.54, C_BLUE], [0.56, -0.54, C_GREEN], [0, 0, C_RED], [-0.56, 0.54, C_GREEN], [0.56, 0.54, C_BLUE]],
    6: [[-0.52, -0.62, C_GREEN], [0.52, -0.62, C_GREEN], [-0.52, 0.1, C_RED], [0.52, 0.1, C_RED], [-0.52, 0.66, C_RED], [0.52, 0.66, C_RED]],
    7: [[-0.76, -0.68, C_GREEN], [0, -0.5, C_GREEN], [0.76, -0.32, C_GREEN], [-0.52, 0.16, C_RED], [0.52, 0.16, C_RED], [-0.52, 0.68, C_RED], [0.52, 0.68, C_RED]],
    8: [[-0.52, -0.7, C_BLUE], [0.52, -0.7, C_BLUE], [-0.52, -0.23, C_BLUE], [0.52, -0.23, C_BLUE], [-0.52, 0.23, C_BLUE], [0.52, 0.23, C_BLUE], [-0.52, 0.7, C_BLUE], [0.52, 0.7, C_BLUE]],
    9: [
      [-0.82, -0.64, C_BLUE], [0, -0.64, C_BLUE], [0.82, -0.64, C_BLUE],
      [-0.82, 0, C_RED], [0, 0, C_RED], [0.82, 0, C_RED],
      [-0.82, 0.64, C_GREEN], [0, 0.64, C_GREEN], [0.82, 0.64, C_GREEN]
    ]
  };

  // ==================== 正宗雕花麻将条子（收腰竹节 + 锦羽幺鸡）绘制 ====================
  function drawRealBamboo(ctx, x, y, w, h, color, angle = 0) {
    ctx.save();
    ctx.translate(x, y);
    if (angle) ctx.rotate(angle);

    const hw = w * 0.56; // 两端竹节骨节半宽
    const ww = w * 0.38; // 中段收腰半宽
    const hh = h * 0.5;
    const capR = Math.min(hw * 0.85, hh * 0.28);

    // 1. 传统收腰雕花竹节轮廓（两端圆润微鼓、中腰内收）
    ctx.beginPath();
    ctx.moveTo(-hw, -hh + capR);
    ctx.quadraticCurveTo(-hw, -hh, 0, -hh);
    ctx.quadraticCurveTo(hw, -hh, hw, -hh + capR);
    ctx.bezierCurveTo(hw, -hh * 0.35, ww, -hh * 0.22, ww, 0);
    ctx.bezierCurveTo(ww, hh * 0.22, hw, hh * 0.35, hw, hh - capR);
    ctx.quadraticCurveTo(hw, hh, 0, hh);
    ctx.quadraticCurveTo(-hw, hh, -hw, hh - capR);
    ctx.bezierCurveTo(-hw, hh * 0.35, -ww, hh * 0.22, -ww, 0);
    ctx.bezierCurveTo(-ww, -hh * 0.22, -hw, -hh * 0.35, -hw, -hh + capR);
    ctx.closePath();

    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.lineWidth = 0.7;
    ctx.stroke();

    // 2. 上下竹管内刻象牙白立体凹槽
    const gw = Math.max(1.2, w * 0.25);
    const gh = Math.max(2, h * 0.24);
    fillRR(ctx, -gw / 2, -hh * 0.74, gw, gh, gw / 2, 'rgba(255, 253, 247, 0.82)');
    fillRR(ctx, -gw / 2, hh * 0.26, gw, gh, gw / 2, 'rgba(255, 253, 247, 0.82)');

    // 3. 中央双环竹节横纹（象牙白节缝 + 微弧形节环）
    const gapH = Math.max(1.5, h * 0.085);
    fillRR(ctx, -ww * 1.18, -gapH / 2, ww * 2.36, gapH, gapH / 2, '#fffdf7');

    ctx.restore();
  }

  function drawOneTiaoBird(ctx, cx, cy, w, h) {
    // 传统国风锦羽幺鸡（孔雀尾羽 + 朱红金边翅 + 凤冠，大小牌皆清晰醒目）
    const s = Math.min(w, h);
    ctx.save();
    ctx.translate(cx, cy);

    // 1. 三层舒展尾羽（左下展开）
    const plumes = [
      { ang: 0.42, rx: s * 0.11, ry: s * 0.28, ox: -s * 0.18, oy: s * 0.2, col: '#0f766e' },
      { ang: 0.68, rx: s * 0.1, ry: s * 0.3, ox: -s * 0.22, oy: s * 0.14, col: C_GREEN },
      { ang: 0.18, rx: s * 0.09, ry: s * 0.25, ox: -s * 0.11, oy: s * 0.25, col: C_RED }
    ];
    plumes.forEach((p) => {
      ctx.save();
      ctx.translate(p.ox, p.oy);
      ctx.rotate(p.ang);
      ctx.fillStyle = p.col;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // 尾羽金翠雀眼点缀
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(-s * 0.29, s * 0.26, Math.max(1.6, s * 0.055), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C_RED;
    ctx.beginPath();
    ctx.arc(-s * 0.29, s * 0.26, Math.max(0.9, s * 0.028), 0, Math.PI * 2);
    ctx.fill();

    // 2. 金色双爪与翠竹底座
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = Math.max(1.3, s * 0.045);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.02, s * 0.2);
    ctx.lineTo(-s * 0.03, s * 0.38);
    ctx.moveTo(s * 0.1, s * 0.19);
    ctx.lineTo(s * 0.11, s * 0.38);
    ctx.stroke();

    fillRR(ctx, -s * 0.2, s * 0.37, s * 0.46, Math.max(2.2, s * 0.065), 2, C_GREEN);

    // 3. 饱满翠绿胸腹与脖颈
    ctx.fillStyle = C_GREEN;
    ctx.beginPath();
    ctx.ellipse(s * 0.03, s * 0.05, s * 0.24, s * 0.19, -0.3, 0, Math.PI * 2);
    ctx.fill();

    // 胸前暖金羽毛亮斑
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.ellipse(s * 0.16, s * 0.02, s * 0.09, s * 0.12, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // 4. 朱红镶白边锦翅（层次分明）
    ctx.save();
    ctx.translate(0, s * 0.06);
    ctx.rotate(-0.32);
    ctx.fillStyle = C_RED;
    ctx.beginPath();
    ctx.ellipse(0, 0, s * 0.17, s * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fffdf7';
    ctx.lineWidth = Math.max(1, s * 0.03);
    ctx.stroke();

    // 翅中金纹
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = Math.max(0.9, s * 0.026);
    ctx.beginPath();
    ctx.moveTo(-s * 0.09, 0);
    ctx.lineTo(s * 0.09, 0);
    ctx.stroke();
    ctx.restore();

    // 5. 凤首与三羽红冠
    const hx = s * 0.11;
    const hy = -s * 0.19;
    ctx.fillStyle = C_RED;
    [[-0.1, -0.17], [-0.03, -0.2], [0.04, -0.16]].forEach(([dx, dy]) => {
      ctx.beginPath();
      ctx.arc(hx + s * dx, hy + s * dy, Math.max(1.5, s * 0.046), 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = C_GREEN;
    ctx.beginPath();
    ctx.arc(hx, hy, s * 0.145, 0, Math.PI * 2);
    ctx.fill();

    // 金色弯喙
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.moveTo(hx + s * 0.12, hy - s * 0.04);
    ctx.lineTo(hx + s * 0.28, hy + s * 0.01);
    ctx.lineTo(hx + s * 0.12, hy + s * 0.06);
    ctx.closePath();
    ctx.fill();

    // 灵动白眼圈与黑瞳
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(hx + s * 0.03, hy - s * 0.02, Math.max(1.8, s * 0.056), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C_INK;
    ctx.beginPath();
    ctx.arc(hx + s * 0.04, hy - s * 0.02, Math.max(1, s * 0.03), 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawTiaoPattern(ctx, num, cx, cy, fw, fh) {
    if (num === 1) {
      drawOneTiaoBird(ctx, cx, cy + fh * 0.01, fw * 1.06, fh * 1.06);
      return;
    }

    // 传统麻将条子正宗配色：2/3/4/6/8 全翠绿，5 中红四绿，7 顶红六绿，9 中列红两侧绿
    const bw = Math.max(3.8, fw * 0.155);
    const bh2 = fh * 0.375;
    const bh3 = fh * 0.262;

    if (num === 2) {
      drawRealBamboo(ctx, cx, cy - fh * 0.235, bw * 1.15, bh2, C_GREEN);
      drawRealBamboo(ctx, cx, cy + fh * 0.235, bw * 1.15, bh2, C_GREEN);
    } else if (num === 3) {
      drawRealBamboo(ctx, cx, cy - fh * 0.235, bw * 1.12, bh2, C_GREEN);
      drawRealBamboo(ctx, cx - fw * 0.24, cy + fh * 0.235, bw * 1.12, bh2, C_GREEN);
      drawRealBamboo(ctx, cx + fw * 0.24, cy + fh * 0.235, bw * 1.12, bh2, C_GREEN);
    } else if (num === 4) {
      drawRealBamboo(ctx, cx - fw * 0.23, cy - fh * 0.235, bw * 1.06, bh2, C_GREEN);
      drawRealBamboo(ctx, cx + fw * 0.23, cy - fh * 0.235, bw * 1.06, bh2, C_GREEN);
      drawRealBamboo(ctx, cx - fw * 0.23, cy + fh * 0.235, bw * 1.06, bh2, C_GREEN);
      drawRealBamboo(ctx, cx + fw * 0.23, cy + fh * 0.235, bw * 1.06, bh2, C_GREEN);
    } else if (num === 5) {
      drawRealBamboo(ctx, cx - fw * 0.29, cy - fh * 0.235, bw, bh2 * 0.96, C_GREEN);
      drawRealBamboo(ctx, cx + fw * 0.29, cy - fh * 0.235, bw, bh2 * 0.96, C_GREEN);
      drawRealBamboo(ctx, cx, cy, bw * 1.04, bh2 * 0.96, C_RED);
      drawRealBamboo(ctx, cx - fw * 0.29, cy + fh * 0.235, bw, bh2 * 0.96, C_GREEN);
      drawRealBamboo(ctx, cx + fw * 0.29, cy + fh * 0.235, bw, bh2 * 0.96, C_GREEN);
    } else if (num === 6) {
      [-0.29, 0, 0.29].forEach((ox) => {
        drawRealBamboo(ctx, cx + fw * ox, cy - fh * 0.235, bw * 0.96, bh2 * 0.96, C_GREEN);
        drawRealBamboo(ctx, cx + fw * ox, cy + fh * 0.235, bw * 0.96, bh2 * 0.96, C_GREEN);
      });
    } else if (num === 7) {
      drawRealBamboo(ctx, cx, cy - fh * 0.325, bw * 1.02, bh3, C_RED);
      [-0.29, 0, 0.29].forEach((ox) => {
        drawRealBamboo(ctx, cx + fw * ox, cy + fh * 0.005, bw * 0.94, bh3, C_GREEN);
        drawRealBamboo(ctx, cx + fw * ox, cy + fh * 0.325, bw * 0.94, bh3, C_GREEN);
      });
    } else if (num === 8) {
      // 经典正宗八条：上 M 下 W 对称全翠绿造型（不重叠、极具辨识度）
      const topY = cy - fh * 0.23;
      const botY = cy + fh * 0.23;
      const bh8 = fh * 0.355;
      const bh8Slant = fh * 0.365;
      // 上排 M (| \ / |)
      drawRealBamboo(ctx, cx - fw * 0.33, topY, bw * 0.9, bh8, C_GREEN, 0);
      drawRealBamboo(ctx, cx - fw * 0.12, topY, bw * 0.86, bh8Slant, C_GREEN, 0.39);
      drawRealBamboo(ctx, cx + fw * 0.12, topY, bw * 0.86, bh8Slant, C_GREEN, -0.39);
      drawRealBamboo(ctx, cx + fw * 0.33, topY, bw * 0.9, bh8, C_GREEN, 0);
      // 下排 W (| / \ |)
      drawRealBamboo(ctx, cx - fw * 0.33, botY, bw * 0.9, bh8, C_GREEN, 0);
      drawRealBamboo(ctx, cx - fw * 0.12, botY, bw * 0.86, bh8Slant, C_GREEN, -0.39);
      drawRealBamboo(ctx, cx + fw * 0.12, botY, bw * 0.86, bh8Slant, C_GREEN, 0.39);
      drawRealBamboo(ctx, cx + fw * 0.33, botY, bw * 0.9, bh8, C_GREEN, 0);
    } else if (num === 9) {
      // 经典九条：中列朱红、两侧翠绿
      const cols = [[-0.3, C_GREEN], [0, C_RED], [0.3, C_GREEN]];
      [-0.32, 0, 0.32].forEach((oy) => {
        cols.forEach(([ox, col]) => {
          drawRealBamboo(ctx, cx + fw * ox, cy + fh * oy, bw * 0.92, bh3, col);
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
      showWildBadge = true,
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
    const fw = w - 4;
    // 筒、条的图案下移，给左上数字留出独立空间。
    const hasIndex = tileId >= 0 && tileId <= 26 && !isDingque && w >= 26;
    const inset = hasIndex && tileId >= 9 ? Math.max(10, w * 0.21) : 0;
    const patternY = cy + inset / 2;
    const fh = faceH - 4 - inset;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 左上角大号高清数字角标（适老化加粗+白底描边，6/7/8/9 一眼分辨！）
    if (hasIndex) {
      const idxNum = (tileId % 9) + 1;
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `900 ${Math.max(11, Math.round(w * 0.27))}px sans-serif`;
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = 'rgba(255, 254, 250, 0.92)';
      ctx.strokeText(String(idxNum), x + 3, ty + 1.5);
      ctx.fillStyle = tileId <= 8 ? '#b91c1c' : tileId <= 17 ? '#1d4ed8' : '#15803d';
      ctx.fillText(String(idxNum), x + 3, ty + 1.5);
      ctx.restore();
    }

    if (tileId >= 0 && tileId <= 8) {
      // 万子：深墨数字 + 朱红「萬」
      const labels = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
      ctx.fillStyle = C_INK;
      ctx.font = `900 ${Math.round(w * 0.51)}px "Songti SC", "STSong", "PingFang SC", serif`;
      ctx.fillText(labels[tileId], cx, cy - faceH * 0.185);

      ctx.fillStyle = C_RED;
      ctx.font = `900 ${Math.round(w * 0.48)}px "Songti SC", "STSong", "PingFang SC", serif`;
      ctx.fillText('萬', cx, cy + faceH * 0.23);
    } else if (tileId >= 9 && tileId <= 17) {
      // 筒子：正宗同心圆彩饼
      const num = tileId - 8;
      if (num === 1) {
        drawOneTong(ctx, cx, patternY, Math.min(fw, fh) * 0.42);
      } else {
        const pts = TONG_PATTERNS[num];
        const spanX = fw * 0.41;
        const spanY = fh * 0.44;
        const dotR = num >= 8
          ? Math.min(fw * 0.135, fh * 0.088)
          : num === 7
            ? Math.min(fw * 0.138, fh * 0.095)
            : num === 6
              ? Math.min(fw * 0.155, fh * 0.104)
              : num >= 4
                ? Math.min(fw, fh) * 0.18
                : Math.min(fw, fh) * 0.21;
        pts.forEach(([px, py, col]) => {
          drawMahjongCircle(ctx, cx + px * spanX, patternY + py * spanY, dotR, col);
        });
      }
    } else if (tileId >= 18 && tileId <= 26) {
      // 条子：正宗竹节与幺鸡
      const num = tileId - 17;
      drawTiaoPattern(ctx, num, cx, patternY, fw, fh);
    } else if (tileId >= 27 && tileId <= 33) {
      const honors = ['東', '南', '西', '北', '中', '發', '白'];
      const ch = honors[tileId - 27];
      if (ch === '白') {
        // 正宗双线蓝框白板
        const bx = x + w * 0.17;
        const by = ty + faceH * 0.14;
        const bw = w * 0.66;
        const bh = faceH * 0.72;
        fillRR(ctx, bx, by, bw, bh, 3.5, '#f8fafc', C_BLUE, Math.max(1.8, w * 0.052));
        fillRR(ctx, bx + 3, by + 3, bw - 6, bh - 6, 2, null, '#60a5fa', 1.1);
      } else {
        ctx.fillStyle = ch === '中' ? C_RED : ch === '發' ? C_GREEN : C_INK;
        ctx.font = `900 ${Math.round(w * 0.72)}px "Songti SC", "STSong", "PingFang SC", serif`;
        ctx.fillText(ch, cx, cy + 1);
      }
    }

    // 右上角外贴边角标（混牌 / 宝牌 / 鸡牌），微移至右上边角不遮挡牌面数字与花纹
    if (isWild && showWildBadge && wildBadge) {
      const bs = small ? 12 : 15;
      const bx = x + w - bs + 2;
      const by = ty - 3;
      fillRR(ctx, bx, by, bs, bs, 4, '#ea580c', '#fffbeb', 1);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${small ? 8 : 10}px sans-serif`;
      ctx.fillText(wildBadge, bx + bs / 2, by + bs / 2 + 0.5);
    } else if (jiQiangBadge) {
      const bs = small ? 12 : 15;
      const bx = x + w - bs + 2;
      const by = ty - 3;
      fillRR(ctx, bx, by, bs, bs, 4, '#e11d48', '#ffffff', 0.9);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${small ? 8 : 9.5}px sans-serif`;
      ctx.fillText('鸡', bx + bs / 2, by + bs / 2 + 0.5);
    }

    // 左上角 定缺提示标签
    if (isDingque) {
      const bs = small ? 12 : 15;
      const bx = x - 2;
      const by = ty - 3;
      fillRR(ctx, bx, by, bs, bs, 4, '#e11d48', '#ffffff', 0.9);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${small ? 8 : 9.5}px sans-serif`;
      ctx.fillText('缺', bx + bs / 2, by + bs / 2 + 0.5);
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

  function drawSeatAvatar(ctx, seat, x, y, isTurn, avatarImg = null) {
    ctx.save();
    if (isTurn) {
      ctx.shadowColor = '#fde047';
      ctx.shadowBlur = 18;
    }
    const cardW = 78;
    const cardH = 48;
    const bg = ctx.createLinearGradient(x - cardW / 2, y - cardH / 2, x - cardW / 2, y + cardH / 2);
    bg.addColorStop(0, isTurn ? 'rgba(42, 34, 18, 0.96)' : 'rgba(24, 34, 54, 0.92)');
    bg.addColorStop(1, 'rgba(11, 17, 30, 0.96)');
    fillRR(ctx, x - cardW / 2, y - cardH / 2, cardW, cardH, 14, bg, isTurn ? '#fde047' : 'rgba(245, 196, 81, 0.36)', isTurn ? 2.2 : 1.3);
    ctx.shadowBlur = 0;

    // 顶部柔和微光
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - 28, y - cardH / 2 + 1.5);
    ctx.lineTo(x + 28, y - cardH / 2 + 1.5);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (avatarImg && avatarImg._loaded && avatarImg.width > 0) {
      const avX = x - 20;
      const avY = y - 6;
      const avR = 12;
      ctx.save();
      ctx.beginPath();
      ctx.arc(avX, avY, avR, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(avatarImg, avX - avR, avY - avR, avR * 2, avR * 2);
      ctx.restore();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.78)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(avX, avY, avR, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.font = '18px sans-serif';
      ctx.fillText(seat.avatar, x - 19, y - 6);
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 12.5px sans-serif';
    const shortSeatName = String(seat.name || '').slice(0, 4);
    ctx.fillText(shortSeatName, x + 13, y - 7);

    ctx.fillStyle = seat.won ? '#4ade80' : '#fde047';
    ctx.font = '800 11.5px sans-serif';
    ctx.fillText(seat.won ? '✨已胡' : `🏅${seat.beans}`, x + 2, y + 13);

    // 鎏金朱红庄家印
    if (seat.isDealer) {
      drawGlossyBtn(ctx, x - cardW / 2 - 5, y - cardH / 2 - 6, 20, 20, 6, {
        top: '#ef4444',
        bottom: '#b91c1c',
        lip: '#7f1d1d',
        stroke: '#fde047',
        lw: 1.2,
        shadow: false
      });
      ctx.fillStyle = '#fef08a';
      ctx.font = '900 11.5px sans-serif';
      ctx.fillText('庄', x - cardW / 2 + 5, y - cardH / 2 + 4.5);
    }

    if (seat.bubble && seat.bubbleTimer > 0) {
      ctx.font = '800 13px sans-serif';
      const bw = Math.max(92, Math.min(270, ctx.measureText(seat.bubble).width + 26));
      const bx = Math.max(12, Math.min(960 - bw - 12, x - bw / 2));
      const by = y < 80 ? y + 30 : y - 58;
      fillRR(ctx, bx, by, bw, 30, 13, '#fffdf5', '#f59e0b', 1.8);
      ctx.fillStyle = '#78350f';
      ctx.fillText(seat.bubble, bx + bw / 2, by + 15.5);
    }

    ctx.restore();
  }

  /**
   * 全自动麻将机中控轮盘（金属嵌边 + LED高亮出牌方 + 内嵌超大倒计时零重叠 + 清晰余牌数）
   */
  function drawCentralCompass(ctx, cx, cy, activeRelDir, wallCount, roundLabel = '', countdownSec = -1) {
    const bw = 104;
    const bh = 72;
    const x = cx - bw / 2;
    const y = cy - bh / 2;
    const showTimer = typeof countdownSec === 'number' && countdownSec >= 0;
    const urgent = showTimer && countdownSec <= 5;
    const warn = showTimer && countdownSec <= 8 && !urgent;

    ctx.save();
    fillRR(ctx, x - 2, y - 2, bw + 4, bh + 4, 15, 'rgba(0, 0, 0, 0.38)');
    const panelG = ctx.createLinearGradient(x, y, x, y + bh);
    if (urgent) {
      panelG.addColorStop(0, '#9f1239');
      panelG.addColorStop(1, '#4c0519');
    } else if (warn) {
      panelG.addColorStop(0, '#78350f');
      panelG.addColorStop(1, '#451a03');
    } else {
      panelG.addColorStop(0, '#1e293b');
      panelG.addColorStop(1, '#090f1c');
    }
    const borderCol = urgent ? '#fda4af' : warn ? '#fde047' : 'rgba(245, 196, 81, 0.52)';
    fillRR(ctx, x, y, bw, bh, 14, panelG, borderCol, urgent ? 2.2 : 1.7);
    fillRR(ctx, x + 6, y + 6, bw - 12, bh - 12, 9, 'rgba(7, 12, 22, 0.82)', 'rgba(255,255,255,0.08)', 1);

    const drawEdge = (dir, rx, ry, rw, rh) => {
      const active = activeRelDir === dir;
      if (active) {
        ctx.shadowColor = urgent ? '#fb7185' : '#fde047';
        ctx.shadowBlur = 12;
      }
      fillRR(ctx, rx, ry, rw, rh, 3, active ? (urgent ? '#fb7185' : '#fbbf24') : 'rgba(148, 163, 184, 0.24)');
      ctx.shadowBlur = 0;
    };
    drawEdge(2, cx - 22, y + 2.5, 44, 5);
    drawEdge(0, cx - 22, y + bh - 7.5, 44, 5);
    drawEdge(3, x + 2.5, cy - 16, 5, 32);
    drawEdge(1, x + bw - 7.5, cy - 16, 5, 32);

    const arrows = ['▼', '▶', '▲', '◀'];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (showTimer) {
      ctx.fillStyle = urgent ? '#fecdd3' : warn ? '#fef08a' : '#7dd3fc';
      ctx.font = '900 18px sans-serif';
      ctx.fillText(urgent ? `⏰ ${countdownSec}s` : `⏱ ${countdownSec}s`, cx, cy - 8);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '800 12px sans-serif';
      ctx.fillText(`余${wallCount}张`, cx, cy + 16);
    } else {
      ctx.fillStyle = '#fde047';
      ctx.font = '900 13.5px sans-serif';
      ctx.fillText(arrows[activeRelDir] || '●', cx, cy - 14);

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 14.5px sans-serif';
      ctx.fillText(`余${wallCount}张`, cx, cy + 5);

      if (roundLabel) {
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '700 11px sans-serif';
        ctx.fillText(roundLabel, cx, cy + 23);
      }
    }

    ctx.restore();
  }

  const exported = {
    TABLE_SKINS,
    TILE_BACK_SKINS,
    WIN_FX_STYLES,
    fillRR,
    wrapText,
    drawGlossyBtn,
    drawGlassCard,
    drawPanelFrame,
    drawTableBg,
    drawTile,
    drawTileBack,
    drawSeatAvatar,
    drawCentralCompass
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  else root.MJRender = exported;
})(typeof globalThis !== 'undefined' ? globalThis : this);

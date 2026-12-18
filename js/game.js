/**
 * 《雀神小馆：好运碰碰胡》主引擎
 * 支持沈阳 / 辽阳 / 四川三大玩法，听牌番数实时计算、杠牌、定缺、血战到底与智能托管
 */
(function (root) {
  const SAVE_KEY = 'lucky_tile_wx_save_v2';

  const AI_PROFILES = [
    { name: '露露', avatar: '🐰' },
    { name: '小柴', avatar: '🐶' },
    { name: '橘猫', avatar: '🐱' }
  ];

  function runGame(deps) {
    const { platform, audio, mj, render } = deps;
    const ctx = platform.canvas.getContext('2d');
    const W = platform.logicalW;
    const H = platform.logicalH;

    let save = platform.getStorage(SAVE_KEY) || {
      beans: 360,
      stars: 5,
      wins: 0,
      skin: 'sakura',
      ruleset: 'shenyang'
    };
    if (!mj.RULESETS[save.ruleset]) save.ruleset = 'shenyang';

    let screen = 'menu'; // 'menu' | 'playing' | 'round_end'
    let mode = 'duo'; // 'duo' | 'quad'
    let showRulesModal = false;
    let rulesTab = save.ruleset;
    let round = null;
    let buttons = [];
    const particles = [];
    const floatTexts = [];

    function persist() {
      platform.setStorage(SAVE_KEY, save);
    }

    function spawnBurst(x, y, color, count = 16) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 50 + Math.random() * 140;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 25,
          r: 2.2 + Math.random() * 2.5,
          color,
          life: 0.5 + Math.random() * 0.35,
          maxLife: 0.85
        });
      }
    }

    function setBubble(seat, text) {
      seat.bubble = text;
      seat.bubbleTimer = 2.4;
    }

    // ==================== 开局发牌 ====================
    function startRound(selectedMode) {
      mode = selectedMode;
      const cfg = mj.RULESETS[save.ruleset];
      const deck = mj.createDeck(save.ruleset);
      const wildId = cfg.hasWild ? Math.floor(Math.random() * 34) : -1;

      const seatCount = mode === 'duo' ? 2 : 4;
      const seats = [
        { idx: 0, name: '你', avatar: '🦊', isHuman: true, beans: save.beans, hand: [], melds: [], discards: [], dingque: null, won: false, bubble: '', bubbleTimer: 0 }
      ];
      if (mode === 'duo') {
        seats.push({ idx: 1, ...AI_PROFILES[0], isHuman: false, beans: 320, hand: [], melds: [], discards: [], dingque: null, won: false, bubble: '', bubbleTimer: 0 });
      } else {
        seats.push({ idx: 1, ...AI_PROFILES[1], isHuman: false, beans: 280, hand: [], melds: [], discards: [], dingque: null, won: false, bubble: '', bubbleTimer: 0 });
        seats.push({ idx: 2, ...AI_PROFILES[0], isHuman: false, beans: 320, hand: [], melds: [], discards: [], dingque: null, won: false, bubble: '', bubbleTimer: 0 });
        seats.push({ idx: 3, ...AI_PROFILES[2], isHuman: false, beans: 300, hand: [], melds: [], discards: [], dingque: null, won: false, bubble: '', bubbleTimer: 0 });
      }

      for (let s = 0; s < seatCount; s++) {
        for (let k = 0; k < 13; k++) {
          seats[s].hand.push(deck.pop());
        }
        if (cfg.needDingque && !seats[s].isHuman) {
          seats[s].dingque = mj.pickRecommendedDingque(seats[s].hand);
        }
        seats[s].hand = mj.sortHand(seats[s].hand, wildId, seats[s].dingque);
      }

      round = {
        ruleset: save.ruleset,
        wildId,
        wall: deck,
        seats,
        turn: 0,
        phase: cfg.needDingque ? 'dingque' : 'player_discard',
        aiTimer: 0,
        autoPlay: false,
        autoTimer: 0.45,
        selectedTileIdx: -1,
        lastDiscard: null,
        claimOptions: { canHu: false, canKong: false, canPong: false },
        luckSwapUsed: false,
        winners: [],
        bannerText: cfg.hasWild
          ? `✨ ${cfg.name} · 本局${save.ruleset === 'liaoyang' ? '宝牌' : '福牌'}：${mj.getTileName(wildId)}`
          : `🌶️ ${cfg.name} · 请先选择本局定缺花色`,
        bannerTimer: 3.2,
        winResult: null
      };

      screen = 'playing';
      if (!cfg.needDingque) {
        drawForSeat(0);
      }
    }

    function confirmHumanDingque(suit) {
      if (!round || round.phase !== 'dingque') return;
      const me = round.seats[0];
      me.dingque = suit;
      me.hand = mj.sortHand(me.hand, -1, suit);
      audio.pong();
      const suitName = suit === 'wan' ? '万' : suit === 'tong' ? '筒' : '条';
      round.bannerText = `🌶️ 定缺完成：本局缺【${suitName}】，请优先打出缺门牌！`;
      round.bannerTimer = 3.0;
      drawForSeat(0);
    }

    function nextActiveSeat(fromIdx) {
      const n = round.seats.length;
      for (let step = 1; step <= n; step++) {
        const idx = (fromIdx + step) % n;
        if (!round.seats[idx].won) return idx;
      }
      return -1;
    }

    function drawForSeat(seatIdx) {
      if (!round) return;
      if (round.wall.length === 0) {
        finishRoundDraw();
        return;
      }
      const seat = round.seats[seatIdx];
      const tile = round.wall.pop();
      seat.hand.push(tile);
      seat.hand = mj.sortHand(seat.hand, round.wildId, seat.dingque);

      if (seat.isHuman) {
        round.phase = 'player_discard';
        round.selectedTileIdx = -1;
        round.autoTimer = 0.45;
      } else {
        round.phase = 'ai_think';
        round.aiTimer = 0.55;
      }
    }

    function discardTile(seatIdx, tileIdx) {
      const seat = round.seats[seatIdx];
      const tileId = seat.hand[tileIdx];
      seat.hand.splice(tileIdx, 1);
      seat.hand = mj.sortHand(seat.hand, round.wildId, seat.dingque);
      seat.discards.push(tileId);
      round.lastDiscard = { tileId, fromSeat: seatIdx };
      round.selectedTileIdx = -1;
      audio.discard();

      // 检查人类玩家是否能胡/杠/碰
      const me = round.seats[0];
      if (!seat.isHuman && !me.won) {
        const canHu = Boolean(mj.canHu([...me.hand, tileId], round.wildId, me.dingque));
        const sameCount = me.hand.filter((id) => id === tileId).length;
        const canKong = tileId !== round.wildId && sameCount === 3 && (!me.dingque || mj.getSuit(tileId) !== me.dingque);
        const canPong = tileId !== round.wildId && sameCount >= 2 && (!me.dingque || mj.getSuit(tileId) !== me.dingque);
        if (canHu || canKong || canPong) {
          round.claimOptions = { canHu, canKong, canPong };
          round.phase = 'claim_prompt';
          round.autoTimer = 0.4;
          return;
        }
      }

      const nxt = nextActiveSeat(seatIdx);
      if (nxt === -1) {
        finishRoundDraw();
        return;
      }
      round.turn = nxt;
      drawForSeat(nxt);
    }

    function recordWinnerAndCheckEnd(seat, hand, melds, isSelfDraw, tingCount) {
      const win = mj.analyzeWin(hand, melds, round.wildId, isSelfDraw, round.ruleset, tingCount, seat.dingque);
      if (!win) return;

      audio.hu();
      platform.vibrateLight();
      seat.won = true;
      seat.beans += win.coins;
      if (seat.isHuman) {
        save.beans += win.coins;
        save.stars += 1;
        save.wins += 1;
        persist();
      }
      spawnBurst(W / 2, H / 2, '#fde047', 28);
      round.winners.push({
        seat,
        hand: mj.sortHand(hand, round.wildId, seat.dingque),
        melds: [...melds],
        ...win
      });

      const cfg = mj.RULESETS[round.ruleset];
      const activeLeft = round.seats.filter((s) => !s.won).length;
      if (!cfg.bloodBattle || activeLeft <= 1) {
        round.winResult = round.winners[0];
        screen = 'round_end';
      } else {
        setBubble(seat, `🎉 胡啦 ${win.fan}番!`);
        round.bannerText = `🎉 ${seat.name} 胡牌 (${win.fan}番 ${win.tags[0]})，余家血战继续！`;
        round.bannerTimer = 3.0;
        const nxt = nextActiveSeat(seat.idx);
        round.turn = nxt;
        drawForSeat(nxt);
      }
    }

    function executeHumanHu(isSelfDraw) {
      const me = round.seats[0];
      const fullHand = isSelfDraw ? me.hand : [...me.hand, round.lastDiscard.tileId];
      if (!isSelfDraw) round.seats[round.lastDiscard.fromSeat].discards.pop();
      const baseHand = isSelfDraw ? me.hand.slice(0, -1) : me.hand;
      const tings = mj.getTingDetails(baseHand, me.melds, round.wildId, round.ruleset, me.dingque);
      recordWinnerAndCheckEnd(me, fullHand, me.melds, isSelfDraw, tings.length || 2);
    }

    function executeHumanPongOrKong(isKong) {
      const me = round.seats[0];
      const { tileId, fromSeat } = round.lastDiscard;
      round.seats[fromSeat].discards.pop();
      const need = isKong ? 3 : 2;
      let removed = 0;
      me.hand = me.hand.filter((id) => {
        if (id === tileId && removed < need) {
          removed += 1;
          return false;
        }
        return true;
      });
      me.melds.push({ tile: tileId, count: isKong ? 4 : 3, concealed: false });
      audio.pong();
      setBubble(me, isKong ? '⚡ 刮风下雨杠!' : '✨ 碰！');

      if (isKong) {
        save.beans += 30;
        me.beans = save.beans;
        persist();
        round.turn = 0;
        drawForSeat(0);
      } else {
        round.turn = 0;
        round.phase = 'player_discard';
        round.selectedTileIdx = -1;
      }
    }

    function getConcealedKongTile(hand, wildId) {
      const counts = {};
      for (const id of hand) {
        if (id === wildId) continue;
        counts[id] = (counts[id] || 0) + 1;
        if (counts[id] === 4) return id;
      }
      return -1;
    }

    function executeConcealedKong(tileId) {
      const me = round.seats[0];
      me.hand = me.hand.filter((id) => id !== tileId);
      me.melds.push({ tile: tileId, count: 4, concealed: true });
      save.beans += 40;
      me.beans = save.beans;
      persist();
      audio.pong();
      setBubble(me, '⚡ 暗杠 +40豆!');
      drawForSeat(0);
    }

    function finishRoundDraw() {
      if (round.winners.length > 0) {
        round.winResult = round.winners[0];
      } else {
        save.beans += 25;
        persist();
        round.winResult = { isDraw: true, coins: 25 };
      }
      screen = 'round_end';
    }

    // ==================== 主更新循环（含 AI 与 托管） ====================
    function update(dt) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 180 * dt;
        p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
      for (let i = floatTexts.length - 1; i >= 0; i--) {
        floatTexts[i].y -= 26 * dt;
        floatTexts[i].life -= dt;
        if (floatTexts[i].life <= 0) floatTexts.splice(i, 1);
      }

      if (screen !== 'playing' || !round) return;

      if (round.bannerTimer > 0) round.bannerTimer = Math.max(0, round.bannerTimer - dt);
      for (const s of round.seats) {
        if (s.bubbleTimer > 0) s.bubbleTimer = Math.max(0, s.bubbleTimer - dt);
      }

      // 托管自动操作
      if (round.autoPlay && !round.seats[0].won) {
        if (round.phase === 'dingque') {
          confirmHumanDingque(mj.pickRecommendedDingque(round.seats[0].hand));
          return;
        }
        if (round.phase === 'player_discard' || round.phase === 'claim_prompt') {
          round.autoTimer -= dt;
          if (round.autoTimer <= 0) {
            const me = round.seats[0];
            if (round.phase === 'player_discard') {
              if (mj.canHu(me.hand, round.wildId, me.dingque)) {
                executeHumanHu(true);
                return;
              }
              const kongTile = getConcealedKongTile(me.hand, round.wildId);
              if (kongTile >= 0) {
                executeConcealedKong(kongTile);
                return;
              }
              const dId = mj.chooseAIDiscard(me.hand, me.melds, round.wildId, round.ruleset, me.dingque);
              const idx = me.hand.indexOf(dId);
              discardTile(0, idx >= 0 ? idx : 0);
              return;
            } else if (round.phase === 'claim_prompt') {
              if (round.claimOptions.canHu) executeHumanHu(false);
              else if (round.claimOptions.canKong) executeHumanPongOrKong(true);
              else if (round.claimOptions.canPong) executeHumanPongOrKong(false);
              else {
                const nxt = nextActiveSeat(round.lastDiscard.fromSeat);
                round.turn = nxt;
                drawForSeat(nxt);
              }
              return;
            }
          }
        }
      }

      // AI 回合
      if (round.phase === 'ai_think') {
        round.aiTimer -= dt;
        if (round.aiTimer <= 0) {
          const ai = round.seats[round.turn];
          if (mj.canHu(ai.hand, round.wildId, ai.dingque)) {
            recordWinnerAndCheckEnd(ai, ai.hand, ai.melds, true, 2);
            return;
          }
          const dId = mj.chooseAIDiscard(ai.hand, ai.melds, round.wildId, round.ruleset, ai.dingque);
          const idx = ai.hand.indexOf(dId);
          discardTile(ai.idx, idx >= 0 ? idx : 0);
        }
      }
    }

    // ==================== 渲染 ====================
    function renderAll() {
      buttons = [];
      const skin = render.drawTableBg(ctx, W, H, save.skin);

      if (screen === 'menu') {
        drawMenu(skin);
      } else {
        drawGameTable(skin);
        if (round && round.phase === 'dingque') drawDingqueOverlay();
        if (screen === 'round_end') drawRoundEndModal(skin);
      }

      if (showRulesModal) drawRulesModal();

      for (const p of particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    function drawMenu(skin) {
      render.fillRR(ctx, 20, 14, W - 40, 44, 16, 'rgba(15, 23, 42, 0.76)', 'rgba(255,255,255,0.18)', 1.2);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde68a';
      ctx.font = '700 15px sans-serif';
      ctx.fillText('🀄 雀神小馆 · 可爱地方麻将', 38, 36);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#fcd34d';
      ctx.font = '700 13px sans-serif';
      ctx.fillText(`🪙 欢乐豆 ${save.beans}   ⭐ 好运星 ${save.stars}   🏆 胜场 ${save.wins}`, W - 134, 36);

      // 规则说明按钮
      render.fillRR(ctx, W - 118, 21, 88, 28, 12, '#38bdf8', '#bae6fd', 1);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('📖 规则说明', W - 74, 35.5);
      buttons.push({ x: W - 118, y: 21, w: 88, h: 28, onTap: () => { showRulesModal = true; rulesTab = save.ruleset; } });

      // 展示可爱的 万/筒/条/字 4张牌
      [0, 13, 18, 31].forEach((tid, idx) => {
        render.drawTile(ctx, tid, W / 2 - 110 + idx * 56, 74, 46, 62, {
          isWild: idx === 3,
          lipColor: skin.tileLip
        });
      });

      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 24px sans-serif';
      ctx.fillText('选择地方玩法 · 轻松搓一局', W / 2, 160);

      // 3大地方玩法选择卡片
      const ruleKeys = ['shenyang', 'liaoyang', 'sichuan'];
      const rCardW = 286;
      const rGap = 16;
      const rStartX = (W - (rCardW * 3 + rGap * 2)) / 2;

      ruleKeys.forEach((rk, i) => {
        const cfg = mj.RULESETS[rk];
        const cx = rStartX + i * (rCardW + rGap);
        const cy = 186;
        const selected = save.ruleset === rk;
        render.fillRR(
          ctx,
          cx,
          cy,
          rCardW,
          104,
          16,
          selected ? 'rgba(30, 41, 59, 0.92)' : 'rgba(15, 23, 42, 0.7)',
          selected ? '#fde047' : 'rgba(255,255,255,0.2)',
          selected ? 2.4 : 1.2
        );
        ctx.textAlign = 'left';
        ctx.fillStyle = selected ? '#fde047' : '#f8fafc';
        ctx.font = '800 16px sans-serif';
        ctx.fillText(`${selected ? '✅ ' : ''}${cfg.name}`, cx + 14, cy + 24);

        ctx.fillStyle = '#7dd3fc';
        ctx.font = '700 11px sans-serif';
        ctx.fillText(cfg.tag, cx + 14, cy + 44);

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '500 11px sans-serif';
        // 简单换行展示简介
        const line1 = cfg.desc.slice(0, 24);
        const line2 = cfg.desc.slice(24, 48);
        ctx.fillText(line1, cx + 14, cy + 68);
        ctx.fillText(line2, cx + 14, cy + 86);

        buttons.push({
          x: cx,
          y: cy,
          w: rCardW,
          h: 104,
          onTap: () => {
            save.ruleset = rk;
            audio.tileTap();
            persist();
          }
        });
      });

      // 2个开局模式按钮
      const modes = [
        { id: 'duo', label: '💞 甜心双人局 (1v1 极速)', col: '#ec4899', x: W / 2 - 240 },
        { id: 'quad', label: '🏠 四人欢聚桌 (碰杠胡血战)', col: '#f59e0b', x: W / 2 + 20 }
      ];
      modes.forEach((m) => {
        render.fillRR(ctx, m.x, 314, 220, 52, 20, m.col, '#ffffff', 1.6);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 14.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(m.label, m.x + 110, 340.5);
        buttons.push({
          x: m.x,
          y: 314,
          w: 220,
          h: 52,
          onTap: () => {
            audio.pong();
            startRound(m.id);
          }
        });
      });

      // 桌面皮肤切换
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🏡 包厢主题：', W / 2 - 205, 422);

      render.TABLE_SKINS.forEach((sk, idx) => {
        const bx = W / 2 - 130 + idx * 126;
        const active = save.skin === sk.id;
        render.fillRR(ctx, bx, 405, 116, 34, 12, active ? '#fde047' : 'rgba(15, 23, 42, 0.72)', active ? '#ffffff' : 'rgba(255,255,255,0.2)', 1.4);
        ctx.fillStyle = active ? '#0f172a' : '#f8fafc';
        ctx.font = '700 12px sans-serif';
        ctx.fillText(sk.name, bx + 58, 422.5);
        buttons.push({
          x: bx,
          y: 405,
          w: 116,
          h: 34,
          onTap: () => { save.skin = sk.id; audio.tileTap(); persist(); }
        });
      });
    }

    function drawGameTable(skin) {
      const me = round.seats[0];
      const cfg = mj.RULESETS[round.ruleset];

      // 左上状态栏（玩法 + 余牌 + 福/宝牌）
      render.fillRR(ctx, 14, 12, 232, 38, 12, 'rgba(15, 23, 42, 0.76)', 'rgba(255,255,255,0.16)', 1);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 11.5px sans-serif';
      const wildLabel = cfg.hasWild ? (round.ruleset === 'liaoyang' ? '宝:' : '福:') : '四川血战';
      ctx.fillText(`${cfg.name.slice(0, 2)} · 余${round.wall.length} · ${wildLabel}`, 24, 31);
      if (cfg.hasWild && round.wildId >= 0) {
        render.drawTile(ctx, round.wildId, 204, 15, 24, 32, { isWild: true, small: true, lipColor: skin.tileLip });
      }

      // 右上操作栏（托管 + 规则 + 换局 + 大厅）
      const topBtns = [
        {
          label: round.autoPlay ? '🤖托管中' : '🤖托管',
          w: 68,
          bg: round.autoPlay ? '#10b981' : 'rgba(15, 23, 42, 0.78)',
          onTap: () => {
            round.autoPlay = !round.autoPlay;
            round.autoTimer = 0.25;
            audio.tileTap();
          }
        },
        { label: '📖规则', w: 58, bg: 'rgba(15, 23, 42, 0.78)', onTap: () => { showRulesModal = true; rulesTab = round.ruleset; } },
        { label: '↺重开', w: 56, bg: 'rgba(15, 23, 42, 0.78)', onTap: () => startRound(mode) },
        { label: '☰大厅', w: 56, bg: 'rgba(15, 23, 42, 0.78)', onTap: () => { screen = 'menu'; } }
      ];
      let rx = W - 14;
      for (let i = topBtns.length - 1; i >= 0; i--) {
        const b = topBtns[i];
        rx -= b.w;
        render.fillRR(ctx, rx, 14, b.w, 32, 10, b.bg, 'rgba(255,255,255,0.22)', 1);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 11.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(b.label, rx + b.w / 2, 30.5);
        buttons.push({ x: rx, y: 14, w: b.w, h: 32, onTap: b.onTap });
        rx -= 6;
      }

      // 座位头像与手牌背面
      if (mode === 'duo') {
        const topSeat = round.seats[1];
        render.drawSeatAvatar(ctx, topSeat, 294, 36, round.turn === 1);
        for (let i = 0; i < topSeat.hand.length; i++) {
          render.drawTileBack(ctx, 344 + i * 22, 20, 20, 28, skin.tileBack);
        }
      } else {
        const topSeat = round.seats[2];
        render.drawSeatAvatar(ctx, topSeat, 294, 36, round.turn === 2);
        for (let i = 0; i < topSeat.hand.length; i++) {
          render.drawTileBack(ctx, 344 + i * 20, 20, 18, 26, skin.tileBack);
        }

        const rightSeat = round.seats[1];
        render.drawSeatAvatar(ctx, rightSeat, W - 52, 128, round.turn === 1);
        for (let i = 0; i < rightSeat.hand.length; i++) {
          render.drawTileBack(ctx, W - 62, 162 + i * 16, 26, 14, skin.tileBack);
        }

        const leftSeat = round.seats[3];
        render.drawSeatAvatar(ctx, leftSeat, 52, 128, round.turn === 3);
        for (let i = 0; i < leftSeat.hand.length; i++) {
          render.drawTileBack(ctx, 36, 162 + i * 16, 26, 14, skin.tileBack);
        }
      }

      // 中央弃牌池
      const allDiscards = [];
      round.seats.forEach((s) => {
        s.discards.forEach((tid, idx) => {
          allDiscards.push({ tid, isLatest: round.lastDiscard && round.lastDiscard.fromSeat === s.idx && idx === s.discards.length - 1 });
        });
      });

      const riverCols = 12;
      const riverW = riverCols * 32;
      const riverX = (W - riverW) / 2;
      const riverY = 120;
      render.fillRR(ctx, riverX - 14, riverY - 12, riverW + 28, 174, 16, 'rgba(0, 0, 0, 0.2)', 'rgba(255,255,255,0.08)', 1);
      allDiscards.slice(-36).forEach((item, idx) => {
        const r = Math.floor(idx / riverCols);
        const c = idx % riverCols;
        render.drawTile(ctx, item.tid, riverX + c * 32, riverY + r * 40, 29, 37, {
          isWild: item.tid === round.wildId,
          highlight: item.isLatest,
          small: true,
          lipColor: skin.tileLip
        });
      });

      if (round.bannerTimer > 0) {
        render.fillRR(ctx, W / 2 - 220, 72, 440, 28, 14, 'rgba(15, 23, 42, 0.86)', '#fde047', 1.4);
        ctx.fillStyle = '#fde68a';
        ctx.font = '700 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(round.bannerText, W / 2, 86.5);
      }

      // 自己头像与副露（碰/杠牌）
      render.drawSeatAvatar(ctx, me, 58, H - 56, round.turn === 0);
      let meldX = 104;
      me.melds.forEach((m) => {
        for (let k = 0; k < m.count; k++) {
          render.drawTile(ctx, m.tile, meldX + k * 24, H - 76, 23, 33, { small: true, lipColor: skin.tileLip });
        }
        meldX += m.count * 24 + 8;
      });

      // 自己手牌（预留右侧互动空间）
      const tileW = 40;
      const tileH = 58;
      const handStartX = Math.max(meldX + 6, Math.round((W - 110 - me.hand.length * (tileW + 3)) / 2));
      const handY = H - 78;

      me.hand.forEach((tid, idx) => {
        const tx = handStartX + idx * (tileW + 3);
        const isLastDrawn = round.phase === 'player_discard' && idx === me.hand.length - 1;
        const gapX = isLastDrawn ? 10 : 0;
        const selected = round.selectedTileIdx === idx;
        render.drawTile(ctx, tid, tx + gapX, handY, tileW, tileH, {
          isWild: tid === round.wildId,
          isDingque: Boolean(me.dingque && mj.getSuit(tid) === me.dingque),
          selected,
          lipColor: skin.tileLip
        });

        if (round.phase === 'player_discard' && !round.autoPlay) {
          buttons.push({
            x: tx + gapX,
            y: selected ? handY - 14 : handY,
            w: tileW,
            h: tileH + 12,
            onTap: () => {
              if (round.selectedTileIdx === idx) discardTile(0, idx);
              else { round.selectedTileIdx = idx; audio.tileTap(); }
            }
          });
        }
      });

      // 听牌 + 实时番数预览条
      let tingDetails = [];
      let tingLabel = '';
      if (round.phase === 'player_discard' && round.selectedTileIdx >= 0) {
        const preview = [...me.hand];
        preview.splice(round.selectedTileIdx, 1);
        tingDetails = mj.getTingDetails(preview, me.melds, round.wildId, round.ruleset, me.dingque);
        tingLabel = '打出可听：';
      } else if (me.hand.length % 3 === 1) {
        tingDetails = mj.getTingDetails(me.hand, me.melds, round.wildId, round.ruleset, me.dingque);
        tingLabel = '已听牌：';
      }

      if (tingDetails.length > 0) {
        const showList = tingDetails.slice(0, 5);
        const barW = 92 + showList.length * 64;
        const bx = W / 2 - barW / 2;
        const by = handY - 46;
        render.fillRR(ctx, bx, by, barW, 38, 14, 'rgba(15, 23, 42, 0.9)', '#38bdf8', 1.5);
        ctx.fillStyle = '#bae6fd';
        ctx.font = '700 11.5px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(tingLabel, bx + 12, by + 19.5);

        showList.forEach((td, i) => {
          const ix = bx + 78 + i * 64;
          render.drawTile(ctx, td.tileId, ix, by + 4, 22, 30, { small: true, lipColor: skin.tileLip });
          ctx.fillStyle = '#fde047';
          ctx.font = '800 10.5px sans-serif';
          ctx.fillText(`${td.fan}番`, ix + 25, by + 14);
          ctx.fillStyle = '#94a3b8';
          ctx.font = '500 9.5px sans-serif';
          ctx.fillText(`×${td.mult}`, ix + 25, by + 27);
        });
      }

      // 动作按钮区（自摸胡 / 暗杠 / 碰杠胡过）
      const actionY = handY - 88;
      if (round.phase === 'player_discard' && !round.autoPlay) {
        const canSelfHu = Boolean(mj.canHu(me.hand, round.wildId, me.dingque));
        const kongTile = getConcealedKongTile(me.hand, round.wildId);
        const actBtns = [];
        if (canSelfHu) actBtns.push({ label: '🎉 自摸胡牌!', col: '#f59e0b', onTap: () => executeHumanHu(true) });
        if (kongTile >= 0) actBtns.push({ label: `⚡ 暗杠 ${mj.getTileName(kongTile)}`, col: '#8b5cf6', onTap: () => executeConcealedKong(kongTile) });

        if (actBtns.length > 0) {
          let ax = W / 2 - (actBtns.length * 136 - 12) / 2;
          actBtns.forEach((ab) => {
            render.fillRR(ctx, ax, actionY, 124, 38, 18, ab.col, '#ffffff', 1.8);
            ctx.fillStyle = '#ffffff';
            ctx.font = '800 14px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(ab.label, ax + 62, actionY + 19.5);
            buttons.push({ x: ax, y: actionY, w: 124, h: 38, onTap: ab.onTap });
            ax += 136;
          });
        }
      } else if (round.phase === 'claim_prompt' && !round.autoPlay) {
        const opts = [];
        if (round.claimOptions.canHu) opts.push({ label: '🎉 胡牌!', col: '#f59e0b', onTap: () => executeHumanHu(false) });
        if (round.claimOptions.canKong) opts.push({ label: '⚡ 明杠', col: '#8b5cf6', onTap: () => executeHumanPongOrKong(true) });
        if (round.claimOptions.canPong) opts.push({ label: '✨ 碰', col: '#10b981', onTap: () => executeHumanPongOrKong(false) });
        opts.push({
          label: '过',
          col: '#475569',
          onTap: () => {
            const nxt = nextActiveSeat(round.lastDiscard.fromSeat);
            round.turn = nxt;
            drawForSeat(nxt);
          }
        });
        let ox = W / 2 - (opts.length * 98 - 10) / 2;
        opts.forEach((o) => {
          render.fillRR(ctx, ox, actionY, 88, 38, 16, o.col, '#ffffff', 1.6);
          ctx.fillStyle = '#ffffff';
          ctx.font = '800 13.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(o.label, ox + 44, actionY + 19.5);
          buttons.push({ x: ox, y: actionY, w: 88, h: 38, onTap: o.onTap });
          ox += 98;
        });
      }

      // 桌边社交互动表情按钮
      const emotes = [
        { icon: '🌹', msg: '🌹 送你玫瑰!', reply: '谢谢亲爱的~ ❤️' },
        { icon: '🧧', msg: '🧧 吸口欧气!', reply: '欧气分你一半!' },
        { icon: '🍅', msg: '🍅 接我一招!', reply: '哼，这把必胡!' },
        { icon: '❤️', msg: '❤️ 比心心~', reply: '爱你哟~ ✨' }
      ];
      emotes.forEach((em, idx) => {
        const ex = W - 184 + idx * 44;
        const ey = H - 36;
        render.fillRR(ctx, ex, ey, 36, 28, 10, 'rgba(15, 23, 42, 0.75)', 'rgba(255,255,255,0.22)', 1);
        ctx.font = '15px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(em.icon, ex + 18, ey + 15);
        buttons.push({
          x: ex,
          y: ey,
          w: 36,
          h: 28,
          onTap: () => {
            audio.emote();
            setBubble(me, em.msg);
            const partner = round.seats[mode === 'duo' ? 1 : 2];
            if (partner) setBubble(partner, em.reply);
            spawnBurst(W / 2, 70, '#f472b6', 10);
          }
        });
      });
    }

    function drawDingqueOverlay() {
      const me = round.seats[0];
      const rec = mj.pickRecommendedDingque(me.hand);
      render.fillRR(ctx, W / 2 - 220, 145, 440, 165, 20, 'rgba(15, 23, 42, 0.94)', '#f43f5e', 2);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fecdd3';
      ctx.font = '800 18px sans-serif';
      ctx.fillText('🌶️ 四川麻将 · 选择本局定缺花色', W / 2, 178);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 12.5px sans-serif';
      ctx.fillText('打完缺门花色才能胡牌（已自动标出最少的一门）', W / 2, 204);

      const suits = [
        { key: 'wan', label: '缺 万', col: '#f43f5e' },
        { key: 'tong', label: '缺 筒', col: '#3b82f6' },
        { key: 'tiao', label: '缺 条', col: '#10b981' }
      ];
      suits.forEach((s, i) => {
        const bx = W / 2 - 175 + i * 122;
        const isRec = s.key === rec;
        render.fillRR(ctx, bx, 230, 106, 56, 14, s.col, isRec ? '#fde047' : '#ffffff', isRec ? 2.5 : 1.2);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 16px sans-serif';
        ctx.fillText(s.label, bx + 53, 253);
        if (isRec) {
          ctx.fillStyle = '#fef08a';
          ctx.font = '700 10.5px sans-serif';
          ctx.fillText('★ 智能推荐', bx + 53, 273);
        }
        buttons.push({ x: bx, y: 230, w: 106, h: 56, onTap: () => confirmHumanDingque(s.key) });
      });
    }

    function drawRulesModal() {
      ctx.fillStyle = 'rgba(5, 10, 20, 0.78)';
      ctx.fillRect(0, 0, W, H);

      const mw = 620;
      const mh = 360;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.fillRR(ctx, mx, my, mw, mh, 22, 'rgba(15, 23, 42, 0.98)', '#38bdf8', 2);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 18px sans-serif';
      ctx.fillText('📖 麻将玩法与算番规则说明', mx + 24, my + 32);

      // 关闭按钮
      render.fillRR(ctx, mx + mw - 76, my + 18, 54, 28, 10, '#475569');
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('关闭', mx + mw - 49, my + 32.5);
      buttons.push({ x: mx + mw - 76, y: my + 18, w: 54, h: 28, onTap: () => { showRulesModal = false; } });

      // 3个玩法页签
      ['shenyang', 'liaoyang', 'sichuan'].forEach((rk, i) => {
        const tx = mx + 24 + i * 124;
        const active = rulesTab === rk;
        render.fillRR(ctx, tx, my + 56, 114, 32, 12, active ? '#38bdf8' : '#1e293b');
        ctx.fillStyle = active ? '#0f172a' : '#e2e8f0';
        ctx.font = '700 12.5px sans-serif';
        ctx.fillText(mj.RULESETS[rk].name, tx + 57, my + 72.5);
        buttons.push({ x: tx, y: my + 56, w: 114, h: 32, onTap: () => { rulesTab = rk; } });
      });

      const cfg = mj.RULESETS[rulesTab];
      ctx.textAlign = 'left';
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '700 13px sans-serif';
      ctx.fillText(`【${cfg.tag}】`, mx + 24, my + 114);

      cfg.rulesDetail.forEach((line, idx) => {
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '500 12.5px sans-serif';
        ctx.fillText(line, mx + 24, my + 144 + idx * 32);
      });

      ctx.fillStyle = '#fcd34d';
      ctx.font = '600 12px sans-serif';
      ctx.fillText('💡 小贴士：点击手牌即可实时预览【听牌 + 番数】；开启右上角【🤖托管】可由 AI 自动代打！', mx + 24, my + mh - 26);
    }

    function drawRoundEndModal(skin) {
      ctx.fillStyle = 'rgba(5, 10, 20, 0.75)';
      ctx.fillRect(0, 0, W, H);

      const res = round.winResult;
      const mw = 560;
      const mh = 326;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.fillRR(ctx, mx, my, mw, mh, 22, 'rgba(15, 23, 42, 0.96)', '#fde047', 2);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (res.isDraw) {
        ctx.fillStyle = '#fde68a';
        ctx.font = '800 26px sans-serif';
        ctx.fillText('🍵 牌墙摸空 · 和气收场', W / 2, my + 60);
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 15px sans-serif';
        ctx.fillText('每人获得 🪙 +25 安慰欢乐豆！', W / 2, my + 120);
      } else {
        const w = res.seat;
        ctx.fillStyle = w.isHuman ? '#fde047' : '#fda4af';
        ctx.font = '800 24px sans-serif';
        ctx.fillText(`${w.avatar} ${w.name} 胡牌啦！(${res.fan}番 · ${res.mult}倍)`, W / 2, my + 42);

        ctx.fillStyle = '#bae6fd';
        ctx.font = '700 13px sans-serif';
        ctx.fillText(res.tags.join('  ·  '), W / 2, my + 74);

        const totalTiles = res.hand.length + res.melds.length * 3;
        const tw = 28;
        let sx = W / 2 - (totalTiles * (tw + 2)) / 2;
        res.melds.forEach((m) => {
          for (let k = 0; k < m.count; k++) {
            render.drawTile(ctx, m.tile, sx, my + 104, tw, 38, { small: true, lipColor: skin.tileLip });
            sx += tw + 2;
          }
          sx += 4;
        });
        res.hand.forEach((tid) => {
          render.drawTile(ctx, tid, sx, my + 104, tw, 38, {
            isWild: tid === round.wildId,
            small: true,
            lipColor: skin.tileLip
          });
          sx += tw + 2;
        });

        ctx.fillStyle = '#fcd34d';
        ctx.font = '800 17px sans-serif';
        ctx.fillText(
          w.isHuman ? `🎉 赢得 🪙 +${res.coins} 欢乐豆   ⭐ +1 好运星` : `${w.name} 赢走 ${res.coins} 欢乐豆，下把必胡！`,
          W / 2,
          my + 188
        );
      }

      const b1x = W / 2 - 145;
      const b2x = W / 2 + 15;
      const by = my + 246;
      render.fillRR(ctx, b1x, by, 130, 42, 14, 'rgba(51, 65, 85, 0.9)', '#94a3b8', 1.4);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 14px sans-serif';
      ctx.fillText('🏠 返回大厅', b1x + 65, by + 21.5);
      buttons.push({ x: b1x, y: by, w: 130, h: 42, onTap: () => { screen = 'menu'; } });

      render.fillRR(ctx, b2x, by, 130, 42, 14, '#f59e0b', '#fef08a', 1.6);
      ctx.fillStyle = '#0f172a';
      ctx.fillText('▶ 再来一局', b2x + 65, by + 21.5);
      buttons.push({ x: b2x, y: by, w: 130, h: 42, onTap: () => startRound(mode) });
    }

    platform.onTap((x, y) => {
      for (let i = buttons.length - 1; i >= 0; i--) {
        const b = buttons[i];
        if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
          b.onTap();
          return;
        }
      }
    });

    let lastTs = Date.now();
    function loop() {
      const now = Date.now();
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      update(dt);

      ctx.setTransform(platform.dpr, 0, 0, platform.dpr, 0, 0);
      ctx.fillStyle = '#0b1120';
      ctx.fillRect(0, 0, platform.canvas.width / platform.dpr, platform.canvas.height / platform.dpr);

      ctx.save();
      ctx.translate(platform.offsetX, platform.offsetY);
      ctx.scale(platform.renderScale, platform.renderScale);
      renderAll();
      ctx.restore();

      const raf = typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (fn) => setTimeout(fn, 16);
      raf(loop);
    }

    loop();
  }

  const exported = { runGame };
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  else root.MJGame = exported;
})(typeof globalThis !== 'undefined' ? globalThis : this);

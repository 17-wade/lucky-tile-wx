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
      skin: 'emerald',
      ruleset: 'shenyang',
      muted: false
    };
    if (!mj.RULESETS[save.ruleset]) save.ruleset = 'shenyang';
    audio.setMuted(Boolean(save.muted));

    // 微信右上角胶囊安全区（避免按钮被微信原生胶囊遮挡）
    const hasCapsule = Boolean(platform.capsule);
    const capsuleSafeRight = hasCapsule
      ? Math.min(W - 14, Math.floor(platform.capsule.left) - 10)
      : W - 14;
    const capsuleSafeTopY = hasCapsule
      ? Math.max(14, Math.ceil(platform.capsule.bottom) + 8)
      : 14;

    let screen = 'menu'; // 'menu' | 'duo_lobby' | 'playing' | 'round_end'
    let mode = 'duo'; // 'duo' | 'quad'
    let nextDealerIdx = -1;
    let showRulesModal = false;
    let rulesTab = save.ruleset;
    let round = null;
    let inviteRoom = null;
    let buttons = [];
    const particles = [];
    const floatTexts = [];

    function persist() {
      platform.setStorage(SAVE_KEY, save);
    }

    function toggleSound() {
      save.muted = audio.toggleMute();
      persist();
    }

    function generateRoomCode() {
      return String(Math.floor(100000 + Math.random() * 900000));
    }

    function buildRoomSharePayload() {
      const cfg = mj.RULESETS[save.ruleset];
      if (inviteRoom) {
        return {
          title: `🀄 来雀神小馆 1v1 搓一局【${cfg.name}】！房间号：${inviteRoom.code}`,
          query: `mode=duo&room=${inviteRoom.code}&ruleset=${save.ruleset}&host=好友`
        };
      }
      return {
        title: `🀄 来雀神小馆一起搓【${cfg.name}】，好运碰碰胡！`,
        query: `mode=duo&ruleset=${save.ruleset}`
      };
    }

    platform.setShareProvider(buildRoomSharePayload);

    function setRoomToast(msg) {
      if (inviteRoom) {
        inviteRoom.toast = msg;
        inviteRoom.toastTimer = 3.2;
      }
      platform.showToast(msg);
    }

    function openDuoLobby(opts = {}) {
      const code = opts.code || generateRoomCode();
      if (opts.ruleset && mj.RULESETS[opts.ruleset]) {
        save.ruleset = opts.ruleset;
        persist();
      }
      inviteRoom = {
        code,
        isHost: opts.isHost !== false,
        inviteSent: false,
        friendJoined: Boolean(opts.friendJoined),
        friendProfile: opts.friendProfile || { name: '微信好友', avatar: '🐼' },
        toast: opts.toast || '',
        toastTimer: opts.toast ? 3.5 : 0
      };
      mode = 'duo';
      screen = 'duo_lobby';
    }

    function triggerWeChatInvite() {
      if (!inviteRoom) openDuoLobby();
      const payload = buildRoomSharePayload();
      platform.shareInvite(payload);
      inviteRoom.inviteSent = true;
      audio.invite();
      setRoomToast(
        platform.isWeChat
          ? `📨 已发出房间 #${inviteRoom.code} 邀请，等待好友点开进入！`
          : `🔗 已复制房间 #${inviteRoom.code} 邀请链接，发给好友即可进房！`
      );
    }

    function handleIncomingQuery(query) {
      if (!query || !query.room) return;
      const roomCode = String(query.room).replace(/[^0-9A-Za-z]/g, '').slice(0, 8);
      if (!roomCode) return;
      const hostName = query.host ? String(query.host).slice(0, 6) : '微信好友';
      openDuoLobby({
        code: roomCode,
        ruleset: query.ruleset,
        isHost: false,
        friendJoined: true,
        friendProfile: { name: hostName, avatar: '🐼' },
        toast: `🎉 已加入好友房间 #${roomCode}，点击开始 1v1 对局！`
      });
      audio.join();
    }

    // 监听微信冷启动 / 切回前台时的好友邀请参数
    handleIncomingQuery(platform.getLaunchQuery());
    platform.onShowQuery(handleIncomingQuery);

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
    function startRound(selectedMode, opts = {}) {
      mode = selectedMode;
      const cfg = mj.RULESETS[save.ruleset];
      const deck = mj.createDeck(save.ruleset);
      const seatCount = mode === 'duo' ? 2 : 4;
      const hotseat = mode === 'duo' && Boolean(opts.hotseat);

      // 坐庄：首局随机定庄，后续连庄或下家上庄
      const dealerIdx = (nextDealerIdx >= 0 && nextDealerIdx < seatCount)
        ? nextDealerIdx
        : Math.floor(Math.random() * seatCount);

      // 辽阳 / 西阳台麻将：翻1张牌，下张为混；辽阳额外有鸡枪与余16张黄庄
      let flipTile = -1;
      let wildId = -1;
      let jiQiangTiles = [];
      if (save.ruleset === 'liaoyang' || save.ruleset === 'xiyangtai') {
        flipTile = deck.pop();
        wildId = mj.getNextTile(flipTile);
        if (save.ruleset === 'liaoyang') jiQiangTiles = mj.getJiQiangTiles(flipTile);
      }
      const wallLimit = save.ruleset === 'liaoyang' ? 16 : 0;

      const seats = [
        { idx: 0, name: hotseat ? '玩家A' : '你', avatar: '🦊', isHuman: true, isDealer: dealerIdx === 0, beans: save.beans, hand: [], melds: [], discards: [], dingque: null, discardedHun: false, drawCount: 0, won: false, bubble: '', bubbleTimer: 0 }
      ];
      if (mode === 'duo') {
        const opp = hotseat ? { name: '玩家B', avatar: '🐼' } : (opts.opponent || AI_PROFILES[0]);
        seats.push({ idx: 1, name: opp.name, avatar: opp.avatar, isHuman: hotseat, isDealer: dealerIdx === 1, beans: 320, hand: [], melds: [], discards: [], dingque: null, discardedHun: false, drawCount: 0, won: false, bubble: '', bubbleTimer: 0 });
      } else {
        seats.push({ idx: 1, ...AI_PROFILES[1], isHuman: false, isDealer: dealerIdx === 1, beans: 280, hand: [], melds: [], discards: [], dingque: null, discardedHun: false, drawCount: 0, won: false, bubble: '', bubbleTimer: 0 });
        seats.push({ idx: 2, ...AI_PROFILES[0], isHuman: false, isDealer: dealerIdx === 2, beans: 320, hand: [], melds: [], discards: [], dingque: null, discardedHun: false, drawCount: 0, won: false, bubble: '', bubbleTimer: 0 });
        seats.push({ idx: 3, ...AI_PROFILES[2], isHuman: false, isDealer: dealerIdx === 3, beans: 300, hand: [], melds: [], discards: [], dingque: null, discardedHun: false, drawCount: 0, won: false, bubble: '', bubbleTimer: 0 });
      }

      for (let s = 0; s < seatCount; s++) {
        for (let k = 0; k < 13; k++) {
          seats[s].hand.push(deck.pop());
        }
        if (cfg.needDingque && (!seats[s].isHuman || (hotseat && s === 1))) {
          seats[s].dingque = mj.pickRecommendedDingque(seats[s].hand);
        }
        seats[s].hand = mj.sortHand(seats[s].hand, wildId, seats[s].dingque);
      }

      const roomTag = opts.roomCode ? ` · 房#${opts.roomCode}` : '';
      let startBanner = `✨ ${cfg.name}${roomTag} · 开局大吉！`;
      if (save.ruleset === 'shenyang') {
        startBanner = `🀄 沈阳麻将${roomTag} · 庄:${seats[dealerIdx].name} · 胡牌需【开门+三色全+带幺九+有叉】`;
      } else if (save.ruleset === 'liaoyang') {
        const jqStr = jiQiangTiles.length === 2
          ? ` 鸡枪:${mj.getTileName(jiQiangTiles[0])}/${mj.getTileName(jiQiangTiles[1])}`
          : '';
        startBanner = `🀄 辽阳${roomTag} · 庄:${seats[dealerIdx].name} · 翻${mj.getTileName(flipTile)}→混【${mj.getTileName(wildId)}】${jqStr}`;
      } else if (save.ruleset === 'xiyangtai') {
        startBanner = `🀄 西阳台${roomTag} · 庄:${seats[dealerIdx].name} · 翻${mj.getTileName(flipTile)}→混【${mj.getTileName(wildId)}】· 仅清一色/三门全`;
      } else if (cfg.needDingque) {
        startBanner = `🌶️ ${cfg.name}${roomTag} · 请先选择本局定缺花色`;
      }

      const initViewSeat = hotseat ? dealerIdx : 0;
      round = {
        ruleset: save.ruleset,
        roomCode: opts.roomCode || null,
        opponentProfile: opts.opponent || null,
        hotseat,
        viewSeat: initViewSeat,
        activeHumanSeat: initViewSeat,
        handoffTarget: -1,
        dealerIdx,
        flipTile,
        wildId,
        jiQiangTiles,
        wallLimit,
        lastActionWasKong: false,
        wall: deck,
        seats,
        turn: dealerIdx,
        phase: cfg.needDingque ? 'dingque' : (seats[dealerIdx].isHuman ? 'player_discard' : 'ai_think'),
        aiTimer: 0.6,
        autoPlay: false,
        autoTimer: 0.45,
        selectedTileIdx: -1,
        lastDiscard: null,
        claimOptions: { canHu: false, canKong: false, canPong: false, chiOptions: [] },
        winners: [],
        bannerText: startBanner,
        bannerTimer: 4.0,
        winResult: null
      };

      screen = 'playing';
      audio.deal();
      if (!cfg.needDingque) {
        drawForSeat(dealerIdx, true);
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

    function getJiQiangBadge(tileId) {
      if (!round || !round.jiQiangTiles || round.jiQiangTiles.length === 0) return '';
      if (tileId === round.jiQiangTiles[0]) return '鸡';
      if (tileId === round.jiQiangTiles[1]) return '枪';
      return '';
    }

    function switchHumanView(targetIdx) {
      round.activeHumanSeat = targetIdx;
      if (round.hotseat && targetIdx !== round.viewSeat) {
        round.handoffTarget = targetIdx;
      } else {
        round.viewSeat = targetIdx;
      }
    }

    function drawForSeat(seatIdx, silent = false, fromKong = false) {
      if (!round) return;
      if (round.wall.length <= round.wallLimit) {
        finishRoundDraw();
        return;
      }
      const seat = round.seats[seatIdx];
      const tile = round.wall.pop();
      seat.hand.push(tile);
      seat.drawCount = (seat.drawCount || 0) + 1;
      round.lastActionWasKong = Boolean(fromKong);
      seat.hand = mj.sortHand(seat.hand, round.wildId, seat.dingque);
      if (!silent && seat.isHuman) audio.draw();

      if (seat.isHuman) {
        round.phase = 'player_discard';
        round.selectedTileIdx = -1;
        round.autoTimer = 0.45;
        switchHumanView(seatIdx);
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
      round.lastActionWasKong = false;
      round.selectedTileIdx = -1;
      audio.discard();

      // 辽阳麻将：误打混牌惩罚（本局不能胡，且黄庄剩余张数 +2）
      if (round.ruleset === 'liaoyang' && round.wildId >= 0 && tileId === round.wildId) {
        seat.discardedHun = true;
        round.wallLimit += 2;
        round.bannerText = `⚠️ ${seat.name} 误打混牌【${mj.getTileName(tileId)}】！本局禁胡，黄庄线+2（剩${round.wallLimit}张荒庄）`;
        round.bannerTimer = 3.8;
      }

      // 检查其他人类玩家是否能胡/杠/碰/吃（混牌不可吃碰杠；支持同屏 1v1 双人互响应）
      const cfg = mj.RULESETS[round.ruleset];
      const isHun = round.wildId >= 0 && tileId === round.wildId;
      for (let step = 1; step < round.seats.length; step++) {
        const targetIdx = (seatIdx + step) % round.seats.length;
        const target = round.seats[targetIdx];
        if (!target.isHuman || target.won) continue;

        const canHu = Boolean(mj.canHu([...target.hand, tileId], round.wildId, target.dingque, {
          rulesetId: round.ruleset,
          melds: target.melds,
          discardedHun: target.discardedHun
        }));
        const sameCount = target.hand.filter((id) => id === tileId).length;
        const canKong = !isHun && sameCount === 3 && (!target.dingque || mj.getSuit(tileId) !== target.dingque);
        const canPong = !isHun && sameCount >= 2 && (!target.dingque || mj.getSuit(tileId) !== target.dingque);
        const prevSeatIdx = (targetIdx - 1 + round.seats.length) % round.seats.length;
        const chiOptions = (cfg.canChi && !isHun && seatIdx === prevSeatIdx)
          ? mj.getChiOptions(target.hand, tileId, round.wildId)
          : [];

        if (canHu || canKong || canPong || chiOptions.length > 0) {
          round.claimOptions = { canHu, canKong, canPong, chiOptions };
          round.phase = 'claim_prompt';
          round.autoTimer = 0.4;
          switchHumanView(targetIdx);
          audio.claimAlert();
          return;
        }
      }

      // 沈阳/辽阳/西阳台麻将：让未开门的 AI 也能合法碰牌开门（混牌不可碰）
      if ((round.ruleset === 'shenyang' || round.ruleset === 'liaoyang' || round.ruleset === 'xiyangtai') && tileId !== round.wildId) {
        for (let step = 1; step < round.seats.length; step++) {
          const sIdx = (seatIdx + step) % round.seats.length;
          const ai = round.seats[sIdx];
          if (ai.isHuman || ai.won) continue;
          if (!mj.hasOpenDoor(ai.melds) && ai.hand.filter((id) => id === tileId).length >= 2) {
            let rem = 0;
            ai.hand = ai.hand.filter((id) => {
              if (id === tileId && rem < 2) { rem += 1; return false; }
              return true;
            });
            seat.discards.pop();
            ai.melds.push({ type: 'pong', tile: tileId, count: 3, tiles: [tileId, tileId, tileId], concealed: false });
            audio.pong();
            setBubble(ai, `✨ 碰${mj.getTileName(tileId)}开门!`);
            round.turn = sIdx;
            round.phase = 'ai_think';
            round.aiTimer = 0.5;
            return;
          }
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

    function recordWinnerAndCheckEnd(seat, hand, melds, isSelfDraw, tingCount, extra = {}) {
      const fromSeatIdx = !isSelfDraw && round.lastDiscard ? round.lastDiscard.fromSeat : -1;
      const isDealerInvolved = seat.isDealer || (fromSeatIdx >= 0 && round.seats[fromSeatIdx].isDealer);
      const isHaidi = round.wall.length <= round.wallLimit + round.seats.length;
      const postWinBaoTile = (round.ruleset === 'liaoyang' && round.wall.length > 0)
        ? round.wall.pop()
        : -1;

      const win = mj.analyzeWin(hand, melds, round.wildId, isSelfDraw, round.ruleset, tingCount, seat.dingque, {
        ...extra,
        discardedHun: seat.discardedHun,
        jiQiangTiles: round.jiQiangTiles,
        isDealerInvolved,
        isKongWin: isSelfDraw && round.lastActionWasKong,
        isHaidi,
        postWinBaoTile
      });
      if (!win) return;

      if (seat.isHuman) audio.hu();
      else audio.lose();
      platform.vibrateLight();
      seat.won = true;

      // 坐庄流转：庄家胡连庄，闲家胡下家上庄
      nextDealerIdx = seat.isDealer ? round.dealerIdx : (round.dealerIdx + 1) % round.seats.length;

      // 辽阳结算：点炮包三家 + 掉底不负分；其他玩法直接加豆
      let netWinCoins = win.coins;
      let settlementNote = '';
      if (round.ruleset === 'liaoyang') {
        const others = round.seats.filter((s) => s.idx !== seat.idx);
        if (!isSelfDraw && fromSeatIdx >= 0) {
          const payer = round.seats[fromSeatIdx];
          const shouldPay = win.coins * others.length;
          const actualPay = Math.min(payer.beans, shouldPay);
          payer.beans -= actualPay;
          if (payer.isHuman) { save.beans = payer.beans; persist(); }
          netWinCoins = actualPay;
          const dropped = payer.beans === 0 ? '（已掉底）' : '';
          settlementNote = `点炮包${others.length}家 · ${payer.name}赔付 ${actualPay}豆${dropped}`;
        } else {
          let totalPaid = 0;
          others.forEach((p) => {
            const actualPay = Math.min(p.beans, win.coins);
            p.beans -= actualPay;
            if (p.isHuman) { save.beans = p.beans; persist(); }
            totalPaid += actualPay;
          });
          netWinCoins = totalPaid;
          settlementNote = `自摸${others.length}家各付 · 共赢 ${totalPaid}豆`;
        }
      }

      seat.beans += netWinCoins;
      if (seat.isHuman) {
        save.beans = seat.beans;
        save.stars += 1;
        save.wins += 1;
        persist();
      }
      spawnBurst(W / 2, H / 2, '#fde047', 28);
      round.winners.push({
        seat,
        hand: mj.sortHand(hand, round.wildId, seat.dingque),
        melds: [...melds],
        ...win,
        coins: netWinCoins,
        settlementNote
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

    function executeHumanHu(isSelfDraw, extra = {}) {
      const me = round.seats[round.activeHumanSeat];
      const fullHand = isSelfDraw ? me.hand : [...me.hand, round.lastDiscard.tileId];
      if (!isSelfDraw && round.lastDiscard) {
        round.seats[round.lastDiscard.fromSeat].discards.pop();
      }
      const baseHand = isSelfDraw ? me.hand.slice(0, -1) : me.hand;
      const tings = mj.getTingDetails(baseHand, me.melds, round.wildId, round.ruleset, me.dingque, {
        discardedHun: me.discardedHun,
        jiQiangTiles: round.jiQiangTiles
      });
      recordWinnerAndCheckEnd(me, fullHand, me.melds, isSelfDraw, tings.length || 1, extra);
    }

    function executeHumanChi(chiOpt) {
      const me = round.seats[round.activeHumanSeat];
      const { tileId, fromSeat } = round.lastDiscard;
      round.seats[fromSeat].discards.pop();
      chiOpt.use.forEach((u) => {
        const idx = me.hand.indexOf(u);
        if (idx >= 0) me.hand.splice(idx, 1);
      });
      me.melds.push({ type: 'chi', tile: tileId, count: 3, tiles: [...chiOpt.tiles], concealed: false });
      audio.pong();
      setBubble(me, `🍃 吃 ${mj.getTileName(tileId)}!`);
      round.turn = me.idx;
      round.phase = 'player_discard';
      round.selectedTileIdx = -1;
    }

    function executeHumanPongOrKong(isKong) {
      const me = round.seats[round.activeHumanSeat];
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
      const count = isKong ? 4 : 3;
      me.melds.push({
        type: isKong ? 'kong' : 'pong',
        tile: tileId,
        count,
        tiles: new Array(count).fill(tileId),
        concealed: false
      });
      if (isKong) audio.kong();
      else audio.pong();
      const kongReward = (round.ruleset === 'liaoyang' || round.ruleset === 'xiyangtai') ? 20 : 30; // 明杠1底分(20豆)
      setBubble(me, isKong ? `⚡ 明杠 +${kongReward}豆!` : '✨ 碰！');

      if (isKong) {
        me.beans += kongReward;
        if (me.idx === 0) { save.beans = me.beans; persist(); }
        round.turn = me.idx;
        drawForSeat(me.idx, false, true);
      } else {
        round.turn = me.idx;
        round.phase = 'player_discard';
        round.selectedTileIdx = -1;
      }
    }

    function executeSpecialKong(opt) {
      const me = round.seats[round.activeHumanSeat];
      opt.tiles.forEach((t) => {
        const idx = me.hand.indexOf(t);
        if (idx >= 0) me.hand.splice(idx, 1);
      });
      const isAnKong = Boolean(opt.concealed);
      me.melds.push({
        type: opt.type,
        tile: opt.tiles[0],
        count: opt.tiles.length,
        tiles: [...opt.tiles],
        concealed: isAnKong
      });
      const reward = round.ruleset === 'xiyangtai' ? (isAnKong ? 40 : 20) : 35;
      me.beans += reward;
      if (me.idx === 0) { save.beans = me.beans; persist(); }
      audio.kong();
      setBubble(me, `${opt.label} +${reward}豆!`);
      round.bannerText = `⚡ ${me.name} 亮出 ${opt.label}（独立杠分 +${reward}豆）并补牌！`;
      round.bannerTimer = 3.2;
      drawForSeat(me.idx, false, true);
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
      const me = round.seats[round.activeHumanSeat];
      me.hand = me.hand.filter((id) => id !== tileId);
      me.melds.push({ type: 'kong', tile: tileId, count: 4, tiles: [tileId, tileId, tileId, tileId], concealed: true });
      me.beans += 40; // 暗杠2底分(40豆，比明杠多一倍)
      if (me.idx === 0) { save.beans = me.beans; persist(); }
      audio.kong();
      setBubble(me, '⚡ 暗杠 +40豆!');
      drawForSeat(me.idx, false, true);
    }

    function finishRoundDraw() {
      // 黄庄：庄家连庄
      if (round) nextDealerIdx = round.dealerIdx;
      if (round.winners.length > 0) {
        round.winResult = round.winners[0];
      } else {
        audio.drawRound();
        save.beans += 25;
        persist();
        round.winResult = {
          isDraw: true,
          coins: 25,
          drawReason: round.ruleset === 'liaoyang'
            ? `剩余 ${round.wall.length} 张触发黄庄（底线 ${round.wallLimit} 张），庄家连庄！`
            : '牌墙摸空，和气收场！'
        };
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

      if (inviteRoom && inviteRoom.toastTimer > 0) {
        inviteRoom.toastTimer = Math.max(0, inviteRoom.toastTimer - dt);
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
              if (mj.canHu(me.hand, round.wildId, me.dingque, { rulesetId: round.ruleset, melds: me.melds, discardedHun: me.discardedHun })) {
                executeHumanHu(true);
                return;
              }
              const spKongs = mj.getSpecialKongOptions(me.hand, round.ruleset, {
          isOpeningTurn: (me.drawCount || 0) <= 1,
          wildId: round.wildId
        });
              if (spKongs.length > 0) {
                executeSpecialKong(spKongs[0]);
                return;
              }
              const kongTile = getConcealedKongTile(me.hand, round.wildId);
              if (kongTile >= 0) {
                executeConcealedKong(kongTile);
                return;
              }
              const dId = mj.chooseAIDiscard(me.hand, me.melds, round.wildId, round.ruleset, me.dingque);
              const idx = me.hand.indexOf(dId);
              discardTile(0, idx >= 0 ? idx : me.hand.length - 1);
              return;
            } else if (round.phase === 'claim_prompt') {
              if (round.claimOptions.canHu) executeHumanHu(false);
              else if (round.claimOptions.canKong) executeHumanPongOrKong(true);
              else if (round.claimOptions.canPong) executeHumanPongOrKong(false);
              else if (round.claimOptions.chiOptions && round.claimOptions.chiOptions.length > 0 && !mj.hasOpenDoor(me.melds)) {
                executeHumanChi(round.claimOptions.chiOptions[0]);
              } else {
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
          if (mj.canHu(ai.hand, round.wildId, ai.dingque, { rulesetId: round.ruleset, melds: ai.melds, discardedHun: ai.discardedHun })) {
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
      } else if (screen === 'duo_lobby') {
        drawDuoLobby(skin);
      } else {
        drawGameTable(skin);
        if (round && round.phase === 'dingque') drawDingqueOverlay();
        if (round && round.hotseat && round.handoffTarget >= 0 && screen === 'playing') drawHandoffOverlay();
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
      const barRight = hasCapsule ? capsuleSafeRight : W - 20;
      const barW = barRight - 20;
      render.fillRR(ctx, 20, 14, barW, 44, 16, 'rgba(15, 23, 42, 0.76)', 'rgba(255,255,255,0.18)', 1.2);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde68a';
      ctx.font = '700 15px sans-serif';
      ctx.fillText('🀄 雀神小馆 · 可爱地方麻将', 36, 36);

      // 规则说明按钮（避开微信右上角胶囊）
      const rulesBtnW = 84;
      const rulesBtnX = barRight - rulesBtnW - 10;
      render.fillRR(ctx, rulesBtnX, 22, rulesBtnW, 28, 12, '#38bdf8', '#bae6fd', 1);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('📖 规则说明', rulesBtnX + rulesBtnW / 2, 36.5);
      buttons.push({
        x: rulesBtnX,
        y: 22,
        w: rulesBtnW,
        h: 28,
        onTap: () => { audio.button(); showRulesModal = true; rulesTab = save.ruleset; }
      });

      // 音效开关按钮
      const soundBtnW = 36;
      const soundBtnX = rulesBtnX - soundBtnW - 8;
      render.fillRR(ctx, soundBtnX, 22, soundBtnW, 28, 12, save.muted ? 'rgba(71, 85, 105, 0.85)' : 'rgba(16, 185, 129, 0.85)', 'rgba(255,255,255,0.28)', 1);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 13px sans-serif';
      ctx.fillText(save.muted ? '🔇' : '🔊', soundBtnX + soundBtnW / 2, 36.5);
      buttons.push({ x: soundBtnX, y: 22, w: soundBtnW, h: 28, onTap: toggleSound });

      ctx.textAlign = 'right';
      ctx.fillStyle = '#fcd34d';
      ctx.font = '700 12.5px sans-serif';
      ctx.fillText(`🪙 ${save.beans}   ⭐ ${save.stars}   🏆 ${save.wins}`, soundBtnX - 14, 36);

      // 展示写实 3D 万/一筒大饼/幺鸡/發 4张招牌麻将
      [0, 9, 18, 32].forEach((tid, idx) => {
        render.drawTile(ctx, tid, W / 2 - 124 + idx * 64, 68, 54, 74, {
          lipColor: skin.tileLip
        });
      });

      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 23px sans-serif';
      ctx.fillText('选择地方玩法 · 轻松搓一局', W / 2, 162);

      // 4大地方玩法选择卡片（单排4列自适应）
      const ruleKeys = ['shenyang', 'liaoyang', 'xiyangtai', 'sichuan'];
      const rCardW = 216;
      const rGap = 12;
      const rStartX = (W - (rCardW * 4 + rGap * 3)) / 2;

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
          108,
          15,
          selected ? 'rgba(30, 41, 59, 0.94)' : 'rgba(15, 23, 42, 0.72)',
          selected ? '#fde047' : 'rgba(255,255,255,0.2)',
          selected ? 2.4 : 1.2
        );
        ctx.textAlign = 'left';
        ctx.fillStyle = selected ? '#fde047' : '#f8fafc';
        ctx.font = '800 15px sans-serif';
        ctx.fillText(`${selected ? '✅ ' : ''}${cfg.name}`, cx + 12, cy + 23);

        ctx.fillStyle = '#7dd3fc';
        ctx.font = '700 10.5px sans-serif';
        ctx.fillText(cfg.tag, cx + 12, cy + 43);

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '500 10.5px sans-serif';
        const line1 = cfg.desc.slice(0, 18);
        const line2 = cfg.desc.slice(18, 36);
        const line3 = cfg.desc.slice(36, 54);
        ctx.fillText(line1, cx + 12, cy + 64);
        ctx.fillText(line2, cx + 12, cy + 80);
        if (line3) ctx.fillText(line3, cx + 12, cy + 96);

        buttons.push({
          x: cx,
          y: cy,
          w: rCardW,
          h: 108,
          onTap: () => {
            save.ruleset = rk;
            audio.tileTap();
            persist();
          }
        });
      });

      // 2个开局模式按钮
      const modes = [
        { id: 'duo', label: '💞 1v1 邀请好友开房', col: '#ec4899', x: W / 2 - 240 },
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
            if (m.id === 'duo') {
              audio.button();
              openDuoLobby();
            } else {
              audio.pong();
              startRound('quad');
            }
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

    function drawDuoLobby() {
      if (!inviteRoom) openDuoLobby();
      const cfg = mj.RULESETS[save.ruleset];

      // 左上角：返回大厅 + 音效开关（始终避开微信右上角胶囊）
      render.fillRR(ctx, 18, 16, 92, 34, 12, 'rgba(15, 23, 42, 0.84)', 'rgba(255,255,255,0.28)', 1.2);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('← 返回大厅', 64, 33.5);
      buttons.push({
        x: 18,
        y: 16,
        w: 92,
        h: 34,
        onTap: () => { audio.button(); screen = 'menu'; }
      });

      render.fillRR(ctx, 118, 16, 38, 34, 12, save.muted ? 'rgba(71, 85, 105, 0.85)' : 'rgba(16, 185, 129, 0.85)', 'rgba(255,255,255,0.28)', 1.2);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 14px sans-serif';
      ctx.fillText(save.muted ? '🔇' : '🔊', 137, 33.5);
      buttons.push({ x: 118, y: 16, w: 38, h: 34, onTap: toggleSound });

      // 房间主面板
      const pw = 760;
      const ph = 424;
      const px = (W - pw) / 2;
      const py = 68;
      render.fillRR(ctx, px, py, pw, ph, 22, 'rgba(15, 23, 42, 0.88)', 'rgba(244, 114, 182, 0.65)', 1.8);

      // 标题 & 房间号条
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fbcfe8';
      ctx.font = '800 20px sans-serif';
      ctx.fillText(`💞 1v1 好友约战房 · 房间号 #${inviteRoom.code}`, px + 26, py + 34);

      // 复制房号 & 输入房号按钮
      const copyX = px + pw - 214;
      render.fillRR(ctx, copyX, py + 18, 92, 30, 10, 'rgba(51, 65, 85, 0.9)', 'rgba(255,255,255,0.25)', 1);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 11.5px sans-serif';
      ctx.fillText('📋 复制房号', copyX + 46, py + 33.5);
      buttons.push({
        x: copyX,
        y: py + 18,
        w: 92,
        h: 30,
        onTap: () => {
          audio.button();
          platform.copyText(inviteRoom.code, () => {
            setRoomToast(`📋 已复制房间号 ${inviteRoom.code}，快发给好友吧！`);
          });
        }
      });

      const joinCodeX = px + pw - 114;
      render.fillRR(ctx, joinCodeX, py + 18, 92, 30, 10, '#38bdf8', '#bae6fd', 1);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 11.5px sans-serif';
      ctx.fillText('🔑 输房号进房', joinCodeX + 46, py + 33.5);
      buttons.push({
        x: joinCodeX,
        y: py + 18,
        w: 92,
        h: 30,
        onTap: () => {
          audio.button();
          platform.promptText('输入好友的 6 位房间号', '例如 842916', (val) => {
            const cleaned = val.replace(/[^0-9A-Za-z]/g, '').slice(0, 8);
            if (!cleaned) return;
            inviteRoom.code = cleaned;
            inviteRoom.isHost = false;
            inviteRoom.friendJoined = true;
            inviteRoom.friendProfile = { name: '微信好友', avatar: '🐼' };
            audio.join();
            setRoomToast(`🎉 已加入房间 #${cleaned}，双方就绪可以开局！`);
          });
        }
      });

      // 玩法快速切换栏（4大玩法）
      ctx.textAlign = 'left';
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 12.5px sans-serif';
      ctx.fillText('当前玩法：', px + 26, py + 76);

      ['shenyang', 'liaoyang', 'xiyangtai', 'sichuan'].forEach((rk, idx) => {
        const rx = px + 96 + idx * 108;
        const active = save.ruleset === rk;
        render.fillRR(ctx, rx, py + 61, 100, 30, 11, active ? '#fde047' : 'rgba(30, 41, 59, 0.9)', active ? '#ffffff' : 'rgba(255,255,255,0.2)', 1.2);
        ctx.textAlign = 'center';
        ctx.fillStyle = active ? '#0f172a' : '#e2e8f0';
        ctx.font = '700 11.5px sans-serif';
        ctx.fillText(mj.RULESETS[rk].name, rx + 50, py + 76.5);
        buttons.push({
          x: rx,
          y: py + 61,
          w: 100,
          h: 30,
          onTap: () => {
            save.ruleset = rk;
            audio.tileTap();
            persist();
          }
        });
      });

      // 双人席位卡片
      const cardW = 286;
      const cardH = 166;
      const cardY = py + 112;
      const leftCardX = px + 46;
      const rightCardX = px + pw - 46 - cardW;

      // 左侧：自己
      render.fillRR(ctx, leftCardX, cardY, cardW, cardH, 18, 'rgba(30, 41, 59, 0.92)', '#fde047', 1.8);
      ctx.textAlign = 'center';
      ctx.font = '42px sans-serif';
      ctx.fillText('🦊', leftCardX + cardW / 2, cardY + 52);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 17px sans-serif';
      ctx.fillText(`你（${inviteRoom.isHost ? '房主' : '受邀好友'}）`, leftCardX + cardW / 2, cardY + 98);
      render.fillRR(ctx, leftCardX + 86, cardY + 120, 114, 28, 12, 'rgba(16, 185, 129, 0.25)', '#34d399', 1.2);
      ctx.fillStyle = '#6ee7b7';
      ctx.font = '700 12px sans-serif';
      ctx.fillText('✅ 已准备就绪', leftCardX + cardW / 2, cardY + 134.5);

      // 中间 VS 徽章
      render.fillRR(ctx, W / 2 - 28, cardY + 58, 56, 48, 16, '#ec4899', '#fbcfe8', 1.6);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 18px sans-serif';
      ctx.fillText('VS', W / 2, cardY + 83);

      // 右侧：好友位
      if (inviteRoom.friendJoined) {
        render.fillRR(ctx, rightCardX, cardY, cardW, cardH, 18, 'rgba(30, 41, 59, 0.92)', '#34d399', 1.8);
        ctx.font = '42px sans-serif';
        ctx.fillText(inviteRoom.friendProfile.avatar, rightCardX + cardW / 2, cardY + 52);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 17px sans-serif';
        ctx.fillText(inviteRoom.friendProfile.name, rightCardX + cardW / 2, cardY + 98);
        render.fillRR(ctx, rightCardX + 86, cardY + 120, 114, 28, 12, 'rgba(16, 185, 129, 0.25)', '#34d399', 1.2);
        ctx.fillStyle = '#6ee7b7';
        ctx.font = '700 12px sans-serif';
        ctx.fillText('✅ 好友已入座', rightCardX + cardW / 2, cardY + 134.5);
      } else {
        render.fillRR(ctx, rightCardX, cardY, cardW, cardH, 18, 'rgba(30, 41, 59, 0.56)', '#f472b6', 1.6);
        ctx.font = '38px sans-serif';
        ctx.fillText(inviteRoom.inviteSent ? '⏳' : '💌', rightCardX + cardW / 2, cardY + 50);
        ctx.fillStyle = '#fbcfe8';
        ctx.font = '800 16px sans-serif';
        ctx.fillText(inviteRoom.inviteSent ? '邀请已发出 · 等待好友入座' : '空位 · 等待邀请好友', rightCardX + cardW / 2, cardY + 96);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '500 12px sans-serif';
        ctx.fillText('点击此处或下方绿色按钮转发给微信好友', rightCardX + cardW / 2, cardY + 128);
        buttons.push({
          x: rightCardX,
          y: cardY,
          w: cardW,
          h: cardH,
          onTap: triggerWeChatInvite
        });
      }

      // 提示气泡
      const tipText = inviteRoom.toastTimer > 0 && inviteRoom.toast
        ? inviteRoom.toast
        : `💡 ${cfg.name} 1v1 极速局 · 转发微信邀请卡给好友，点开卡片即可自动进入房间 #${inviteRoom.code}`;
      render.fillRR(ctx, px + 46, py + 294, pw - 92, 32, 12, 'rgba(15, 23, 42, 0.78)', inviteRoom.toastTimer > 0 ? '#fde047' : 'rgba(255,255,255,0.16)', 1.2);
      ctx.fillStyle = inviteRoom.toastTimer > 0 ? '#fde68a' : '#cbd5e1';
      ctx.font = '600 12px sans-serif';
      ctx.fillText(tipText, W / 2, py + 310.5);

      // 底部操作按钮：邀请微信好友 + 同屏 1v1 双人测试 + AI 陪练/开局
      const btnY = py + 344;
      const lobbyBtns = [
        {
          label: '📤 邀请微信好友',
          bg: '#07c160',
          stroke: '#bbf7d0',
          fg: '#ffffff',
          w: 196,
          onTap: triggerWeChatInvite
        },
        {
          label: '🤝 同屏 1v1 双人测试',
          bg: '#ec4899',
          stroke: '#fbcfe8',
          fg: '#ffffff',
          w: 214,
          onTap: () => startRound('duo', { hotseat: true, roomCode: inviteRoom.code })
        },
        inviteRoom.friendJoined
          ? {
              label: '▶ 开始 1v1 对局',
              bg: '#f59e0b',
              stroke: '#fef08a',
              fg: '#0f172a',
              w: 186,
              onTap: () => startRound('duo', { opponent: inviteRoom.friendProfile, roomCode: inviteRoom.code })
            }
          : {
              label: '🤖 AI 陪练开局',
              bg: 'rgba(51, 65, 85, 0.92)',
              stroke: '#94a3b8',
              fg: '#f8fafc',
              w: 176,
              onTap: () => startRound('duo', { roomCode: inviteRoom.code })
            }
      ];
      const totalBW = lobbyBtns.reduce((a, b) => a + b.w, 0) + (lobbyBtns.length - 1) * 14;
      let bx = W / 2 - totalBW / 2;
      lobbyBtns.forEach((b) => {
        render.fillRR(ctx, bx, btnY, b.w, 50, 18, b.bg, b.stroke, 1.6);
        ctx.fillStyle = b.fg;
        ctx.font = '800 14px sans-serif';
        ctx.fillText(b.label, bx + b.w / 2, btnY + 25.5);
        buttons.push({ x: bx, y: btnY, w: b.w, h: 50, onTap: b.onTap });
        bx += b.w + 14;
      });
    }

    function drawHandoffOverlay() {
      const nextSeat = round.seats[round.handoffTarget];
      if (!nextSeat) return;
      ctx.fillStyle = 'rgba(7, 12, 24, 0.94)';
      ctx.fillRect(0, 0, W, H);

      const mw = 460;
      const mh = 220;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.fillRR(ctx, mx, my, mw, mh, 22, 'rgba(30, 41, 59, 0.96)', '#ec4899', 2);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '40px sans-serif';
      ctx.fillText(nextSeat.avatar, W / 2, my + 48);

      ctx.fillStyle = '#fbcfe8';
      ctx.font = '800 20px sans-serif';
      ctx.fillText(`🔒 防偷看换人 · 轮到 ${nextSeat.name}`, W / 2, my + 98);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 13px sans-serif';
      ctx.fillText('请将屏幕交给对方后，点击下方按钮看牌操作', W / 2, my + 128);

      render.fillRR(ctx, W / 2 - 115, my + 154, 230, 44, 16, '#ec4899', '#fbcfe8', 1.6);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 15px sans-serif';
      ctx.fillText(`👀 我是 ${nextSeat.name}，点击看牌`, W / 2, my + 176.5);

      buttons = [{
        x: 0,
        y: 0,
        w: W,
        h: H,
        onTap: () => {
          audio.button();
          round.viewSeat = round.handoffTarget;
          round.handoffTarget = -1;
        }
      }];
    }

    function drawGameTable(skin) {
      const viewIdx = round.hotseat ? round.viewSeat : 0;
      const me = round.seats[viewIdx];
      const cfg = mj.RULESETS[round.ruleset];

      // 左上角：返回大厅按钮（独立放左上角，彻底避开微信右上角胶囊按钮！）
      render.fillRR(ctx, 14, 12, 64, 36, 11, 'rgba(15, 23, 42, 0.86)', 'rgba(255,255,255,0.32)', 1.2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde68a';
      ctx.font = '700 12px sans-serif';
      ctx.fillText('☰ 大厅', 46, 30.5);
      buttons.push({
        x: 14,
        y: 12,
        w: 64,
        h: 36,
        onTap: () => { audio.button(); screen = 'menu'; }
      });

      // 左上状态栏（玩法 + 余牌 + 辽阳/西阳台混牌展示）
      render.fillRR(ctx, 84, 12, 174, 36, 11, 'rgba(15, 23, 42, 0.78)', 'rgba(255,255,255,0.16)', 1);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 11px sans-serif';
      if (round.ruleset === 'liaoyang' && round.wildId >= 0) {
        ctx.fillText(`辽阳·余${round.wall.length}(${round.wallLimit}黄) 混:`, 90, 30);
        render.drawTile(ctx, round.wildId, 228, 13, 25, 34, { isWild: true, small: true, lipColor: skin.tileLip, wildBadge: '混' });
      } else if (round.ruleset === 'xiyangtai' && round.wildId >= 0) {
        ctx.fillText(`西阳台·余${round.wall.length} · 混:`, 92, 30);
        render.drawTile(ctx, round.wildId, 228, 13, 25, 34, { isWild: true, small: true, lipColor: skin.tileLip, wildBadge: '混' });
      } else {
        const subTag = round.ruleset === 'shenyang' ? '可吃杠' : '血战';
        ctx.fillText(`${cfg.name.slice(0, 2)} · 余${round.wall.length} · ${subTag}`, 92, 30);
      }

      // 沈阳/辽阳/西阳台胡牌门槛实时状态条 + 辽阳鸡枪提示（位于左上栏正下方）
      const ruleStatus = mj.getRuleStatus(me.hand, me.melds, round.ruleset, { discardedHun: me.discardedHun, wildId: round.wildId });
      if (ruleStatus.length > 0) {
        let sx = 14;
        const sy = 54;
        ruleStatus.forEach((st) => {
          const text = `${st.label}${st.ok ? '✓' : '·'}`;
          const pw = st.label.length * 11 + 18;
          const bg = st.ok ? 'rgba(16, 185, 129, 0.28)' : 'rgba(15, 23, 42, 0.68)';
          const border = st.ok ? '#34d399' : 'rgba(148, 163, 184, 0.35)';
          render.fillRR(ctx, sx, sy, pw, 22, 8, bg, border, 1);
          ctx.textAlign = 'center';
          ctx.fillStyle = st.ok ? '#a7f3d0' : '#94a3b8';
          ctx.font = '700 10.5px sans-serif';
          ctx.fillText(text, sx + pw / 2, sy + 11.5);
          sx += pw + 4;
        });
        if (round.ruleset === 'liaoyang' && round.jiQiangTiles.length === 2) {
          const jqText = `鸡枪:${mj.getTileName(round.jiQiangTiles[0])}/${mj.getTileName(round.jiQiangTiles[1])}`;
          const jw = 96;
          render.fillRR(ctx, sx, sy, jw, 22, 8, 'rgba(225, 29, 72, 0.25)', '#fb7185', 1);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#fecdd3';
          ctx.font = '700 10px sans-serif';
          ctx.fillText(jqText, sx + jw / 2, sy + 11.5);
        }
      }

      // 右侧操作栏（托管 + 音效 + 规则 + 重开；微信环境下自动下移至胶囊下方，永不遮挡）
      const topBtns = [
        {
          label: round.autoPlay ? '🤖托管中' : '🤖托管',
          w: 66,
          bg: round.autoPlay ? '#10b981' : 'rgba(15, 23, 42, 0.78)',
          onTap: () => {
            round.autoPlay = !round.autoPlay;
            round.autoTimer = 0.25;
            audio.button();
          }
        },
        {
          label: save.muted ? '🔇' : '🔊',
          w: 34,
          bg: save.muted ? 'rgba(71, 85, 105, 0.85)' : 'rgba(16, 185, 129, 0.78)',
          onTap: toggleSound
        },
        { label: '📖规则', w: 56, bg: 'rgba(15, 23, 42, 0.78)', onTap: () => { audio.button(); showRulesModal = true; rulesTab = round.ruleset; } },
        {
          label: '↺重开',
          w: 56,
          bg: 'rgba(15, 23, 42, 0.78)',
          onTap: () => {
            audio.button();
            startRound(mode, { opponent: round.opponentProfile, roomCode: round.roomCode, hotseat: round.hotseat });
          }
        }
      ];
      let rx = W - 14;
      const topBtnY = capsuleSafeTopY;
      for (let i = topBtns.length - 1; i >= 0; i--) {
        const b = topBtns[i];
        rx -= b.w;
        render.fillRR(ctx, rx, topBtnY, b.w, 32, 10, b.bg, 'rgba(255,255,255,0.22)', 1);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 11.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(b.label, rx + b.w / 2, topBtnY + 16.5);
        buttons.push({ x: rx, y: topBtnY, w: b.w, h: 32, onTap: b.onTap });
        rx -= 6;
      }

      // 座位头像与手牌背面
      if (mode === 'duo') {
        const topIdx = 1 - viewIdx;
        const topSeat = round.seats[topIdx];
        render.drawSeatAvatar(ctx, topSeat, 294, 36, round.turn === topIdx);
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

      // 中央弃牌池（大号清晰牌面：36 x 48，13列×3行）
      const allDiscards = [];
      round.seats.forEach((s) => {
        s.discards.forEach((tid, idx) => {
          allDiscards.push({ tid, isLatest: round.lastDiscard && round.lastDiscard.fromSeat === s.idx && idx === s.discards.length - 1 });
        });
      });

      const riverCols = 13;
      const riverCellW = 38;
      const riverCellH = 51;
      const riverW = riverCols * riverCellW;
      const riverX = (W - riverW) / 2;
      const riverY = 104;
      render.fillRR(ctx, riverX - 12, riverY - 10, riverW + 24, riverCellH * 3 + 18, 16, 'rgba(0, 0, 0, 0.24)', 'rgba(255,255,255,0.1)', 1);
      allDiscards.slice(-39).forEach((item, idx) => {
        const r = Math.floor(idx / riverCols);
        const c = idx % riverCols;
        render.drawTile(ctx, item.tid, riverX + c * riverCellW, riverY + r * riverCellH, 36, 48, {
          isWild: round.wildId >= 0 && item.tid === round.wildId,
          jiQiangBadge: getJiQiangBadge(item.tid),
          highlight: item.isLatest,
          small: true,
          lipColor: skin.tileLip,
          wildBadge: '混'
        });
      });

      if (round.bannerTimer > 0) {
        render.fillRR(ctx, W / 2 - 245, 64, 490, 28, 14, 'rgba(15, 23, 42, 0.9)', '#fde047', 1.4);
        ctx.fillStyle = '#fde68a';
        ctx.font = '700 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(round.bannerText, W / 2, 78.5);
      }

      // 自己头像与副露（碰/吃/杠/旋风杠/喜杠）
      render.drawSeatAvatar(ctx, me, 48, H - 52, round.turn === viewIdx);
      const meldTileW = 31;
      const meldTileH = 45;
      let meldX = 88;
      me.melds.forEach((m) => {
        const tiles = (m.tiles && m.tiles.length > 0) ? m.tiles : new Array(m.count || 3).fill(m.tile);
        tiles.forEach((tid, k) => {
          render.drawTile(ctx, tid, meldX + k * (meldTileW + 1), H - 64, meldTileW, meldTileH, {
            small: true,
            jiQiangBadge: getJiQiangBadge(tid),
            lipColor: skin.tileLip
          });
        });
        meldX += tiles.length * (meldTileW + 1) + 7;
      });

      // 自己手牌（大幅放大至 54 x 78，清晰好认，副露较多时自动微调防溢出）
      const availHandW = W - 14 - Math.max(meldX + 6, 88);
      const maxTileW = me.hand.length > 0
        ? Math.floor((availHandW - 14) / me.hand.length) - 2
        : 54;
      const tileW = Math.max(40, Math.min(54, maxTileW));
      const tileH = Math.round(tileW * 1.44);
      const handTotalW = me.hand.length * (tileW + 2) + 12;
      const handStartX = Math.max(meldX + 6, Math.round(88 + (availHandW - handTotalW) / 2));
      const handY = H - tileH - 12;

      me.hand.forEach((tid, idx) => {
        const tx = handStartX + idx * (tileW + 2);
        const isLastDrawn = round.phase === 'player_discard' && idx === me.hand.length - 1;
        const gapX = isLastDrawn ? 10 : 0;
        const selected = round.selectedTileIdx === idx;
        render.drawTile(ctx, tid, tx + gapX, handY, tileW, tileH, {
          isWild: round.wildId >= 0 && tid === round.wildId,
          jiQiangBadge: getJiQiangBadge(tid),
          isDingque: Boolean(me.dingque && mj.getSuit(tid) === me.dingque),
          selected,
          lipColor: skin.tileLip,
          wildBadge: '混'
        });

        if (round.phase === 'player_discard' && !round.autoPlay && round.activeHumanSeat === viewIdx) {
          buttons.push({
            x: tx + gapX,
            y: selected ? handY - 14 : handY,
            w: tileW,
            h: tileH + 14,
            onTap: () => {
              if (round.selectedTileIdx === idx) {
                discardTile(viewIdx, idx);
              } else {
                round.selectedTileIdx = idx;
                audio.tileTap();
                if (round.ruleset === 'liaoyang' && round.wildId >= 0 && tid === round.wildId) {
                  round.bannerText = '⚠️ 混牌不可打出（误打将本局禁胡且黄庄+2）！再点一次将强制打出';
                  round.bannerTimer = 3.0;
                }
              }
            }
          });
        }
      });

      // 听牌 + 实时番数预览条（大号 30 x 42 听牌预览）
      let tingDetails = [];
      let tingLabel = '';
      const tingExtra = { discardedHun: me.discardedHun, jiQiangTiles: round.jiQiangTiles };
      if (round.phase === 'player_discard' && round.selectedTileIdx >= 0) {
        const preview = [...me.hand];
        preview.splice(round.selectedTileIdx, 1);
        tingDetails = mj.getTingDetails(preview, me.melds, round.wildId, round.ruleset, me.dingque, tingExtra);
        tingLabel = '打出可听：';
      } else if (me.hand.length % 3 === 1) {
        tingDetails = mj.getTingDetails(me.hand, me.melds, round.wildId, round.ruleset, me.dingque, tingExtra);
        tingLabel = '已听牌：';
      }

      if (tingDetails.length > 0) {
        const showList = tingDetails.slice(0, 5);
        const barW = 94 + showList.length * 76;
        const bx = W / 2 - barW / 2;
        const by = handY - 56;
        render.fillRR(ctx, bx, by, barW, 48, 14, 'rgba(15, 23, 42, 0.92)', '#38bdf8', 1.6);
        ctx.fillStyle = '#bae6fd';
        ctx.font = '700 12px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(tingLabel, bx + 12, by + 24.5);

        showList.forEach((td, i) => {
          const ix = bx + 80 + i * 76;
          render.drawTile(ctx, td.tileId, ix, by + 3, 30, 42, { small: true, lipColor: skin.tileLip });
          ctx.fillStyle = '#fde047';
          ctx.font = '800 11.5px sans-serif';
          ctx.fillText(`${td.fan}番`, ix + 34, by + 16);
          ctx.fillStyle = '#94a3b8';
          ctx.font = '600 10px sans-serif';
          ctx.fillText(`×${td.mult}`, ix + 34, by + 33);
        });
      }

      // 动作按钮区（自摸胡 / 旋风杠 / 喜杠 / 暗杠 / 吃碰杠胡过）
      const actionY = tingDetails.length > 0 ? handY - 104 : handY - 54;
      if (round.phase === 'player_discard' && !round.autoPlay) {
        const canSelfHu = Boolean(mj.canHu(me.hand, round.wildId, me.dingque, {
          rulesetId: round.ruleset,
          melds: me.melds,
          discardedHun: me.discardedHun
        }));
        const actBtns = [];

        if (canSelfHu) {
          actBtns.push({ label: '🎉 自摸胡牌!', col: '#f59e0b', w: 128, onTap: () => executeHumanHu(true) });
        }

        const spKongs = mj.getSpecialKongOptions(me.hand, round.ruleset, {
          isOpeningTurn: (me.drawCount || 0) <= 1,
          wildId: round.wildId
        });
        spKongs.forEach((opt) => {
          actBtns.push({ label: opt.label, col: '#7c3aed', w: 112, onTap: () => executeSpecialKong(opt) });
        });

        const kongTile = getConcealedKongTile(me.hand, round.wildId);
        if (kongTile >= 0) {
          actBtns.push({ label: `⚡ 暗杠 ${mj.getTileName(kongTile)}`, col: '#8b5cf6', w: 128, onTap: () => executeConcealedKong(kongTile) });
        }

        if (actBtns.length > 0) {
          const totalW = actBtns.reduce((acc, b) => acc + b.w, 0) + (actBtns.length - 1) * 10;
          let ax = W / 2 - totalW / 2;
          actBtns.forEach((ab) => {
            render.fillRR(ctx, ax, actionY, ab.w, 40, 18, ab.col, '#ffffff', 1.8);
            ctx.fillStyle = '#ffffff';
            ctx.font = '800 13.5px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(ab.label, ax + ab.w / 2, actionY + 20.5);
            buttons.push({ x: ax, y: actionY, w: ab.w, h: 40, onTap: ab.onTap });
            ax += ab.w + 10;
          });
        }
      } else if (round.phase === 'claim_prompt' && !round.autoPlay) {
        const opts = [];
        if (round.claimOptions.canHu) opts.push({ label: '🎉 胡牌!', col: '#f59e0b', w: 94, onTap: () => executeHumanHu(false) });
        if (round.claimOptions.canKong) opts.push({ label: '⚡ 明杠', col: '#8b5cf6', w: 88, onTap: () => executeHumanPongOrKong(true) });
        if (round.claimOptions.canPong) opts.push({ label: '✨ 碰', col: '#10b981', w: 78, onTap: () => executeHumanPongOrKong(false) });
        if (round.claimOptions.chiOptions && round.claimOptions.chiOptions.length > 0) {
          round.claimOptions.chiOptions.slice(0, 2).forEach((co) => {
            const label = round.claimOptions.chiOptions.length === 1
              ? '🍃 吃'
              : `🍃 吃${(co.tiles[0] % 9) + 1}${(co.tiles[1] % 9) + 1}${(co.tiles[2] % 9) + 1}`;
            opts.push({ label, col: '#0ea5e9', w: round.claimOptions.chiOptions.length === 1 ? 78 : 96, onTap: () => executeHumanChi(co) });
          });
        }
        opts.push({
          label: '过',
          col: '#475569',
          w: 72,
          onTap: () => {
            audio.button();
            const nxt = nextActiveSeat(round.lastDiscard.fromSeat);
            round.turn = nxt;
            drawForSeat(nxt);
          }
        });
        const totalW = opts.reduce((acc, o) => acc + o.w, 0) + (opts.length - 1) * 10;
        let ox = W / 2 - totalW / 2;
        opts.forEach((o) => {
          render.fillRR(ctx, ox, actionY, o.w, 40, 16, o.col, '#ffffff', 1.6);
          ctx.fillStyle = '#ffffff';
          ctx.font = '800 13.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(o.label, ox + o.w / 2, actionY + 20.5);
          buttons.push({ x: ox, y: actionY, w: o.w, h: 40, onTap: o.onTap });
          ox += o.w + 10;
        });
      }

      // 桌边社交互动表情按钮（移至右侧竖排，把完整底栏空间让给大号手牌）
      const emotes = [
        { icon: '🌹', msg: '🌹 送你玫瑰!', reply: '谢谢亲爱的~ ❤️' },
        { icon: '🧧', msg: '🧧 吸口欧气!', reply: '欧气分你一半!' },
        { icon: '🍅', msg: '🍅 接我一招!', reply: '哼，这把必胡!' },
        { icon: '❤️', msg: '❤️ 比心心~', reply: '爱你哟~ ✨' }
      ];
      emotes.forEach((em, idx) => {
        const ex = W - 44;
        const ey = 236 + idx * 36;
        render.fillRR(ctx, ex, ey, 34, 30, 10, 'rgba(15, 23, 42, 0.78)', 'rgba(255,255,255,0.22)', 1);
        ctx.font = '15px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(em.icon, ex + 17, ey + 15.5);
        buttons.push({
          x: ex,
          y: ey,
          w: 34,
          h: 30,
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
      buttons.push({ x: mx + mw - 76, y: my + 18, w: 54, h: 28, onTap: () => { audio.button(); showRulesModal = false; } });

      // 4个玩法页签
      ['shenyang', 'liaoyang', 'xiyangtai', 'sichuan'].forEach((rk, i) => {
        const tx = mx + 24 + i * 118;
        const active = rulesTab === rk;
        render.fillRR(ctx, tx, my + 56, 110, 32, 12, active ? '#38bdf8' : '#1e293b');
        ctx.fillStyle = active ? '#0f172a' : '#e2e8f0';
        ctx.font = '700 12px sans-serif';
        ctx.fillText(mj.RULESETS[rk].name, tx + 55, my + 72.5);
        buttons.push({ x: tx, y: my + 56, w: 110, h: 32, onTap: () => { audio.button(); rulesTab = rk; } });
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
        ctx.fillText('🍵 荒庄流局 · 庄家连庄', W / 2, my + 60);
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 14px sans-serif';
        ctx.fillText(res.drawReason || '牌墙摸空，和气收场！', W / 2, my + 106);
        ctx.fillStyle = '#fcd34d';
        ctx.font = '700 14px sans-serif';
        ctx.fillText('每人获得 🪙 +25 安慰欢乐豆！', W / 2, my + 144);
      } else {
        const w = res.seat;
        ctx.fillStyle = w.isHuman ? '#fde047' : '#fda4af';
        ctx.font = '800 22px sans-serif';
        ctx.fillText(`${w.avatar} ${w.name}${w.isDealer ? '(庄)' : ''} 胡牌啦！(${res.fan}番 · ${res.mult}倍)`, W / 2, my + 36);

        ctx.fillStyle = '#bae6fd';
        ctx.font = '700 12px sans-serif';
        const tagLine = res.tags.join(' · ');
        ctx.fillText(tagLine.length > 48 ? `${tagLine.slice(0, 48)}…` : tagLine, W / 2, my + 66);

        const meldTileCount = res.melds.reduce((acc, m) => acc + ((m.tiles && m.tiles.length) || m.count || 3), 0);
        const totalTiles = res.hand.length + meldTileCount;
        const tw = Math.min(34, Math.floor((mw - 60) / Math.max(1, totalTiles)) - 2);
        const th = Math.round(tw * 1.38);
        let sx = W / 2 - (totalTiles * (tw + 2) + res.melds.length * 4) / 2;
        res.melds.forEach((m) => {
          const tiles = (m.tiles && m.tiles.length > 0) ? m.tiles : new Array(m.count || 3).fill(m.tile);
          tiles.forEach((tid) => {
            render.drawTile(ctx, tid, sx, my + 88, tw, th, {
              small: true,
              jiQiangBadge: getJiQiangBadge(tid),
              lipColor: skin.tileLip
            });
            sx += tw + 2;
          });
          sx += 4;
        });
        res.hand.forEach((tid) => {
          render.drawTile(ctx, tid, sx, my + 88, tw, th, {
            isWild: round.wildId >= 0 && tid === round.wildId,
            jiQiangBadge: getJiQiangBadge(tid),
            small: true,
            lipColor: skin.tileLip,
            wildBadge: '混'
          });
          sx += tw + 2;
        });

        // 辽阳胡牌后翻宝牌展示
        if (round.ruleset === 'liaoyang' && res.baoTile >= 0) {
          const baoY = my + 148;
          render.fillRR(ctx, W / 2 - 190, baoY, 380, 40, 12, 'rgba(30, 41, 59, 0.9)', '#f59e0b', 1.3);
          render.drawTile(ctx, res.baoTile, W / 2 - 178, baoY + 3, 25, 34, { isWild: true, small: true, lipColor: skin.tileLip, wildBadge: '宝' });
          ctx.textAlign = 'left';
          ctx.fillStyle = '#fde68a';
          ctx.font = '700 12.5px sans-serif';
          const baoDesc = res.isManBao
            ? `💎 满宝！翻宝【${mj.getTileName(res.baoTile)}】中${res.baoHits}张  宝分 +${res.baoCoins}`
            : res.baoHits > 0
              ? `✨ 翻宝【${mj.getTileName(res.baoTile)}】中${res.baoHits}张  宝分 +${res.baoCoins}`
              : `翻宝【${mj.getTileName(res.baoTile)}】未命中（0 宝分）`;
          ctx.fillText(baoDesc, W / 2 - 144, baoY + 20.5);
          ctx.textAlign = 'center';
        }

        ctx.fillStyle = '#fcd34d';
        ctx.font = '800 16px sans-serif';
        const coinLine = res.settlementNote
          ? `🎉 ${res.settlementNote}`
          : w.isHuman
            ? `🎉 赢得 🪙 +${res.coins} 欢乐豆   ⭐ +1 好运星`
            : `${w.name} 赢走 ${res.coins} 欢乐豆，下把必胡！`;
        ctx.fillText(coinLine, W / 2, my + 212);
      }

      const by = my + 246;
      if (mode === 'duo') {
        const endBtns = [
          { label: '🏠 返回大厅', bg: 'rgba(51, 65, 85, 0.9)', stroke: '#94a3b8', fg: '#f8fafc', onTap: () => { audio.button(); screen = 'menu'; } },
          { label: '📤 邀请好友', bg: '#07c160', stroke: '#bbf7d0', fg: '#ffffff', onTap: () => { triggerWeChatInvite(); screen = 'duo_lobby'; } },
          { label: '▶ 再来一局', bg: '#f59e0b', stroke: '#fef08a', fg: '#0f172a', onTap: () => startRound('duo', { opponent: round.opponentProfile, roomCode: round.roomCode, hotseat: round.hotseat }) }
        ];
        const bw = 128;
        const gap = 14;
        const startX = W / 2 - (endBtns.length * bw + (endBtns.length - 1) * gap) / 2;
        endBtns.forEach((eb, idx) => {
          const bx = startX + idx * (bw + gap);
          render.fillRR(ctx, bx, by, bw, 42, 14, eb.bg, eb.stroke, 1.5);
          ctx.fillStyle = eb.fg;
          ctx.font = '700 13.5px sans-serif';
          ctx.fillText(eb.label, bx + bw / 2, by + 21.5);
          buttons.push({ x: bx, y: by, w: bw, h: 42, onTap: eb.onTap });
        });
      } else {
        const b1x = W / 2 - 145;
        const b2x = W / 2 + 15;
        render.fillRR(ctx, b1x, by, 130, 42, 14, 'rgba(51, 65, 85, 0.9)', '#94a3b8', 1.4);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 14px sans-serif';
        ctx.fillText('🏠 返回大厅', b1x + 65, by + 21.5);
        buttons.push({ x: b1x, y: by, w: 130, h: 42, onTap: () => { audio.button(); screen = 'menu'; } });

        render.fillRR(ctx, b2x, by, 130, 42, 14, '#f59e0b', '#fef08a', 1.6);
        ctx.fillStyle = '#0f172a';
        ctx.fillText('▶ 再来一局', b2x + 65, by + 21.5);
        buttons.push({ x: b2x, y: by, w: 130, h: 42, onTap: () => startRound(mode) });
      }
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
